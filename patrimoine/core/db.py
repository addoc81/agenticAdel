"""Base de données locale (un simple fichier SQLite sur votre disque)."""

import sqlite3
from pathlib import Path

DOSSIER_DONNEES = Path(__file__).resolve().parent.parent / "donnees"
CHEMIN_DB = DOSSIER_DONNEES / "patrimoine.db"

PLATEFORMES = ["Kraken", "SwissBorg", "Linxea Vie", "OKX", "Ledger", "Banque", "Autre"]
TYPES_COMPTE = ["Crypto", "Assurance-vie", "Compte bancaire", "Portefeuille personnel", "Autre"]
CATEGORIES = ["Crypto", "Or tokenisé", "Stablecoin", "ETF", "Action",
              "Unité de compte", "Fonds euros", "Liquidités", "Autre"]
STATUTS_CHARIA = ["Non évalué", "Conforme", "À vérifier", "Non conforme"]

# mode "quantite" : valeur = quantité × prix (crypto, ETF…)
# mode "valeur"   : on saisit directement la valeur (supports d'assurance-vie)
MODES = {"quantite": "Quantité × prix", "valeur": "Valeur saisie (assurance-vie)"}
SOURCES_PRIX = {"coingecko": "Automatique (CoinGecko)", "manuel": "Saisi à la main"}

TYPES_OPERATION = {
    "quantite": ["achat", "vente"],
    "valeur": ["versement", "retrait"],
}

SCHEMA = """
CREATE TABLE IF NOT EXISTS comptes (
    id          INTEGER PRIMARY KEY,
    nom         TEXT NOT NULL UNIQUE,
    plateforme  TEXT NOT NULL,
    type        TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS actifs (
    id              INTEGER PRIMARY KEY,
    compte_id       INTEGER NOT NULL REFERENCES comptes(id) ON DELETE CASCADE,
    nom             TEXT NOT NULL,
    symbole         TEXT,
    categorie       TEXT NOT NULL,
    mode            TEXT NOT NULL CHECK (mode IN ('quantite', 'valeur')),
    source_prix     TEXT NOT NULL DEFAULT 'manuel' CHECK (source_prix IN ('coingecko', 'manuel')),
    coingecko_id    TEXT,
    prix_manuel_eur REAL,
    statut_charia   TEXT NOT NULL DEFAULT 'Non évalué',
    note            TEXT,
    UNIQUE (compte_id, nom)
);
CREATE TABLE IF NOT EXISTS operations (
    id          INTEGER PRIMARY KEY,
    actif_id    INTEGER NOT NULL REFERENCES actifs(id) ON DELETE CASCADE,
    date        TEXT NOT NULL,
    type        TEXT NOT NULL CHECK (type IN ('achat', 'vente', 'versement', 'retrait')),
    quantite    REAL NOT NULL DEFAULT 0,
    montant_eur REAL NOT NULL,
    frais_eur   REAL NOT NULL DEFAULT 0,
    note        TEXT
);
CREATE TABLE IF NOT EXISTS valorisations (
    id          INTEGER PRIMARY KEY,
    actif_id    INTEGER NOT NULL REFERENCES actifs(id) ON DELETE CASCADE,
    date        TEXT NOT NULL,
    valeur_eur  REAL NOT NULL,
    UNIQUE (actif_id, date)
);
CREATE TABLE IF NOT EXISTS prix (
    coingecko_id TEXT PRIMARY KEY,
    prix_eur     REAL NOT NULL,
    maj          TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS meta (
    cle    TEXT PRIMARY KEY,
    valeur TEXT
);
"""


def connecter(chemin: Path | str = CHEMIN_DB) -> sqlite3.Connection:
    """Ouvre (et crée si besoin) la base de données."""
    if str(chemin) != ":memory:":
        Path(chemin).parent.mkdir(parents=True, exist_ok=True)
    conn = sqlite3.connect(chemin, check_same_thread=False)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA foreign_keys = ON")
    conn.executescript(SCHEMA)
    return conn


def lire_meta(conn, cle, defaut=None):
    ligne = conn.execute("SELECT valeur FROM meta WHERE cle = ?", (cle,)).fetchone()
    return ligne["valeur"] if ligne else defaut


def ecrire_meta(conn, cle, valeur):
    conn.execute("INSERT OR REPLACE INTO meta (cle, valeur) VALUES (?, ?)", (cle, valeur))
    conn.commit()


# --- Comptes -----------------------------------------------------------------

def ajouter_compte(conn, nom, plateforme, type_compte) -> int:
    cur = conn.execute(
        "INSERT INTO comptes (nom, plateforme, type) VALUES (?, ?, ?)",
        (nom.strip(), plateforme, type_compte),
    )
    conn.commit()
    return cur.lastrowid


def lister_comptes(conn):
    return [dict(r) for r in conn.execute("SELECT * FROM comptes ORDER BY nom").fetchall()]


def supprimer_compte(conn, compte_id):
    conn.execute("DELETE FROM comptes WHERE id = ?", (compte_id,))
    conn.commit()


# --- Actifs ------------------------------------------------------------------

def ajouter_actif(conn, compte_id, nom, categorie, mode, symbole=None,
                  source_prix="manuel", coingecko_id=None, prix_manuel_eur=None,
                  statut_charia="Non évalué", note=None) -> int:
    if mode == "valeur":
        source_prix, coingecko_id, prix_manuel_eur = "manuel", None, None
    cur = conn.execute(
        """INSERT INTO actifs (compte_id, nom, symbole, categorie, mode, source_prix,
                               coingecko_id, prix_manuel_eur, statut_charia, note)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)""",
        (compte_id, nom.strip(), (symbole or "").strip().upper() or None, categorie, mode,
         source_prix, (coingecko_id or "").strip().lower() or None, prix_manuel_eur,
         statut_charia, note),
    )
    conn.commit()
    return cur.lastrowid


def modifier_actif(conn, actif_id, **champs):
    autorises = {"nom", "symbole", "categorie", "source_prix", "coingecko_id",
                 "prix_manuel_eur", "statut_charia", "note"}
    champs = {k: v for k, v in champs.items() if k in autorises}
    if not champs:
        return
    assignations = ", ".join(f"{k} = ?" for k in champs)
    conn.execute(f"UPDATE actifs SET {assignations} WHERE id = ?", (*champs.values(), actif_id))
    conn.commit()


def lister_actifs(conn):
    return [dict(r) for r in conn.execute(
        """SELECT a.*, c.nom AS compte, c.plateforme
           FROM actifs a JOIN comptes c ON c.id = a.compte_id
           ORDER BY c.nom, a.nom"""
    ).fetchall()]


def supprimer_actif(conn, actif_id):
    conn.execute("DELETE FROM actifs WHERE id = ?", (actif_id,))
    conn.commit()


# --- Opérations --------------------------------------------------------------

def ajouter_operation(conn, actif_id, date, type_op, montant_eur, quantite=0.0,
                      frais_eur=0.0, note=None) -> int:
    actif = conn.execute("SELECT mode FROM actifs WHERE id = ?", (actif_id,)).fetchone()
    if actif is None:
        raise ValueError("Actif introuvable.")
    if type_op not in TYPES_OPERATION[actif["mode"]]:
        raise ValueError(
            f"Le type « {type_op} » n'est pas possible pour cet actif "
            f"(possibles : {', '.join(TYPES_OPERATION[actif['mode']])})."
        )
    if montant_eur < 0 or quantite < 0 or frais_eur < 0:
        raise ValueError("Les montants et quantités doivent être positifs.")
    if actif["mode"] == "quantite" and quantite <= 0:
        raise ValueError("Indiquez une quantité supérieure à zéro.")
    cur = conn.execute(
        """INSERT INTO operations (actif_id, date, type, quantite, montant_eur, frais_eur, note)
           VALUES (?, ?, ?, ?, ?, ?, ?)""",
        (actif_id, str(date), type_op, quantite, montant_eur, frais_eur, note),
    )
    conn.commit()
    return cur.lastrowid


def lister_operations(conn):
    return [dict(r) for r in conn.execute(
        """SELECT o.*, a.nom AS actif, a.mode, c.nom AS compte, c.plateforme
           FROM operations o
           JOIN actifs a ON a.id = o.actif_id
           JOIN comptes c ON c.id = a.compte_id
           ORDER BY o.date DESC, o.id DESC"""
    ).fetchall()]


def supprimer_operation(conn, operation_id):
    conn.execute("DELETE FROM operations WHERE id = ?", (operation_id,))
    conn.commit()


# --- Valorisations (assurance-vie) ------------------------------------------

def ajouter_valorisation(conn, actif_id, date, valeur_eur):
    conn.execute(
        "INSERT OR REPLACE INTO valorisations (actif_id, date, valeur_eur) VALUES (?, ?, ?)",
        (actif_id, str(date), valeur_eur),
    )
    conn.commit()


def lister_valorisations(conn):
    return [dict(r) for r in conn.execute(
        """SELECT v.*, a.nom AS actif, c.nom AS compte
           FROM valorisations v
           JOIN actifs a ON a.id = v.actif_id
           JOIN comptes c ON c.id = a.compte_id
           ORDER BY v.date DESC, a.nom"""
    ).fetchall()]


def supprimer_valorisation(conn, valorisation_id):
    conn.execute("DELETE FROM valorisations WHERE id = ?", (valorisation_id,))
    conn.commit()


# --- Prix --------------------------------------------------------------------

def enregistrer_prix(conn, coingecko_id, prix_eur, maj):
    conn.execute(
        "INSERT OR REPLACE INTO prix (coingecko_id, prix_eur, maj) VALUES (?, ?, ?)",
        (coingecko_id, prix_eur, maj),
    )
    conn.commit()


def lire_prix(conn):
    return {r["coingecko_id"]: (r["prix_eur"], r["maj"])
            for r in conn.execute("SELECT * FROM prix").fetchall()}


# --- Tout effacer ------------------------------------------------------------

def tout_effacer(conn):
    for table in ("operations", "valorisations", "actifs", "comptes", "prix", "meta"):
        conn.execute(f"DELETE FROM {table}")
    conn.commit()
