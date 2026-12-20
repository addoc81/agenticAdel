"""Aide au calcul des impôts sur le patrimoine (France).

⚠️ C'est une AIDE à la préparation de la déclaration, pas un conseil fiscal. Les règles et
les taux changent chaque année : vérifiez-les (paramètres modifiables), comparez avec les
IFU de vos banques et, en cas de doute, demandez à un expert-comptable.

Règles appliquées :
- Crypto (article 150 VH bis du CGI) : seules les cessions contre des euros (ou un bien)
  sont imposables. Plus-value = prix de cession net des frais − prix total d'acquisition ×
  prix de cession ÷ valeur globale du portefeuille. Total des cessions de l'année ≤ 305 € :
  exonéré. Moins-value : uniquement sur les plus-values crypto de la même année.
- CTO : plus-value au prix moyen pondéré ; moins-values reportables 10 ans.
- PEA : pas d'impôt tant que l'argent reste dedans ; après 5 ans, seuls les prélèvements
  sociaux s'appliquent aux gains retirés.
- Assurance-vie : impôt sur la part de gains des retraits ; après 8 ans, abattement annuel
  (4 600 € seul, 9 200 € en couple marié ou pacsé), puis 7,5 % (versements ≤ 150 000 €).
"""

import json
from dataclasses import dataclass, field
from datetime import date

from . import calculs, db

PARAMS_DEFAUT = {
    "situation": "couple",        # « couple » (marié / pacsé) ou « seul »
    "tmi": 30,                    # tranche marginale d'imposition (%)
    "taux_ir_pfu": 12.8,
    "taux_ps": 17.2,              # prélèvements sociaux : CTO, crypto, dividendes, PEA
    "taux_ps_av": 17.2,           # prélèvements sociaux : assurance-vie
    "taux_ir_av_8ans": 7.5,
    "franchise_crypto": 305.0,
    "abattement_av_seul": 4_600.0,
    "abattement_av_couple": 9_200.0,
}
AVERTISSEMENT_TAUX = (
    "Taux par défaut : 12,8 % d'impôt + 17,2 % de prélèvements sociaux. La loi de financement "
    "de la Sécurité sociale pour 2026 a relevé les prélèvements sociaux sur une partie des "
    "revenus du capital : vérifiez les taux de l'année sur impots.gouv.fr et ajustez-les ici."
)


def lire_params(conn) -> dict:
    params = dict(PARAMS_DEFAUT)
    brut = db.lire_meta(conn, "params_fiscaux")
    if brut:
        params.update(json.loads(brut))
    return params


def enregistrer_params(conn, params: dict):
    if params["situation"] not in ("couple", "seul"):
        raise ValueError("Situation inconnue.")
    for cle in ("taux_ir_pfu", "taux_ps", "taux_ps_av", "taux_ir_av_8ans", "tmi"):
        if not 0 <= float(params[cle]) <= 100:
            raise ValueError("Les taux doivent être compris entre 0 et 100 %.")
    db.ecrire_meta(conn, "params_fiscaux", json.dumps(params))


def taux_pfu(params) -> float:
    return (params["taux_ir_pfu"] + params["taux_ps"]) / 100


def abattement_av(params) -> float:
    return params["abattement_av_couple" if params["situation"] == "couple"
                  else "abattement_av_seul"]


def _operations_enveloppe(conn, enveloppe):
    return conn.execute(
        """SELECT o.*, a.nom AS actif, a.coingecko_id, a.categorie, c.nom AS compte
           FROM operations o JOIN actifs a ON a.id = o.actif_id
           JOIN comptes c ON c.id = a.compte_id
           WHERE c.type = ? ORDER BY o.date, o.id""", (enveloppe,)).fetchall()


# =====================================================================================
# Crypto
# =====================================================================================

@dataclass
class CessionCrypto:
    operation_id: int
    date: str
    actif: str
    compte: str
    prix_cession_eur: float          # montant reçu, avant frais
    frais_eur: float
    valeur_portefeuille_eur: float | None
    source_valeur: str               # « saisie », « calculée » ou « manquante »
    prix_acquisition_avant_eur: float | None
    plus_value_eur: float | None = None
    manquants: list[str] = field(default_factory=list)   # prix historiques manquants

    @property
    def fraction_acquisition_eur(self) -> float | None:
        if self.plus_value_eur is None:
            return None
        return self.prix_acquisition_avant_eur * self.prix_cession_eur / self.valeur_portefeuille_eur


def _valeur_portefeuille_auto(conn, quantites: dict, actifs: dict, jour: str):
    total, manquants = 0.0, []
    for actif_id, q in quantites.items():
        if q <= 1e-12:
            continue
        cg = actifs[actif_id]["coingecko_id"]
        prix = db.lire_prix_historique(conn, cg, jour) if cg else None
        if prix is None:
            manquants.append(f"{actifs[actif_id]['nom']} ({cg or 'pas de code CoinGecko'})")
        else:
            total += q * prix
    return (None if manquants else total), manquants


def cessions_crypto(conn) -> list[CessionCrypto]:
    """Rejoue toutes les opérations crypto dans l'ordre et calcule chaque cession imposable."""
    actifs = {a["id"]: a for a in db.lister_actifs(conn) if a["enveloppe"] == "Crypto"}
    saisies = db.lire_valeurs_portefeuille(conn)
    quantites = {i: 0.0 for i in actifs}
    acquisition = 0.0
    calculable = True
    resultat = []
    for op in _operations_enveloppe(conn, "Crypto"):
        i = op["actif_id"]
        if op["type"] == "achat":
            quantites[i] += op["quantite"]
            if (op["nature"] or "euros") == "euros":
                acquisition += op["montant_eur"] + op["frais_eur"]
        elif op["type"] == "revenu":
            quantites[i] += op["quantite"]      # reçu gratuitement : coût d'acquisition nul
        elif op["type"] == "vente":
            if (op["nature"] or "euros") == "euros":
                if op["id"] in saisies:
                    v, source, manquants = saisies[op["id"]], "saisie", []
                else:
                    v, manquants = _valeur_portefeuille_auto(conn, quantites, actifs, op["date"])
                    source = "calculée" if v is not None else "manquante"
                c = CessionCrypto(op["id"], op["date"], op["actif"], op["compte"],
                                  op["montant_eur"], op["frais_eur"], v, source,
                                  acquisition if calculable else None, manquants=manquants)
                if calculable and v and v > 0:
                    fraction = acquisition * min(op["montant_eur"] / v, 1.0)
                    c.plus_value_eur = op["montant_eur"] - op["frais_eur"] - fraction
                    acquisition -= fraction
                else:
                    calculable = False   # la suite dépend de cette cession
                resultat.append(c)
            quantites[i] = max(quantites[i] - op["quantite"], 0.0)
    return resultat


def bilan_crypto(conn, annee: int, params: dict | None = None) -> dict:
    params = params or lire_params(conn)
    cessions = [c for c in cessions_crypto(conn) if c.date.startswith(str(annee))]
    total_cessions = sum(c.prix_cession_eur for c in cessions)
    complet = all(c.plus_value_eur is not None for c in cessions)
    net = sum(c.plus_value_eur for c in cessions if c.plus_value_eur is not None)
    exonere = total_cessions <= params["franchise_crypto"]
    imposable = 0.0 if exonere or net <= 0 else net
    return {
        "cessions": cessions,
        "total_cessions_eur": total_cessions,
        "complet": complet,
        "plus_value_nette_eur": net,
        "exonere": exonere,
        "imposable_eur": imposable,
        "impot_estime_eur": imposable * taux_pfu(params),
    }


def prix_historiques_manquants(conn) -> list[tuple[str, str]]:
    """Couples (code CoinGecko, date) dont il manque le prix pour calculer les cessions."""
    besoin = set()
    actifs = {a["id"]: a for a in db.lister_actifs(conn) if a["enveloppe"] == "Crypto"}
    saisies = db.lire_valeurs_portefeuille(conn)
    quantites = {i: 0.0 for i in actifs}
    for op in _operations_enveloppe(conn, "Crypto"):
        i = op["actif_id"]
        if op["type"] in ("achat", "revenu"):
            quantites[i] += op["quantite"]
        elif op["type"] == "vente":
            if (op["nature"] or "euros") == "euros" and op["id"] not in saisies:
                for j, q in quantites.items():
                    cg = actifs[j]["coingecko_id"]
                    if q > 1e-12 and cg and db.lire_prix_historique(conn, cg, op["date"]) is None:
                        besoin.add((cg, op["date"]))
            quantites[i] = max(quantites[i] - op["quantite"], 0.0)
    return sorted(besoin, key=lambda b: (b[1], b[0]))


# =====================================================================================
# CTO
# =====================================================================================

@dataclass
class CessionTitre:
    date: str
    actif: str
    compte: str
    prix_cession_net_eur: float
    prix_revient_eur: float

    @property
    def plus_value_eur(self) -> float:
        return self.prix_cession_net_eur - self.prix_revient_eur


def cessions_cto(conn) -> list[CessionTitre]:
    quantite, cout = {}, {}
    resultat = []
    for op in _operations_enveloppe(conn, "CTO"):
        i = op["actif_id"]
        quantite.setdefault(i, 0.0)
        cout.setdefault(i, 0.0)
        if op["type"] == "achat":
            quantite[i] += op["quantite"]
            cout[i] += op["montant_eur"] + op["frais_eur"]
        elif op["type"] == "revenu":
            quantite[i] += op["quantite"]
        elif op["type"] == "vente":
            q = min(op["quantite"], quantite[i])
            sorti = cout[i] * q / quantite[i] if quantite[i] > 0 else 0.0
            resultat.append(CessionTitre(op["date"], op["actif"], op["compte"],
                                         op["montant_eur"] - op["frais_eur"], sorti))
            cout[i] -= sorti
            quantite[i] -= q
    return resultat


def bilan_cto(conn, annee: int) -> dict:
    """Plus-values de l'année, avec imputation des moins-values des 10 années précédentes."""
    cessions = cessions_cto(conn)
    par_annee: dict[int, float] = {}
    for c in cessions:
        a = int(c.date[:4])
        par_annee[a] = par_annee.get(a, 0.0) + c.plus_value_eur
    stock: list[list] = []          # [année d'origine, montant restant]
    resultat_annee = None
    for a in range(min(par_annee, default=annee), annee + 1):
        stock = [s for s in stock if a - s[0] <= 10 and s[1] > 1e-9]
        net = par_annee.get(a, 0.0)
        impute = 0.0
        if net > 0:
            for s in stock:              # les plus anciennes d'abord
                prise = min(s[1], net - impute)
                s[1] -= prise
                impute += prise
        elif net < 0:
            stock.append([a, -net])
        if a == annee:
            resultat_annee = {"net": net, "impute": impute}
    stock = [s for s in stock if s[1] > 1e-9]
    net = resultat_annee["net"] if resultat_annee else 0.0
    impute = resultat_annee["impute"] if resultat_annee else 0.0
    return {
        "cessions": [c for c in cessions if c.date.startswith(str(annee))],
        "plus_value_nette_eur": net,
        "moins_values_imputees_eur": impute,
        "imposable_eur": max(net - impute, 0.0),
        "moins_value_annee_eur": max(-net, 0.0),
        "reports": [{"annee": int(o), "montant_eur": m, "expire_apres": int(o) + 10}
                    for o, m in stock],
    }


def revenus_annee(conn, annee: int) -> dict:
    """Dividendes et intérêts imposables (hors PEA et assurance-vie, qui sont à part)."""
    lignes = conn.execute(
        """SELECT o.montant_eur, o.nature, c.type AS enveloppe FROM operations o
           JOIN actifs a ON a.id = o.actif_id JOIN comptes c ON c.id = a.compte_id
           WHERE o.type = 'revenu' AND substr(o.date, 1, 4) = ?""", (str(annee),)).fetchall()
    r = {"dividendes_eur": 0.0, "interets_eur": 0.0, "crypto_eur": 0.0}
    for l in lignes:
        if l["enveloppe"] in ("PEA", "Assurance-vie"):
            continue
        if l["enveloppe"] == "Crypto":
            r["crypto_eur"] += l["montant_eur"]
        elif l["nature"] == "dividende":
            r["dividendes_eur"] += l["montant_eur"]
        elif l["nature"] == "interet":
            r["interets_eur"] += l["montant_eur"]
    return r


# =====================================================================================
# Enveloppes : PEA et assurance-vie
# =====================================================================================

def _valeur_et_investi_par_compte(conn):
    res = {}
    for p in calculs.calculer_positions(conn):
        r = res.setdefault(p.compte, {"valeur": 0.0, "investi": 0.0, "complet": True})
        r["investi"] += p.investi_eur
        if p.valeur_eur is None:
            r["complet"] = p.quantite == 0 and p.investi_eur == 0 and r["complet"]
        else:
            r["valeur"] += p.valeur_eur
    return res


def etat_pea(conn, jour: date | None = None) -> list[dict]:
    jour = jour or date.today()
    valeurs = _valeur_et_investi_par_compte(conn)
    res = []
    for c in db.lister_comptes(conn):
        if c["type"] != "PEA":
            continue
        v = valeurs.get(c["nom"], {"valeur": 0.0, "investi": 0.0, "complet": True})
        versements = c["versements_eur"] if c["versements_eur"] is not None else v["investi"]
        anciennete = db.annees_depuis(c["date_ouverture"], jour)
        res.append({
            "compte": c["nom"], "date_ouverture": c["date_ouverture"],
            "anciennete_ans": anciennete,
            "date_5_ans": db.date_anniversaire(c["date_ouverture"], 5),
            "plus_de_5_ans": anciennete is not None and anciennete >= 5,
            "versements_eur": versements,
            "versements_estimes": c["versements_eur"] is None,
            "plafond_restant_eur": max(db.PLAFOND_PEA_EUR - versements, 0.0),
            "valeur_eur": v["valeur"], "gains_eur": v["valeur"] - versements,
        })
    return res


@dataclass
class ContratAV:
    compte: str
    date_ouverture: str | None
    anciennete_ans: float | None
    date_8_ans: date | None
    valeur_eur: float
    versements_eur: float
    complet: bool

    @property
    def plus_de_8_ans(self) -> bool:
        return self.anciennete_ans is not None and self.anciennete_ans >= 8

    @property
    def gains_eur(self) -> float:
        return self.valeur_eur - self.versements_eur

    @property
    def part_gains(self) -> float:
        return max(self.gains_eur, 0.0) / self.valeur_eur if self.valeur_eur > 0 else 0.0


def contrats_av(conn, jour: date | None = None) -> list[ContratAV]:
    jour = jour or date.today()
    valeurs = _valeur_et_investi_par_compte(conn)
    res = []
    for c in db.lister_comptes(conn):
        if c["type"] != "Assurance-vie":
            continue
        v = valeurs.get(c["nom"], {"valeur": 0.0, "investi": 0.0, "complet": True})
        res.append(ContratAV(c["nom"], c["date_ouverture"],
                             db.annees_depuis(c["date_ouverture"], jour),
                             db.date_anniversaire(c["date_ouverture"], 8),
                             v["valeur"], v["investi"], v["complet"]))
    return res


def abattement_av_utilise(conn, annee: int) -> float:
    """Gains déjà retirés cette année sur les contrats de plus de 8 ans (estimation)."""
    contrats = {c.compte: c for c in contrats_av(conn, date(annee, 12, 31)) if c.plus_de_8_ans}
    total = 0.0
    for o in db.lister_operations(conn):
        if o["type"] == "retrait" and o["date"].startswith(str(annee)) and o["compte"] in contrats:
            total += o["montant_eur"] * contrats[o["compte"]].part_gains
    return total


def simuler_rachat_av(contrat: ContratAV, montant: float, params: dict,
                      abattement_restant: float) -> dict:
    montant = min(max(montant, 0.0), contrat.valeur_eur)
    gains = montant * contrat.part_gains
    if contrat.plus_de_8_ans:
        base_ir = max(gains - abattement_restant, 0.0)
        ir = base_ir * params["taux_ir_av_8ans"] / 100
        abattement_utilise = min(gains, abattement_restant)
    else:
        base_ir, abattement_utilise = gains, 0.0
        ir = gains * params["taux_ir_pfu"] / 100
    ps = gains * params["taux_ps_av"] / 100
    return {"montant_eur": montant, "gains_eur": gains, "capital_eur": montant - gains,
            "abattement_utilise_eur": abattement_utilise, "base_ir_eur": base_ir,
            "impot_revenu_eur": ir, "prelevements_sociaux_eur": ps, "total_eur": ir + ps}


def rachat_sans_impot_sur_le_revenu(contrat: ContratAV, abattement_restant: float) -> float:
    """Montant qu'on peut retirer sans payer d'impôt sur le revenu (contrat de plus de 8 ans)."""
    if not contrat.plus_de_8_ans or contrat.part_gains <= 0:
        return 0.0
    return min(abattement_restant / contrat.part_gains, contrat.valeur_eur)


# =====================================================================================
# Flat tax ou barème, récapitulatif, conseils
# =====================================================================================

def comparer_pfu_bareme(conn, annee: int, params: dict | None = None) -> dict:
    """Impôt sur le revenu des placements (hors crypto et assurance-vie), selon l'option."""
    params = params or lire_params(conn)
    cto = bilan_cto(conn, annee)
    rev = revenus_annee(conn, annee)
    base = cto["imposable_eur"] + rev["dividendes_eur"] + rev["interets_eur"]
    pfu = base * params["taux_ir_pfu"] / 100
    bareme = (cto["imposable_eur"] + rev["dividendes_eur"] * 0.6 + rev["interets_eur"]) \
        * params["tmi"] / 100
    return {"base_eur": base, "pfu_eur": pfu, "bareme_eur": bareme,
            "meilleur": "bareme" if bareme < pfu - 0.5 else "pfu", "ecart_eur": abs(pfu - bareme)}


def comptes_etrangers(conn) -> list[dict]:
    res = []
    for c in db.lister_comptes(conn):
        if c["etranger"]:
            res.append({"compte": c["nom"], "plateforme": c["plateforme"],
                        "formulaire": "3916-bis" if c["type"] == "Crypto" else "3916"})
    return res


def recapitulatif(conn, annee: int, params: dict | None = None) -> list[dict]:
    """Ce qu'il faut reporter dans la déclaration (revenus de l'année « annee »)."""
    params = params or lire_params(conn)
    lignes = []
    crypto = bilan_crypto(conn, annee, params)
    if crypto["cessions"]:
        if crypto["exonere"]:
            lignes.append({"formulaire": "2086 / 2042-C", "case": "—", "montant_eur": 0.0,
                           "detail": f"Cessions crypto totales de {crypto['total_cessions_eur']:.2f} € "
                                     f"≤ {params['franchise_crypto']:.0f} € : exonérées."})
        else:
            net = crypto["plus_value_nette_eur"]
            lignes.append({"formulaire": "2086 puis 2042-C", "case": "3AN" if net >= 0 else "3BN",
                           "montant_eur": abs(net),
                           "detail": ("Plus-value nette" if net >= 0 else "Moins-value nette")
                           + " sur crypto-actifs (détail des cessions sur le formulaire 2086)."
                           + ("" if crypto["complet"] else " ⚠️ Calcul incomplet : voir l'onglet Crypto.")})
    cto = bilan_cto(conn, annee)
    if cto["cessions"]:
        if cto["imposable_eur"] > 0:
            lignes.append({"formulaire": "2042-C", "case": "3VG", "montant_eur": cto["imposable_eur"],
                           "detail": "Plus-value nette sur valeurs mobilières (CTO), après imputation "
                                     "des moins-values reportables. Comparez avec l'IFU."})
        if cto["moins_value_annee_eur"] > 0:
            lignes.append({"formulaire": "2042-C", "case": "3VH",
                           "montant_eur": cto["moins_value_annee_eur"],
                           "detail": "Moins-value de l'année sur le CTO (reportable 10 ans)."})
    rev = revenus_annee(conn, annee)
    if rev["dividendes_eur"]:
        lignes.append({"formulaire": "2042", "case": "2DC", "montant_eur": rev["dividendes_eur"],
                       "detail": "Dividendes bruts (en principe déjà pré-remplis d'après l'IFU). "
                                 "L'acompte de 12,8 % prélevé par une banque française se reporte "
                                 "en case 2CK."})
    if rev["interets_eur"]:
        lignes.append({"formulaire": "2042", "case": "2TR", "montant_eur": rev["interets_eur"],
                       "detail": "Intérêts et produits de placement à revenu fixe."})
    if rev["crypto_eur"]:
        lignes.append({"formulaire": "—", "case": "à vérifier", "montant_eur": rev["crypto_eur"],
                       "detail": "Revenus de staking / Earn en crypto : leur régime fiscal n'est "
                                 "pas clairement fixé. Demandez à un professionnel."})
    for c in comptes_etrangers(conn):
        case = "8TT" if c["formulaire"] == "3916-bis" else "8UU"
        lignes.append({"formulaire": c["formulaire"], "case": f"{case} (à cocher)",
                       "montant_eur": None,
                       "detail": f"Compte {c['compte']} ({c['plateforme']}) détenu à l'étranger : "
                                 "à déclarer chaque année, même sans opération. "
                                 "Amende : 750 € par compte oublié."})
    return lignes


def conseils(conn, annee: int | None = None, jour: date | None = None,
             params: dict | None = None) -> list[dict]:
    """Pistes d'optimisation LÉGALES, chiffrées pour votre situation."""
    jour = jour or date.today()
    annee = annee or jour.year
    params = params or lire_params(conn)
    res = []

    def ajouter(titre, texte, gain=None, priorite=2):
        res.append({"titre": titre, "texte": texte, "gain_eur": gain, "priorite": priorite})

    # --- Crypto
    crypto = bilan_crypto(conn, annee, params)
    if crypto["cessions"]:
        if crypto["exonere"]:
            reste = params["franchise_crypto"] - crypto["total_cessions_eur"]
            ajouter("Crypto : vous êtes sous le seuil de 305 €",
                    f"Vos ventes de crypto contre des euros totalisent "
                    f"{crypto['total_cessions_eur']:.2f} € cette année : elles sont exonérées. "
                    f"Attention : au-delà de {params['franchise_crypto']:.0f} € (il reste "
                    f"{reste:.2f} €), TOUTES les ventes de l'année deviennent imposables.", None, 1)
        elif crypto["plus_value_nette_eur"] < 0:
            ajouter("Crypto : moins-value perdue au 31 décembre",
                    f"Vous êtes en moins-value nette de {-crypto['plus_value_nette_eur']:.2f} € sur la "
                    "crypto cette année. Elle ne se reporte PAS sur les années suivantes : si vous "
                    "prévoyez de vendre avec plus-value, faites-le plutôt cette année.", None, 1)
    ajouter("Crypto : rester en crypto n'est pas imposable",
            "Les échanges entre cryptos (y compris vers un stablecoin) ne sont pas imposés. Seul "
            "le retour en euros (ou un achat de bien) déclenche l'impôt. Rappel charia : les "
            "stablecoins sont « à vérifier » dans vos règles.", None, 3)

    # --- CTO
    cto = bilan_cto(conn, annee)
    if cto["plus_value_nette_eur"] > 0:
        pertes = [p for p in calculs.calculer_positions(conn)
                  if p.enveloppe == "CTO" and p.plus_value_latente_eur is not None
                  and p.plus_value_latente_eur < 0]
        if pertes:
            total = sum(-p.plus_value_latente_eur for p in pertes)
            economie = min(total, cto["imposable_eur"]) * taux_pfu(params)
            ajouter("CTO : compenser avec vos lignes en perte avant le 31/12",
                    f"Vous avez {cto['imposable_eur']:.2f} € de plus-value imposable sur le CTO, et "
                    f"{len(pertes)} ligne(s) en perte latente ({total:.2f} €). Les vendre avant le "
                    "31 décembre réduirait l'impôt. Évitez de racheter aussitôt la même ligne : un "
                    "aller-retour purement fiscal peut être contesté.", economie, 1)
    for r in cto["reports"]:
        if r["expire_apres"] - annee <= 1:
            ajouter("CTO : moins-value bientôt perdue",
                    f"{r['montant_eur']:.2f} € de moins-values de {r['annee']} ne seront plus "
                    f"utilisables après {r['expire_apres']}.", None, 1)

    # --- PEA
    peas = etat_pea(conn, jour)
    if not peas:
        ajouter("Ouvrir un PEA dès maintenant, même avec peu",
                "Le délai de 5 ans court à partir de l'ouverture. Ouvrir tôt avec un petit "
                "versement « prend date ». Charia : les ETF islamiques courants ne sont pas "
                "éligibles au PEA ; un PEA halal se construit avec des actions européennes en direct, filtrées "
                "avec la page « Conformité charia ».", None, 2)
    for p in peas:
        if p["date_ouverture"] and not p["plus_de_5_ans"]:
            ajouter(f"{p['compte']} : ne rien retirer avant le {p['date_5_ans'].strftime('%d/%m/%Y')}",
                    "Un retrait avant 5 ans entraîne en principe la clôture du PEA et l'imposition "
                    "des gains au taux de la flat tax.", None, 2)
        if p["plafond_restant_eur"] < 20_000:
            ajouter(f"{p['compte']} : plafond bientôt atteint",
                    f"Il reste {p['plafond_restant_eur']:.0f} € de versements possibles "
                    f"(plafond {db.PLAFOND_PEA_EUR:,.0f} €).".replace(",", " "), None, 2)

    # --- Assurance-vie
    contrats = contrats_av(conn, jour)
    restant = max(abattement_av(params) - abattement_av_utilise(conn, annee), 0.0)
    for c in contrats:
        if c.plus_de_8_ans and c.part_gains > 0 and restant > 0:
            r = rachat_sans_impot_sur_le_revenu(c, restant)
            ajouter(f"{c.compte} : retrait sans impôt sur le revenu",
                    f"Ce contrat a plus de 8 ans. Vous pouvez retirer jusqu'à {r:,.0f} € cette année "
                    f"sans impôt sur le revenu (abattement restant : {restant:,.0f} €, partagé entre "
                    "tous vos contrats) ; seuls les prélèvements sociaux s'appliquent sur la part de "
                    "gains. Réinvestir ensuite « purge » les plus-values.".replace(",", " "),
                    min(restant, c.gains_eur) * params["taux_ir_av_8ans"] / 100, 1)
        elif c.date_ouverture and not c.plus_de_8_ans:
            ajouter(f"{c.compte} : avantage fiscal le {c.date_8_ans.strftime('%d/%m/%Y')}",
                    "À 8 ans, le contrat ouvre droit à l'abattement annuel. Évitez les retraits "
                    "avant cette date si possible.", None, 3)
        elif not c.date_ouverture:
            ajouter(f"{c.compte} : date d'ouverture manquante",
                    "Renseignez-la dans « Comptes et actifs » pour calculer l'avantage des 8 ans.",
                    None, 1)
    if contrats:
        ajouter("Assurance-vie : la transmission",
                "Les sommes versées avant 70 ans bénéficient d'un abattement de 152 500 € par "
                "bénéficiaire au décès (votre femme, en tant que conjointe, est de toute façon "
                "exonérée ; c'est surtout utile pour votre enfant). Pensez à rédiger la clause "
                "bénéficiaire.", None, 3)

    # --- Flat tax ou barème
    comp = comparer_pfu_bareme(conn, annee, params)
    if comp["base_eur"] > 0 and comp["meilleur"] == "bareme":
        ajouter("Choisir le barème progressif (case 2OP)",
                f"Avec une tranche à {params['tmi']} %, le barème coûterait {comp['bareme_eur']:.2f} € "
                f"contre {comp['pfu_eur']:.2f} € avec la flat tax. L'option vaut pour TOUS les "
                "revenus de placement du foyer de l'année.", comp["ecart_eur"], 1)

    # --- PER et dons
    ajouter("PER : déduire vos versements du revenu imposable",
            f"Avec une tranche à {params['tmi']} %, 1 000 € versés sur un PER font baisser l'impôt "
            f"d'environ {10 * params['tmi']:.0f} € (dans la limite d'un plafond). L'argent est "
            "bloqué jusqu'à la retraite, sauf cas particuliers (dont l'achat de la résidence "
            "principale). Charia : il faut "
            "trouver un PER proposant des supports conformes.", None, 2)
    ajouter("Dons : réduction d'impôt de 66 %",
            "Un don à une association d'intérêt général donne droit à une réduction de 66 % (75 % "
            "pour l'aide aux personnes en difficulté, dans une limite annuelle). Pour l'argent de "
            "la purification, certains savants estiment qu'il ne doit procurer aucun avantage : "
            "posez la question à une personne qualifiée.", None, 3)

    etrangers = comptes_etrangers(conn)
    if etrangers:
        ajouter("Obligatoire : déclarer vos comptes à l'étranger",
                "À déclarer chaque année avec votre déclaration de revenus : "
                + ", ".join(f"{e['compte']} ({e['formulaire']})" for e in etrangers)
                + ". Amende de 750 € par compte oublié.", None, 0)
    return sorted(res, key=lambda c: c["priorite"])
