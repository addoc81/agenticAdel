"""Suivi de l'activité EVC Academy : paiements Stripe, livre des recettes, URSSAF, impôts.

Pensé pour une micro-entreprise (le statut le plus simple pour démarrer une activité
à côté d'un salaire). Tous les taux et seuils sont modifiables : ils changent souvent.

Ceci est une aide au suivi, pas une comptabilité certifiée ni un conseil fiscal.
"""

import calendar
import csv
import io
import json
from datetime import date, datetime, timezone

import requests

from . import db

try:
    from zoneinfo import ZoneInfo
    FUSEAU = ZoneInfo("Europe/Paris")
except Exception:              # Windows sans la base des fuseaux : on reste en UTC
    FUSEAU = timezone.utc

TYPES = {
    "vente": "Vente",
    "remboursement": "Remboursement",
    "litige": "Litige (contestation)",
    "frais": "Frais Stripe",
    "virement": "Virement vers la banque",
    "depense": "Dépense",
    "autre": "Autre",
}
TYPES_RECETTE = ("vente", "remboursement", "litige")        # comptent dans le chiffre d'affaires
CATEGORIES_DEPENSES = ["Hébergement et nom de domaine", "Logiciels et outils IA", "Publicité",
                       "Matériel", "Formation et documentation", "Frais bancaires",
                       "Comptabilité et juridique", "Autre"]
MODES_PAIEMENT = ["Carte (Stripe)", "Virement", "PayPal", "Espèces", "Autre"]
PAYS_UE = {"AT", "BE", "BG", "CY", "CZ", "DE", "DK", "EE", "ES", "FI", "FR", "GR", "HR", "HU",
           "IE", "IT", "LT", "LU", "LV", "MT", "NL", "PL", "PT", "RO", "SE", "SI", "SK"}
DOM = {"GP", "MQ", "GF", "RE", "YT"}       # Stripe peut coder les DOM à part

PARAMS_DEFAUT = {
    "nom": "EVC Academy",
    "statut": "micro",
    "regime": "BNC",                    # BNC (prestations libérales) ou BIC (services)
    "date_debut": None,                 # date de début d'activité
    "periodicite": "trimestrielle",     # déclaration URSSAF
    "taux_cotisations": 26.1,           # micro-BNC SSI 2026
    "taux_cfp": 0.2,                    # contribution à la formation professionnelle
    "versement_liberatoire": False,
    "taux_vl": 2.2,
    "acre": False,
    "reduction_acre": 25.0,             # % de réduction des cotisations
    "abattement": 34.0,                 # abattement fiscal micro-BNC (50 % en BIC services)
    "seuil_ca": 83_600.0,               # plafond de la micro-entreprise (services)
    "seuil_tva": 37_500.0,              # franchise en base de TVA (services)
}
TAUX_PAR_REGIME = {
    "BNC": {"taux_cotisations": 26.1, "taux_cfp": 0.2, "taux_vl": 2.2, "abattement": 34.0},
    "BIC": {"taux_cotisations": 21.2, "taux_cfp": 0.1, "taux_vl": 1.7, "abattement": 50.0},
}
AVERTISSEMENT = (
    "Taux et seuils par défaut : micro-entreprise, activité libérale (BNC, Sécurité sociale des "
    "indépendants), valeurs connues pour 2026. Ils changent souvent : vérifiez-les sur "
    "autoentrepreneur.urssaf.fr et impots.gouv.fr, et ajustez-les ici.")


class ErreurStripe(Exception):
    pass


# =====================================================================================
# Paramètres
# =====================================================================================

def lire_params(conn) -> dict:
    texte = db.lire_meta(conn, "params_entreprise")
    return {**PARAMS_DEFAUT, **(json.loads(texte) if texte else {})}


def enregistrer_params(conn, params: dict):
    for cle in ("taux_cotisations", "taux_cfp", "taux_vl", "reduction_acre", "abattement"):
        if not 0 <= float(params[cle]) <= 100:
            raise ValueError("Les taux doivent être compris entre 0 et 100 %.")
    if params["periodicite"] not in ("mensuelle", "trimestrielle"):
        raise ValueError("Périodicité inconnue.")
    if params["regime"] not in TAUX_PAR_REGIME:
        raise ValueError("Régime inconnu.")
    db.ecrire_meta(conn, "params_entreprise", json.dumps({**PARAMS_DEFAUT, **params}))


# =====================================================================================
# Mouvements
# =====================================================================================

def ajouter_mouvement(conn, jour, type_mvt, montant_eur, frais_eur=0.0, client=None, pays=None,
                      description=None, categorie=None, mode_paiement=None, source="manuel",
                      ref=None) -> int | None:
    """Ajoute un mouvement. Montant signé : + entrée d'argent, − sortie.
    Renvoie None si ce mouvement (source, ref) existe déjà."""
    if type_mvt not in TYPES:
        raise ValueError("Type de mouvement inconnu.")
    montant_eur = float(montant_eur)
    if source == "manuel":
        if montant_eur <= 0:
            raise ValueError("Indiquez un montant supérieur à zéro.")
        if type_mvt in ("remboursement", "depense", "frais", "litige"):
            montant_eur = -montant_eur                    # une sortie d'argent
    cur = conn.execute(
        """INSERT OR IGNORE INTO entreprise_mouvements
           (source, ref, date, type, montant_eur, frais_eur, client, pays, description,
            categorie, mode_paiement) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)""",
        (source, ref, str(jour), type_mvt, round(montant_eur, 2), round(float(frais_eur or 0), 2),
         client or None, (pays or "").upper() or None, description or None, categorie or None,
         mode_paiement or None))
    conn.commit()
    return cur.lastrowid if cur.rowcount else None


def lister_mouvements(conn, annee: int | None = None) -> list[dict]:
    sql = "SELECT * FROM entreprise_mouvements"
    params = ()
    if annee:
        sql += " WHERE substr(date, 1, 4) = ?"
        params = (str(annee),)
    return [dict(r) for r in conn.execute(sql + " ORDER BY date, id", params)]


def supprimer_mouvement(conn, mouvement_id):
    conn.execute("DELETE FROM entreprise_mouvements WHERE id = ?", (mouvement_id,))
    conn.commit()


def effacer_source(conn, source) -> int:
    n = conn.execute("DELETE FROM entreprise_mouvements WHERE source = ?", (source,)).rowcount
    conn.commit()
    return n


def annees(conn) -> list[int]:
    res = {int(r["a"]) for r in conn.execute(
        "SELECT DISTINCT substr(date, 1, 4) AS a FROM entreprise_mouvements")}
    return sorted(res | {date.today().year}, reverse=True)


# =====================================================================================
# Stripe
# =====================================================================================

URL_STRIPE = "https://api.stripe.com/v1"
DEVISES_SANS_DECIMALE = {"bif", "clp", "djf", "gnf", "jpy", "kmf", "krw", "mga", "pyg", "rwf",
                         "ugx", "vnd", "vuv", "xaf", "xof", "xpf"}


def mode_test(cle: str) -> bool:
    return cle.strip().startswith(("rk_test_", "sk_test_"))


class ClientStripe:
    def __init__(self, cle: str, session=None):
        self.cle = cle.strip()
        if not self.cle.startswith(("rk_", "sk_")):
            raise ErreurStripe("Cette clé ne ressemble pas à une clé Stripe (elle commence par "
                               "« rk_live_ » pour une clé restreinte).")
        self.http = session or requests

    def _get(self, chemin: str, params) -> dict:
        try:
            rep = self.http.get(URL_STRIPE + chemin, params=params, timeout=30,
                                headers={"Authorization": f"Bearer {self.cle}",
                                         "Stripe-Version": "2024-06-20"})
            reponse = rep.json()
        except (requests.RequestException, ValueError) as e:
            raise ErreurStripe("Impossible de joindre Stripe. Vérifiez votre connexion Internet "
                               f"({e.__class__.__name__}).") from e
        if rep.status_code == 401:
            raise ErreurStripe("Clé refusée par Stripe : vérifiez-la (copiez-la en entier).")
        if rep.status_code == 403:
            raise ErreurStripe("La clé n'a pas les droits nécessaires : donnez-lui l'accès en "
                               "lecture (Read) à « Balance », « Charges », « Disputes » et "
                               "« Payouts ». Détail : "
                               + (reponse.get("error") or {}).get("message", ""))
        if rep.status_code == 429:
            raise ErreurStripe("Stripe limite le nombre de demandes : réessayez dans une minute.")
        if rep.status_code != 200:
            raise ErreurStripe("Stripe : " + (reponse.get("error") or {}).get(
                "message", f"erreur {rep.status_code}"))
        return reponse

    def transactions(self, depuis: date | None = None, progression=None) -> list[dict]:
        """Tous les mouvements du solde Stripe (paiements, remboursements, frais, virements)."""
        res, curseur = [], None
        while True:
            params = [("limit", "100"), ("expand[]", "data.source")]
            if depuis:
                debut = datetime(depuis.year, depuis.month, depuis.day, tzinfo=FUSEAU)
                params.append(("created[gte]", str(int(debut.timestamp()))))
            if curseur:
                params.append(("starting_after", curseur))
            page = self._get("/balance_transactions", params)
            donnees = page.get("data") or []
            res.extend(donnees)
            if progression:
                progression(len(res))
            if not page.get("has_more") or not donnees:
                return res
            curseur = donnees[-1]["id"]


def _montant(valeur, devise) -> float:
    return float(valeur or 0) / (1 if (devise or "").lower() in DEVISES_SANS_DECIMALE else 100)


def _jour_local(horodatage) -> str:
    return datetime.fromtimestamp(int(horodatage), tz=timezone.utc).astimezone(FUSEAU).date().isoformat()


def _type_stripe(t: dict) -> str:
    typ, cat = t.get("type", ""), t.get("reporting_category", "")
    if cat in ("dispute", "dispute_reversal") or typ in ("dispute", "dispute_reversal"):
        return "litige"
    if typ in ("charge", "payment"):
        return "vente"
    if typ in ("refund", "payment_refund", "payment_failure_refund"):
        return "remboursement"
    if typ in ("payout", "payout_cancel", "payout_failure"):
        return "virement"
    if typ in ("stripe_fee", "tax_fee", "application_fee") or cat == "fee":
        return "frais"
    return "autre"


def convertir_stripe(transactions: list[dict]) -> list[dict]:
    """Transactions Stripe (API) -> mouvements de l'application (montants en euros)."""
    res = []
    for t in transactions:
        devise = t.get("currency", "eur")
        if devise.lower() != "eur":
            raise ErreurStripe(f"Votre solde Stripe est en {devise.upper()} : seuls les comptes "
                               "Stripe en euros sont pris en charge.")
        source = t.get("source") if isinstance(t.get("source"), dict) else {}
        details = source.get("billing_details") or {}
        carte = (source.get("payment_method_details") or {}).get("card") or {}
        pays = (details.get("address") or {}).get("country") or carte.get("country")
        typ = _type_stripe(t)
        montant = _montant(t.get("amount"), devise)
        frais = _montant(t.get("fee"), devise)
        if typ == "frais":                     # frais facturés à part : le montant est le frais
            montant, frais = 0.0, -montant
        res.append({
            "ref": t["id"], "date": _jour_local(t["created"]), "type": typ,
            "montant_eur": montant, "frais_eur": frais,
            "client": details.get("name") or details.get("email") or source.get("receipt_email"),
            "pays": pays, "description": t.get("description") or source.get("description"),
            "mode_paiement": "Carte (Stripe)" if typ == "vente" else None,
        })
    return res


def lire_csv_stripe(contenu: bytes) -> list[dict]:
    """Export « Transactions du solde » du tableau de bord Stripe (montants en euros)."""
    texte = contenu.decode("utf-8-sig", errors="replace")
    premiere = texte.splitlines()[0] if texte.strip() else ""
    sep = max(",;\t", key=premiere.count)
    lecteur = csv.DictReader(io.StringIO(texte), delimiter=sep)
    colonnes = {(h or "").strip().lower(): h for h in (lecteur.fieldnames or [])}

    def col(*noms):
        for nom in noms:
            for c, origine in colonnes.items():
                if c == nom or c.startswith(nom + " ("):
                    return origine
        return None
    c_id, c_type, c_montant = col("id"), col("type", "reporting category"), col("amount", "gross")
    c_frais, c_date = col("fee"), col("created", "created date", "available on")
    c_devise, c_desc = col("currency"), col("description")
    c_client = col("customer email", "customer name", "customer_email")
    c_pays = col("card address country", "card issue country", "customer address country")
    if not all((c_id, c_type, c_montant, c_date)):
        raise ErreurStripe(
            "Je ne reconnais pas ce fichier. Sur Stripe : Solde (Balance) → « Exporter » les "
            "transactions du solde au format CSV, avec les colonnes par défaut.")

    def nombre(v):
        v = (v or "0").strip().replace("\u202f", "").replace(" ", "")
        return float(v.replace(",", ".")) if v.count(",") == 1 and "." not in v \
            else float(v.replace(",", "") or 0)
    res = []
    for ligne in lecteur:
        if not (ligne.get(c_id) or "").strip():
            continue
        if c_devise and (ligne.get(c_devise) or "eur").strip().lower() != "eur":
            raise ErreurStripe("Ce fichier contient des montants dans une autre devise que l'euro.")
        typ = _type_stripe({"type": (ligne.get(c_type) or "").strip().lower(),
                            "reporting_category": (ligne.get(c_type) or "").strip().lower()})
        montant, frais = nombre(ligne.get(c_montant)), nombre(ligne.get(c_frais)) if c_frais else 0.0
        if typ == "frais":
            montant, frais = 0.0, -montant
        res.append({
            "ref": ligne[c_id].strip(), "date": ligne[c_date].strip()[:10], "type": typ,
            "montant_eur": montant, "frais_eur": frais,
            "client": (ligne.get(c_client) or "").strip() or None if c_client else None,
            "pays": (ligne.get(c_pays) or "").strip() or None if c_pays else None,
            "description": (ligne.get(c_desc) or "").strip() or None if c_desc else None,
            "mode_paiement": "Carte (Stripe)" if typ == "vente" else None,
        })
    return res


def importer(conn, mouvements: list[dict], source="stripe") -> tuple[int, int]:
    """Enregistre les mouvements ; renvoie (nouveaux, déjà présents)."""
    nouveaux = deja = 0
    for m in mouvements:
        if ajouter_mouvement(conn, m["date"], m["type"], m["montant_eur"], m["frais_eur"],
                             m.get("client"), m.get("pays"), m.get("description"), None,
                             m.get("mode_paiement"), source, m["ref"]) is None:
            deja += 1
        else:
            nouveaux += 1
    db.ecrire_meta(conn, f"synchro:{source}", datetime.now().isoformat(timespec="seconds"))
    return nouveaux, deja


# =====================================================================================
# Chiffres
# =====================================================================================

def zone(pays: str | None) -> str:
    if not pays:
        return "Inconnu"
    pays = pays.upper()
    if pays == "FR" or pays in DOM:
        return "France"
    return "Union européenne (hors France)" if pays in PAYS_UE else "Hors Union européenne"


def synthese(conn, annee: int) -> dict:
    mvts = lister_mouvements(conn, annee)
    recettes = [m for m in mvts if m["type"] in TYPES_RECETTE]
    par_mois = {m: 0.0 for m in range(1, 13)}
    par_zone: dict[str, float] = {}
    for m in recettes:
        par_mois[int(m["date"][5:7])] += m["montant_eur"]
        z = zone(m["pays"])
        par_zone[z] = par_zone.get(z, 0.0) + m["montant_eur"]
    frais = sum(m["frais_eur"] for m in mvts)
    ca = sum(m["montant_eur"] for m in recettes)
    depenses = -sum(m["montant_eur"] for m in mvts if m["type"] == "depense")
    return {
        "chiffre_affaires_eur": ca,
        "ventes": sum(1 for m in mvts if m["type"] == "vente"),
        "remboursements_eur": -sum(m["montant_eur"] for m in mvts if m["type"] == "remboursement"),
        "litiges_eur": -sum(m["montant_eur"] for m in mvts if m["type"] == "litige"),
        "frais_stripe_eur": frais,
        "net_encaisse_eur": ca - frais,
        "depenses_eur": depenses,
        "vire_banque_eur": -sum(m["montant_eur"] for m in mvts if m["type"] == "virement"),
        "par_mois": par_mois,
        "par_zone": par_zone,
    }


def chiffre_affaires(conn, debut: date, fin: date) -> float:
    ligne = conn.execute(
        f"""SELECT COALESCE(SUM(montant_eur), 0) AS ca FROM entreprise_mouvements
            WHERE type IN ({','.join('?' * len(TYPES_RECETTE))}) AND date BETWEEN ? AND ?""",
        (*TYPES_RECETTE, debut.isoformat(), fin.isoformat())).fetchone()
    return ligne["ca"]


def _fin_de_mois(a, m) -> date:
    return date(a, m, calendar.monthrange(a, m)[1])


def fin_acre(params) -> date | None:
    """L'ACRE court jusqu'à la fin du 3e trimestre civil qui suit le début d'activité."""
    if not params.get("acre") or not params.get("date_debut"):
        return None
    d = date.fromisoformat(params["date_debut"])
    t = (d.month - 1) // 3 + 3          # 3 trimestres après celui du début
    annee, trimestre = d.year + t // 4, t % 4
    return _fin_de_mois(annee, trimestre * 3 + 3)


def periodes_urssaf(conn, annee: int, params: dict | None = None,
                    aujourd_hui: date | None = None) -> list[dict]:
    params = params or lire_params(conn)
    aujourd_hui = aujourd_hui or date.today()
    if params["periodicite"] == "mensuelle":
        bornes = [(f"{['Janvier', 'Février', 'Mars', 'Avril', 'Mai', 'Juin', 'Juillet', 'Août', 'Septembre', 'Octobre', 'Novembre', 'Décembre'][m - 1]} {annee}",
                   date(annee, m, 1), _fin_de_mois(annee, m)) for m in range(1, 13)]
    else:
        bornes = [(f"{q}{'er' if q == 1 else 'e'} trimestre {annee}", date(annee, 3 * q - 2, 1),
                   _fin_de_mois(annee, 3 * q)) for q in range(1, 5)]
    debut_activite = date.fromisoformat(params["date_debut"]) if params.get("date_debut") else None
    acre = fin_acre(params)
    res = []
    for libelle, debut, fin in bornes:
        if debut_activite and fin < debut_activite:
            continue
        m = fin.month % 12 + 1
        echeance = _fin_de_mois(fin.year + (fin.month == 12), m)   # fin du mois suivant
        ca = chiffre_affaires(conn, debut, fin)
        taux = params["taux_cotisations"]
        if acre and fin <= acre:
            taux *= 1 - params["reduction_acre"] / 100
        cotisations = max(ca, 0) * taux / 100
        cfp = max(ca, 0) * params["taux_cfp"] / 100
        vl = max(ca, 0) * params["taux_vl"] / 100 if params["versement_liberatoire"] else 0.0
        statut = ("à venir" if aujourd_hui <= fin else
                  "à déclarer" if aujourd_hui <= echeance else "date passée")
        res.append({"periode": libelle, "debut": debut, "fin": fin, "echeance": echeance,
                    "chiffre_affaires_eur": ca, "taux_cotisations": taux,
                    "cotisations_eur": cotisations, "cfp_eur": cfp, "versement_liberatoire_eur": vl,
                    "total_eur": cotisations + cfp + vl, "statut": statut,
                    "acre": bool(acre and fin <= acre)})
    return res


def impot(conn, annee: int, tmi: float, params: dict | None = None) -> dict:
    """Impôt sur le revenu dû au titre de l'activité (estimation à la tranche marginale)."""
    params = params or lire_params(conn)
    ca = max(chiffre_affaires(conn, date(annee, 1, 1), date(annee, 12, 31)), 0.0)
    abattement = min(ca, max(ca * params["abattement"] / 100, 305.0))
    imposable = ca - abattement
    bareme = imposable * tmi / 100
    vl = ca * params["taux_vl"] / 100
    case = ("5TE" if params["versement_liberatoire"] else "5HQ") if params["regime"] == "BNC" else \
        ("5TB" if params["versement_liberatoire"] else "5KP")
    return {"chiffre_affaires_eur": ca, "abattement_eur": abattement, "imposable_eur": imposable,
            "impot_bareme_eur": bareme, "versement_liberatoire_eur": vl,
            "meilleur": "versement_liberatoire" if vl < bareme else "bareme",
            "case": case}


def seuils(conn, annee: int, params: dict | None = None) -> dict:
    params = params or lire_params(conn)
    ca = chiffre_affaires(conn, date(annee, 1, 1), date(annee, 12, 31))
    ue = sum(m["montant_eur"] for m in lister_mouvements(conn, annee)
             if m["type"] in TYPES_RECETTE and zone(m["pays"]) == "Union européenne (hors France)")
    return {"chiffre_affaires_eur": ca, "seuil_ca": params["seuil_ca"],
            "seuil_tva": params["seuil_tva"], "ventes_ue_eur": ue,
            "alerte_tva": ca > params["seuil_tva"] * 0.8,
            "alerte_ca": ca > params["seuil_ca"] * 0.8,
            "alerte_ue": ue > 10_000 * 0.8}


def livre_des_recettes(conn, annee: int) -> list[dict]:
    """Registre obligatoire des micro-entrepreneurs : recettes encaissées, dans l'ordre."""
    return [{"Date": pd_date(m["date"]), "Client": m["client"] or "",
             "Nature": TYPES[m["type"]] + (f" — {m['description']}" if m["description"] else ""),
             "Montant (€)": m["montant_eur"], "Mode de règlement": m["mode_paiement"] or (
                 "Carte (Stripe)" if m["source"].startswith("stripe") else ""),
             "Référence": m["ref"] or f"M{m['id']}"}
            for m in lister_mouvements(conn, annee) if m["type"] in TYPES_RECETTE]


def pd_date(iso: str) -> str:
    return f"{iso[8:10]}/{iso[5:7]}/{iso[:4]}"


def export_csv(lignes: list[dict]) -> bytes:
    """CSV lisible par Excel en français (séparateur « ; », virgule décimale)."""
    if not lignes:
        return "".encode("utf-8-sig")
    tampon = io.StringIO()
    ecrivain = csv.DictWriter(tampon, fieldnames=list(lignes[0]), delimiter=";")
    ecrivain.writeheader()
    for l in lignes:
        ecrivain.writerow({k: (f"{v:.2f}".replace(".", ",") if isinstance(v, float) else v)
                           for k, v in l.items()})
    return tampon.getvalue().encode("utf-8-sig")
