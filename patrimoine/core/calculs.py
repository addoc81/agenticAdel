"""Calculs du patrimoine : positions, prix de revient, plus-values, répartition."""

from dataclasses import dataclass, field
from datetime import date

from . import db


@dataclass
class Position:
    actif_id: int
    nom: str
    symbole: str | None
    compte: str
    plateforme: str
    categorie: str
    enveloppe: str
    mode: str
    statut_charia: str
    quantite: float = 0.0
    investi_eur: float = 0.0          # prix de revient de ce qui est encore détenu
    plus_value_realisee_eur: float = 0.0
    revenus_eur: float = 0.0          # dividendes, staking, intérêts reçus
    prix_unitaire_eur: float | None = None
    valeur_eur: float | None = None
    date_prix: str | None = None
    alertes: list[str] = field(default_factory=list)

    @property
    def pru_eur(self) -> float | None:
        """Prix de revient unitaire (frais compris)."""
        if self.mode != "quantite" or self.quantite <= 0:
            return None
        return self.investi_eur / self.quantite

    @property
    def plus_value_latente_eur(self) -> float | None:
        if self.valeur_eur is None:
            return None
        return self.valeur_eur - self.investi_eur

    @property
    def performance_pct(self) -> float | None:
        if self.valeur_eur is None or self.investi_eur <= 0:
            return None
        return (self.valeur_eur / self.investi_eur - 1) * 100


def _appliquer_operations_quantite(pos: Position, operations):
    """Méthode du prix moyen pondéré : une vente retire une part proportionnelle du coût."""
    for op in operations:
        if op["type"] == "achat":
            pos.quantite += op["quantite"]
            pos.investi_eur += op["montant_eur"] + op["frais_eur"]
        elif op["type"] == "vente":
            q = op["quantite"]
            if pos.quantite <= 0 or q > pos.quantite + 1e-12:
                pos.alertes.append(
                    f"Vente du {op['date']} supérieure à la quantité détenue : vérifiez vos opérations."
                )
                q = min(q, max(pos.quantite, 0))
            cout_sorti = pos.investi_eur * (q / pos.quantite) if pos.quantite > 0 else 0.0
            pos.plus_value_realisee_eur += op["montant_eur"] - op["frais_eur"] - cout_sorti
            pos.investi_eur -= cout_sorti
            pos.quantite -= q
        elif op["type"] == "revenu":
            # Jetons reçus (staking…) : ajoutés à la quantité avec un coût nul.
            pos.quantite += op["quantite"]
            pos.revenus_eur += op["montant_eur"]
    if abs(pos.quantite) < 1e-12:
        pos.quantite = 0.0
        pos.investi_eur = 0.0


def _appliquer_operations_valeur(pos: Position, operations):
    for op in operations:
        if op["type"] == "versement":
            pos.investi_eur += op["montant_eur"]
        elif op["type"] == "retrait":
            pos.investi_eur -= op["montant_eur"]
        elif op["type"] == "revenu":
            # Dividende réinvesti : déjà compris dans la valeur relevée, ce n'est pas un apport.
            pos.revenus_eur += op["montant_eur"]


def calculer_positions(conn) -> list[Position]:
    prix = db.lire_prix(conn)
    positions = []
    for a in db.lister_actifs(conn):
        pos = Position(
            actif_id=a["id"], nom=a["nom"], symbole=a["symbole"], compte=a["compte"],
            plateforme=a["plateforme"], categorie=a["categorie"], enveloppe=a["enveloppe"],
            mode=a["mode"],
            statut_charia=a["statut_charia"],
        )
        ops = conn.execute(
            "SELECT * FROM operations WHERE actif_id = ? ORDER BY date, id", (a["id"],)
        ).fetchall()

        if a["mode"] == "quantite":
            _appliquer_operations_quantite(pos, ops)
            if a["source_prix"] == "coingecko" and a["coingecko_id"] in prix:
                pos.prix_unitaire_eur, pos.date_prix = prix[a["coingecko_id"]]
            elif a["source_prix"] == "yahoo" and f"yahoo:{a['ticker']}" in prix:
                pos.prix_unitaire_eur, pos.date_prix = prix[f"yahoo:{a['ticker']}"]
            elif a["source_prix"] == "manuel" and a["prix_manuel_eur"] is not None:
                pos.prix_unitaire_eur = a["prix_manuel_eur"]
            if pos.prix_unitaire_eur is not None:
                pos.valeur_eur = pos.quantite * pos.prix_unitaire_eur
            elif pos.quantite > 0:
                pos.alertes.append("Pas de prix connu : cliquez sur « Actualiser les prix » "
                                   "ou saisissez un prix manuel.")
        else:
            _appliquer_operations_valeur(pos, ops)
            derniere = conn.execute(
                "SELECT * FROM valorisations WHERE actif_id = ? ORDER BY date DESC LIMIT 1",
                (a["id"],),
            ).fetchone()
            if derniere:
                pos.valeur_eur, pos.date_prix = derniere["valeur_eur"], derniere["date"]
            elif pos.investi_eur > 0:
                pos.alertes.append("Aucune valorisation saisie : ajoutez la valeur de votre relevé.")
        positions.append(pos)
    return positions


def totaux(positions: list[Position]) -> dict:
    valorisees = [p for p in positions if p.valeur_eur is not None]
    valeur = sum(p.valeur_eur for p in valorisees)
    investi = sum(p.investi_eur for p in valorisees)
    return {
        "valeur_eur": valeur,
        "investi_eur": investi,
        "plus_value_latente_eur": valeur - investi,
        "performance_pct": (valeur / investi - 1) * 100 if investi > 0 else None,
        "plus_value_realisee_eur": sum(p.plus_value_realisee_eur for p in positions),
        "revenus_eur": sum(p.revenus_eur for p in positions),
        "nb_sans_valeur": sum(1 for p in positions if p.valeur_eur is None and
                              (p.quantite > 0 or p.investi_eur > 0)),
    }


def repartition(positions: list[Position], cle: str) -> dict[str, float]:
    """Somme des valeurs par catégorie, plateforme, statut charia…"""
    resultat: dict[str, float] = {}
    for p in positions:
        if p.valeur_eur and p.valeur_eur > 0:
            k = getattr(p, cle)
            resultat[k] = resultat.get(k, 0.0) + p.valeur_eur
    return dict(sorted(resultat.items(), key=lambda kv: -kv[1]))


def debut_trimestre(jour: date) -> date:
    return date(jour.year, 3 * ((jour.month - 1) // 3) + 1, 1)


def investi_depuis(conn, depuis: date) -> float:
    """Argent investi (achats + versements, frais compris) moins ventes et retraits, depuis une date."""
    ligne = conn.execute(
        """SELECT
             COALESCE(SUM(CASE WHEN type IN ('achat', 'versement') THEN montant_eur + frais_eur END), 0)
           - COALESCE(SUM(CASE WHEN type IN ('vente', 'retrait') THEN montant_eur - frais_eur END), 0)
             AS net
           FROM operations WHERE date >= ?""",
        (depuis.isoformat(),),
    ).fetchone()
    return ligne["net"]


def apports_cumules(conn) -> list[tuple[str, float]]:
    """Évolution de l'argent net investi, opération après opération (pour le graphique)."""
    cumul, points = 0.0, []
    for op in conn.execute("SELECT * FROM operations ORDER BY date, id").fetchall():
        if op["type"] in ("achat", "versement"):
            cumul += op["montant_eur"] + op["frais_eur"]
        elif op["type"] in ("vente", "retrait"):
            cumul -= op["montant_eur"] - op["frais_eur"]
        else:
            continue  # un revenu n'est pas de l'argent investi
        if points and points[-1][0] == op["date"]:
            points[-1] = (op["date"], cumul)
        else:
            points.append((op["date"], cumul))
    return points


def part_conforme_pct(positions: list[Position]) -> float | None:
    rep = repartition(positions, "statut_charia")
    total = sum(rep.values())
    return rep.get("Conforme", 0.0) / total * 100 if total else None
