"""Récupération des prix en euros.

- Cryptos : CoinGecko (gratuit, sans compte).
- ETF et actions : Yahoo Finance (gratuit, sans compte, service non officiel : s'il ne
  répond plus, saisissez le prix à la main).
"""

import os
from datetime import date, datetime

import requests

from . import db

URL_COINGECKO = "https://api.coingecko.com/api/v3/simple/price"
URL_COINGECKO_HISTORIQUE = "https://api.coingecko.com/api/v3/coins/{id}/history"
URL_YAHOO = "https://query1.finance.yahoo.com/v8/finance/chart/{ticker}"
ENTETES_YAHOO = {"User-Agent": "Mozilla/5.0", "accept": "application/json"}

# Correspondance symbole -> identifiant CoinGecko, pour pré-remplir le formulaire.
# Si votre crypto n'est pas dans la liste : cherchez-la sur coingecko.com,
# l'identifiant est le dernier mot de l'adresse de sa page (ex. .../coins/swissborg).
SYMBOLES_CONNUS = {
    "BTC": "bitcoin",
    "ETH": "ethereum",
    "SOL": "solana",
    "BORG": "swissborg",
    "PAXG": "pax-gold",
    "XAUT": "tether-gold",
    "USDC": "usd-coin",
    "USDT": "tether",
    "EURC": "euro-coin",
    "XRP": "ripple",
    "ADA": "cardano",
    "DOT": "polkadot",
    "LINK": "chainlink",
    "AVAX": "avalanche-2",
    "ATOM": "cosmos",
    "NEAR": "near",
    "SUI": "sui",
    "ARB": "arbitrum",
    "POL": "polygon-ecosystem-token",
    "OKB": "okb",
    "DOGE": "dogecoin",
    "LTC": "litecoin",
    "KAS": "kaspa",
    "INJ": "injective-protocol",
}


class ErreurPrix(Exception):
    pass


def recuperer_prix(ids: list[str], session=None, timeout=15) -> dict[str, float]:
    """Demande à CoinGecko le prix en euros de chaque identifiant."""
    ids = sorted({i for i in ids if i})
    if not ids:
        return {}
    entetes = {"accept": "application/json"}
    cle = os.environ.get("COINGECKO_API_KEY")  # facultatif : clé « Demo » gratuite
    if cle:
        entetes["x-cg-demo-api-key"] = cle
    http = session or requests
    try:
        rep = http.get(URL_COINGECKO, params={"ids": ",".join(ids), "vs_currencies": "eur"},
                       headers=entetes, timeout=timeout)
    except requests.RequestException as e:
        raise ErreurPrix(f"Impossible de joindre CoinGecko ({e.__class__.__name__}). "
                         "Vérifiez votre connexion Internet.") from e
    if rep.status_code == 429:
        raise ErreurPrix("CoinGecko limite le nombre de demandes : réessayez dans une minute.")
    if rep.status_code != 200:
        raise ErreurPrix(f"CoinGecko a répondu avec une erreur ({rep.status_code}).")
    donnees = rep.json()
    return {i: float(v["eur"]) for i, v in donnees.items() if isinstance(v, dict) and "eur" in v}


def _entetes_coingecko():
    entetes = {"accept": "application/json"}
    cle = os.environ.get("COINGECKO_API_KEY")
    if cle:
        entetes["x-cg-demo-api-key"] = cle
    return entetes


def recuperer_prix_historique(coingecko_id: str, jour: date, session=None, timeout=15) -> float | None:
    """Prix en euros d'une crypto à une date passée (utile pour le calcul des impôts).

    Attention : l'accès gratuit de CoinGecko est limité à l'historique récent (environ
    un an). Pour une date plus ancienne, saisissez la valeur à la main."""
    http = session or requests
    try:
        rep = http.get(URL_COINGECKO_HISTORIQUE.format(id=coingecko_id),
                       params={"date": jour.strftime("%d-%m-%Y"), "localization": "false"},
                       headers=_entetes_coingecko(), timeout=timeout)
    except requests.RequestException as e:
        raise ErreurPrix(f"Impossible de joindre CoinGecko ({e.__class__.__name__}).") from e
    if rep.status_code == 429:
        raise ErreurPrix("CoinGecko limite le nombre de demandes : réessayez dans une minute.")
    if rep.status_code != 200:
        return None
    return (rep.json().get("market_data") or {}).get("current_price", {}).get("eur")


URL_COINGECKO_PLAGE = "https://api.coingecko.com/api/v3/coins/{id}/market_chart/range"


def recuperer_historique_plage(coingecko_id: str, debut: date, fin: date, session=None,
                               timeout=20) -> dict[str, float]:
    """Prix quotidiens en euros entre deux dates, en une seule demande : {"AAAA-MM-JJ": prix}.

    L'accès gratuit de CoinGecko couvre environ la dernière année ; au-delà, la réponse
    est vide (les montants seront alors à compléter à la main)."""
    from datetime import datetime, timedelta, timezone
    http = session or requests
    t0 = datetime(debut.year, debut.month, debut.day, tzinfo=timezone.utc) - timedelta(days=1)
    t1 = datetime(fin.year, fin.month, fin.day, tzinfo=timezone.utc) + timedelta(days=2)
    try:
        rep = http.get(URL_COINGECKO_PLAGE.format(id=coingecko_id),
                       params={"vs_currency": "eur", "from": int(t0.timestamp()),
                               "to": int(t1.timestamp())},
                       headers=_entetes_coingecko(), timeout=timeout)
    except requests.RequestException as e:
        raise ErreurPrix(f"Impossible de joindre CoinGecko ({e.__class__.__name__}).") from e
    if rep.status_code == 429:
        raise ErreurPrix("CoinGecko limite le nombre de demandes : réessayez dans une minute.")
    if rep.status_code != 200:
        return {}
    res = {}
    for ts, valeur in rep.json().get("prices") or []:
        jour = datetime.fromtimestamp(ts / 1000, tz=timezone.utc).date().isoformat()
        res.setdefault(jour, float(valeur))       # premier prix du jour (vers minuit UTC)
    return res


def _yahoo_dernier_cours(ticker, http, timeout):
    rep = http.get(URL_YAHOO.format(ticker=ticker), params={"range": "5d", "interval": "1d"},
                   headers=ENTETES_YAHOO, timeout=timeout)
    if rep.status_code != 200:
        return None, None
    resultat = ((rep.json().get("chart") or {}).get("result") or [None])[0]
    if not resultat:
        return None, None
    meta = resultat.get("meta", {})
    return meta.get("regularMarketPrice"), meta.get("currency")


def recuperer_prix_yahoo(tickers: list[str], session=None, timeout=15) -> dict[str, float]:
    """Dernier cours en euros de chaque code Yahoo (ex. ISWD.L, MC.PA), devise convertie."""
    http = session or requests
    resultats, taux = {}, {"EUR": 1.0}
    try:
        for t in sorted({t for t in tickers if t}):
            cours, devise = _yahoo_dernier_cours(t, http, timeout)
            if cours is None or not devise:
                continue
            if devise in ("GBp", "GBX"):        # cotation en pence
                cours, devise = cours / 100, "GBP"
            devise = devise.upper()
            if devise not in taux:
                change, _ = _yahoo_dernier_cours(f"{devise}EUR=X", http, timeout)
                if change is None:
                    continue
                taux[devise] = change
            resultats[t] = cours * taux[devise]
    except requests.RequestException as e:
        raise ErreurPrix(f"Impossible de joindre Yahoo Finance ({e.__class__.__name__}).") from e
    return resultats


def actualiser_prix(conn, session=None) -> tuple[int, list[str]]:
    """Met à jour les prix enregistrés. Renvoie (nombre mis à jour, codes introuvables)."""
    ids = [r["coingecko_id"] for r in conn.execute(
        "SELECT DISTINCT coingecko_id FROM actifs "
        "WHERE source_prix = 'coingecko' AND coingecko_id IS NOT NULL"
    ).fetchall()]
    tickers = [r["ticker"] for r in conn.execute(
        "SELECT DISTINCT ticker FROM actifs WHERE source_prix = 'yahoo' AND ticker IS NOT NULL"
    ).fetchall()]
    maintenant = datetime.now().strftime("%Y-%m-%d %H:%M")
    prix = recuperer_prix(ids, session=session) if ids else {}
    for i, p in prix.items():
        db.enregistrer_prix(conn, i, p, maintenant)
    prix_yahoo = recuperer_prix_yahoo(tickers, session=session) if tickers else {}
    for t, p in prix_yahoo.items():
        db.enregistrer_prix(conn, f"yahoo:{t}", p, maintenant)
    if ids:
        db.ecrire_meta(conn, "demo_prix", "0")
    introuvables = sorted(set(ids) - set(prix)) + sorted(set(tickers) - set(prix_yahoo))
    return len(prix) + len(prix_yahoo), introuvables
