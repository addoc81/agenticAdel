import sqlite3
import sys
from datetime import date
from pathlib import Path

import pytest

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from core import calculs, charia, db, demo, fiscal  # noqa: E402

REGLES = dict(charia.REGLES_DEFAUT)


@pytest.fixture
def conn():
    c = db.connecter(":memory:")
    yield c
    c.close()


def _actif(conn, categorie="Action", mode="quantite", nom="X"):
    comptes = db.lister_comptes(conn)
    compte = comptes[0]["id"] if comptes else db.ajouter_compte(conn, "C", "Courtier", "Autre")
    return db.ajouter_actif(conn, compte, nom, categorie, mode, source_prix="manuel",
                            prix_manuel_eur=10.0)


def _statut(type_analyse, reponses, categorie="Action", regles=REGLES):
    return charia.statut_depuis_criteres(
        charia.evaluer_criteres(type_analyse, reponses, categorie, regles))


# --- Moteur de règles -----------------------------------------------------------

def test_entreprise_aaoifi():
    ok = {"activite": charia.AUCUNE_ACTIVITE, "ratio_dette": 30, "ratio_liquidites": 10,
          "ratio_revenus": 4.9}
    assert _statut("entreprise", ok) == "Conforme"  # 30 % pile : accepté
    assert _statut("entreprise", {**ok, "ratio_dette": 30.1}) == "Non conforme"
    assert _statut("entreprise", {**ok, "ratio_revenus": None}) == "À vérifier"
    assert _statut("entreprise", {**ok, "activite": "Alcool"}) == "Non conforme"
    assert _statut("entreprise", {**ok, "activite": None}) == "À vérifier"


def test_activite_autorisee_si_retiree_des_exclusions():
    reponses = {"activite": "Musique et divertissement (selon les écoles)", "ratio_dette": 1,
                "ratio_liquidites": 1, "ratio_revenus": 1}
    assert _statut("entreprise", reponses) == "Conforme"  # non exclue par défaut
    strict = {**REGLES, "activites_exclues": charia.ACTIVITES}
    assert _statut("entreprise", reponses, regles=strict) == "Non conforme"


def test_fonds():
    assert _statut("fonds", {"certifie": "oui"}) == "Conforme"
    assert _statut("fonds", {"certifie": "non", "composition": "oui"}) == "Conforme"
    assert _statut("fonds", {"certifie": "non", "composition": "non"}) == "Non conforme"
    assert _statut("fonds", {}) == "À vérifier"
    assert _statut("fonds_euros", {}) == "Non conforme"


def test_crypto():
    base = {"activite_interdite": "non", "rendement_interet": "non", "utilite": "oui"}
    assert _statut("crypto", base, "Crypto") == "Conforme"
    assert _statut("crypto", {**base, "rendement_interet": "oui"}, "Crypto") == "Non conforme"
    assert _statut("crypto", {**base, "utilite": "non"}, "Crypto") == "À vérifier"
    # la question des réserves ne compte que pour un stablecoin
    assert _statut("crypto", {**base, "reserves_interet": "oui"}, "Crypto") == "Conforme"
    assert _statut("crypto", {**base, "reserves_interet": "oui"}, "Stablecoin") == "À vérifier"
    assert _statut("crypto", base, "Stablecoin") == "À vérifier"  # réserves non renseignées
    assert _statut("liquidites", {"remunere": "oui"}) == "Non conforme"
    assert _statut("libre", {}) == "Non évalué"


def test_fiche_met_a_jour_le_statut_et_statut_impose(conn):
    a = _actif(conn)
    assert db.lister_actifs(conn)[0]["statut_charia"] == "Non évalué"
    charia.enregistrer_fiche(conn, a, "entreprise", {"activite": "Alcool"})
    assert db.lister_actifs(conn)[0]["statut_charia"] == "Non conforme"
    with pytest.raises(ValueError):
        charia.enregistrer_fiche(conn, a, "entreprise", {"activite": "Alcool"}, "Conforme", "")
    charia.enregistrer_fiche(conn, a, "entreprise", {"activite": "Alcool"}, "Conforme",
                             "Avis d'une personne qualifiée")
    v = charia.evaluer_actif(conn, db.lister_actifs(conn)[0])
    assert (v.statut, v.origine, v.statut_calcule) == ("Conforme", "imposé", "Non conforme")


def test_changer_les_regles_recalcule(conn):
    a = _actif(conn)
    charia.enregistrer_fiche(conn, a, "entreprise", {
        "activite": charia.AUCUNE_ACTIVITE, "ratio_dette": 32, "ratio_liquidites": 5,
        "ratio_revenus": 1})
    assert db.lister_actifs(conn)[0]["statut_charia"] == "Non conforme"
    charia.enregistrer_regles(conn, {**REGLES, "seuil_dette": 33.0})
    assert db.lister_actifs(conn)[0]["statut_charia"] == "Conforme"
    with pytest.raises(ValueError):
        charia.enregistrer_regles(conn, {**REGLES, "seuil_dette": 120})


# --- Revenus et purification ------------------------------------------------------

def test_revenu_en_jetons_ajoute_quantite_sans_cout(conn):
    a = _actif(conn, "Crypto")
    db.ajouter_operation(conn, a, "2026-01-01", "achat", 100, quantite=10)
    db.ajouter_operation(conn, a, "2026-02-01", "revenu", 5, quantite=0.5, nature="staking")
    (p,) = calculs.calculer_positions(conn)
    assert p.quantite == pytest.approx(10.5) and p.investi_eur == pytest.approx(100)
    assert p.revenus_eur == 5
    # un revenu n'est pas de l'argent investi
    assert calculs.investi_depuis(conn, date(2026, 1, 1)) == pytest.approx(100)
    assert calculs.apports_cumules(conn)[-1][1] == pytest.approx(100)
    with pytest.raises(ValueError):
        db.ajouter_operation(conn, a, "2026-02-01", "revenu", 5)  # nature manquante


def test_purification(conn):
    action = _actif(conn, nom="Action")
    crypto = _actif(conn, "Crypto", nom="Crypto")
    charia.enregistrer_fiche(conn, action, "entreprise", {
        "activite": charia.AUCUNE_ACTIVITE, "ratio_dette": 10, "ratio_liquidites": 10,
        "ratio_revenus": 4})
    db.ajouter_operation(conn, action, "2026-03-01", "revenu", 50, nature="dividende")
    db.ajouter_operation(conn, crypto, "2026-04-01", "revenu", 20, nature="interet")
    db.ajouter_operation(conn, crypto, "2026-05-01", "revenu", 10, nature="staking")
    db.ajouter_operation(conn, crypto, "2025-05-01", "revenu", 99, nature="interet")

    b = charia.bilan_purification(conn, 2026)
    assert b["revenus_eur"] == 80
    assert b["a_purifier_eur"] == pytest.approx(50 * 0.04 + 20)
    assert b["nb_a_determiner"] == 1  # staking : règle « à vérifier » par défaut

    charia.enregistrer_regles(conn, {**REGLES, "staking": "purifier"})
    b = charia.bilan_purification(conn, 2026)
    assert b["a_purifier_eur"] == pytest.approx(32) and b["nb_a_determiner"] == 0

    db.ajouter_purification(conn, "2026-06-01", 30)
    db.ajouter_purification(conn, "2025-12-31", 99)
    b = charia.bilan_purification(conn, 2026)
    assert b["verse_eur"] == 30 and b["reste_eur"] == pytest.approx(2)


def test_dividende_d_un_actif_non_conforme_purifie_en_totalite(conn):
    a = _actif(conn)
    charia.enregistrer_fiche(conn, a, "entreprise", {"activite": "Tabac", "ratio_revenus": 2})
    db.ajouter_operation(conn, a, "2026-03-01", "revenu", 40, nature="dividende")
    (ligne,) = charia.lignes_purification(conn, 2026)
    assert ligne.taux_pct == 100 and ligne.a_purifier_eur == 40


def test_demo_v2(conn):
    demo.charger_demo(conn, aujourd_hui=date(2026, 12, 20))
    statuts = {a["nom"]: a["statut_charia"] for a in db.lister_actifs(conn)}
    assert statuts["Fonds euros (exemple)"] == "Non conforme"
    assert statuts["Bitcoin"] == "Conforme"
    assert statuts["Ethereum"] == "À vérifier"
    assert statuts["SwissBorg BORG"] == "Non évalué"
    b = charia.bilan_purification(conn, 2026)
    # dividende, Earn, espèces, dividende réinvesti en assurance-vie (plafond prudent de 5 %)
    assert b["a_purifier_eur"] == pytest.approx(40 * 0.03 + 12 + 6 + 30 * 0.05)


# --- Migration d'une base V1 --------------------------------------------------------

SCHEMA_V1_OPERATIONS = """
CREATE TABLE comptes (id INTEGER PRIMARY KEY, nom TEXT NOT NULL UNIQUE, plateforme TEXT NOT NULL,
                      type TEXT NOT NULL);
CREATE TABLE actifs (id INTEGER PRIMARY KEY, compte_id INTEGER NOT NULL, nom TEXT NOT NULL,
    symbole TEXT, categorie TEXT NOT NULL, mode TEXT NOT NULL, source_prix TEXT NOT NULL DEFAULT
    'manuel', coingecko_id TEXT, prix_manuel_eur REAL, statut_charia TEXT NOT NULL DEFAULT
    'Non évalué', note TEXT, UNIQUE (compte_id, nom));
CREATE TABLE operations (id INTEGER PRIMARY KEY, actif_id INTEGER NOT NULL, date TEXT NOT NULL,
    type TEXT NOT NULL CHECK (type IN ('achat', 'vente', 'versement', 'retrait')),
    quantite REAL NOT NULL DEFAULT 0, montant_eur REAL NOT NULL, frais_eur REAL NOT NULL DEFAULT 0,
    note TEXT);
INSERT INTO comptes VALUES (1, 'Kraken', 'Kraken', 'Crypto');
INSERT INTO actifs (id, compte_id, nom, categorie, mode, statut_charia)
    VALUES (1, 1, 'Bitcoin', 'Crypto', 'quantite', 'À vérifier'),
           (2, 1, 'Ether', 'Crypto', 'quantite', 'Non évalué');
INSERT INTO operations (actif_id, date, type, quantite, montant_eur) VALUES
    (1, '2026-01-01', 'achat', 0.01, 800);
"""


def test_migration_depuis_une_base_v1(tmp_path):
    chemin = tmp_path / "v1.db"
    ancienne = sqlite3.connect(chemin)
    ancienne.executescript(SCHEMA_V1_OPERATIONS)
    ancienne.close()

    conn = db.connecter(chemin)
    assert len(db.lister_operations(conn)) == 1          # rien n'est perdu
    db.ajouter_operation(conn, 1, "2026-02-01", "revenu", 3, nature="staking")  # accepté
    fiche = db.lire_fiche(conn, 1)
    assert fiche["statut_force"] == "À vérifier"           # statut V1 conservé
    assert db.lire_fiche(conn, 2) is None
    conn.close()

    conn = db.connecter(chemin)                             # deuxième ouverture : sans effet
    assert len(db.lister_operations(conn)) == 2
    assert db.lire_fiche(conn, 1)["statut_force"] == "À vérifier"
    conn.close()


def test_dividende_reinvesti_en_assurance_vie(conn):
    c = db.ajouter_compte(conn, "Linxea Vie", "Linxea Vie", "Assurance-vie", "2026-12-14")
    a = db.ajouter_actif(conn, c, "iShares MSCI World Islamic", "Unité de compte", "valeur")
    db.ajouter_operation(conn, a, "2026-12-15", "versement", 1_000)
    db.ajouter_valorisation(conn, a, "2027-06-30", 1_060)
    db.ajouter_operation(conn, a, "2027-06-15", "revenu", 20, nature="dividende")
    (p,) = calculs.calculer_positions(conn)
    # le dividende réinvesti n'est pas un apport : déjà compris dans la valeur relevée
    assert p.investi_eur == 1_000 and p.valeur_eur == 1_060 and p.revenus_eur == 20
    assert calculs.apports_cumules(conn)[-1][1] == 1_000
    # ni imposable à part : l'assurance-vie n'est imposée qu'au retrait
    assert fiscal.revenus_annee(conn, 2027)["dividendes_eur"] == 0

    def ligne(reponses):
        charia.enregistrer_fiche(conn, a, "fonds", reponses)
        (l,) = charia.lignes_purification(conn, 2027)
        return l

    l = ligne({"certifie": "oui"})
    assert l.taux_pct is None and "purifie" in l.explication  # à déterminer
    l = ligne({"certifie": "oui", "purifie_par_le_fonds": "non"})
    assert l.taux_pct == 5 and l.a_purifier_eur == pytest.approx(1)
    l = ligne({"certifie": "oui", "purifie_par_le_fonds": "non", "ratio_revenus": 2})
    assert l.a_purifier_eur == pytest.approx(0.4)
    l = ligne({"certifie": "oui", "purifie_par_le_fonds": "oui", "ratio_revenus": 2})
    assert l.taux_pct == 0 and l.a_purifier_eur == 0
    assert db.lister_actifs(conn)[0]["statut_charia"] == "Conforme"
