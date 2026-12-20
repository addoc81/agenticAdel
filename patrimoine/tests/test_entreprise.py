"""Tests du suivi EVC Academy (Stripe, recettes, URSSAF, impôts) — calculs vérifiés à la main."""

import sys
from datetime import date
from pathlib import Path

import pytest

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from core import db, entreprise as ent  # noqa: E402


@pytest.fixture
def conn():
    c = db.connecter(":memory:")
    yield c
    c.close()


# 15 mars 2027 12:00 UTC
T = 1805112000


def tx(ident, typ, montant, frais=0, decalage=0, **autres):
    return {"id": ident, "object": "balance_transaction", "type": typ, "amount": montant,
            "fee": frais, "net": montant - frais, "currency": "eur", "created": T + decalage,
            **autres}


TRANSACTIONS = [
    tx("txn_1", "charge", 4900, 99, reporting_category="charge", description="Abonnement 3 mois",
       source={"object": "charge", "billing_details": {"name": "Dr A. Benali",
                                                       "address": {"country": "DZ"}}}),
    tx("txn_2", "charge", 4900, 99, 3600, reporting_category="charge",
       source={"object": "charge", "billing_details": {"name": None, "email": "b@exemple.fr"},
               "payment_method_details": {"card": {"country": "FR"}}}),
    tx("txn_3", "charge", 9900, 164, 86400 * 40, reporting_category="charge",
       source={"object": "charge", "billing_details": {"name": "C. Rossi",
                                                       "address": {"country": "BE"}}}),
    tx("txn_4", "refund", -4900, 0, 86400 * 41, reporting_category="refund"),
    tx("txn_5", "adjustment", -9900, 1500, 86400 * 60, reporting_category="dispute"),
    tx("txn_6", "payout", -9603, 0, 86400 * 5, reporting_category="payout"),
    tx("txn_7", "stripe_fee", -50, 0, 86400 * 10, reporting_category="fee"),
]


def test_conversion_stripe():
    m = {x["ref"]: x for x in ent.convertir_stripe(TRANSACTIONS)}
    assert (m["txn_1"]["type"], m["txn_1"]["montant_eur"], m["txn_1"]["frais_eur"]) == \
        ("vente", 49.0, 0.99)
    assert m["txn_1"]["client"] == "Dr A. Benali" and m["txn_1"]["pays"] == "DZ"
    assert m["txn_1"]["date"] == "2027-03-15"
    assert m["txn_2"]["client"] == "b@exemple.fr" and m["txn_2"]["pays"] == "FR"
    assert m["txn_4"]["type"] == "remboursement" and m["txn_4"]["montant_eur"] == -49.0
    assert m["txn_5"]["type"] == "litige" and m["txn_5"]["frais_eur"] == 15.0
    assert m["txn_6"]["type"] == "virement"
    assert (m["txn_7"]["type"], m["txn_7"]["montant_eur"], m["txn_7"]["frais_eur"]) == \
        ("frais", 0.0, 0.5)


def test_heure_de_paris():
    # 31/12 à 23:30 UTC = 1er janvier à 0:30 à Paris : la recette compte pour la nouvelle année
    t = tx("x", "charge", 1000, 0)
    t["created"] = 1830295800          # 2027-12-31 23:30 UTC
    assert ent.convertir_stripe([t])[0]["date"] == "2028-01-01"


def test_autre_devise_refusee():
    t = tx("x", "charge", 1000, 0)
    t["currency"] = "usd"
    with pytest.raises(ent.ErreurStripe, match="euros"):
        ent.convertir_stripe([t])


def test_import_sans_doublon_et_synthese(conn):
    assert ent.importer(conn, ent.convertir_stripe(TRANSACTIONS)) == (7, 0)
    assert ent.importer(conn, ent.convertir_stripe(TRANSACTIONS)) == (0, 7)
    s = ent.synthese(conn, 2027)
    # CA = 49 + 49 + 99 − 49 (remboursement) − 99 (litige) = 49
    assert s["chiffre_affaires_eur"] == pytest.approx(49.0)
    assert s["ventes"] == 3
    assert s["remboursements_eur"] == 49.0 and s["litiges_eur"] == 99.0
    assert s["frais_stripe_eur"] == pytest.approx(0.99 + 0.99 + 1.64 + 15 + 0.5)
    assert s["vire_banque_eur"] == 96.03
    assert s["par_mois"][3] == 98.0                 # deux ventes en mars
    assert s["par_zone"]["Hors Union européenne"] == 49.0
    assert s["par_zone"]["Union européenne (hors France)"] == 99.0


def test_urssaf_trimestrielle(conn):
    ent.ajouter_mouvement(conn, "2027-02-10", "vente", 1000)
    ent.ajouter_mouvement(conn, "2027-03-31", "vente", 500)
    ent.ajouter_mouvement(conn, "2027-04-01", "vente", 2000)
    ent.ajouter_mouvement(conn, "2027-04-05", "depense", 300, categorie="Publicité")
    params = {**ent.PARAMS_DEFAUT, "date_debut": "2027-02-01"}
    p = ent.periodes_urssaf(conn, 2027, params, aujourd_hui=date(2027, 4, 15))
    assert [x["periode"] for x in p][:2] == ["1er trimestre 2027", "2e trimestre 2027"]
    t1 = p[0]
    assert t1["chiffre_affaires_eur"] == 1500           # la dépense ne compte pas
    assert t1["cotisations_eur"] == pytest.approx(1500 * 0.261)
    assert t1["cfp_eur"] == pytest.approx(3.0)
    assert t1["echeance"] == date(2027, 4, 30) and t1["statut"] == "à déclarer"
    assert p[1]["statut"] == "à venir"
    assert p[3]["echeance"] == date(2028, 1, 31)


def test_urssaf_mensuelle_acre_et_debut(conn):
    ent.ajouter_mouvement(conn, "2027-06-10", "vente", 1000)
    params = {**ent.PARAMS_DEFAUT, "periodicite": "mensuelle", "date_debut": "2027-05-20",
              "acre": True, "reduction_acre": 25.0}
    p = ent.periodes_urssaf(conn, 2027, params, aujourd_hui=date(2027, 7, 3))
    assert p[0]["periode"] == "Mai 2027"                 # rien avant le début d'activité
    juin = p[1]
    assert juin["acre"] and juin["cotisations_eur"] == pytest.approx(1000 * 0.261 * 0.75)
    assert juin["echeance"] == date(2027, 7, 31)
    # ACRE : début au 2e trimestre -> jusqu'au 31/03/2028
    assert ent.fin_acre(params) == date(2028, 3, 31)


def test_impot_micro_bnc(conn):
    ent.ajouter_mouvement(conn, "2027-05-01", "vente", 10_000)
    r = ent.impot(conn, 2027, tmi=30)
    assert r["abattement_eur"] == 3400 and r["imposable_eur"] == 6600
    assert r["impot_bareme_eur"] == pytest.approx(1980)
    assert r["versement_liberatoire_eur"] == pytest.approx(220)
    assert r["case"] == "5HQ" and r["meilleur"] == "versement_liberatoire"
    # abattement minimal de 305 €
    c2 = db.connecter(":memory:")
    ent.ajouter_mouvement(c2, "2027-05-01", "vente", 400)
    assert ent.impot(c2, 2027, tmi=11)["abattement_eur"] == 305


def test_saisie_manuelle_signes_et_livre(conn):
    ent.ajouter_mouvement(conn, "2027-01-05", "vente", 120, client="Dr X", mode_paiement="Virement",
                          description="Coaching oral")
    ent.ajouter_mouvement(conn, "2027-01-06", "remboursement", 20, client="Dr X")
    ent.ajouter_mouvement(conn, "2027-01-07", "depense", 15, categorie="Logiciels et outils IA")
    with pytest.raises(ValueError):
        ent.ajouter_mouvement(conn, "2027-01-07", "depense", -15)
    livre = ent.livre_des_recettes(conn, 2027)
    assert [l["Montant (€)"] for l in livre] == [120.0, -20.0]
    assert livre[0]["Date"] == "05/01/2027" and livre[0]["Mode de règlement"] == "Virement"
    texte = ent.export_csv(livre).decode("utf-8-sig")
    assert texte.splitlines()[0].startswith("Date;Client;Nature")
    assert ";120,00;" in texte
    assert ent.synthese(conn, 2027)["depenses_eur"] == 15


def test_csv_stripe(conn):
    contenu = (
        "id,Type,Source,Amount,Fee,Net,Currency,Created (UTC),Available On (UTC),Description\n"
        "txn_A,charge,ch_1,49.00,0.99,48.01,eur,2027-03-15 12:00,2027-03-22 00:00,Abonnement\n"
        "txn_B,refund,re_1,-49.00,0.00,-49.00,eur,2027-03-16 12:00,2027-03-16 12:00,\n"
        "txn_C,payout,po_1,-48.01,0.00,-48.01,eur,2027-03-23 12:00,2027-03-23 12:00,STRIPE PAYOUT\n"
    ).encode()
    mvts = ent.lire_csv_stripe(contenu)
    assert [(m["type"], m["montant_eur"], m["frais_eur"]) for m in mvts] == \
        [("vente", 49.0, 0.99), ("remboursement", -49.0, 0.0), ("virement", -48.01, 0.0)]
    assert ent.importer(conn, mvts) == (3, 0)
    with pytest.raises(ent.ErreurStripe):
        ent.lire_csv_stripe(b"date;montant\n1;2\n")


class FausseSessionStripe:
    def __init__(self):
        self.appels = []

    def get(self, url, params, timeout, headers):
        self.appels.append(params)
        assert headers["Authorization"] == "Bearer rk_test_abc"
        apres = dict(params).get("starting_after")
        page = TRANSACTIONS[:4] if not apres else TRANSACTIONS[4:]

        class R:
            status_code = 200

            def json(s):
                return {"object": "list", "data": page, "has_more": not apres}
        return R()


def test_client_stripe_pagination():
    s = FausseSessionStripe()
    client = ent.ClientStripe("rk_test_abc", session=s)
    res = client.transactions(depuis=date(2027, 1, 1))
    assert len(res) == 7
    assert ("starting_after", "txn_4") in s.appels[1]
    assert ("expand[]", "data.source") in s.appels[0]
    assert ent.mode_test("rk_test_abc") and not ent.mode_test("rk_live_abc")


def test_client_stripe_erreurs():
    class S:
        def __init__(self, code):
            self.code = code

        def get(self, *a, **k):
            code = self.code

            class R:
                status_code = code

                def json(s):
                    return {"error": {"message": "The provided key does not have permission"}}
            return R()
    with pytest.raises(ent.ErreurStripe, match="Balance"):
        ent.ClientStripe("rk_live_x", session=S(403)).transactions()
    with pytest.raises(ent.ErreurStripe, match="refusée"):
        ent.ClientStripe("rk_live_x", session=S(401)).transactions()
    with pytest.raises(ent.ErreurStripe, match="rk_live_"):
        ent.ClientStripe("pk_live_publique")


def test_seuils_et_effacer_test(conn):
    ent.importer(conn, ent.convertir_stripe(TRANSACTIONS), source="stripe_test")
    ent.ajouter_mouvement(conn, "2027-06-01", "vente", 31_000)
    s = ent.seuils(conn, 2027)
    assert s["alerte_tva"] and not s["alerte_ca"]
    assert ent.effacer_source(conn, "stripe_test") == 7
    assert ent.synthese(conn, 2027)["chiffre_affaires_eur"] == 31_000


def test_parametres(conn):
    p = ent.lire_params(conn)
    assert p["regime"] == "BNC" and p["taux_cotisations"] == 26.1
    ent.enregistrer_params(conn, {**p, "periodicite": "mensuelle"})
    assert ent.lire_params(conn)["periodicite"] == "mensuelle"
    with pytest.raises(ValueError):
        ent.enregistrer_params(conn, {**p, "taux_cotisations": 150})
