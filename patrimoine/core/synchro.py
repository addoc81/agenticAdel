"""Synchronisation des plateformes crypto.

- Kraken : connexion par clé API en lecture seule, ou fichier d'export « Ledgers » (CSV).
- OKX : connexion par clé API en lecture seule (historique des 3 derniers mois).
- SwissBorg : fichier d'export « Account statement » (CSV ou Excel).

Chaque source est d'abord traduite en « mouvements » (échange, revenu, dépôt, retrait),
puis en opérations de l'application. Rien n'est enregistré avant votre confirmation, et
une opération déjà importée n'est jamais importée deux fois.
"""

import base64
import csv
import hashlib
import hmac
import io
import json
import time
import urllib.parse
from dataclasses import dataclass, field
from datetime import date, datetime, timedelta, timezone

import requests

from . import calculs, db, prix

FIAT = {"EUR", "USD", "GBP", "CHF", "CAD", "JPY", "AUD"}
STABLECOINS = {"USDC", "USDT", "EURC", "DAI", "PYUSD", "USDG", "EURQ", "USDQ", "FDUSD",
               "TUSD", "EURR", "RLUSD"}
OR_TOKENISE = {"PAXG", "XAUT"}
NOMS = {"BTC": "Bitcoin", "ETH": "Ethereum", "SOL": "Solana", "BORG": "SwissBorg",
        "USDC": "USD Coin", "USDT": "Tether", "EURC": "Euro Coin", "PAXG": "PAX Gold",
        "XAUT": "Tether Gold", "XRP": "XRP", "ADA": "Cardano", "DOT": "Polkadot",
        "DOGE": "Dogecoin", "LTC": "Litecoin", "LINK": "Chainlink", "AVAX": "Avalanche",
        "ATOM": "Cosmos", "OKB": "OKB", "KAS": "Kaspa", "SUI": "Sui", "NEAR": "Near"}
NATURES_RENDEMENT = {"interet": "Intérêt", "staking": "Staking", "autre": "Autre revenu"}


class ErreurSynchro(Exception):
    pass


def _num(valeur) -> float:
    if valeur is None:
        return 0.0
    if isinstance(valeur, (int, float)):
        return float(valeur)
    texte = str(valeur).strip().replace("\u202f", "").replace(" ", "")
    if not texte or texte.lower() in ("nan", "none", "-"):
        return 0.0
    if "," in texte and "." in texte:
        texte = texte.replace(",", "")
    else:
        texte = texte.replace(",", ".")
    return float(texte)


# =====================================================================================
# Mouvements (format commun à toutes les plateformes)
# =====================================================================================

@dataclass
class Mouvement:
    ref: str                          # identifiant unique chez la plateforme
    date: str                         # AAAA-MM-JJ
    genre: str                        # echange, revenu, depot, retrait, interne, inconnu
    recu: tuple | None = None         # (symbole, quantité brute)
    donne: tuple | None = None        # (symbole, quantité brute)
    frais: list = field(default_factory=list)   # [(symbole, quantité)]
    valeur_eur: float | None = None   # valeur en euros fournie par la plateforme
    nature: str | None = None         # pour un revenu
    detail: str = ""


@dataclass
class OperationPrevue:
    ref: str
    date: str
    symbole: str
    type_op: str
    quantite: float
    montant_eur: float
    frais_eur: float
    nature: str | None
    note: str
    estimee: bool = False             # valeur en euros estimée par un cours historique


@dataclass
class Plan:
    compte_id: int
    operations: list = field(default_factory=list)
    deja_importees: int = 0
    a_completer: list = field(default_factory=list)   # [(date, texte)]
    transferts: list = field(default_factory=list)    # [Mouvement]
    ignores: int = 0
    avant_debut: int = 0
    nouveaux_actifs: list = field(default_factory=list)


# =====================================================================================
# Kraken
# =====================================================================================

URL_KRAKEN = "https://api.kraken.com"
ALIAS_KRAKEN = {
    "XXBT": "BTC", "XBT": "BTC", "XETH": "ETH", "ETH2": "ETH", "XXRP": "XRP", "XLTC": "LTC",
    "XXLM": "XLM", "XXDG": "DOGE", "XDG": "DOGE", "XETC": "ETC", "XZEC": "ZEC", "XXMR": "XMR",
    "XREP": "REP", "XMLN": "MLN", "ZEUR": "EUR", "ZUSD": "USD", "ZGBP": "GBP", "ZCAD": "CAD",
    "ZJPY": "JPY", "ZCHF": "CHF", "ZAUD": "AUD",
}
ERREURS_KRAKEN = {
    "EAPI:Invalid key": "Clé API refusée par Kraken : vérifiez la clé et le secret.",
    "EAPI:Invalid signature": "Clé API refusée par Kraken : le secret ne correspond pas.",
    "EAPI:Invalid nonce": "Kraken refuse la demande (« nonce ») : réessayez dans une minute. "
                          "Si cela persiste, créez une nouvelle clé réservée à cette application.",
    "EGeneral:Permission denied": "La clé n'a pas les droits nécessaires. Cochez « Query Funds » "
                                  "et « Query Ledger Entries » dans les permissions de la clé.",
}


def actif_kraken(code: str) -> str:
    """XXBT -> BTC, ETH2.S -> ETH, DOT.S -> DOT, USDC.M -> USDC…"""
    base = (code or "").upper().split(".")[0]
    return ALIAS_KRAKEN.get(base, base)


def signature_kraken(chemin: str, donnees: dict, secret_b64: str) -> str:
    postdata = urllib.parse.urlencode(donnees)
    message = chemin.encode() + hashlib.sha256((str(donnees["nonce"]) + postdata).encode()).digest()
    mac = hmac.new(base64.b64decode(secret_b64), message, hashlib.sha512)
    return base64.b64encode(mac.digest()).decode()


class ClientKraken:
    def __init__(self, cle: str, secret: str, session=None, pause=1.0):
        self.cle, self.secret = cle.strip(), secret.strip()
        self.http = session or requests
        self.pause = pause
        self._nonce = 0

    def _prochain_nonce(self) -> str:
        self._nonce = max(self._nonce + 1, int(time.time() * 1000))
        return str(self._nonce)

    def _prive(self, methode: str, params: dict | None = None) -> dict:
        chemin = f"/0/private/{methode}"
        for essai in range(4):
            donnees = {"nonce": self._prochain_nonce(), **(params or {})}
            try:
                entetes = {"API-Key": self.cle,
                           "API-Sign": signature_kraken(chemin, donnees, self.secret)}
            except (ValueError, TypeError):
                raise ErreurSynchro("Le secret de la clé Kraken n'a pas le bon format : "
                                    "recopiez-le en entier.")
            try:
                rep = self.http.post(URL_KRAKEN + chemin, data=donnees, headers=entetes, timeout=30)
                reponse = rep.json()
            except (requests.RequestException, ValueError) as e:
                raise ErreurSynchro("Impossible de joindre Kraken. Vérifiez votre connexion "
                                    f"Internet ({e.__class__.__name__}).") from e
            erreurs = reponse.get("error") or []
            if any("Rate limit" in e or "Too many requests" in e for e in erreurs):
                time.sleep(5 * (essai + 1) * (self.pause > 0))
                continue
            if erreurs:
                raise ErreurSynchro(" ".join(ERREURS_KRAKEN.get(e, f"Kraken : {e}") for e in erreurs))
            return reponse.get("result") or {}
        raise ErreurSynchro("Kraken limite le nombre de demandes : réessayez dans quelques minutes.")

    def soldes(self) -> dict[str, float]:
        res: dict[str, float] = {}
        for code, qte in self._prive("Balance").items():
            sym = actif_kraken(code)
            res[sym] = res.get(sym, 0.0) + _num(qte)
        return res

    def ledger(self, progression=None) -> list[dict]:
        entrees, decalage = [], 0
        while True:
            res = self._prive("Ledgers", {"ofs": decalage})
            page = res.get("ledger") or {}
            for ident, e in page.items():
                entrees.append({**e, "txid": ident})
            decalage += len(page)
            total = int(res.get("count") or 0)
            if progression:
                progression(decalage, total)
            if not page or decalage >= total:
                return entrees
            time.sleep(self.pause)   # Kraken limite le rythme des demandes


def _date_kraken(t) -> str:
    try:
        return datetime.fromtimestamp(float(t), tz=timezone.utc).date().isoformat()
    except (TypeError, ValueError):
        return str(t).strip()[:10]


def mouvements_kraken(entrees: list[dict]) -> list[Mouvement]:
    """Entrées du « ledger » Kraken (API ou fichier ledgers.csv) -> mouvements."""
    res, echanges, transferts = [], {}, {}
    for e in entrees:
        typ = (e.get("type") or "").lower().strip()
        sous = (e.get("subtype") or "").lower().strip()
        sym = actif_kraken(e.get("asset"))
        ligne = {"sym": sym, "montant": _num(e.get("amount")), "frais": _num(e.get("fee")),
                 "date": _date_kraken(e.get("time")), "id": e.get("txid") or e.get("refid"),
                 "typ": typ, "sous": sous}
        ref = e.get("refid") or ligne["id"]
        if typ in ("trade", "spend", "receive"):
            echanges.setdefault(ref, []).append(ligne)
        elif typ in ("deposit", "withdrawal", "transfer"):
            transferts.setdefault(ref, []).append(ligne)
        elif typ == "staking" or (typ == "earn" and sous == "reward"):
            if ligne["montant"] > 0:
                res.append(Mouvement(ligne["id"], ligne["date"], "revenu",
                                     recu=(sym, ligne["montant"] - ligne["frais"]),
                                     nature="staking", detail="Récompense de staking Kraken"))
        elif typ == "earn":
            res.append(Mouvement(ligne["id"], ligne["date"], "interne"))
        else:
            res.append(Mouvement(ligne["id"], ligne["date"], "inconnu",
                                 detail=f"Opération Kraken « {typ} » : {ligne['montant']:g} {sym}"))

    for ref, lignes in echanges.items():
        lignes = [l for l in lignes if l["sym"] != "KFEE"]      # crédits de frais Kraken
        neg = [l for l in lignes if l["montant"] < 0]
        pos = [l for l in lignes if l["montant"] > 0]
        d = min((l["date"] for l in lignes), default="")
        if len(neg) == 1 and len(pos) == 1:
            res.append(Mouvement(
                ref, d, "echange", recu=(pos[0]["sym"], pos[0]["montant"]),
                donne=(neg[0]["sym"], -neg[0]["montant"]),
                frais=[(l["sym"], l["frais"]) for l in lignes if l["frais"] > 0],
                detail=f"Échange Kraken {neg[0]['sym']} → {pos[0]['sym']}"))
        elif lignes:
            res.append(Mouvement(ref, d, "inconnu", detail="Échange Kraken incomplet : " + ", ".join(
                f"{l['montant']:g} {l['sym']}" for l in lignes)))

    for ref, lignes in transferts.items():
        symboles_pos = {l["sym"] for l in lignes if l["montant"] > 0}
        symboles_neg = {l["sym"] for l in lignes if l["montant"] < 0}
        for l in lignes:
            if l["sym"] in FIAT or l["montant"] == 0:
                res.append(Mouvement(l["id"], l["date"], "interne"))
            elif (l["typ"] == "transfer" and l["sous"]) or (symboles_pos & symboles_neg):
                # passage vers / depuis le staking ou les contrats à terme : interne
                res.append(Mouvement(l["id"], l["date"], "interne"))
            elif l["montant"] > 0:
                res.append(Mouvement(l["id"], l["date"], "depot",
                                     recu=(l["sym"], l["montant"] - l["frais"]),
                                     detail="Réception de crypto sur Kraken" + (
                                         " (airdrop ?)" if l["typ"] == "transfer" else "")))
            else:
                res.append(Mouvement(l["id"], l["date"], "retrait",
                                     donne=(l["sym"], -l["montant"] + l["frais"]),
                                     detail="Envoi de crypto depuis Kraken"))
    return res


def lire_csv_kraken(contenu: bytes) -> list[dict]:
    texte = contenu.decode("utf-8-sig", errors="replace")
    lecteur = csv.DictReader(io.StringIO(texte))
    entetes = {(h or "").strip().lower() for h in (lecteur.fieldnames or [])}
    manquantes = {"refid", "time", "type", "asset", "amount", "fee"} - entetes
    if manquantes:
        raise ErreurSynchro(
            "Ce fichier ne ressemble pas à un export « Ledgers » de Kraken (colonnes manquantes : "
            f"{', '.join(sorted(manquantes))}). Sur Kraken : Documents → Exporter → « Ledgers ».")
    return [{(k or "").strip().lower(): (v or "").strip() for k, v in ligne.items()}
            for ligne in lecteur]


# =====================================================================================
# OKX
# =====================================================================================

DOMAINES_OKX = {"https://eea.okx.com": "OKX Europe (compte ouvert depuis la France)",
                "https://www.okx.com": "OKX international"}


def signature_okx(horodatage: str, methode: str, chemin: str, corps: str, secret: str) -> str:
    message = f"{horodatage}{methode.upper()}{chemin}{corps}".encode()
    return base64.b64encode(hmac.new(secret.encode(), message, hashlib.sha256).digest()).decode()


class ClientOKX:
    def __init__(self, cle, secret, phrase, domaine="https://eea.okx.com", session=None, pause=0.3):
        self.cle, self.secret, self.phrase = cle.strip(), secret.strip(), phrase.strip()
        self.domaine = domaine.rstrip("/")
        self.http = session or requests
        self.pause = pause

    def _get(self, chemin: str, params: dict | None = None) -> list:
        if params:
            chemin = chemin + "?" + urllib.parse.urlencode(params)
        for essai in range(4):
            maintenant = datetime.now(timezone.utc)
            horodatage = maintenant.strftime("%Y-%m-%dT%H:%M:%S.") + \
                f"{maintenant.microsecond // 1000:03d}Z"
            entetes = {"OK-ACCESS-KEY": self.cle, "OK-ACCESS-PASSPHRASE": self.phrase,
                       "OK-ACCESS-TIMESTAMP": horodatage,
                       "OK-ACCESS-SIGN": signature_okx(horodatage, "GET", chemin, "", self.secret),
                       "Content-Type": "application/json"}
            try:
                rep = self.http.get(self.domaine + chemin, headers=entetes, timeout=30)
                reponse = rep.json()
            except (requests.RequestException, ValueError) as e:
                raise ErreurSynchro("Impossible de joindre OKX. Vérifiez votre connexion Internet "
                                    f"({e.__class__.__name__}).") from e
            code = str(reponse.get("code", ""))
            if code == "0":
                return reponse.get("data") or []
            if code == "50011":          # trop de demandes
                time.sleep(2 * (essai + 1) * (self.pause > 0))
                continue
            message = reponse.get("msg") or "erreur inconnue"
            if code in ("50111", "50113", "50119", "50101"):
                raise ErreurSynchro(
                    f"Clé API refusée par OKX ({message}). Vérifiez la clé, le secret et la phrase "
                    "secrète, et le choix « OKX Europe / international ».")
            if code in ("50120", "50121", "50030"):
                raise ErreurSynchro(f"La clé n'a pas les droits nécessaires ({message}) : "
                                    "créez-la avec la permission « Lecture » (Read).")
            raise ErreurSynchro(f"OKX : {message} (code {code}).")
        raise ErreurSynchro("OKX limite le nombre de demandes : réessayez dans une minute.")

    def _pages(self, chemin, params, cle_curseur, cle_donnee):
        res, curseur = [], None
        for _ in range(200):
            p = dict(params)
            if curseur:
                p[cle_curseur] = curseur
            page = self._get(chemin, p)
            res.extend(page)
            if len(page) < int(p.get("limit", 100)):
                return res
            curseur = page[-1].get(cle_donnee)
            time.sleep(self.pause)
        return res

    def soldes(self) -> dict[str, float]:
        res: dict[str, float] = {}
        for compte in self._get("/api/v5/account/balance"):
            for d in compte.get("details") or []:
                res[d["ccy"].upper()] = res.get(d["ccy"].upper(), 0.0) + _num(d.get("cashBal"))
        for d in self._get("/api/v5/asset/balances"):
            res[d["ccy"].upper()] = res.get(d["ccy"].upper(), 0.0) + _num(d.get("bal"))
        try:
            for d in self._get("/api/v5/finance/savings/balance"):
                res[d["ccy"].upper()] = res.get(d["ccy"].upper(), 0.0) + _num(d.get("amt"))
        except ErreurSynchro:
            pass        # Simple Earn indisponible pour ce compte
        return res

    def historique(self, progression=None) -> dict:
        etapes = [
            ("ordres", "/api/v5/trade/fills-history", {"instType": "SPOT", "limit": "100"},
             "after", "billId"),
            ("conversions", "/api/v5/asset/convert/history", {"limit": "100"}, "after", "ts"),
            ("earn", "/api/v5/finance/savings/lending-history", {"limit": "100"}, "after", "ts"),
            ("depots", "/api/v5/asset/deposit-history", {"limit": "100"}, "after", "ts"),
            ("retraits", "/api/v5/asset/withdrawal-history", {"limit": "100"}, "after", "ts"),
        ]
        res = {}
        for n, (nom, chemin, params, curseur, cle) in enumerate(etapes):
            try:
                res[nom] = self._pages(chemin, params, curseur, cle)
            except ErreurSynchro:
                if nom == "ordres":
                    raise
                res[nom] = []          # rubrique non disponible : on continue
            if progression:
                progression(n + 1, len(etapes))
        return res


def _date_ms(ts) -> str:
    return datetime.fromtimestamp(int(_num(ts)) / 1000, tz=timezone.utc).date().isoformat()


def mouvements_okx(historique: dict, nature_rendements="interet") -> list[Mouvement]:
    res = []
    for f in historique.get("ordres", []):
        base, cotation = (f.get("instId") or "-").upper().split("-")[:2]
        qte, px = _num(f.get("fillSz")), _num(f.get("fillPx"))
        frais = -_num(f.get("fee"))          # OKX : frais négatifs = payés ; positifs = remise
        liste_frais = [((f.get("feeCcy") or cotation).upper(), frais)] if frais > 0 else []
        if f.get("side") == "buy":
            recu, donne = (base, qte), (cotation, qte * px)
        else:
            recu, donne = (cotation, qte * px), (base, qte)
        res.append(Mouvement(f"ordre:{f.get('billId') or f.get('tradeId')}", _date_ms(f.get("ts")),
                             "echange", recu=recu, donne=donne, frais=liste_frais,
                             detail=f"Ordre OKX {f.get('instId')}"))
    for c in historique.get("conversions", []):
        if c.get("state") not in (None, "", "fullyFilled"):
            continue
        base, cotation = (c.get("baseCcy") or "").upper(), (c.get("quoteCcy") or "").upper()
        qb, qc = _num(c.get("fillBaseSz")), _num(c.get("fillQuoteSz"))
        recu, donne = ((base, qb), (cotation, qc)) if c.get("side") == "buy" else \
            ((cotation, qc), (base, qb))
        res.append(Mouvement(f"conversion:{c.get('tradeId') or c.get('ts')}", _date_ms(c.get("ts")),
                             "echange", recu=recu, donne=donne,
                             detail=f"Conversion OKX {donne[0]} → {recu[0]}"))
    for e in historique.get("earn", []):
        gain = _num(e.get("earnings"))
        if gain > 0:
            res.append(Mouvement(f"earn:{e.get('ccy')}:{e.get('ts')}", _date_ms(e.get("ts")),
                                 "revenu", recu=(e["ccy"].upper(), gain), nature=nature_rendements,
                                 detail="Rendement OKX Simple Earn"))
    for genre, cle_liste, ident in (("depot", "depots", "depId"), ("retrait", "retraits", "wdId")):
        for t in historique.get(cle_liste, []):
            if str(t.get("state")) != "2":     # 2 = terminé
                continue
            sym, qte = t["ccy"].upper(), _num(t.get("amt"))
            ref = f"{genre}:{t.get(ident) or t.get('txId') or t.get('ts')}"
            if sym in FIAT:
                res.append(Mouvement(ref, _date_ms(t.get("ts")), "interne"))
            elif genre == "depot":
                res.append(Mouvement(ref, _date_ms(t.get("ts")), "depot", recu=(sym, qte),
                                     detail="Réception de crypto sur OKX"))
            else:
                res.append(Mouvement(ref, _date_ms(t.get("ts")), "retrait",
                                     donne=(sym, qte + _num(t.get("fee"))),
                                     detail="Envoi de crypto depuis OKX"))
    return res


# =====================================================================================
# SwissBorg (fichier « Account statement »)
# =====================================================================================

TYPES_REVENU_SWISSBORG = ("payout", "earning", "yield", "reward", "cashback", "referral",
                          "bonus", "interest", "staking")


def lire_export_swissborg(contenu: bytes, nom_fichier: str = "") -> list[dict]:
    """Lit l'export SwissBorg (Excel ou CSV) et renvoie ses lignes, en-têtes en minuscules."""
    if nom_fichier.lower().endswith((".xlsx", ".xls")):
        import pandas as pd
        brut = pd.read_excel(io.BytesIO(contenu), header=None, dtype=str)
        rangees = [[v if isinstance(v, str) else "" for v in ligne] for ligne in brut.values.tolist()]
    else:
        texte = contenu.decode("utf-8-sig", errors="replace")
        sep = max(";,\t", key=lambda c: max((l.count(c) for l in texte.splitlines()), default=0))
        rangees = list(csv.reader(io.StringIO(texte), delimiter=sep))
    ligne_entete = None
    for i, ligne in enumerate(rangees):
        valeurs = {v.strip().lower() for v in ligne}
        if "type" in valeurs and "currency" in valeurs:
            ligne_entete = i
            break
    if ligne_entete is None:
        raise ErreurSynchro(
            "Je ne reconnais pas ce fichier : il devrait contenir les colonnes « Type » et "
            "« Currency ». Sur l'application SwissBorg : Profil → Documents → Relevé de compte "
            "(Account statement), au format Excel.")
    entetes = [v.strip().lower() for v in rangees[ligne_entete]]
    lignes = []
    for ligne in rangees[ligne_entete + 1:]:
        d = {entetes[k]: v.strip() for k, v in enumerate(ligne) if k < len(entetes) and entetes[k]}
        if d.get("type") and d.get("currency"):
            lignes.append(d)
    return lignes


def _colonne(ligne: dict, *noms) -> str:
    for nom in noms:
        if ligne.get(nom):
            return ligne[nom]
    return ""


def mouvements_swissborg(lignes: list[dict], nature_rendements="interet") -> list[Mouvement]:
    res, achats, ventes = [], {}, {}
    for n, l in enumerate(lignes):
        typ = l.get("type", "").strip().lower()
        sym = l.get("currency", "").strip().upper()
        horodatage = _colonne(l, "time in utc", "local time", "date", "time")
        try:
            jour = datetime.fromisoformat(horodatage.strip().replace("/", "-")[:19]).date().isoformat()
        except ValueError:
            import pandas as pd
            jour = pd.to_datetime(horodatage, dayfirst=True).date().isoformat()
        brut = abs(_num(_colonne(l, "gross amount", "amount")))
        frais = abs(_num(l.get("fee")))
        valeur = abs(_num(_colonne(l, "gross amount (eur)", "gross amount (€)", "net amount (eur)")))
        ref = f"{horodatage}|{typ}|{sym}|{brut:g}"
        info = {"sym": sym, "brut": brut, "frais": frais, "valeur": valeur, "date": jour,
                "ref": ref, "n": n}
        if typ == "buy":
            achats.setdefault(horodatage, []).append(info)
        elif typ == "sell":
            ventes.setdefault(horodatage, []).append(info)
        elif any(t in typ for t in TYPES_REVENU_SWISSBORG):
            res.append(Mouvement(ref, jour, "revenu", recu=(sym, brut - frais),
                                 valeur_eur=(valeur * (brut - frais) / brut) if brut and valeur else None,
                                 nature="staking" if "staking" in typ else nature_rendements,
                                 detail=f"Revenu SwissBorg « {l.get('type')} »"))
        elif typ in ("deposit", "withdrawal"):
            if sym in FIAT:
                res.append(Mouvement(ref, jour, "interne"))
            elif typ == "deposit":
                res.append(Mouvement(ref, jour, "depot", recu=(sym, brut - frais),
                                     detail="Réception de crypto sur SwissBorg"))
            else:
                res.append(Mouvement(ref, jour, "retrait", donne=(sym, brut + frais),
                                     detail="Envoi de crypto depuis SwissBorg"))
        else:
            res.append(Mouvement(ref, jour, "inconnu",
                                 detail=f"Ligne SwissBorg « {l.get('type')} » : {brut:g} {sym}"))

    # Un échange SwissBorg = une ligne « Sell » et une ligne « Buy » à la même seconde.
    for horodatage, liste_achats in achats.items():
        liste_ventes = ventes.pop(horodatage, [])
        if len(liste_achats) == 1 and len(liste_ventes) == 1:
            a, v = liste_achats[0], liste_ventes[0]
            res.append(Mouvement(
                a["ref"], a["date"], "echange", recu=(a["sym"], a["brut"]),
                donne=(v["sym"], v["brut"]),
                frais=[(x["sym"], x["frais"]) for x in (a, v) if x["frais"] > 0],
                valeur_eur=a["valeur"] or v["valeur"] or None,
                detail=f"Échange SwissBorg {v['sym']} → {a['sym']}"))
        else:
            for x in liste_achats + liste_ventes:
                res.append(Mouvement(x["ref"], x["date"], "inconnu",
                                     detail=f"Échange SwissBorg sans contrepartie : {x['brut']:g} {x['sym']}"))
    for liste in ventes.values():
        for x in liste:
            res.append(Mouvement(x["ref"], x["date"], "inconnu",
                                 detail=f"Vente SwissBorg sans contrepartie : {x['brut']:g} {x['sym']}"))
    return res


# =====================================================================================
# Valeur en euros (pour les échanges entre cryptos et les revenus)
# =====================================================================================

class Valorisateur:
    """Trouve le cours en euros d'une crypto à une date : cours déduits des échanges contre
    euros de l'historique, prix déjà téléchargés, puis CoinGecko (une demande par crypto)."""

    def __init__(self, conn, compte_id=None, session=None, reseau=True):
        self.conn, self.session, self.reseau = conn, session, reseau
        self.connus: dict[tuple, float] = {}
        self.ids = dict(prix.SYMBOLES_CONNUS)
        for a in db.lister_actifs(conn):
            if a["symbole"] and a["coingecko_id"]:
                self.ids[a["symbole"].upper()] = a["coingecko_id"]
        self.erreur: str | None = None

    def apprendre(self, sym, jour, cours):
        if cours and cours > 0:
            self.connus.setdefault((sym, jour), cours)

    def precharger(self, besoins: dict[str, set]):
        for sym, jours in besoins.items():
            cg = self.ids.get(sym)
            if not cg or not jours:
                continue
            manquants = [j for j in jours if (sym, j) not in self.connus
                         and db.lire_prix_historique(self.conn, cg, j) is None]
            if not manquants or not self.reseau:
                continue
            try:
                serie = prix.recuperer_historique_plage(
                    cg, date.fromisoformat(min(manquants)), date.fromisoformat(max(manquants)),
                    session=self.session)
            except prix.ErreurPrix as e:
                self.erreur = str(e)
                continue
            for jour, cours in serie.items():
                db.enregistrer_prix_historique(self.conn, cg, jour, cours)

    def __call__(self, sym: str, jour: str) -> float | None:
        if sym == "EUR":
            return 1.0
        if (sym, jour) in self.connus:
            return self.connus[(sym, jour)]
        cg = self.ids.get(sym)
        if not cg:
            return None
        j = date.fromisoformat(jour)
        for decalage in (0, -1, 1):
            cours = db.lire_prix_historique(self.conn, cg, (j + timedelta(days=decalage)).isoformat())
            if cours:
                return cours
        return None


# =====================================================================================
# Du mouvement aux opérations
# =====================================================================================

class _ACompleter(Exception):
    pass


def _frais_en_euros(m: Mouvement, cours: dict[str, float], valoriser) -> dict[str, float]:
    """Frais en euros, par symbole."""
    res = {}
    for sym, qte in m.frais:
        c = cours.get(sym) or valoriser(sym, m.date)
        res[sym] = res.get(sym, 0.0) + (qte * c if c else 0.0)
    return res


def _operations_pour(m: Mouvement, valoriser) -> list[OperationPrevue]:
    if m.genre == "revenu":
        sym, qte = m.recu
        if sym in FIAT:
            raise _ACompleter(f"Revenu versé en {sym} ({qte:g}) : à saisir à la main.")
        valeur, estimee = m.valeur_eur, False
        if not valeur:
            c = valoriser(sym, m.date)
            if not c:
                raise _ACompleter(f"{m.detail} : {qte:g} {sym}, cours en euros introuvable.")
            valeur, estimee = qte * c, True
        return [OperationPrevue(f"{m.ref}", m.date, sym, "revenu", qte, round(valeur, 2), 0.0,
                                m.nature, m.detail, estimee)]

    sym_d, q_d = m.donne
    sym_r, q_r = m.recu
    autres_fiat = (FIAT - {"EUR"}) & {sym_d, sym_r}
    if autres_fiat:
        raise _ACompleter(f"{m.detail} en {', '.join(autres_fiat)} : seules les opérations en "
                          "euros sont prises en charge, à saisir à la main.")
    frais_par_sym = {s: q for s, q in m.frais}
    if sym_d == "EUR":                                   # achat contre euros
        valeur = q_d
        cours = {"EUR": 1.0, sym_r: valeur / q_r if q_r else 0}
        fe = _frais_en_euros(m, cours, valoriser)
        frais_r = fe.get(sym_r, 0.0)
        return [OperationPrevue(m.ref, m.date, sym_r, "achat", q_r - frais_par_sym.get(sym_r, 0.0),
                                round(valeur - frais_r, 2), round(fe.get("EUR", 0.0) + frais_r, 2),
                                "euros", m.detail)]
    if sym_r == "EUR":                                   # vente contre euros
        valeur = q_r
        cours = {"EUR": 1.0, sym_d: valeur / q_d if q_d else 0}
        fe = _frais_en_euros(m, cours, valoriser)
        frais_d = fe.get(sym_d, 0.0)
        return [OperationPrevue(m.ref, m.date, sym_d, "vente", q_d + frais_par_sym.get(sym_d, 0.0),
                                round(valeur + frais_d, 2), round(fe.get("EUR", 0.0) + frais_d, 2),
                                "euros", m.detail)]
    # échange entre deux cryptos : non imposable, mais il faut sa valeur en euros
    valeur, estimee = m.valeur_eur, False
    if not valeur:
        c = valoriser(sym_r, m.date)
        valeur = q_r * c if c else None
        if valeur is None:
            c = valoriser(sym_d, m.date)
            valeur = q_d * c if c else None
        if valeur is None:
            raise _ACompleter(f"{m.detail} : {q_d:g} {sym_d} → {q_r:g} {sym_r}, "
                              "valeur en euros introuvable.")
        estimee = True
    cours = {sym_d: valeur / q_d if q_d else 0, sym_r: valeur / q_r if q_r else 0}
    fe = _frais_en_euros(m, cours, valoriser)
    note = m.detail + (" (valeur estimée au cours du jour)" if estimee else "")
    return [
        OperationPrevue(f"{m.ref}:vente", m.date, sym_d, "vente", q_d + frais_par_sym.get(sym_d, 0.0),
                        round(valeur + fe.get(sym_d, 0.0), 2), round(fe.get(sym_d, 0.0), 2),
                        "crypto", note, estimee),
        OperationPrevue(f"{m.ref}:achat", m.date, sym_r, "achat", q_r - frais_par_sym.get(sym_r, 0.0),
                        round(valeur - fe.get(sym_r, 0.0), 2),
                        round(fe.get(sym_r, 0.0) + sum(v for s, v in fe.items()
                                                       if s not in (sym_d, sym_r)), 2),
                        "crypto", note, estimee),
    ]


def planifier(conn, compte_id: int, mouvements: list[Mouvement], valoriser=None,
              depuis: str | None = None) -> Plan:
    """Prépare l'importation, sans rien enregistrer."""
    valoriser = valoriser or Valorisateur(conn, compte_id)
    deja = {r["ref"] for r in conn.execute(
        "SELECT ref FROM imports_externes WHERE compte_id = ?", (compte_id,))}
    plan = Plan(compte_id)
    mouvements = sorted(mouvements, key=lambda m: (m.date, m.ref))

    # 1. Les échanges contre euros donnent le cours du jour : on les retient.
    if isinstance(valoriser, Valorisateur):
        besoins: dict[str, set] = {}
        for m in mouvements:
            if m.genre == "echange" and m.donne and m.recu:
                (sd, qd), (sr, qr) = m.donne, m.recu
                if sd == "EUR" and qr:
                    valoriser.apprendre(sr, m.date, qd / qr)
                elif sr == "EUR" and qd:
                    valoriser.apprendre(sd, m.date, qr / qd)
                elif m.valeur_eur:
                    valoriser.apprendre(sr, m.date, m.valeur_eur / qr if qr else 0)
                    valoriser.apprendre(sd, m.date, m.valeur_eur / qd if qd else 0)
        # Un échange entre cryptos dont un côté a un cours connu donne le cours de l'autre.
        for _ in range(2):
            for m in mouvements:
                if m.genre == "echange" and m.donne and m.recu and not m.valeur_eur:
                    (sd, qd), (sr, qr) = m.donne, m.recu
                    if "EUR" in (sd, sr) or not qd or not qr:
                        continue
                    cd, cr = valoriser.connus.get((sd, m.date)), valoriser.connus.get((sr, m.date))
                    if cd and not cr:
                        valoriser.apprendre(sr, m.date, cd * qd / qr)
                    elif cr and not cd:
                        valoriser.apprendre(sd, m.date, cr * qr / qd)
        # 2. Les cours qui manquent encore sont demandés à CoinGecko, une fois par crypto.
        for m in mouvements:
            if (depuis and m.date < depuis) or m.ref in deja or f"{m.ref}:achat" in deja:
                continue
            if m.genre == "revenu" and not m.valeur_eur:
                besoins.setdefault(m.recu[0], set()).add(m.date)
            elif m.genre == "echange" and not m.valeur_eur and "EUR" not in (m.donne[0], m.recu[0]):
                besoins.setdefault(m.recu[0], set()).add(m.date)
                besoins.setdefault(m.donne[0], set()).add(m.date)
        valoriser.precharger(besoins)

    for m in mouvements:
        if depuis and m.date < depuis:
            plan.avant_debut += 1
            continue
        if m.genre == "interne":
            plan.ignores += 1
            continue
        if m.genre in ("depot", "retrait"):
            if m.ref not in deja:
                plan.transferts.append(m)
            continue
        if m.genre == "inconnu":
            if m.ref not in deja:
                plan.a_completer.append((m.date, m.detail))
            continue
        if m.ref in deja or f"{m.ref}:achat" in deja:
            plan.deja_importees += 1
            continue
        try:
            plan.operations.extend(_operations_pour(m, valoriser))
        except _ACompleter as e:
            plan.a_completer.append((m.date, str(e)))

    existants = _actifs_du_compte(conn, compte_id)
    plan.nouveaux_actifs = sorted({op.symbole for op in plan.operations} - set(existants))
    return plan


def _actifs_du_compte(conn, compte_id) -> dict[str, int]:
    res = {}
    for a in db.lister_actifs(conn):
        if a["compte_id"] != compte_id or a["mode"] != "quantite":
            continue
        if a["symbole"]:
            res.setdefault(a["symbole"].upper(), a["id"])
    for a in db.lister_actifs(conn):           # actif saisi sans symbole : par son nom
        if a["compte_id"] == compte_id and a["mode"] == "quantite" and not a["symbole"]:
            for sym, nom in NOMS.items():
                if a["nom"].strip().lower() in (nom.lower(), sym.lower()):
                    res.setdefault(sym, a["id"])
    return res


def _creer_actif(conn, compte_id, sym) -> int:
    categorie = ("Stablecoin" if sym in STABLECOINS else
                 "Or tokenisé" if sym in OR_TOKENISE else "Crypto")
    cg = prix.SYMBOLES_CONNUS.get(sym)
    return db.ajouter_actif(conn, compte_id, NOMS.get(sym, sym), categorie, "quantite", sym,
                            "coingecko" if cg else "manuel", cg)


def executer(conn, plan: Plan) -> int:
    """Enregistre les opérations du plan. Renvoie le nombre d'opérations ajoutées."""
    actifs = _actifs_du_compte(conn, plan.compte_id)
    maintenant = datetime.now().isoformat(timespec="seconds")
    n = 0
    for op in plan.operations:
        if op.symbole not in actifs:
            actifs[op.symbole] = _creer_actif(conn, plan.compte_id, op.symbole)
        oid = db.ajouter_operation(conn, actifs[op.symbole], op.date, op.type_op, op.montant_eur,
                                   op.quantite, op.frais_eur, op.note, op.nature)
        conn.execute("INSERT OR IGNORE INTO imports_externes VALUES (?, ?, ?, ?)",
                     (plan.compte_id, op.ref, oid, maintenant))
        n += 1
    for t in plan.transferts:               # signalés une fois, puis plus
        conn.execute("INSERT OR IGNORE INTO imports_externes VALUES (?, ?, NULL, ?)",
                     (plan.compte_id, t.ref, maintenant))
    conn.commit()
    db.ecrire_meta(conn, f"synchro:{plan.compte_id}", maintenant)
    return n


def comparer_soldes(conn, compte_id: int, soldes: dict[str, float]) -> list[dict]:
    """Compare les quantités détenues selon la plateforme et selon l'application."""
    chez_moi: dict[str, float] = {}
    for p in calculs.calculer_positions(conn):
        if p.mode != "quantite":
            continue
        actif = next((a for a in db.lister_actifs(conn) if a["id"] == p.actif_id), None)
        if actif and actif["compte_id"] == compte_id and p.symbole:
            chez_moi[p.symbole.upper()] = chez_moi.get(p.symbole.upper(), 0.0) + p.quantite
    res = []
    for sym in sorted(set(soldes) | set(chez_moi)):
        if sym in FIAT:
            continue
        a, b = soldes.get(sym, 0.0), chez_moi.get(sym, 0.0)
        if abs(a) < 1e-9 and abs(b) < 1e-9:
            continue
        ecart = a - b
        res.append({"symbole": sym, "plateforme": a, "application": b, "ecart": ecart,
                    "ok": abs(ecart) <= max(1e-8, 1e-4 * max(abs(a), abs(b)))})
    return res
