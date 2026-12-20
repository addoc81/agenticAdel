import sys
from datetime import date
from pathlib import Path

import pytest

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from core import calculs, charia, db, demo, importer, prix  # noqa: E402


@pytest.fixture
def conn():
    c = db.connecter(":memory:")
    yield c
    c.close()


def _crypto(conn, cg_id="bitcoin"):
    compte = db.ajouter_compte(conn, "Kraken", "Kraken", "Crypto")
    return db.ajouter_actif(conn, compte, "Bitcoin", "Crypto", "quantite", "BTC",
                            "coingecko", cg_id)


def test_prix_de_revient_moyen_et_vente(conn):
    btc = _crypto(conn)
    db.ajouter_operation(conn, btc, "2026-01-01", "achat", 1000, quantite=0.02, frais_eur=10)
    db.ajouter_operation(conn, btc, "2026-02-01", "achat", 1500, quantite=0.03, frais_eur=0)
    db.ajouter_operation(conn, btc, "2026-03-01", "vente", 1200, quantite=0.01, frais_eur=2)
    db.enregistrer_prix(conn, "bitcoin", 100_000, "2026-03-02 10:00")

    (p,) = calculs.calculer_positions(conn)
    assert p.quantite == pytest.approx(0.04)
    # coût total 2510 pour 0.05 -> PRU 50 200 ; la vente retire 1/5 du coût (502)
    assert p.investi_eur == pytest.approx(2008)
    assert p.pru_eur == pytest.approx(50_200)
    assert p.plus_value_realisee_eur == pytest.approx(1200 - 2 - 502)
    assert p.valeur_eur == pytest.approx(4000)
    assert p.plus_value_latente_eur == pytest.approx(1992)


def test_vente_totale_remet_a_zero(conn):
    btc = _crypto(conn)
    db.ajouter_operation(conn, btc, "2026-01-01", "achat", 1000, quantite=0.02)
    db.ajouter_operation(conn, btc, "2026-02-01", "vente", 1300, quantite=0.02)
    (p,) = calculs.calculer_positions(conn)
    assert p.quantite == 0 and p.investi_eur == 0
    assert p.plus_value_realisee_eur == pytest.approx(300)


def test_vente_superieure_au_stock_donne_une_alerte(conn):
    btc = _crypto(conn)
    db.ajouter_operation(conn, btc, "2026-01-01", "achat", 1000, quantite=0.01)
    db.ajouter_operation(conn, btc, "2026-02-01", "vente", 3000, quantite=0.03)
    (p,) = calculs.calculer_positions(conn)
    assert p.quantite == 0
    assert any("supérieure" in a for a in p.alertes)


def test_assurance_vie_valeur_saisie(conn):
    compte = db.ajouter_compte(conn, "Linxea Vie", "Linxea Vie", "Assurance-vie")
    fe = db.ajouter_actif(conn, compte, "Fonds euros", "Fonds euros", "valeur")
    db.ajouter_operation(conn, fe, "2026-01-01", "versement", 3000)
    db.ajouter_operation(conn, fe, "2026-06-01", "retrait", 500)
    (p,) = calculs.calculer_positions(conn)
    assert p.valeur_eur is None and p.alertes  # pas encore de valorisation
    db.ajouter_valorisation(conn, fe, "2026-03-31", 2600)
    db.ajouter_valorisation(conn, fe, "2026-09-30", 2550)
    (p,) = calculs.calculer_positions(conn)
    assert p.investi_eur == 2500 and p.valeur_eur == 2550
    assert p.performance_pct == pytest.approx(2.0)


def test_type_operation_incoherent_refuse(conn):
    btc = _crypto(conn)
    with pytest.raises(ValueError):
        db.ajouter_operation(conn, btc, "2026-01-01", "versement", 100)
    with pytest.raises(ValueError):
        db.ajouter_operation(conn, btc, "2026-01-01", "achat", 100, quantite=0)


def test_investi_ce_trimestre(conn):
    btc = _crypto(conn)
    db.ajouter_operation(conn, btc, "2026-09-30", "achat", 999, quantite=0.01)
    db.ajouter_operation(conn, btc, "2026-10-05", "achat", 200, quantite=0.002, frais_eur=1)
    db.ajouter_operation(conn, btc, "2026-11-05", "vente", 50, quantite=0.0005, frais_eur=1)
    debut = calculs.debut_trimestre(date(2026, 12, 20))
    assert debut == date(2026, 10, 1)
    assert calculs.investi_depuis(conn, debut) == pytest.approx(201 - 49)


def test_demo_coherente(conn):
    demo.charger_demo(conn, aujourd_hui=date(2026, 12, 20))
    positions = calculs.calculer_positions(conn)
    t = calculs.totaux(positions)
    assert t["nb_sans_valeur"] == 0
    assert t["valeur_eur"] > 0 and t["investi_eur"] > 0
    assert set(calculs.repartition(positions, "plateforme")) == {"Kraken", "SwissBorg", "Linxea Vie", "Trade Republic", "Fortuneo"}
    assert 0 < calculs.part_conforme_pct(positions) < 100
    assert db.lire_meta(conn, "demo") == "1"


def test_import_csv_modele(conn):
    compte = db.ajouter_compte(conn, "Kraken", "Kraken", "Crypto")
    db.ajouter_actif(conn, compte, "Bitcoin", "Crypto", "quantite", "BTC", "coingecko", "bitcoin")
    av = db.ajouter_compte(conn, "Linxea Vie", "Linxea Vie", "Assurance-vie")
    db.ajouter_actif(conn, av, "Fonds euros", "Fonds euros", "valeur")
    n, erreurs = importer.importer_csv(conn, importer.MODELE_CSV.encode("utf-8-sig"))
    assert erreurs == [] and n == 5
    assert len(db.lister_operations(conn)) == 4
    (revenu,) = [o for o in db.lister_operations(conn) if o["type"] == "revenu"]
    assert revenu["nature"] == "staking" and revenu["quantite"] == pytest.approx(0.00001)
    (v,) = db.lister_valorisations(conn)
    assert v["valeur_eur"] == pytest.approx(1012.40) and v["date"] == "2026-03-31"


def test_import_csv_tout_ou_rien(conn):
    compte = db.ajouter_compte(conn, "Kraken", "Kraken", "Crypto")
    db.ajouter_actif(conn, compte, "Bitcoin", "Crypto", "quantite", "BTC", "coingecko", "bitcoin")
    contenu = ("compte,actif,date,type,quantite,montant_eur,frais_eur\n"
               "Kraken,Bitcoin,2026-01-15,achat,0.002,200,0.5\n"
               "Kraken,Ethereum,2026-01-15,achat,0.1,300,0\n").encode("cp1252")
    n, erreurs = importer.importer_csv(conn, contenu)
    assert n == 0 and len(erreurs) == 1 and "Ligne 3" in erreurs[0]
    assert db.lister_operations(conn) == []


class _FausseReponse:
    def __init__(self, code, donnees):
        self.status_code, self._d = code, donnees

    def json(self):
        return self._d


class _FausseSession:
    def __init__(self, reponse):
        self.reponse, self.params = reponse, None

    def get(self, url, params=None, headers=None, timeout=None):
        self.params = params
        return self.reponse


def test_actualiser_prix(conn):
    _crypto(conn)
    session = _FausseSession(_FausseReponse(200, {"bitcoin": {"eur": 90_000}}))
    n, introuvables = prix.actualiser_prix(conn, session=session)
    assert n == 1 and introuvables == []
    assert session.params["vs_currencies"] == "eur"
    assert db.lire_prix(conn)["bitcoin"][0] == 90_000


def test_actualiser_prix_erreurs(conn):
    _crypto(conn, cg_id="mauvais-id")
    n, introuvables = prix.actualiser_prix(conn, session=_FausseSession(_FausseReponse(200, {})))
    assert n == 0 and introuvables == ["mauvais-id"]
    with pytest.raises(prix.ErreurPrix):
        prix.actualiser_prix(conn, session=_FausseSession(_FausseReponse(429, {})))
