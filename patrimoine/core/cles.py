"""Rangement des clés API des plateformes (lecture seule).

Sous Windows, les clés sont rangées dans le Gestionnaire d'identification de Windows
(le coffre-fort du système, comme les mots de passe Wi-Fi), via la bibliothèque `keyring`.
Si ce coffre n'est pas disponible, elles sont rangées dans la base locale
(`donnees/patrimoine.db`), qui ne quitte jamais votre ordinateur.
"""

import json

from . import db

SERVICE = "MonPatrimoine"


def _coffre():
    """Le coffre-fort du système, ou None s'il n'est pas utilisable."""
    try:
        import keyring
        from keyring.backends import fail
        k = keyring.get_keyring()
        if isinstance(k, fail.Keyring) or getattr(k, "priority", 0) < 1:
            return None
        return keyring
    except Exception:
        return None


def _nom(compte_id) -> str:
    return f"compte-{compte_id}"


def emplacement() -> str:
    return ("le Gestionnaire d'identification de Windows" if _coffre()
            else "la base locale de l'application (donnees/patrimoine.db)")


def enregistrer(conn, compte_id, donnees: dict) -> str:
    texte = json.dumps(donnees)
    coffre = _coffre()
    if coffre:
        try:
            coffre.set_password(SERVICE, _nom(compte_id), texte)
            db.ecrire_meta(conn, f"cle_api:{compte_id}", "coffre")
            return emplacement()
        except Exception:
            pass
    db.ecrire_meta(conn, f"cle_api:{compte_id}", texte)
    return "la base locale de l'application (donnees/patrimoine.db)"


def lire(conn, compte_id) -> dict | None:
    valeur = db.lire_meta(conn, f"cle_api:{compte_id}")
    if not valeur:
        return None
    if valeur == "coffre":
        coffre = _coffre()
        texte = coffre.get_password(SERVICE, _nom(compte_id)) if coffre else None
        return json.loads(texte) if texte else None
    return json.loads(valeur)


def supprimer(conn, compte_id):
    if db.lire_meta(conn, f"cle_api:{compte_id}") == "coffre":
        coffre = _coffre()
        if coffre:
            try:
                coffre.delete_password(SERVICE, _nom(compte_id))
            except Exception:
                pass
    conn.execute("DELETE FROM meta WHERE cle = ?", (f"cle_api:{compte_id}",))
    conn.commit()
