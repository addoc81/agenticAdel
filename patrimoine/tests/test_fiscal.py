"""Tests de la V3 (enveloppes) et de la V4 (impôts), sur des exemples calculés à la main."""

import sys
from datetime import date
from pathlib import Path

import pytest

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from core import db, demo, fiscal, prix  # noqa: E402

PARAMS = dict(fiscal.PARAMS_DEFAUT)


@pytest.fixture
def conn():
    c = db.connecter(":memory:")
    yield c
    c.close()


def _crypto(conn):
    k = db.ajouter_compte(conn, "Kraken", "Kraken", "Crypto")
    ids = {s: db.ajouter_actif(conn, k, n, "Crypto", "quantite", s, "coingecko", cg)
           for s, n, cg in [("BTC", "Bitcoin", "bitcoin"), ("ETH", "Ethereum", "ethereum"),
                            ("SOL", "Solana", "solana")]}
    return k, ids


# --- Enveloppes (V3) -------------------------------------------------------------

def test_compte_etranger_par_defaut_et_formulaires(conn):
    db.ajouter_compte(conn, "Kraken", "Kraken", "Crypto")
    db.ajouter_compte(conn, "TR", "Trade Republic", "CTO")
    db.ajouter_compte(conn, "Fortuneo PEA", "Fortuneo", "PEA")
    etr = {e["compte"]: e["formulaire"] for e in fiscal.comptes_etrangers(conn)}
    assert etr == {"Kraken": "3916-bis", "TR": "3916"}
    with pytest.raises(ValueError):
        db.ajouter_compte(conn, "X", "Autre", "Livret magique")


def test_prix_yahoo_avec_conversion_de_devise(conn):
    class Rep:
        def __init__(self, prix, devise):
            self.status_code = 200
            self._d = {"chart": {"result": [{"meta": {"regularMarketPrice": prix,
                                                      "currency": devise}}]}}

        def json(self):
            return self._d

    class Session:
        def get(self, url, params=None, headers=None, timeout=None):
            if "simple/price" in url:
                return type("R", (), {"status_code": 200, "json": lambda s: {}})()
            return {"ISWD.L": Rep(5200, "GBp"), "GBPEUR=X": Rep(1.18, "EUR"),
                    "MC.PA": Rep(600.0, "EUR")}[url.rsplit("/", 1)[1]]

    cto = db.ajouter_compte(conn, "CTO", "Courtier", "CTO")
    db.ajouter_actif(conn, cto, "MSCI World Islamic", "ETF", "quantite", source_prix="yahoo",
                     ticker="iswd.l")
    db.ajouter_actif(conn, cto, "LVMH", "Action", "quantite", source_prix="yahoo", ticker="MC.PA")
    n, introuvables = prix.actualiser_prix(conn, session=Session())
    assert n == 2 and introuvables == []
    p = db.lire_prix(conn)
    assert p["yahoo:ISWD.L"][0] == pytest.approx(52.0 * 1.18)   # pence -> livres -> euros
    assert p["yahoo:MC.PA"][0] == 600.0
    with pytest.raises(ValueError):
        db.ajouter_actif(conn, cto, "Sans code", "ETF", "quantite", source_prix="yahoo")


def test_pea_delai_et_plafond(conn):
    pea = db.ajouter_compte(conn, "PEA", "Fortuneo", "PEA", date_ouverture="2023-05-10")
    a = db.ajouter_actif(conn, pea, "Action UE", "Action", "quantite", source_prix="manuel",
                         prix_manuel_eur=12.0)
    db.ajouter_operation(conn, a, "2023-06-01", "achat", 1_000, quantite=100, frais_eur=2)
    (p,) = fiscal.etat_pea(conn, date(2026, 12, 20))
    assert p["date_5_ans"] == date(2028, 5, 10) and not p["plus_de_5_ans"]
    assert p["versements_estimes"] and p["versements_eur"] == pytest.approx(1_002)
    assert p["plafond_restant_eur"] == pytest.approx(150_000 - 1_002)
    db.modifier_compte(conn, pea, versements_eur=5_000)
    (p,) = fiscal.etat_pea(conn, date(2028, 5, 11))
    assert p["plus_de_5_ans"] and p["versements_eur"] == 5_000 and not p["versements_estimes"]


# --- Crypto : article 150 VH bis --------------------------------------------------

def test_cessions_crypto_formule_officielle(conn):
    _, a = _crypto(conn)
    db.ajouter_operation(conn, a["BTC"], "2026-01-10", "achat", 1_000, quantite=0.02, frais_eur=10)
    db.ajouter_operation(conn, a["ETH"], "2026-02-10", "achat", 500, quantite=0.2)
    # échange ETH -> SOL : ni imposable, ni ajouté au prix d'acquisition
    db.ajouter_operation(conn, a["ETH"], "2026-03-01", "vente", 600, quantite=0.2, nature="crypto")
    db.ajouter_operation(conn, a["SOL"], "2026-03-01", "achat", 600, quantite=4, nature="crypto")
    v1 = db.ajouter_operation(conn, a["BTC"], "2026-06-01", "vente", 800, quantite=0.01,
                              frais_eur=5)
    v2 = db.ajouter_operation(conn, a["SOL"], "2026-09-01", "vente", 300, quantite=2)
    db.enregistrer_valeur_portefeuille(conn, v1, 2_000)
    db.enregistrer_valeur_portefeuille(conn, v2, 1_200)

    c1, c2 = fiscal.cessions_crypto(conn)
    # A = 1 010 + 500 = 1 510 ; PV = (800 − 5) − 1 510 × 800 / 2 000 = 191
    assert c1.prix_acquisition_avant_eur == pytest.approx(1_510)
    assert c1.plus_value_eur == pytest.approx(191)
    # A = 1 510 − 604 = 906 ; PV = 300 − 906 × 300 / 1 200 = 73,5
    assert c2.prix_acquisition_avant_eur == pytest.approx(906)
    assert c2.plus_value_eur == pytest.approx(73.5)

    b = fiscal.bilan_crypto(conn, 2026, PARAMS)
    assert b["total_cessions_eur"] == 1_100 and not b["exonere"] and b["complet"]
    assert b["imposable_eur"] == pytest.approx(264.5)
    assert b["impot_estime_eur"] == pytest.approx(264.5 * 0.30)
    (ligne,) = [l for l in fiscal.recapitulatif(conn, 2026, PARAMS) if l["case"] == "3AN"]
    assert ligne["montant_eur"] == pytest.approx(264.5)


def test_franchise_305_euros(conn):
    _, a = _crypto(conn)
    db.ajouter_operation(conn, a["BTC"], "2026-01-10", "achat", 100, quantite=0.002)
    v = db.ajouter_operation(conn, a["BTC"], "2026-05-10", "vente", 300, quantite=0.002)
    db.enregistrer_valeur_portefeuille(conn, v, 300)
    b = fiscal.bilan_crypto(conn, 2026, PARAMS)
    assert b["plus_value_nette_eur"] == pytest.approx(200)
    assert b["exonere"] and b["imposable_eur"] == 0


def test_valeur_portefeuille_calculee_avec_prix_historiques(conn):
    _, a = _crypto(conn)
    db.ajouter_operation(conn, a["BTC"], "2026-01-10", "achat", 20_000, quantite=1)
    db.ajouter_operation(conn, a["SOL"], "2026-01-10", "achat", 1_000, quantite=10)
    db.ajouter_operation(conn, a["BTC"], "2026-04-01", "vente", 6_000, quantite=0.2)
    assert fiscal.prix_historiques_manquants(conn) == [("bitcoin", "2026-04-01"),
                                                       ("solana", "2026-04-01")]
    (c,) = fiscal.cessions_crypto(conn)
    assert c.source_valeur == "manquante" and c.plus_value_eur is None
    assert not fiscal.bilan_crypto(conn, 2026, PARAMS)["complet"]

    db.enregistrer_prix_historique(conn, "bitcoin", "2026-04-01", 30_000)
    db.enregistrer_prix_historique(conn, "solana", "2026-04-01", 100)
    (c,) = fiscal.cessions_crypto(conn)
    # V = 1 × 30 000 + 10 × 100 = 31 000 (avant la vente)
    assert c.source_valeur == "calculée" and c.valeur_portefeuille_eur == pytest.approx(31_000)
    assert c.plus_value_eur == pytest.approx(6_000 - 21_000 * 6_000 / 31_000)
    assert fiscal.prix_historiques_manquants(conn) == []


def test_moins_value_crypto(conn):
    _, a = _crypto(conn)
    db.ajouter_operation(conn, a["BTC"], "2026-01-10", "achat", 2_000, quantite=0.04)
    v = db.ajouter_operation(conn, a["BTC"], "2026-05-10", "vente", 600, quantite=0.02)
    db.enregistrer_valeur_portefeuille(conn, v, 1_200)
    b = fiscal.bilan_crypto(conn, 2026, PARAMS)
    assert b["plus_value_nette_eur"] == pytest.approx(600 - 1_000)
    assert b["imposable_eur"] == 0
    (ligne,) = [l for l in fiscal.recapitulatif(conn, 2026, PARAMS) if l["case"] == "3BN"]
    assert ligne["montant_eur"] == pytest.approx(400)
    assert any("perdue au 31 décembre" in c["titre"] for c in fiscal.conseils(
        conn, 2026, date(2026, 11, 1), PARAMS))


# --- CTO ----------------------------------------------------------------------------

def test_cto_prix_moyen_et_report_des_moins_values(conn):
    cto = db.ajouter_compte(conn, "CTO", "Courtier", "CTO")
    x = db.ajouter_actif(conn, cto, "X", "Action", "quantite", source_prix="manuel",
                         prix_manuel_eur=100)
    y = db.ajouter_actif(conn, cto, "Y", "Action", "quantite", source_prix="manuel",
                         prix_manuel_eur=10)
    db.ajouter_operation(conn, y, "2025-01-10", "achat", 1_000, quantite=10)
    db.ajouter_operation(conn, y, "2025-06-10", "vente", 500, quantite=10)          # −500 en 2025
    db.ajouter_operation(conn, x, "2026-01-10", "achat", 1_000, quantite=10)
    db.ajouter_operation(conn, x, "2026-02-10", "achat", 2_000, quantite=10)        # PMP 150
    db.ajouter_operation(conn, x, "2026-03-10", "vente", 1_000, quantite=5, frais_eur=10)

    b25 = fiscal.bilan_cto(conn, 2025)
    assert b25["moins_value_annee_eur"] == pytest.approx(500)
    b26 = fiscal.bilan_cto(conn, 2026)
    assert b26["plus_value_nette_eur"] == pytest.approx(990 - 750)      # 240
    assert b26["moins_values_imputees_eur"] == pytest.approx(240)
    assert b26["imposable_eur"] == 0
    assert b26["reports"] == [{"annee": 2025, "montant_eur": pytest.approx(260),
                               "expire_apres": 2035}]


def test_cto_moins_value_perimee_apres_10_ans(conn):
    cto = db.ajouter_compte(conn, "CTO", "Courtier", "CTO")
    x = db.ajouter_actif(conn, cto, "X", "Action", "quantite", source_prix="manuel",
                         prix_manuel_eur=1)
    db.ajouter_operation(conn, x, "2014-01-10", "achat", 1_000, quantite=10)
    db.ajouter_operation(conn, x, "2014-06-10", "vente", 100, quantite=5)            # −400 en 2014
    db.ajouter_operation(conn, x, "2025-06-10", "vente", 900, quantite=5)            # +400 en 2025
    b = fiscal.bilan_cto(conn, 2025)
    assert b["moins_values_imputees_eur"] == 0 and b["imposable_eur"] == pytest.approx(400)
    db.ajouter_operation(conn, x, "2024-06-10", "achat", 100, quantite=1)
    db.ajouter_operation(conn, x, "2024-07-10", "vente", 150, quantite=1)            # 2024 : la MV 2014 sert encore
    assert fiscal.bilan_cto(conn, 2024)["moins_values_imputees_eur"] > 0


def test_pfu_ou_bareme(conn):
    cto = db.ajouter_compte(conn, "CTO", "Fortuneo", "CTO")
    x = db.ajouter_actif(conn, cto, "X", "Action", "quantite", source_prix="manuel",
                         prix_manuel_eur=1)
    db.ajouter_operation(conn, x, "2026-03-01", "revenu", 1_000, nature="dividende")
    bas = fiscal.comparer_pfu_bareme(conn, 2026, {**PARAMS, "tmi": 11})
    assert bas["pfu_eur"] == pytest.approx(128) and bas["bareme_eur"] == pytest.approx(66)
    assert bas["meilleur"] == "bareme"
    haut = fiscal.comparer_pfu_bareme(conn, 2026, {**PARAMS, "tmi": 30})
    assert haut["bareme_eur"] == pytest.approx(180) and haut["meilleur"] == "pfu"


# --- Assurance-vie -------------------------------------------------------------------

def _av(conn, ouverture):
    av = db.ajouter_compte(conn, "Linxea Avenir", "Linxea Vie", "Assurance-vie",
                           date_ouverture=ouverture)
    s = db.ajouter_actif(conn, av, "Fonds", "Unité de compte", "valeur")
    db.ajouter_operation(conn, s, "2015-02-01", "versement", 10_000)
    db.ajouter_valorisation(conn, s, "2026-11-30", 15_000)
    return av


def test_assurance_vie_plus_de_8_ans(conn):
    _av(conn, "2015-01-01")
    (c,) = fiscal.contrats_av(conn, date(2026, 12, 20))
    assert c.plus_de_8_ans and c.part_gains == pytest.approx(1 / 3)
    sim = fiscal.simuler_rachat_av(c, 6_000, PARAMS, 9_200)
    assert sim["gains_eur"] == pytest.approx(2_000)
    assert sim["impot_revenu_eur"] == 0                       # sous l'abattement
    assert sim["prelevements_sociaux_eur"] == pytest.approx(344)
    # tout le contrat peut sortir sans impôt sur le revenu : 9 200 × 3 = 27 600 > 15 000
    assert fiscal.rachat_sans_impot_sur_le_revenu(c, 9_200) == pytest.approx(15_000)
    seul = fiscal.simuler_rachat_av(c, 15_000, PARAMS, 4_600)
    assert seul["impot_revenu_eur"] == pytest.approx((5_000 - 4_600) * 0.075)


def test_assurance_vie_moins_de_8_ans(conn):
    _av(conn, "2022-01-01")
    (c,) = fiscal.contrats_av(conn, date(2026, 12, 20))
    assert not c.plus_de_8_ans and c.date_8_ans == date(2030, 1, 1)
    sim = fiscal.simuler_rachat_av(c, 6_000, PARAMS, 9_200)
    assert sim["impot_revenu_eur"] == pytest.approx(256)
    assert sim["abattement_utilise_eur"] == 0


# --- Démo, récapitulatif, migration -----------------------------------------------------

def test_demo_fiscale(conn):
    demo.charger_demo(conn, aujourd_hui=date(2026, 12, 20))
    recap = fiscal.recapitulatif(conn, 2026)
    cases = {l["case"] for l in recap}
    assert "3VG" in cases or "3VH" in cases
    assert {"8TT (à cocher)"} <= cases
    assert fiscal.contrats_av(conn) and fiscal.etat_pea(conn)
    conseils = fiscal.conseils(conn, 2026, date(2026, 12, 20))
    assert conseils[0]["titre"].startswith("Obligatoire")
    b = fiscal.bilan_crypto(conn, 2026)
    assert b["cessions"] and b["complet"]


def test_migration_v2_vers_v3(tmp_path):
    import sqlite3
    chemin = tmp_path / "v2.db"
    ancienne = sqlite3.connect(chemin)
    ancienne.executescript("""
        CREATE TABLE comptes (id INTEGER PRIMARY KEY, nom TEXT NOT NULL UNIQUE,
                              plateforme TEXT NOT NULL, type TEXT NOT NULL);
        CREATE TABLE actifs (id INTEGER PRIMARY KEY, compte_id INTEGER NOT NULL
            REFERENCES comptes(id) ON DELETE CASCADE, nom TEXT NOT NULL, symbole TEXT,
            categorie TEXT NOT NULL, mode TEXT NOT NULL CHECK (mode IN ('quantite', 'valeur')),
            source_prix TEXT NOT NULL DEFAULT 'manuel' CHECK (source_prix IN ('coingecko', 'manuel')),
            coingecko_id TEXT, prix_manuel_eur REAL, statut_charia TEXT NOT NULL DEFAULT 'Non évalué',
            note TEXT, UNIQUE (compte_id, nom));
        CREATE TABLE operations (id INTEGER PRIMARY KEY, actif_id INTEGER NOT NULL
            REFERENCES actifs(id) ON DELETE CASCADE, date TEXT NOT NULL, type TEXT NOT NULL
            CHECK (type IN ('achat', 'vente', 'versement', 'retrait', 'revenu')),
            quantite REAL NOT NULL DEFAULT 0, montant_eur REAL NOT NULL,
            frais_eur REAL NOT NULL DEFAULT 0, note TEXT, nature TEXT);
        CREATE TABLE meta (cle TEXT PRIMARY KEY, valeur TEXT);
        INSERT INTO meta VALUES ('migration_v2', '1');
        INSERT INTO comptes VALUES (1, 'Kraken', 'Kraken', 'Crypto'),
                                   (2, 'Ledger', 'Ledger', 'Portefeuille personnel');
        INSERT INTO actifs (id, compte_id, nom, categorie, mode, source_prix, coingecko_id)
            VALUES (1, 1, 'Bitcoin', 'Crypto', 'quantite', 'coingecko', 'bitcoin');
        INSERT INTO operations (actif_id, date, type, quantite, montant_eur)
            VALUES (1, '2026-01-01', 'achat', 0.01, 800);
    """)
    ancienne.close()
    conn = db.connecter(chemin)
    comptes = {c["nom"]: c for c in db.lister_comptes(conn)}
    assert comptes["Kraken"]["etranger"] == 1 and comptes["Ledger"]["etranger"] == 0
    assert comptes["Ledger"]["type"] == "Crypto"
    assert len(db.lister_operations(conn)) == 1
    db.ajouter_actif(conn, 1, "ETF", "ETF", "quantite", source_prix="yahoo", ticker="ISWD.L")
    db.supprimer_compte(conn, 1)                       # les suppressions en cascade marchent encore
    assert db.lister_operations(conn) == []
    conn.close()
