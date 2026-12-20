"""Tests de la V5 : synchronisation Kraken, OKX et SwissBorg (réponses simulées)."""

import base64
import hashlib
import hmac
import io
import sys
from pathlib import Path

import pytest

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from core import calculs, cles, db, fiscal, synchro  # noqa: E402


@pytest.fixture
def conn():
    c = db.connecter(":memory:")
    yield c
    c.close()


def _positions(conn, compte_id):
    ids = {a["id"] for a in db.lister_actifs(conn) if a["compte_id"] == compte_id}
    return {p.symbole: p for p in calculs.calculer_positions(conn) if p.actif_id in ids}


def pas_de_cours(sym, jour):
    return None


# --- Kraken ----------------------------------------------------------------------

def test_signature_kraken_exemple_officiel():
    # Exemple de la documentation de l'API Kraken.
    donnees = {"nonce": "1616492376594", "ordertype": "limit", "pair": "XBTUSD",
               "price": "37500", "type": "buy", "volume": "1.25"}
    secret = ("kQH5HW/8p1uGOVjbgWA7FunAmGO8lsSUXNsu3eow76sz84Q18fWxnyRzBHCd3pd5nE9qa99HAZt"
              "uZuj6F1huXg==")
    assert synchro.signature_kraken("/0/private/AddOrder", donnees, secret) == \
        "4/dpxb3iT4tp/ZCVEwSnEsLxx0bqyhLpdfOpc6fn7OR8+UClSV5n9E6aSS8MPtnRfp32bAb0nmbRn6H8ndwLUQ=="


def test_noms_des_actifs_kraken():
    assert [synchro.actif_kraken(c) for c in
            ["XXBT", "XBT.M", "XETH", "ETH2.S", "DOT.S", "ZEUR", "USDC", "SOL.F"]] == \
        ["BTC", "BTC", "ETH", "ETH", "DOT", "EUR", "USDC", "SOL"]


# 1er janvier 2026 00:00 UTC = 1767225600
J = 1767225600
LEDGER = [
    # achat de 0,01 BTC pour 900 € + 2,34 € de frais
    {"txid": "L1", "refid": "T1", "time": J, "type": "trade", "asset": "ZEUR",
     "amount": "-900.0000", "fee": "2.3400"},
    {"txid": "L2", "refid": "T1", "time": J, "type": "trade", "asset": "XXBT",
     "amount": "0.0100000000", "fee": "0"},
    # échange 0,004 BTC -> 0,12 ETH (même jour : cours du BTC connu par l'achat)
    {"txid": "L3", "refid": "T2", "time": J + 60, "type": "trade", "asset": "XXBT",
     "amount": "-0.0040000000", "fee": "0"},
    {"txid": "L4", "refid": "T2", "time": J + 60, "type": "trade", "asset": "XETH",
     "amount": "0.1200000000", "fee": "0.0002"},
    # passage de l'ETH en staking (interne)
    {"txid": "L5", "refid": "S1", "time": J + 3600, "type": "transfer", "subtype": "spottostaking",
     "asset": "XETH", "amount": "-0.1000", "fee": "0"},
    {"txid": "L6", "refid": "S2", "time": J + 3600, "type": "transfer", "subtype": "stakingfromspot",
     "asset": "ETH2.S", "amount": "0.1000", "fee": "0"},
    # récompense de staking (cours de l'ETH du jour connu par l'échange)
    {"txid": "L7", "refid": "R1", "time": J + 7200, "type": "staking", "asset": "ETH2.S",
     "amount": "0.0010", "fee": "0"},
    # vente de 0,002 BTC contre 200 €, frais 0,52 €
    {"txid": "L8", "refid": "T3", "time": J + 86400, "type": "trade", "asset": "XXBT",
     "amount": "-0.0020000000", "fee": "0"},
    {"txid": "L9", "refid": "T3", "time": J + 86400, "type": "trade", "asset": "ZEUR",
     "amount": "200.0000", "fee": "0.5200"},
    # dépôt d'euros (ignoré) et réception de SOL (à signaler)
    {"txid": "L10", "refid": "D1", "time": J - 86400, "type": "deposit", "asset": "ZEUR",
     "amount": "1000", "fee": "0"},
    {"txid": "L11", "refid": "D2", "time": J + 172800, "type": "deposit", "asset": "SOL",
     "amount": "2.5", "fee": "0"},
    # opération non prise en charge
    {"txid": "L12", "refid": "M1", "time": J + 172800, "type": "margin", "asset": "XXBT",
     "amount": "-0.001", "fee": "0"},
]


def test_kraken_du_ledger_aux_operations(conn):
    k = db.ajouter_compte(conn, "Kraken", "Kraken", "Crypto")
    plan = synchro.planifier(conn, k, synchro.mouvements_kraken(LEDGER),
                             synchro.Valorisateur(conn, k, reseau=False))
    ops = {(o.symbole, o.type_op, o.nature): o for o in plan.operations}
    achat = ops[("BTC", "achat", "euros")]
    assert (achat.quantite, achat.montant_eur, achat.frais_eur, achat.nature) == \
        (0.01, 900.0, 2.34, "euros")
    # échange : 0,004 BTC au cours du jour (90 000 €) = 360 €
    v, a = ops[("BTC", "vente", "crypto")], ops[("ETH", "achat", "crypto")]
    assert v.nature == a.nature == "crypto" and v.quantite == 0.004
    assert a.quantite == pytest.approx(0.1198)            # 0,12 − 0,0002 de frais
    assert a.montant_eur + a.frais_eur == pytest.approx(360.0)
    # staking : 0,001 ETH au cours implicite 360 / 0,12 = 3 000 €
    r = ops[("ETH", "revenu", "staking")]
    assert (r.quantite, r.montant_eur, r.nature) == (0.001, 3.0, "staking")
    vente = ops[("BTC", "vente", "euros")]
    assert (vente.quantite, vente.montant_eur, vente.frais_eur) == (0.002, 200.0, 0.52)
    assert [t.recu for t in plan.transferts] == [("SOL", 2.5)]
    assert len(plan.a_completer) == 1 and "margin" in plan.a_completer[0][1]
    assert plan.ignores == 3                              # dépôt d'euros + 2 mouvements de staking
    assert plan.nouveaux_actifs == ["BTC", "ETH"]

    assert synchro.executer(conn, plan) == 5
    pos = _positions(conn, k)
    assert pos["BTC"].quantite == pytest.approx(0.01 - 0.004 - 0.002)
    assert pos["ETH"].quantite == pytest.approx(0.1198 + 0.001)
    assert {a["nom"] for a in db.lister_actifs(conn)} == {"Bitcoin", "Ethereum"}

    # Deuxième synchronisation : rien de nouveau, transferts déjà signalés.
    plan2 = synchro.planifier(conn, k, synchro.mouvements_kraken(LEDGER),
                              synchro.Valorisateur(conn, k, reseau=False))
    assert plan2.operations == [] and plan2.transferts == [] and plan2.deja_importees == 4

    # La vente contre euros compte pour les impôts, pas l'échange entre cryptos.
    cessions = fiscal.cessions_crypto(conn)
    assert len(cessions) == 1 and cessions[0].prix_cession_eur == 200.0


def test_kraken_date_de_debut_et_actif_existant(conn):
    k = db.ajouter_compte(conn, "Kraken", "Kraken", "Crypto")
    btc = db.ajouter_actif(conn, k, "Bitcoin", "Crypto", "quantite")   # saisi sans symbole
    plan = synchro.planifier(conn, k, synchro.mouvements_kraken(LEDGER), pas_de_cours,
                             depuis="2026-01-02")
    assert [(o.symbole, o.type_op) for o in plan.operations] == [("BTC", "vente")]
    assert plan.avant_debut > 0 and plan.nouveaux_actifs == []
    synchro.executer(conn, plan)
    assert len([o for o in db.lister_operations(conn) if o["actif_id"] == btc]) == 1


def test_kraken_echange_sans_cours_a_completer(conn):
    k = db.ajouter_compte(conn, "Kraken", "Kraken", "Crypto")
    ledger = [l for l in LEDGER if l["refid"] == "T2"]
    plan = synchro.planifier(conn, k, synchro.mouvements_kraken(ledger), pas_de_cours)
    assert plan.operations == [] and "valeur en euros introuvable" in plan.a_completer[0][1]


class FausseSessionKraken:
    """Imite l'API Kraken : 3 entrées de ledger, servies par pages de 2."""

    def __init__(self):
        self.appels = []

    def post(self, url, data, headers, timeout):
        self.appels.append((url, dict(data), headers))
        assert headers["API-Key"] == "CLE"
        attendu = synchro.signature_kraken(url.replace(synchro.URL_KRAKEN, ""), data,
                                           base64.b64encode(b"secret").decode())
        assert headers["API-Sign"] == attendu

        class R:
            def __init__(s, j):
                s._j = j

            def json(s):
                return s._j
        if url.endswith("/Balance"):
            return R({"error": [], "result": {"XXBT": "0.004", "ETH2.S": "0.1", "XETH": "0.0208",
                                              "ZEUR": "12.5"}})
        page = {0: {"A": LEDGER[0], "B": LEDGER[1]}, 2: {"C": LEDGER[7]}}[int(data["ofs"])]
        return R({"error": [], "result": {"ledger": page, "count": 3}})


def test_client_kraken_pages_et_soldes():
    s = FausseSessionKraken()
    client = synchro.ClientKraken("CLE", base64.b64encode(b"secret").decode(), session=s, pause=0)
    entrees = client.ledger()
    assert [e["txid"] for e in entrees] == ["A", "B", "C"]
    nonces = [int(a[1]["nonce"]) for a in s.appels]
    assert nonces == sorted(nonces) and len(set(nonces)) == 2      # toujours croissants
    assert client.soldes() == {"BTC": 0.004, "ETH": pytest.approx(0.1208), "EUR": 12.5}


def test_client_kraken_erreur_de_permission():
    class S:
        def post(self, *a, **k):
            class R:
                def json(s):
                    return {"error": ["EGeneral:Permission denied"]}
            return R()
    client = synchro.ClientKraken("CLE", base64.b64encode(b"x").decode(), session=S(), pause=0)
    with pytest.raises(synchro.ErreurSynchro, match="Query Ledger Entries"):
        client.ledger()


def test_kraken_fichier_csv(conn):
    texte = ('"txid","refid","time","type","subtype","aclass","asset","wallet","amount","fee","balance"\n'
             '"L1","T1","2026-01-01 10:00:00","trade","","currency","ZEUR","spot / main","-900","2.34","100"\n'
             '"L2","T1","2026-01-01 10:00:00","trade","","currency","XXBT","spot / main","0.01","0","0.01"\n')
    mouvements = synchro.mouvements_kraken(synchro.lire_csv_kraken(texte.encode()))
    assert len(mouvements) == 1 and mouvements[0].date == "2026-01-01"
    with pytest.raises(synchro.ErreurSynchro, match="Ledgers"):
        synchro.lire_csv_kraken(b"date;montant\n1;2\n")


# --- OKX -------------------------------------------------------------------------

def test_signature_okx():
    attendu = base64.b64encode(hmac.new(
        b"SECRET", b"2026-01-01T00:00:00.000ZGET/api/v5/account/balance", hashlib.sha256
    ).digest()).decode()
    assert synchro.signature_okx("2026-01-01T00:00:00.000Z", "get", "/api/v5/account/balance", "",
                                 "SECRET") == attendu


HISTO_OKX = {
    "ordres": [
        # achat 0,01 BTC à 90 000 € : frais 0,00001 BTC prélevés sur les BTC reçus
        {"instId": "BTC-EUR", "side": "buy", "fillSz": "0.01", "fillPx": "90000",
         "fee": "-0.00001", "feeCcy": "BTC", "ts": str(J * 1000), "billId": "B1"},
        # vente 1 SOL à 150 € : frais 0,15 €
        {"instId": "SOL-EUR", "side": "sell", "fillSz": "1", "fillPx": "150",
         "fee": "-0.15", "feeCcy": "EUR", "ts": str((J + 86400) * 1000), "billId": "B2"},
    ],
    "conversions": [{"baseCcy": "ETH", "quoteCcy": "USDC", "side": "buy", "fillBaseSz": "0.1",
                     "fillQuoteSz": "300", "state": "fullyFilled", "tradeId": "C1",
                     "ts": str(J * 1000)}],
    "earn": [{"ccy": "USDC", "earnings": "0.5", "ts": str(J * 1000)}],
    "depots": [{"ccy": "SOL", "amt": "3", "state": "2", "depId": "D1", "ts": str(J * 1000)},
               {"ccy": "EUR", "amt": "500", "state": "2", "depId": "D2", "ts": str(J * 1000)}],
    "retraits": [],
}


def test_okx_du_historique_aux_operations(conn):
    o = db.ajouter_compte(conn, "OKX", "OKX", "Crypto")
    cours = {"USDC": 0.95, "ETH": 2850.0}
    plan = synchro.planifier(conn, o, synchro.mouvements_okx(HISTO_OKX),
                             lambda s, j: 1.0 if s == "EUR" else cours.get(s))
    ops = {(x.symbole, x.type_op, x.nature): x for x in plan.operations}
    achat = ops[("BTC", "achat", "euros")]
    assert achat.quantite == pytest.approx(0.00999)
    assert achat.montant_eur + achat.frais_eur == pytest.approx(900.0)   # total payé
    vente = ops[("SOL", "vente", "euros")]
    assert (vente.montant_eur, vente.frais_eur) == (150.0, 0.15)
    conv = ops[("ETH", "achat", "crypto")]
    assert conv.montant_eur == pytest.approx(285.0)                      # 0,1 ETH × 2 850 €
    assert ops[("USDC", "vente", "crypto")].quantite == 300
    earn = ops[("USDC", "revenu", "interet")]
    assert earn.montant_eur == pytest.approx(0.475, abs=0.01)        # 0,5 USDC × 0,95 €
    assert [t.recu for t in plan.transferts] == [("SOL", 3.0)]


class FausseSessionOKX:
    def __init__(self, pages):
        self.pages, self.appels = pages, []

    def get(self, url, headers, timeout):
        self.appels.append(url)
        chemin = url.replace("https://eea.okx.com", "")
        assert headers["OK-ACCESS-SIGN"] == synchro.signature_okx(
            headers["OK-ACCESS-TIMESTAMP"], "GET", chemin, "", "SECRET")
        assert headers["OK-ACCESS-PASSPHRASE"] == "PHRASE"
        donnees = self.pages.get(chemin.split("?")[0], [[]])
        page = donnees.pop(0) if donnees else []

        class R:
            def json(s):
                return {"code": "0", "data": page}
        return R()


def test_client_okx_pagination():
    remplis = [{"billId": str(i), "instId": "BTC-EUR", "side": "buy", "fillSz": "0.001",
                "fillPx": "90000", "fee": "0", "ts": str(J * 1000)} for i in range(100)]
    s = FausseSessionOKX({"/api/v5/trade/fills-history": [remplis, remplis[:3]]})
    client = synchro.ClientOKX("CLE", "SECRET", "PHRASE", session=s, pause=0)
    histo = client.historique()
    assert len(histo["ordres"]) == 103
    assert "after=99" in s.appels[1]          # page suivante demandée après le dernier billId


def test_client_okx_cle_refusee():
    class S:
        def get(self, *a, **k):
            class R:
                def json(s):
                    return {"code": "50119", "msg": "API key doesn't exist", "data": []}
            return R()
    client = synchro.ClientOKX("C", "S", "P", session=S(), pause=0)
    with pytest.raises(synchro.ErreurSynchro, match="Europe / international"):
        client.historique()


# --- SwissBorg -------------------------------------------------------------------

EXPORT_SWISSBORG = (
    "SwissBorg - Account statement\n"
    "Client;Exemple\n"
    "\n"
    "Local time;Time in UTC;Type;Currency;Gross amount;Gross amount (EUR);Fee;Fee (EUR);"
    "Net amount;Net amount (EUR);Note\n"
    "2026-01-01 11:00:00;2026-01-01 10:00:00;Deposit;EUR;1000;1000;0;0;1000;1000;\n"
    "2026-01-01 11:05:00;2026-01-01 10:05:00;Sell;EUR;500;500;0;0;500;500;Exchanged to BTC\n"
    "2026-01-01 11:05:00;2026-01-01 10:05:00;Buy;BTC;0.0055;495;0.00005;4.5;0.00545;490.5;"
    "Exchanged from EUR\n"
    "2026-01-02 11:00:00;2026-01-02 10:00:00;Sell;BTC;0.001;90;0;0;0.001;90;Exchanged to BORG\n"
    "2026-01-02 11:00:00;2026-01-02 10:00:00;Buy;BORG;450;90;0;0;450;90;Exchanged from BTC\n"
    "2026-01-03 11:00:00;2026-01-03 10:00:00;Payouts;USDC;1.2;1.1;0;0;1.2;1.1;Smart Yield\n"
)


def test_swissborg_export(conn):
    sb = db.ajouter_compte(conn, "SwissBorg", "SwissBorg", "Crypto")
    lignes = synchro.lire_export_swissborg(EXPORT_SWISSBORG.encode(), "statement.csv")
    plan = synchro.planifier(conn, sb, synchro.mouvements_swissborg(lignes), pas_de_cours)
    ops = {(x.symbole, x.type_op, x.nature): x for x in plan.operations}
    achat = ops[("BTC", "achat", "euros")]
    assert achat.quantite == pytest.approx(0.00545)
    assert achat.montant_eur + achat.frais_eur == pytest.approx(500.0)
    borg = ops[("BORG", "achat", "crypto")]
    assert borg.montant_eur == 90.0 and not borg.estimee          # valeur fournie par SwissBorg
    assert ops[("USDC", "revenu", "interet")].montant_eur == 1.1
    assert plan.ignores == 1 and plan.a_completer == []
    synchro.executer(conn, plan)
    pos = _positions(conn, sb)
    assert pos["BTC"].quantite == pytest.approx(0.00445)
    assert {a["categorie"] for a in db.lister_actifs(conn) if a["symbole"] == "USDC"} == {"Stablecoin"}


def test_swissborg_excel(conn):
    import pandas as pd
    lignes = [r.split(";") for r in EXPORT_SWISSBORG.strip().split("\n")]
    tampon = io.BytesIO()
    pd.DataFrame(lignes).to_excel(tampon, header=False, index=False)
    lu = synchro.lire_export_swissborg(tampon.getvalue(), "Account statement.xlsx")
    assert len(lu) == 6 and lu[1]["type"] == "Sell"
    with pytest.raises(synchro.ErreurSynchro, match="Currency"):
        synchro.lire_export_swissborg(b"a;b\n1;2\n", "autre.csv")


# --- Rapprochement et clés -------------------------------------------------------

def test_comparer_soldes(conn):
    k = db.ajouter_compte(conn, "Kraken", "Kraken", "Crypto")
    plan = synchro.planifier(conn, k, synchro.mouvements_kraken(LEDGER[:2]), pas_de_cours)
    synchro.executer(conn, plan)
    lignes = {l["symbole"]: l for l in synchro.comparer_soldes(conn, k, {"BTC": 0.01, "SOL": 2.5,
                                                                         "EUR": 50})}
    assert lignes["BTC"]["ok"] and not lignes["SOL"]["ok"] and "EUR" not in lignes


def test_cles_dans_la_base_si_pas_de_coffre(conn, monkeypatch):
    monkeypatch.setattr(cles, "_coffre", lambda: None)
    cles.enregistrer(conn, 3, {"cle": "A", "secret": "B"})
    assert cles.lire(conn, 3) == {"cle": "A", "secret": "B"}
    cles.supprimer(conn, 3)
    assert cles.lire(conn, 3) is None


def test_cles_dans_le_coffre(conn, monkeypatch):
    coffre = {}

    class Coffre:
        def set_password(self, s, n, v):
            coffre[(s, n)] = v

        def get_password(self, s, n):
            return coffre.get((s, n))

        def delete_password(self, s, n):
            coffre.pop((s, n))
    monkeypatch.setattr(cles, "_coffre", lambda: Coffre())
    cles.enregistrer(conn, 3, {"cle": "A"})
    assert db.lire_meta(conn, "cle_api:3") == "coffre"       # rien de secret dans la base
    assert cles.lire(conn, 3) == {"cle": "A"}
    cles.supprimer(conn, 3)
    assert coffre == {}


def test_supprimer_operation_importee_permet_de_la_reimporter(conn):
    k = db.ajouter_compte(conn, "Kraken", "Kraken", "Crypto")
    synchro.executer(conn, synchro.planifier(conn, k, synchro.mouvements_kraken(LEDGER[:2]),
                                             pas_de_cours))
    db.supprimer_operation(conn, db.lister_operations(conn)[0]["id"])
    plan = synchro.planifier(conn, k, synchro.mouvements_kraken(LEDGER[:2]), pas_de_cours)
    assert len(plan.operations) == 1


def test_cours_historiques_une_demande_par_crypto(conn):
    class S:
        def __init__(self):
            self.urls = []

        def get(self, url, params, headers, timeout):
            self.urls.append(url)

            class R:
                status_code = 200

                def json(s):
                    return {"prices": [[(J + d * 86400) * 1000, 3000.0 + d] for d in range(5)]}
            return R()
    k = db.ajouter_compte(conn, "Kraken", "Kraken", "Crypto")
    recompenses = [{"txid": f"R{d}", "refid": f"R{d}", "time": J + d * 86400 + 60,
                    "type": "staking", "asset": "ETH2.S", "amount": "0.001", "fee": "0"}
                   for d in range(5)]
    session = S()
    plan = synchro.planifier(conn, k, synchro.mouvements_kraken(recompenses),
                             synchro.Valorisateur(conn, k, session=session))
    assert len(session.urls) == 1 and "ethereum" in session.urls[0]
    assert [o.montant_eur for o in plan.operations] == [3.0, 3.0, 3.0, 3.0, 3.0]
    assert all(o.estimee for o in plan.operations)
