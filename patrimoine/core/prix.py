"""Récupération des prix en euros depuis CoinGecko (gratuit, sans compte)."""

import os
from datetime import datetime

import requests

from . import db

URL_COINGECKO = "https://api.coingecko.com/api/v3/simple/price"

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


def actualiser_prix(conn, session=None) -> tuple[int, list[str]]:
    """Met à jour les prix enregistrés. Renvoie (nombre mis à jour, identifiants introuvables)."""
    ids = [r["coingecko_id"] for r in conn.execute(
        "SELECT DISTINCT coingecko_id FROM actifs "
        "WHERE source_prix = 'coingecko' AND coingecko_id IS NOT NULL"
    ).fetchall()]
    if not ids:
        return 0, []
    prix = recuperer_prix(ids, session=session)
    maintenant = datetime.now().strftime("%Y-%m-%d %H:%M")
    for i, p in prix.items():
        db.enregistrer_prix(conn, i, p, maintenant)
    db.ecrire_meta(conn, "demo_prix", "0")
    introuvables = sorted(set(ids) - set(prix))
    return len(prix), introuvables
