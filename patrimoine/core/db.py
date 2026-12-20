"""Base de données locale (un simple fichier SQLite sur votre disque)."""

import json
import sqlite3
from datetime import date as _date
from pathlib import Path

DOSSIER_DONNEES = Path(__file__).resolve().parent.parent / "donnees"
CHEMIN_DB = DOSSIER_DONNEES / "patrimoine.db"

PLATEFORMES = ["Kraken", "SwissBorg", "OKX", "Ledger", "Linxea Vie", "Fortuneo", "BoursoBank",
               "Trade Republic", "Courtier", "Banque", "Autre"]
# Plateformes établies hors de France : compte à déclarer chaque année (3916 / 3916-bis).
# Valeur proposée par défaut, modifiable compte par compte.
PLATEFORMES_ETRANGERES = {"Kraken", "SwissBorg", "OKX", "Trade Republic"}

# Le « type » d'un compte est son ENVELOPPE FISCALE : il détermine comment il est imposé.
TYPES_COMPTE = ["Crypto", "Assurance-vie", "PEA", "CTO", "Compte bancaire", "Autre"]
ENVELOPPE_PAR_PLATEFORME = {
    "Kraken": "Crypto", "SwissBorg": "Crypto", "OKX": "Crypto", "Ledger": "Crypto",
    "Linxea Vie": "Assurance-vie", "Fortuneo": "PEA", "BoursoBank": "PEA",
    "Trade Republic": "CTO", "Courtier": "CTO", "Banque": "Compte bancaire",
}
PLAFOND_PEA_EUR = 150_000
CATEGORIES = ["Crypto", "Or tokenisé", "Stablecoin", "ETF", "Action",
              "Unité de compte", "Fonds euros", "Liquidités", "Autre"]
STATUTS_CHARIA = ["Non évalué", "Conforme", "À vérifier", "Non conforme"]

# Type de fiche de conformité proposé par défaut selon la catégorie de l'actif.
TYPES_ANALYSE = {
    "entreprise": "Action d'entreprise (filtres AAOIFI)",
    "fonds": "Fonds / ETF / unité de compte",
    "fonds_euros": "Fonds euros d'assurance-vie",
    "crypto": "Crypto-actif",
    "liquidites": "Liquidités",
    "libre": "Autre (statut saisi à la main)",
}
TYPE_ANALYSE_PAR_CATEGORIE = {
    "Crypto": "crypto", "Or tokenisé": "crypto", "Stablecoin": "crypto",
    "ETF": "fonds", "Unité de compte": "fonds", "Action": "entreprise",
    "Fonds euros": "fonds_euros", "Liquidités": "liquidites", "Autre": "libre",
}

# mode "quantite" : valeur = quantité × prix (crypto, ETF…)
# mode "valeur"   : on saisit directement la valeur (supports d'assurance-vie)
MODES = {"quantite": "Quantité × prix", "valeur": "Valeur saisie (assurance-vie)"}
SOURCES_PRIX = {
    "coingecko": "Automatique — crypto (CoinGecko)",
    "yahoo": "Automatique — ETF / action (Yahoo Finance)",
    "manuel": "Saisi à la main",
}

TYPES_OPERATION = {
    "quantite": ["achat", "vente", "revenu"],
    "valeur": ["versement", "retrait", "revenu"],  # revenu : dividende réinvesti
}

# Nature d'un revenu : sert au calcul de la purification.
NATURES_REVENU = {
    "dividende": "Dividende",
    "staking": "Récompense de staking",
    "interet": "Intérêt (Earn, prêt, rendement)",
    "autre": "Autre revenu",
}
# Assurance-vie : le revenu n'est pas versé, il est réinvesti dans le support.
NATURES_REVENU_AV = ("dividende", "autre")

# Pour un achat de crypto : seul l'argent réellement dépensé (en euros) entre dans le
# « prix total d'acquisition » fiscal. Un achat payé avec une autre crypto est un échange.
NATURES_ACHAT = {
    "euros": "Payé en euros",
    "crypto": "Payé avec une autre crypto ou un stablecoin (échange)",
}

# Pour une vente de crypto : seule une vente contre des euros (ou un bien) est imposable.
NATURES_VENTE = {
    "euros": "Contre des euros — imposable",
    "crypto": "Échange contre une autre crypto ou un stablecoin — non imposable",
}

SCHEMA = """
CREATE TABLE IF NOT EXISTS comptes (
    id          INTEGER PRIMARY KEY,
    nom         TEXT NOT NULL UNIQUE,
    plateforme  TEXT NOT NULL,
    type        TEXT NOT NULL,
    date_ouverture TEXT,
    etranger    INTEGER NOT NULL DEFAULT 0,
    versements_eur REAL
);
CREATE TABLE IF NOT EXISTS actifs (
    id              INTEGER PRIMARY KEY,
    compte_id       INTEGER NOT NULL REFERENCES comptes(id) ON DELETE CASCADE,
    nom             TEXT NOT NULL,
    symbole         TEXT,
    categorie       TEXT NOT NULL,
    mode            TEXT NOT NULL CHECK (mode IN ('quantite', 'valeur')),
    source_prix     TEXT NOT NULL DEFAULT 'manuel',
    coingecko_id    TEXT,
    ticker          TEXT,
    prix_manuel_eur REAL,
    statut_charia   TEXT NOT NULL DEFAULT 'Non évalué',
    note            TEXT,
    UNIQUE (compte_id, nom)
);
CREATE TABLE IF NOT EXISTS operations (
    id          INTEGER PRIMARY KEY,
    actif_id    INTEGER NOT NULL REFERENCES actifs(id) ON DELETE CASCADE,
    date        TEXT NOT NULL,
    type        TEXT NOT NULL CHECK (type IN ('achat', 'vente', 'versement', 'retrait', 'revenu')),
    quantite    REAL NOT NULL DEFAULT 0,
    montant_eur REAL NOT NULL,
    frais_eur   REAL NOT NULL DEFAULT 0,
    note        TEXT,
    nature      TEXT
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
CREATE TABLE IF NOT EXISTS conformite (
    actif_id      INTEGER PRIMARY KEY REFERENCES actifs(id) ON DELETE CASCADE,
    type_analyse  TEXT NOT NULL,
    reponses      TEXT NOT NULL DEFAULT '{}',
    statut_force  TEXT,
    justification TEXT,
    source        TEXT,
    date_maj      TEXT
);
CREATE TABLE IF NOT EXISTS prix_historiques (
    coingecko_id TEXT NOT NULL,
    date         TEXT NOT NULL,
    prix_eur     REAL NOT NULL,
    PRIMARY KEY (coingecko_id, date)
);
CREATE TABLE IF NOT EXISTS cessions_crypto (
    operation_id           INTEGER PRIMARY KEY REFERENCES operations(id) ON DELETE CASCADE,
    valeur_portefeuille_eur REAL NOT NULL
);
CREATE TABLE IF NOT EXISTS purifications (
    id          INTEGER PRIMARY KEY,
    date        TEXT NOT NULL,
    montant_eur REAL NOT NULL,
    note        TEXT
);

-- Activité professionnelle (EVC Academy) : paiements Stripe, recettes et dépenses.
-- montant_eur signé : + entrée d'argent, − sortie. frais_eur : frais Stripe du mouvement.
CREATE TABLE IF NOT EXISTS entreprise_mouvements (
    id            INTEGER PRIMARY KEY,
    source        TEXT NOT NULL,
    ref           TEXT,
    date          TEXT NOT NULL,
    type          TEXT NOT NULL,
    montant_eur   REAL NOT NULL,
    frais_eur     REAL NOT NULL DEFAULT 0,
    client        TEXT,
    pays          TEXT,
    description   TEXT,
    categorie     TEXT,
    mode_paiement TEXT,
    UNIQUE (source, ref)
);

-- Opérations importées depuis une plateforme (évite les doublons lors des synchronisations).
-- operation_id vide = transfert déjà signalé, à ne plus signaler.
CREATE TABLE IF NOT EXISTS imports_externes (
    compte_id    INTEGER NOT NULL REFERENCES comptes(id) ON DELETE CASCADE,
    ref          TEXT NOT NULL,
    operation_id INTEGER REFERENCES operations(id) ON DELETE CASCADE,
    date_import  TEXT NOT NULL,
    PRIMARY KEY (compte_id, ref)
);
"""


def connecter(chemin: Path | str = CHEMIN_DB) -> sqlite3.Connection:
    """Ouvre (et crée si besoin) la base de données."""
    if str(chemin) != ":memory:":
        Path(chemin).parent.mkdir(parents=True, exist_ok=True)
    conn = sqlite3.connect(chemin, check_same_thread=False)
    conn.row_factory = sqlite3.Row
    _migrer_operations(conn)
    _migrer_actifs(conn)
    _migrer_comptes(conn)
    conn.execute("PRAGMA foreign_keys = ON")
    conn.executescript(SCHEMA)
    _migrer_statuts_v1(conn)
    return conn


def _colonnes(conn, table):
    return {r["name"] for r in conn.execute(f"PRAGMA table_info({table})").fetchall()}


def _migrer_actifs(conn):
    """V1/V2 → V3 : ajoute la colonne « ticker » et accepte la source de prix « yahoo ».

    SQLite ne sait pas modifier une contrainte : on recrée la table (procédure officielle
    « créer la nouvelle table, copier, supprimer l'ancienne, renommer »)."""
    if not _colonnes(conn, "actifs") or "ticker" in _colonnes(conn, "actifs"):
        return
    conn.executescript("""
        PRAGMA foreign_keys = OFF;
        BEGIN;
        CREATE TABLE actifs_v3 (
            id              INTEGER PRIMARY KEY,
            compte_id       INTEGER NOT NULL REFERENCES comptes(id) ON DELETE CASCADE,
            nom             TEXT NOT NULL,
            symbole         TEXT,
            categorie       TEXT NOT NULL,
            mode            TEXT NOT NULL CHECK (mode IN ('quantite', 'valeur')),
            source_prix     TEXT NOT NULL DEFAULT 'manuel',
            coingecko_id    TEXT,
            ticker          TEXT,
            prix_manuel_eur REAL,
            statut_charia   TEXT NOT NULL DEFAULT 'Non évalué',
            note            TEXT,
            UNIQUE (compte_id, nom)
        );
        INSERT INTO actifs_v3 (id, compte_id, nom, symbole, categorie, mode, source_prix,
                               coingecko_id, prix_manuel_eur, statut_charia, note)
            SELECT id, compte_id, nom, symbole, categorie, mode, source_prix,
                   coingecko_id, prix_manuel_eur, statut_charia, note FROM actifs;
        DROP TABLE actifs;
        ALTER TABLE actifs_v3 RENAME TO actifs;
        COMMIT;
    """)


def _migrer_comptes(conn):
    """V1/V2 → V3 : enveloppe fiscale, date d'ouverture, compte à l'étranger."""
    cols = _colonnes(conn, "comptes")
    if not cols or "etranger" in cols:
        return
    conn.execute("ALTER TABLE comptes ADD COLUMN date_ouverture TEXT")
    conn.execute("ALTER TABLE comptes ADD COLUMN etranger INTEGER NOT NULL DEFAULT 0")
    conn.execute("ALTER TABLE comptes ADD COLUMN versements_eur REAL")
    conn.execute("UPDATE comptes SET type = 'Crypto' WHERE type = 'Portefeuille personnel'")
    for p in PLATEFORMES_ETRANGERES:
        conn.execute("UPDATE comptes SET etranger = 1 WHERE plateforme = ?", (p,))
    conn.commit()


def _migrer_operations(conn):
    """Base créée en V1 : la table des opérations n'accepte pas encore les « revenus »."""
    ligne = conn.execute(
        "SELECT sql FROM sqlite_master WHERE type = 'table' AND name = 'operations'"
    ).fetchone()
    if ligne is None or "'revenu'" in ligne["sql"]:
        return
    conn.executescript("""
        PRAGMA foreign_keys = OFF;
        BEGIN;
        ALTER TABLE operations RENAME TO operations_v1;
        CREATE TABLE operations (
            id          INTEGER PRIMARY KEY,
            actif_id    INTEGER NOT NULL REFERENCES actifs(id) ON DELETE CASCADE,
            date        TEXT NOT NULL,
            type        TEXT NOT NULL CHECK (type IN ('achat', 'vente', 'versement', 'retrait', 'revenu')),
            quantite    REAL NOT NULL DEFAULT 0,
            montant_eur REAL NOT NULL,
            frais_eur   REAL NOT NULL DEFAULT 0,
            note        TEXT,
            nature      TEXT
        );
        INSERT INTO operations (id, actif_id, date, type, quantite, montant_eur, frais_eur, note)
            SELECT id, actif_id, date, type, quantite, montant_eur, frais_eur, note FROM operations_v1;
        DROP TABLE operations_v1;
        COMMIT;
    """)


def _migrer_statuts_v1(conn):
    """En V1, le statut charia était saisi à la main : on le conserve comme « statut imposé »."""
    if lire_meta(conn, "migration_v2") == "1":
        return
    for a in conn.execute(
        """SELECT a.id, a.categorie, a.statut_charia FROM actifs a
           LEFT JOIN conformite c ON c.actif_id = a.id
           WHERE c.actif_id IS NULL AND a.statut_charia != 'Non évalué'"""
    ).fetchall():
        conn.execute(
            """INSERT INTO conformite (actif_id, type_analyse, statut_force, justification)
               VALUES (?, ?, ?, ?)""",
            (a["id"], TYPE_ANALYSE_PAR_CATEGORIE.get(a["categorie"], "libre"),
             a["statut_charia"], "Statut déclaré à la main dans la V1."),
        )
    ecrire_meta(conn, "migration_v2", "1")


def lire_meta(conn, cle, defaut=None):
    ligne = conn.execute("SELECT valeur FROM meta WHERE cle = ?", (cle,)).fetchone()
    return ligne["valeur"] if ligne else defaut


def ecrire_meta(conn, cle, valeur):
    conn.execute("INSERT OR REPLACE INTO meta (cle, valeur) VALUES (?, ?)", (cle, valeur))
    conn.commit()


# --- Comptes -----------------------------------------------------------------

def ajouter_compte(conn, nom, plateforme, type_compte, date_ouverture=None, etranger=None,
                   versements_eur=None) -> int:
    if type_compte not in TYPES_COMPTE:
        raise ValueError("Type de compte inconnu.")
    if etranger is None:
        etranger = plateforme in PLATEFORMES_ETRANGERES
    cur = conn.execute(
        """INSERT INTO comptes (nom, plateforme, type, date_ouverture, etranger, versements_eur)
           VALUES (?, ?, ?, ?, ?, ?)""",
        (nom.strip(), plateforme, type_compte, str(date_ouverture) if date_ouverture else None,
         int(bool(etranger)), versements_eur),
    )
    conn.commit()
    return cur.lastrowid


def modifier_compte(conn, compte_id, **champs):
    autorises = {"nom", "type", "date_ouverture", "etranger", "versements_eur"}
    champs = {k: v for k, v in champs.items() if k in autorises}
    if "type" in champs and champs["type"] not in TYPES_COMPTE:
        raise ValueError("Type de compte inconnu.")
    if "date_ouverture" in champs and champs["date_ouverture"]:
        champs["date_ouverture"] = str(champs["date_ouverture"])
    if "etranger" in champs:
        champs["etranger"] = int(bool(champs["etranger"]))
    if not champs:
        return
    assignations = ", ".join(f"{k} = ?" for k in champs)
    conn.execute(f"UPDATE comptes SET {assignations} WHERE id = ?", (*champs.values(), compte_id))
    conn.commit()


def lister_comptes(conn):
    return [dict(r) for r in conn.execute("SELECT * FROM comptes ORDER BY nom").fetchall()]


def supprimer_compte(conn, compte_id):
    conn.execute("DELETE FROM comptes WHERE id = ?", (compte_id,))
    conn.commit()


# --- Actifs ------------------------------------------------------------------

def ajouter_actif(conn, compte_id, nom, categorie, mode, symbole=None,
                  source_prix="manuel", coingecko_id=None, prix_manuel_eur=None,
                  statut_charia="Non évalué", note=None, ticker=None) -> int:
    if source_prix not in SOURCES_PRIX:
        raise ValueError("Source de prix inconnue.")
    if mode == "valeur":
        source_prix, coingecko_id, prix_manuel_eur, ticker = "manuel", None, None, None
    if source_prix == "yahoo" and not (ticker or "").strip():
        raise ValueError("Indiquez le code Yahoo Finance de l'ETF ou de l'action (ex. ISWD.L).")
    cur = conn.execute(
        """INSERT INTO actifs (compte_id, nom, symbole, categorie, mode, source_prix,
                               coingecko_id, ticker, prix_manuel_eur, statut_charia, note)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)""",
        (compte_id, nom.strip(), (symbole or "").strip().upper() or None, categorie, mode,
         source_prix, (coingecko_id or "").strip().lower() or None,
         (ticker or "").strip().upper() or None, prix_manuel_eur, statut_charia, note),
    )
    conn.commit()
    return cur.lastrowid


def modifier_actif(conn, actif_id, **champs):
    autorises = {"nom", "symbole", "categorie", "source_prix", "coingecko_id", "ticker",
                 "prix_manuel_eur", "statut_charia", "note"}
    champs = {k: v for k, v in champs.items() if k in autorises}
    if not champs:
        return
    assignations = ", ".join(f"{k} = ?" for k in champs)
    conn.execute(f"UPDATE actifs SET {assignations} WHERE id = ?", (*champs.values(), actif_id))
    conn.commit()


def lister_actifs(conn):
    return [dict(r) for r in conn.execute(
        """SELECT a.*, c.nom AS compte, c.plateforme, c.type AS enveloppe
           FROM actifs a JOIN comptes c ON c.id = a.compte_id
           ORDER BY c.nom, a.nom"""
    ).fetchall()]


def supprimer_actif(conn, actif_id):
    conn.execute("DELETE FROM actifs WHERE id = ?", (actif_id,))
    conn.commit()


# --- Opérations --------------------------------------------------------------

def ajouter_operation(conn, actif_id, date, type_op, montant_eur, quantite=0.0,
                      frais_eur=0.0, note=None, nature=None) -> int:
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
    if type_op in ("achat", "vente") and quantite <= 0:
        raise ValueError("Indiquez une quantité supérieure à zéro.")
    if type_op == "revenu":
        if nature not in NATURES_REVENU:
            raise ValueError("Précisez la nature du revenu (dividende, staking, intérêt…).")
        if montant_eur <= 0:
            raise ValueError("Indiquez la valeur du revenu reçu, en euros.")
    elif type_op == "vente":
        nature = nature or "euros"
        if nature not in NATURES_VENTE:
            raise ValueError("Précisez contre quoi la vente a été faite (euros ou crypto).")
    elif type_op == "achat":
        nature = nature or "euros"
        if nature not in NATURES_ACHAT:
            raise ValueError("Précisez avec quoi l'achat a été payé (euros ou crypto).")
    else:
        nature = None
    cur = conn.execute(
        """INSERT INTO operations (actif_id, date, type, quantite, montant_eur, frais_eur, note, nature)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?)""",
        (actif_id, str(date), type_op, quantite, montant_eur, frais_eur, note, nature),
    )
    conn.commit()
    return cur.lastrowid


def lister_operations(conn):
    return [dict(r) for r in conn.execute(
        """SELECT o.*, a.nom AS actif, a.mode, a.categorie, c.nom AS compte, c.plateforme,
                  c.type AS enveloppe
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
    for table in ("entreprise_mouvements", "imports_externes", "cessions_crypto", "prix_historiques", "conformite", "purifications",
                  "operations", "valorisations", "actifs", "comptes", "prix", "meta"):
        conn.execute(f"DELETE FROM {table}")
    conn.commit()
    ecrire_meta(conn, "migration_v2", "1")  # base vide : rien à migrer


# --- Fiches de conformité ----------------------------------------------------

def lire_fiche(conn, actif_id):
    ligne = conn.execute("SELECT * FROM conformite WHERE actif_id = ?", (actif_id,)).fetchone()
    if ligne is None:
        return None
    fiche = dict(ligne)
    fiche["reponses"] = json.loads(fiche["reponses"] or "{}")
    return fiche


def enregistrer_fiche(conn, actif_id, type_analyse, reponses, statut_force=None,
                      justification=None, source=None, date_maj=None):
    if type_analyse not in TYPES_ANALYSE:
        raise ValueError("Type d'analyse inconnu.")
    if statut_force is not None and statut_force not in STATUTS_CHARIA:
        raise ValueError("Statut inconnu.")
    if statut_force and not (justification or "").strip():
        raise ValueError("Expliquez pourquoi vous imposez ce statut (ex. avis d'un savant, "
                         "attestation du fonds…).")
    conn.execute(
        """INSERT OR REPLACE INTO conformite
           (actif_id, type_analyse, reponses, statut_force, justification, source, date_maj)
           VALUES (?, ?, ?, ?, ?, ?, ?)""",
        (actif_id, type_analyse, json.dumps(reponses, ensure_ascii=False), statut_force,
         (justification or "").strip() or None, (source or "").strip() or None,
         str(date_maj) if date_maj else None),
    )
    conn.commit()


def supprimer_fiche(conn, actif_id):
    conn.execute("DELETE FROM conformite WHERE actif_id = ?", (actif_id,))
    conn.commit()


# --- Purifications versées ---------------------------------------------------

def ajouter_purification(conn, date, montant_eur, note=None) -> int:
    if montant_eur <= 0:
        raise ValueError("Le montant doit être supérieur à zéro.")
    cur = conn.execute("INSERT INTO purifications (date, montant_eur, note) VALUES (?, ?, ?)",
                       (str(date), montant_eur, note))
    conn.commit()
    return cur.lastrowid


def lister_purifications(conn):
    return [dict(r) for r in conn.execute(
        "SELECT * FROM purifications ORDER BY date DESC, id DESC").fetchall()]


def supprimer_purification(conn, purification_id):
    conn.execute("DELETE FROM purifications WHERE id = ?", (purification_id,))
    conn.commit()


# --- Prix historiques et cessions de crypto (fiscalité) ----------------------

def enregistrer_prix_historique(conn, coingecko_id, jour, prix_eur):
    conn.execute("INSERT OR REPLACE INTO prix_historiques VALUES (?, ?, ?)",
                 (coingecko_id, str(jour), prix_eur))
    conn.commit()


def lire_prix_historique(conn, coingecko_id, jour):
    ligne = conn.execute(
        "SELECT prix_eur FROM prix_historiques WHERE coingecko_id = ? AND date = ?",
        (coingecko_id, str(jour))).fetchone()
    return ligne["prix_eur"] if ligne else None


def enregistrer_valeur_portefeuille(conn, operation_id, valeur_eur):
    if valeur_eur is None:
        conn.execute("DELETE FROM cessions_crypto WHERE operation_id = ?", (operation_id,))
    else:
        if valeur_eur <= 0:
            raise ValueError("La valeur du portefeuille doit être supérieure à zéro.")
        conn.execute("INSERT OR REPLACE INTO cessions_crypto VALUES (?, ?)",
                     (operation_id, valeur_eur))
    conn.commit()


def lire_valeurs_portefeuille(conn) -> dict[int, float]:
    return {r["operation_id"]: r["valeur_portefeuille_eur"]
            for r in conn.execute("SELECT * FROM cessions_crypto").fetchall()}


def annees_depuis(date_ouverture, jour=None) -> float | None:
    """Ancienneté d'une enveloppe, en années."""
    if not date_ouverture:
        return None
    jour = jour or _date.today()
    debut = _date.fromisoformat(str(date_ouverture))
    return (jour - debut).days / 365.25


def date_anniversaire(date_ouverture, ans: int):
    if not date_ouverture:
        return None
    d = _date.fromisoformat(str(date_ouverture))
    try:
        return d.replace(year=d.year + ans)
    except ValueError:  # 29 février
        return d.replace(year=d.year + ans, day=28)
