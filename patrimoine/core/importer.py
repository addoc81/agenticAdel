"""Import d'opérations depuis un fichier CSV (modèle simple, ouvrable dans Excel)."""

import csv
import io
from datetime import datetime

from . import db

COLONNES = ["compte", "actif", "date", "type", "quantite", "montant_eur", "frais_eur", "note",
            "nature"]
TYPES_ACCEPTES = {"achat", "vente", "versement", "retrait", "valorisation", "revenu"}

MODELE_CSV = (
    "compte;actif;date;type;quantite;montant_eur;frais_eur;note;nature\n"
    "Kraken;Bitcoin;15/01/2026;achat;0,0025;200;0,5;DCA janvier;\n"
    "Kraken;Bitcoin;15/02/2026;achat;0,0026;200;0,5;DCA février;\n"
    "Kraken;Bitcoin;28/02/2026;revenu;0,00001;0,85;;récompense;staking\n"
    "Linxea Vie;Fonds euros;01/03/2026;versement;;1000;;;\n"
    "Linxea Vie;Fonds euros;31/03/2026;valorisation;;1012,40;;valeur lue sur le relevé;\n"
)


def _texte(contenu: bytes) -> str:
    for encodage in ("utf-8-sig", "cp1252"):
        try:
            return contenu.decode(encodage)
        except UnicodeDecodeError:
            continue
    raise ValueError("Encodage du fichier non reconnu : enregistrez-le en « CSV UTF-8 ».")


def _nombre(valeur: str, nom: str) -> float:
    v = (valeur or "").strip().replace("\u00a0", "").replace(" ", "").replace("€", "")
    if not v:
        return 0.0
    if "," in v and "." in v:      # 1.234,56 -> 1234.56
        v = v.replace(".", "").replace(",", ".")
    else:
        v = v.replace(",", ".")
    try:
        return float(v)
    except ValueError:
        raise ValueError(f"« {valeur} » n'est pas un nombre valide ({nom}).")


def _date(valeur: str) -> str:
    v = (valeur or "").strip()
    for fmt in ("%Y-%m-%d", "%d/%m/%Y", "%d-%m-%Y", "%d/%m/%y"):
        try:
            return datetime.strptime(v, fmt).date().isoformat()
        except ValueError:
            continue
    raise ValueError(f"Date « {valeur} » non reconnue (utilisez JJ/MM/AAAA).")


def importer_csv(conn, contenu: bytes) -> tuple[int, list[str]]:
    """Valide tout le fichier ; n'importe rien s'il y a la moindre erreur.

    Renvoie (nombre de lignes importées, liste des erreurs)."""
    texte = _texte(contenu)
    premiere = texte.splitlines()[0] if texte.strip() else ""
    separateur = max(";,\t", key=premiere.count)
    lecteur = csv.DictReader(io.StringIO(texte), delimiter=separateur)
    entetes = [(h or "").strip().lower() for h in (lecteur.fieldnames or [])]
    manquantes = [c for c in ("compte", "actif", "date", "type", "montant_eur") if c not in entetes]
    if manquantes:
        return 0, [f"Colonnes manquantes : {', '.join(manquantes)}. Utilisez le modèle fourni."]

    actifs = {(a["compte"].lower(), a["nom"].lower()): a for a in db.lister_actifs(conn)}
    a_importer, erreurs = [], []
    for n, brute in enumerate(lecteur, start=2):  # ligne 1 = en-têtes
        ligne = {(k or "").strip().lower(): (v or "").strip() for k, v in brute.items()}
        if not any(ligne.values()):
            continue
        try:
            actif = actifs.get((ligne["compte"].lower(), ligne["actif"].lower()))
            if actif is None:
                raise ValueError(f"actif « {ligne['actif']} » du compte « {ligne['compte']} » "
                                 "introuvable : créez-le d'abord dans « Comptes et actifs ».")
            type_op = ligne["type"].lower()
            if type_op not in TYPES_ACCEPTES:
                raise ValueError(f"type « {ligne['type']} » inconnu "
                                 f"(possibles : {', '.join(sorted(TYPES_ACCEPTES))}).")
            if type_op == "valorisation" and actif["mode"] != "valeur":
                raise ValueError("une « valorisation » ne concerne que les supports d'assurance-vie.")
            if type_op != "valorisation" and type_op not in db.TYPES_OPERATION[actif["mode"]]:
                raise ValueError(f"type « {type_op} » impossible pour « {actif['nom']} » "
                                 f"(possibles : {', '.join(db.TYPES_OPERATION[actif['mode']])}).")
            quantite = _nombre(ligne.get("quantite", ""), "quantite")
            montant = _nombre(ligne["montant_eur"], "montant_eur")
            frais = _nombre(ligne.get("frais_eur", ""), "frais_eur")
            if min(quantite, montant, frais) < 0:
                raise ValueError("les montants doivent être positifs.")
            if type_op in ("achat", "vente") and quantite <= 0:
                raise ValueError("quantité manquante.")
            nature = (ligne.get("nature") or "").lower() or None
            if type_op == "revenu" and nature not in db.NATURES_REVENU:
                raise ValueError("pour un revenu, indiquez la nature : "
                                 + ", ".join(db.NATURES_REVENU) + ".")
            if type_op == "achat" and nature and nature not in db.NATURES_ACHAT:
                raise ValueError("nature d'un achat : euros (par défaut) ou crypto (échange).")
            if type_op == "vente" and nature and nature not in db.NATURES_VENTE:
                raise ValueError("nature d'une vente : euros (par défaut) ou crypto (échange).")
            a_importer.append((actif["id"], _date(ligne["date"]), type_op, quantite, montant,
                               frais, ligne.get("note") or None, nature))
        except ValueError as e:
            erreurs.append(f"Ligne {n} : {e}")

    if erreurs:
        return 0, erreurs
    for actif_id, d, type_op, quantite, montant, frais, note, nature in a_importer:
        if type_op == "valorisation":
            db.ajouter_valorisation(conn, actif_id, d, montant)
        else:
            db.ajouter_operation(conn, actif_id, d, type_op, montant, quantite, frais, note, nature)
    return len(a_importer), []
