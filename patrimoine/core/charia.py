"""Moteur de règles de finance islamique.

Principe : l'application APPLIQUE les règles que vous choisissez (seuils, activités exclues,
traitement du staking…) aux informations que vous renseignez. Elle ne rend aucun avis
religieux : en cas de doute, le statut est « À vérifier », et vous pouvez toujours imposer
un statut en expliquant pourquoi (avis d'un savant, attestation du fonds…).
"""

import json
from dataclasses import dataclass, field
from datetime import date

from . import db

# --- Règles paramétrables ----------------------------------------------------

ACTIVITES = [
    "Banque et assurance conventionnelles (intérêts)",
    "Alcool",
    "Porc et produits dérivés",
    "Tabac",
    "Jeux d'argent et casinos",
    "Armement",
    "Divertissement pour adultes",
    "Musique et divertissement (selon les écoles)",
]
AUCUNE_ACTIVITE = "Aucune activité interdite"

TRAITEMENTS_STAKING = {
    "a_verifier": "À déterminer au cas par cas (le revenu reste « à vérifier »)",
    "conforme": "Rémunération d'un travail de validation : rien à purifier",
    "purifier": "Assimilé à un intérêt : à purifier en totalité",
}

REGLES_DEFAUT = {
    "referentiel": "AAOIFI — norme charia n°21",
    "seuil_dette": 30.0,
    "seuil_liquidites": 30.0,
    "seuil_revenus": 5.0,
    "activites_exclues": ACTIVITES[:7],
    "staking": "a_verifier",
}


def lire_regles(conn) -> dict:
    regles = dict(REGLES_DEFAUT)
    brut = db.lire_meta(conn, "regles_charia")
    if brut:
        regles.update(json.loads(brut))
    return regles


def enregistrer_regles(conn, regles: dict):
    for cle in ("seuil_dette", "seuil_liquidites", "seuil_revenus"):
        if not 0 <= float(regles[cle]) <= 100:
            raise ValueError("Les seuils doivent être compris entre 0 et 100 %.")
    if regles["staking"] not in TRAITEMENTS_STAKING:
        raise ValueError("Traitement du staking inconnu.")
    db.ecrire_meta(conn, "regles_charia", json.dumps(regles, ensure_ascii=False))
    recalculer_tout(conn)


# --- Questions de chaque fiche -------------------------------------------------
# Chaque question : (clé, libellé, type, aide). Types : "choix" (oui/non/inconnu),
# "pourcentage", "activite".

OUI, NON, INCONNU, SANS_OBJET = "oui", "non", "inconnu", "sans objet"
REPONSES = [INCONNU, OUI, NON]

QUESTIONS = {
    "entreprise": [
        ("activite", "Activité principale de l'entreprise", "activite",
         "Si l'entreprise exerce une activité de la liste des activités exclues, elle est non conforme."),
        ("ratio_dette", "Dette portant intérêt / capitalisation boursière (%)", "pourcentage",
         "Chiffre donné par Zoya, Musaffa, ou calculé depuis le bilan de l'entreprise."),
        ("ratio_liquidites", "Liquidités et placements à intérêt / capitalisation boursière (%)",
         "pourcentage", ""),
        ("ratio_revenus", "Revenus non conformes / chiffre d'affaires (%)", "pourcentage",
         "Sert aussi à calculer la part des dividendes à purifier."),
    ],
    "fonds": [
        ("certifie", "Le fonds est-il certifié islamique (comité charia, indice « Islamic ») ?",
         "choix", "Ex. iShares MSCI World Islamic, HSBC Islamic Global Equity…"),
        ("composition", "Sinon : avez-vous vérifié que ses lignes respectent les filtres ?",
         "choix", "Inutile si le fonds est certifié."),
        ("ratio_revenus", "Revenus non conformes du fonds (%), si connu", "pourcentage",
         "Facultatif : sert au calcul de la purification des dividendes."),
        ("purifie_par_le_fonds", "Le fonds purifie-t-il lui-même ses revenus (dons faits par "
         "le fonds) ?", "choix",
         "Voir la rubrique « purification » du rapport annuel ou du prospectus. Si oui, il n'y a "
         "rien à purifier sur ses dividendes."),
    ],
    "fonds_euros": [],
    "crypto": [
        ("activite_interdite", "Le projet sert-il une activité interdite (jeux d'argent, prêt "
         "à intérêt, contenu illicite…) ?", "choix", ""),
        ("rendement_interet", "Détenez-vous cet actif dans un produit qui verse un intérêt "
         "(Earn, prêt, lending) ?", "choix",
         "Le staking (validation du réseau) se règle dans « Mes règles », pas ici."),
        ("utilite", "Le projet a-t-il une utilité réelle (réseau, service, adossement à un actif "
         "réel) ?", "choix", "Un jeton purement spéculatif est jugé différemment selon les écoles."),
        ("reserves_interet", "Stablecoin : ses réserves sont-elles placées dans des titres à "
         "intérêt (bons du Trésor…) ?", "choix", ""),
    ],
    "liquidites": [
        ("remunere", "Ce compte vous verse-t-il des intérêts (livret, compte rémunéré) ?",
         "choix", ""),
    ],
    "libre": [],
}


def questions_pour(type_analyse: str, categorie: str):
    qs = QUESTIONS[type_analyse]
    if type_analyse == "crypto" and categorie != "Stablecoin":
        qs = [q for q in qs if q[0] != "reserves_interet"]
    return qs


# --- Évaluation -------------------------------------------------------------------

OK, KO, DOUTE = "ok", "ko", "doute"
SYMBOLES = {OK: "✅", KO: "❌", DOUTE: "❔"}


@dataclass
class Critere:
    libelle: str
    resultat: str      # ok / ko / doute
    detail: str = ""


@dataclass
class Verdict:
    statut: str
    origine: str                     # « calculé », « imposé » ou « aucune fiche »
    criteres: list[Critere] = field(default_factory=list)
    statut_calcule: str | None = None
    justification: str | None = None

    @property
    def resume(self) -> str:
        if self.origine == "imposé":
            return f"Statut imposé : {self.justification}"
        if self.origine == "aucune fiche":
            return "Pas encore de fiche de conformité."
        problemes = [c for c in self.criteres if c.resultat != OK]
        if not self.criteres:
            return "Aucun critère renseigné."
        if not problemes:
            return "Tous les critères sont respectés."
        return " · ".join(f"{SYMBOLES[c.resultat]} {c.libelle}" for c in problemes)


def _choix(reponses, cle, libelle, si_oui, si_non, detail_oui="", detail_non="",
           detail_inconnu="Information non renseignée."):
    r = reponses.get(cle) or INCONNU
    if r == OUI:
        return Critere(libelle, si_oui, detail_oui)
    if r in (NON, SANS_OBJET):
        return Critere(libelle, si_non, detail_non)
    return Critere(libelle, DOUTE, detail_inconnu)


def _ratio(reponses, cle, libelle, seuil):
    v = reponses.get(cle)
    if v is None or v == "":
        return Critere(libelle, DOUTE, f"Non renseigné (seuil : {seuil:g} %).")
    v = float(v)
    if v <= seuil:
        return Critere(libelle, OK, f"{v:g} % ≤ {seuil:g} %")
    return Critere(libelle, KO, f"{v:g} % > {seuil:g} % (seuil dépassé)")


def evaluer_criteres(type_analyse: str, reponses: dict, categorie: str, regles: dict):
    R = reponses
    if type_analyse == "entreprise":
        act = R.get("activite")
        if not act:
            c_act = Critere("Activité", DOUTE, "Activité non renseignée.")
        elif act == AUCUNE_ACTIVITE:
            c_act = Critere("Activité", OK, "Aucune activité interdite.")
        elif act in regles["activites_exclues"]:
            c_act = Critere("Activité", KO, f"Activité exclue : {act}.")
        else:
            c_act = Critere("Activité", OK, f"{act} : autorisée selon vos règles.")
        return [
            c_act,
            _ratio(R, "ratio_dette", "Dette à intérêt", regles["seuil_dette"]),
            _ratio(R, "ratio_liquidites", "Liquidités à intérêt", regles["seuil_liquidites"]),
            _ratio(R, "ratio_revenus", "Revenus non conformes", regles["seuil_revenus"]),
        ]
    if type_analyse == "fonds":
        if R.get("certifie") == OUI:
            return [Critere("Fonds certifié islamique", OK,
                            "Le fonds applique lui-même des filtres charia.")]
        return [_choix(R, "composition", "Composition du fonds", OK, KO,
                       "Lignes vérifiées : conformes.",
                       "Le fonds contient des lignes non conformes.",
                       "Fonds non certifié et composition non vérifiée.")]
    if type_analyse == "fonds_euros":
        return [Critere("Nature du support", KO,
                        "Un fonds euros est adossé principalement à des obligations, "
                        "donc rémunéré par des intérêts.")]
    if type_analyse == "crypto":
        criteres = [
            _choix(R, "activite_interdite", "Activité du projet", KO, OK,
                   "Le projet sert une activité interdite.", "Pas d'activité interdite."),
            _choix(R, "rendement_interet", "Produit à intérêt", KO, OK,
                   "Détenu dans un produit à intérêt : sortez-le du produit Earn/prêt, "
                   "ou purifiez les intérêts.", "Pas de produit à intérêt."),
            _choix(R, "utilite", "Utilité réelle", OK, DOUTE,
                   "Le projet a une utilité réelle.",
                   "Jeton purement spéculatif : avis divergents, à vérifier."),
        ]
        if categorie == "Stablecoin":
            criteres.append(_choix(
                R, "reserves_interet", "Réserves du stablecoin", DOUTE, OK,
                "Réserves placées en titres à intérêt : avis divergents, à vérifier.",
                "Réserves sans intérêt."))
        return criteres
    if type_analyse == "liquidites":
        return [_choix(R, "remunere", "Rémunération", KO, OK,
                       "Compte rémunéré par des intérêts.", "Compte non rémunéré.")]
    return []


def statut_depuis_criteres(criteres: list[Critere]) -> str:
    if not criteres:
        return "Non évalué"
    if any(c.resultat == KO for c in criteres):
        return "Non conforme"
    if any(c.resultat == DOUTE for c in criteres):
        return "À vérifier"
    return "Conforme"


def evaluer_actif(conn, actif: dict, regles: dict | None = None) -> Verdict:
    regles = regles or lire_regles(conn)
    fiche = db.lire_fiche(conn, actif["id"])
    if fiche is None:
        return Verdict("Non évalué", "aucune fiche")
    criteres = evaluer_criteres(fiche["type_analyse"], fiche["reponses"], actif["categorie"], regles)
    calcule = statut_depuis_criteres(criteres)
    if fiche["statut_force"]:
        return Verdict(fiche["statut_force"], "imposé", criteres, calcule, fiche["justification"])
    return Verdict(calcule, "calculé", criteres, calcule)


def recalculer_tout(conn):
    """Met à jour le statut affiché de chaque actif (après un changement de fiche ou de règles)."""
    regles = lire_regles(conn)
    for a in db.lister_actifs(conn):
        statut = evaluer_actif(conn, a, regles).statut
        if statut != a["statut_charia"]:
            conn.execute("UPDATE actifs SET statut_charia = ? WHERE id = ?", (statut, a["id"]))
    conn.commit()


def enregistrer_fiche(conn, actif_id, type_analyse, reponses, statut_force=None,
                      justification=None, source=None, date_maj=None):
    db.enregistrer_fiche(conn, actif_id, type_analyse, reponses, statut_force, justification,
                         source, date_maj or date.today().isoformat())
    recalculer_tout(conn)


# --- Purification ---------------------------------------------------------------

@dataclass
class LignePurification:
    operation_id: int
    date: str
    actif: str
    nature: str
    montant_eur: float
    taux_pct: float | None      # None = à déterminer
    explication: str

    @property
    def a_purifier_eur(self) -> float | None:
        return None if self.taux_pct is None else self.montant_eur * self.taux_pct / 100


def _taux_purification(nature, fiche, statut, regles):
    if nature == "interet":
        return 100.0, "Intérêt : à purifier en totalité."
    if statut == "Non conforme":
        return 100.0, "Revenu d'un actif non conforme : à purifier en totalité."
    if nature == "staking":
        if regles["staking"] == "conforme":
            return 0.0, "Staking considéré comme conforme (vos règles)."
        if regles["staking"] == "purifier":
            return 100.0, "Staking assimilé à un intérêt (vos règles)."
        return None, "Staking : traitement à choisir dans « Mes règles »."
    if nature == "dividende":
        reponses = (fiche or {}).get("reponses", {})
        if reponses.get("purifie_par_le_fonds") == OUI:
            return 0.0, "Le fonds purifie lui-même ses revenus : rien à purifier."
        ratio = reponses.get("ratio_revenus")
        if ratio not in (None, ""):
            return float(ratio), f"Part de revenus non conformes de l'émetteur : {float(ratio):g} %."
        if reponses.get("certifie") == OUI:
            if reponses.get("purifie_par_le_fonds") == NON:
                seuil = float(regles["seuil_revenus"])
                return seuil, (f"Fonds certifié qui ne purifie pas : estimation prudente au "
                               f"plafond de {seuil:g} % de revenus non conformes (vos règles). "
                               "Indiquez le vrai % dans la fiche s'il est publié.")
            return None, ("Fonds certifié : indiquez dans sa fiche s'il purifie lui-même ses "
                          "revenus (rapport annuel).")
        return None, "Renseignez le % de revenus non conformes dans la fiche de l'actif."
    return None, "Revenu « autre » : à évaluer vous-même."


def lignes_purification(conn, annee: int | None = None) -> list[LignePurification]:
    regles = lire_regles(conn)
    sql = """SELECT o.*, a.nom AS actif, a.statut_charia FROM operations o
             JOIN actifs a ON a.id = o.actif_id WHERE o.type = 'revenu'"""
    params = ()
    if annee:
        sql += " AND substr(o.date, 1, 4) = ?"
        params = (str(annee),)
    lignes = []
    for o in conn.execute(sql + " ORDER BY o.date, o.id", params).fetchall():
        fiche = db.lire_fiche(conn, o["actif_id"])
        taux, explication = _taux_purification(o["nature"], fiche, o["statut_charia"], regles)
        lignes.append(LignePurification(o["id"], o["date"], o["actif"], o["nature"] or "autre",
                                        o["montant_eur"], taux, explication))
    return lignes


def bilan_purification(conn, annee: int | None = None) -> dict:
    lignes = lignes_purification(conn, annee)
    du = sum(l.a_purifier_eur for l in lignes if l.a_purifier_eur is not None)
    sql, params = "SELECT COALESCE(SUM(montant_eur), 0) AS s FROM purifications", ()
    if annee:
        sql += " WHERE substr(date, 1, 4) = ?"
        params = (str(annee),)
    verse = conn.execute(sql, params).fetchone()["s"]
    return {
        "lignes": lignes,
        "revenus_eur": sum(l.montant_eur for l in lignes),
        "a_purifier_eur": du,
        "verse_eur": verse,
        "reste_eur": max(du - verse, 0.0),
        "nb_a_determiner": sum(1 for l in lignes if l.taux_pct is None),
    }
