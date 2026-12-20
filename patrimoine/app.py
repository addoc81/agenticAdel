"""Mon Patrimoine — tableau de bord personnel (V5).

Lancement : double-cliquez sur « lancer.bat » (Windows), ou tapez :
    streamlit run app.py
"""

from datetime import date

import pandas as pd
import plotly.express as px
import streamlit as st

import time

from core import calculs, charia, cles, db, demo, entreprise, fiscal, importer, prix, synchro

st.set_page_config(page_title="Mon Patrimoine", page_icon="📊", layout="wide")


# --- Outils d'affichage --------------------------------------------------------

def eur(x, decimales=2) -> str:
    if x is None:
        return "—"
    s = f"{x:,.{decimales}f}".replace(",", "\u202f").replace(".", ",")
    return f"{s} €"


def pct(x) -> str:
    return "—" if x is None else f"{x:+.1f} %".replace(".", ",")


def qte(x) -> str:
    return f"{x:,.8f}".rstrip("0").rstrip(".").replace(",", "\u202f").replace(".", ",")


ICONES_STATUT = {"Conforme": "🟢", "À vérifier": "🟡", "Non conforme": "🔴", "Non évalué": "⚪"}
COULEURS_CHARIA = {"Conforme": "#2e7d32", "À vérifier": "#f9a825",
                   "Non conforme": "#c62828", "Non évalué": "#9e9e9e"}


@st.cache_resource
def connexion():
    return db.connecter()


conn = connexion()


def choisir_actif(conteneur, libelle, actifs, cle):
    """Menu de choix d'un actif. Les options sont les identifiants (stables) : le choix reste
    le même après un enregistrement, même si le nom ou le statut de l'actif change."""
    par_id = {a["id"]: a for a in actifs}

    def nommer(i):
        a = par_id[i]
        return f"{a['compte']} — {a['nom']}"

    if st.session_state.get(cle) not in par_id:
        st.session_state.pop(cle, None)
    return par_id[conteneur.selectbox(libelle, list(par_id), format_func=nommer, key=cle)]


def camembert(donnees: dict, titre: str, couleurs=None):
    if not donnees:
        st.info(f"{titre} : pas encore de données.")
        return
    df = pd.DataFrame({"Libellé": list(donnees), "Valeur": list(donnees.values())})
    fig = px.pie(df, names="Libellé", values="Valeur", title=titre, hole=0.45,
                 color="Libellé", color_discrete_map=couleurs or {})
    fig.update_traces(textinfo="percent+label", textposition="inside", insidetextorientation="horizontal",
                      hovertemplate="%{label} : %{value:,.0f} €")
    fig.update_layout(showlegend=True, legend=dict(orientation="h", y=-0.05),
                      uniformtext_minsize=10, uniformtext_mode="hide",
                      margin=dict(t=50, b=10, l=10, r=10), height=380)
    st.plotly_chart(fig, width="stretch")


# --- Barre latérale ------------------------------------------------------------

st.sidebar.title("📊 Mon Patrimoine")
NOM_ENTREPRISE = "🎓 " + entreprise.lire_params(conn)["nom"]
page = st.sidebar.radio(
    "Menu",
    ["Tableau de bord", "Mes enveloppes", "Comptes et actifs", "Opérations",
     "Valorisations assurance-vie", "Conformité charia", "Purification", "Impôts",
     "Synchronisation", "Import CSV", NOM_ENTREPRISE, "Paramètres"],
)
st.sidebar.caption("Vos données restent sur votre ordinateur "
                   f"(fichier `{db.CHEMIN_DB.name}` dans le dossier `donnees`).")

if db.lire_meta(conn, "demo") == "1":
    st.warning("**Mode démonstration** : les chiffres affichés sont **fictifs**. "
               "Quand vous êtes prêt, allez dans « Paramètres » → « Tout effacer » "
               "pour saisir vos vrais comptes.")


# --- Page : tableau de bord ----------------------------------------------------

def page_tableau_de_bord():
    st.title("Tableau de bord")

    actifs = db.lister_actifs(conn)
    if not actifs:
        st.info("Bienvenue ! Commencez par **charger les données d'exemple** pour découvrir "
                "l'application, ou créez vos comptes dans « Comptes et actifs ».")
        if st.button("Charger les données d'exemple (fictives)", type="primary"):
            demo.charger_demo(conn)
            st.rerun()
        return

    col_btn, col_info = st.columns([1, 3])
    with col_btn:
        if st.button("🔄 Actualiser les prix", type="primary"):
            with st.spinner("Récupération des prix sur CoinGecko…"):
                try:
                    n, introuvables = prix.actualiser_prix(conn)
                    st.success(f"{n} prix mis à jour.")
                    if introuvables:
                        st.warning("Identifiants CoinGecko introuvables : "
                                   + ", ".join(introuvables)
                                   + ". Corrigez-les dans « Comptes et actifs ».")
                except prix.ErreurPrix as e:
                    st.error(str(e))
    with col_info:
        prix_connus = db.lire_prix(conn)
        if db.lire_meta(conn, "demo_prix") == "1":
            st.caption("Prix crypto : **prix d'exemple fictifs**. Cliquez sur « Actualiser les prix » "
                       "pour les remplacer par les vrais cours.")
        elif prix_connus:
            derniere = max(m for _, m in prix_connus.values())
            st.caption(f"Prix crypto mis à jour le {derniere}.")

    positions = calculs.calculer_positions(conn)
    t = calculs.totaux(positions)
    aujourd_hui = date.today()

    c1, c2, c3, c4 = st.columns(4)
    c1.metric("Valeur totale", eur(t["valeur_eur"], 0))
    c2.metric("Argent investi (net)", eur(t["investi_eur"], 0))
    c3.metric("Plus-value latente", eur(t["plus_value_latente_eur"], 0),
              pct(t["performance_pct"]))
    c4.metric("Investi ce trimestre",
              eur(calculs.investi_depuis(conn, calculs.debut_trimestre(aujourd_hui)), 0),
              help="Achats + versements (frais compris) moins ventes et retraits, "
                   "depuis le début du trimestre en cours.")

    part = calculs.part_conforme_pct(positions)
    purif = charia.bilan_purification(conn, aujourd_hui.year)
    c5, c6, c7, c8 = st.columns(4)
    c5.metric("Investi cette année",
              eur(calculs.investi_depuis(conn, date(aujourd_hui.year, 1, 1)), 0))
    c6.metric("Plus-values réalisées", eur(t["plus_value_realisee_eur"], 0),
              help="Gains (ou pertes) déjà encaissés lors de vos ventes.")
    c7.metric("Part « Conforme »", "—" if part is None else f"{part:.0f} %".replace(".", ","),
              help="Part de la valeur du patrimoine jugée « Conforme » par le moteur de règles "
                   "(ou par un statut que vous avez imposé). Détail : page « Conformité charia ».")
    c8.metric(f"Reste à purifier ({aujourd_hui.year})", eur(purif["reste_eur"]),
              help="Part des revenus de l'année (dividendes, intérêts…) à donner en aumône, "
                   "moins ce que vous avez déjà versé. Détail : page « Purification ».")
    if purif["nb_a_determiner"]:
        st.caption(f"⚠️ {purif['nb_a_determiner']} revenu(s) dont la part à purifier reste à "
                   "déterminer : voir la page « Purification ».")

    if t["nb_sans_valeur"]:
        st.warning(f"{t['nb_sans_valeur']} actif(s) sans valeur connue : ils ne sont pas comptés "
                   "dans les totaux. Voir les alertes sous le tableau.")

    g1, g2 = st.columns(2)
    with g1:
        camembert(calculs.repartition(positions, "categorie"), "Par type d'actif")
    with g2:
        camembert(calculs.repartition(positions, "enveloppe"), "Par enveloppe fiscale")
    g3, g4 = st.columns(2)
    with g3:
        camembert(calculs.repartition(positions, "plateforme"), "Par plateforme")
    with g4:
        camembert(calculs.repartition(positions, "statut_charia"), "Statut charia",
                  COULEURS_CHARIA)

    st.subheader("Mes positions")
    lignes = []
    for p in sorted(positions, key=lambda p: -(p.valeur_eur or 0)):
        if p.quantite == 0 and p.investi_eur == 0 and not p.valeur_eur:
            continue
        lignes.append({
            "Actif": p.nom,
            "Compte": p.compte,
            "Type": p.categorie,
            "Quantité": qte(p.quantite) if p.mode == "quantite" else "",
            "Prix de revient unitaire": eur(p.pru_eur) if p.pru_eur is not None else "",
            "Prix actuel": eur(p.prix_unitaire_eur) if p.mode == "quantite" else "",
            "Investi": eur(p.investi_eur),
            "Valeur": eur(p.valeur_eur),
            "Plus-value": eur(p.plus_value_latente_eur),
            "Perf.": pct(p.performance_pct),
            "Charia": p.statut_charia,
        })
    if lignes:
        st.dataframe(pd.DataFrame(lignes), hide_index=True, width="stretch")

    alertes = [(p.nom, a) for p in positions for a in p.alertes]
    if alertes:
        with st.expander(f"⚠️ Alertes ({len(alertes)})", expanded=True):
            for nom, a in alertes:
                st.write(f"**{nom}** : {a}")

    points = calculs.apports_cumules(conn)
    if points:
        st.subheader("Évolution de l'argent investi")
        df = pd.DataFrame(points, columns=["Date", "Investi net (€)"])
        df["Date"] = pd.to_datetime(df["Date"])
        fig = px.area(df, x="Date", y="Investi net (€)")
        fig.update_traces(line_shape="hv")
        fig.update_layout(height=300, margin=dict(t=10, b=10, l=10, r=10))
        st.plotly_chart(fig, width="stretch")


# --- Page : comptes et actifs --------------------------------------------------

def page_comptes_actifs():
    st.title("Comptes et actifs")
    st.markdown("Un **compte** = une enveloppe chez une plateforme : un contrat d'assurance-vie, "
                "un PEA, un compte-titres (CTO), un compte crypto… "
                "Un **actif** = ce que vous détenez dans ce compte (Bitcoin, un fonds…).")

    with st.expander("➕ Ajouter un compte", expanded=not db.lister_comptes(conn)):
        plateforme = st.selectbox("Plateforme", db.PLATEFORMES, key="nouvelle_plateforme")
        with st.form("nouveau_compte", clear_on_submit=True):
            c1, c2 = st.columns(2)
            nom = c1.text_input("Nom du compte", placeholder="ex. Linxea Avenir 2, PEA Fortuneo…",
                                help="Un nom différent pour chaque contrat ou compte.")
            type_defaut = db.ENVELOPPE_PAR_PLATEFORME.get(plateforme, "Autre")
            type_compte = c2.selectbox("Enveloppe fiscale", db.TYPES_COMPTE,
                                       index=db.TYPES_COMPTE.index(type_defaut),
                                       help="Détermine comment ce compte est imposé.")
            c3, c4 = st.columns(2)
            ouverture = c3.date_input("Date d'ouverture", value=None, format="DD/MM/YYYY",
                                      min_value=date(1980, 1, 1), max_value=date.today(),
                                      help="Indispensable pour l'assurance-vie (8 ans) et le "
                                           "PEA (5 ans). Elle figure sur vos relevés.")
            etranger = c4.checkbox("Compte détenu à l'étranger (à déclarer : 3916 / 3916-bis)",
                                   value=plateforme in db.PLATEFORMES_ETRANGERES,
                                   help="Plateforme établie hors de France. Pré-coché pour Kraken, "
                                        "SwissBorg, OKX et Trade Republic : vérifiez pour votre cas.")
            if st.form_submit_button("Créer le compte", type="primary"):
                try:
                    db.ajouter_compte(conn, nom or plateforme, plateforme, type_compte,
                                      ouverture.isoformat() if ouverture else None, etranger)
                    st.success("Compte créé.")
                    st.rerun()
                except Exception as e:
                    st.error("Un compte porte déjà ce nom." if "UNIQUE" in str(e) else str(e))

    comptes = db.lister_comptes(conn)
    if not comptes:
        return

    st.subheader("Mes comptes")
    st.dataframe(pd.DataFrame([{
        "Compte": c["nom"], "Plateforme": c["plateforme"], "Enveloppe": c["type"],
        "Ouvert le": pd.to_datetime(c["date_ouverture"]).strftime("%d/%m/%Y")
        if c["date_ouverture"] else "—",
        "Ancienneté": (f"{db.annees_depuis(c['date_ouverture']):.1f} ans".replace(".", ",")
                       if c["date_ouverture"] else "—"),
        "À l'étranger": "Oui" if c["etranger"] else "Non",
    } for c in comptes]), hide_index=True, width="stretch")

    with st.expander("✏️ Modifier un compte"):
        par_id = {c["id"]: c for c in comptes}
        cid = st.selectbox("Compte", list(par_id), format_func=lambda i: par_id[i]["nom"],
                           key="compte_a_modifier")
        c = par_id[cid]
        with st.form(f"modifier_compte_{cid}"):
            c1, c2 = st.columns(2)
            type_compte = c1.selectbox("Enveloppe fiscale", db.TYPES_COMPTE,
                                       index=db.TYPES_COMPTE.index(c["type"])
                                       if c["type"] in db.TYPES_COMPTE else 0)
            ouverture = c2.date_input(
                "Date d'ouverture", format="DD/MM/YYYY", min_value=date(1980, 1, 1),
                max_value=date.today(),
                value=date.fromisoformat(c["date_ouverture"]) if c["date_ouverture"] else None)
            c3, c4 = st.columns(2)
            etranger = c3.checkbox("Compte détenu à l'étranger", value=bool(c["etranger"]))
            versements = c4.number_input(
                "PEA : total des versements (€)", min_value=0.0,
                value=float(c["versements_eur"]) if c["versements_eur"] is not None else None,
                placeholder="estimé d'après vos achats",
                help="Montant affiché sur votre espace client. Sert à suivre le plafond de "
                     "150 000 €. Laissez vide pour une estimation.")
            if st.form_submit_button("Enregistrer", type="primary"):
                db.modifier_compte(conn, cid, type=type_compte,
                                   date_ouverture=ouverture.isoformat() if ouverture else None,
                                   etranger=etranger, versements_eur=versements)
                st.success("Compte modifié.")
                st.rerun()

    with st.expander("➕ Ajouter un actif", expanded=not db.lister_actifs(conn)):
        mode = st.radio("Comment connaissez-vous sa valeur ?", list(db.MODES),
                        format_func=db.MODES.get, horizontal=True,
                        help="Crypto : quantité × prix. Assurance-vie : vous recopiez la valeur "
                             "affichée sur votre espace client Linxea.")
        with st.form("nouvel_actif", clear_on_submit=True):
            c1, c2, c3 = st.columns(3)
            compte = c1.selectbox("Compte", comptes, format_func=lambda c: c["nom"])
            nom = c2.text_input("Nom de l'actif", placeholder="ex. Bitcoin, Fonds euros…")
            categorie = c3.selectbox("Catégorie", db.CATEGORIES,
                                     index=0 if mode == "quantite" else 5)
            source, cg_id, prix_manuel, symbole, ticker = "manuel", None, None, None, None
            if mode == "quantite":
                c4, c5 = st.columns(2)
                symbole = c4.text_input("Symbole", placeholder="ex. BTC")
                source = c5.selectbox("Prix", list(db.SOURCES_PRIX), format_func=db.SOURCES_PRIX.get)
                c6, c7, c8 = st.columns(3)
                cg_id = c6.text_input("Crypto : identifiant CoinGecko",
                                      placeholder="vide = deviné d'après le symbole")
                ticker = c7.text_input("ETF / action : code Yahoo Finance",
                                       placeholder="ex. ISWD.L, MC.PA",
                                       help="Cherchez l'ETF sur finance.yahoo.com : le code est "
                                            "entre parenthèses. Suffixe de la Bourse : .PA Paris, "
                                            ".AS Amsterdam, .DE Allemagne, .L Londres.")
                prix_manuel = c8.number_input("Sinon : prix unitaire en €",
                                              min_value=0.0, value=0.0, format="%.6f")
            note = st.text_input("Note (facultatif)")
            st.caption("Le statut charia se renseigne ensuite dans la page « Conformité charia ».")
            if st.form_submit_button("Créer l'actif", type="primary"):
                if not nom.strip():
                    st.error("Donnez un nom à l'actif.")
                else:
                    if mode == "quantite" and source == "coingecko" and not cg_id:
                        cg_id = prix.SYMBOLES_CONNUS.get((symbole or "").strip().upper())
                        if not cg_id:
                            st.error("Symbole inconnu : indiquez l'identifiant CoinGecko "
                                     "(voir l'aide dans la page Paramètres).")
                            st.stop()
                    try:
                        db.ajouter_actif(conn, compte["id"], nom, categorie, mode, symbole, source,
                                         cg_id, prix_manuel or None, note=note or None,
                                         ticker=ticker)
                        st.success("Actif créé.")
                        st.rerun()
                    except ValueError as e:
                        st.error(str(e))
                    except Exception:
                        st.error("Cet actif existe déjà dans ce compte.")

    actifs = db.lister_actifs(conn)
    if actifs:
        st.subheader("Mes actifs")
        st.dataframe(pd.DataFrame([{
            "Compte": a["compte"], "Actif": a["nom"], "Symbole": a["symbole"] or "",
            "Catégorie": a["categorie"], "Valeur": db.MODES[a["mode"]],
            "Prix": (db.SOURCES_PRIX[a["source_prix"]].split(" (")[0].replace("Automatique — ", "Auto ")
                     + (f" ({a['coingecko_id'] or a['ticker']})"
                        if a["source_prix"] != "manuel" else "")) if a["mode"] == "quantite" else "",
            "Charia": a["statut_charia"], "Note": a["note"] or "",
        } for a in actifs]), hide_index=True, width="stretch")

        st.subheader("Modifier un actif")
        a = choisir_actif(st, "Actif", actifs, "actif_a_modifier")
        with st.form(f"modifier_{a['id']}"):
            note = st.text_input("Note", value=a["note"] or "")
            champs = {"note": note or None}
            if a["mode"] == "quantite":
                src = st.selectbox("Prix", list(db.SOURCES_PRIX), format_func=db.SOURCES_PRIX.get,
                                   index=list(db.SOURCES_PRIX).index(a["source_prix"]))
                c3, c4, c5 = st.columns(3)
                cg = c3.text_input("Identifiant CoinGecko", value=a["coingecko_id"] or "")
                tk = c4.text_input("Code Yahoo Finance", value=a["ticker"] or "")
                pm = c5.number_input("Prix manuel (€)", min_value=0.0,
                                     value=float(a["prix_manuel_eur"] or 0.0), format="%.6f")
                champs.update(source_prix=src, coingecko_id=cg.strip().lower() or None,
                              ticker=tk.strip().upper() or None, prix_manuel_eur=pm or None)
            b1, b2 = st.columns([1, 5])
            if b1.form_submit_button("Enregistrer", type="primary"):
                db.modifier_actif(conn, a["id"], **champs)
                st.success("Modifications enregistrées.")
                st.rerun()
            if b2.form_submit_button("🗑️ Supprimer cet actif et ses opérations"):
                db.supprimer_actif(conn, a["id"])
                st.rerun()

    with st.expander("🗑️ Supprimer un compte"):
        c = st.selectbox("Compte à supprimer", comptes, format_func=lambda c: c["nom"])
        confirmer = st.checkbox(f"Je confirme : supprimer « {c['nom']} » avec tous ses actifs "
                                "et opérations")
        if st.button("Supprimer le compte", disabled=not confirmer):
            db.supprimer_compte(conn, c["id"])
            st.rerun()


# --- Page : opérations ---------------------------------------------------------

def page_operations():
    st.title("Opérations")
    actifs = db.lister_actifs(conn)
    if not actifs:
        st.info("Créez d'abord un actif dans « Comptes et actifs ».")
        return

    st.subheader("Ajouter une opération")
    c0, c00 = st.columns(2)
    a = choisir_actif(c0, "Actif", actifs, "actif_operation")
    av = a["mode"] == "valeur"
    type_op = c00.selectbox(
        "Type", db.TYPES_OPERATION[a["mode"]],
        format_func=lambda t: "Dividende réinvesti" if av and t == "revenu" else t.capitalize(),
        help=("« Dividende réinvesti » : dividende indiqué sur votre relevé d'assurance-vie. "
              "Il sert seulement au calcul de la purification." if av else
              "« Revenu » : dividende, récompense de staking ou intérêt reçu."))
    with st.form("nouvelle_operation", clear_on_submit=True):
        jour = st.date_input("Date", value=date.today(), format="DD/MM/YYYY")
        quantite, nature, frais = 0.0, None, 0.0
        if type_op == "revenu" and av:
            st.caption("Le dividende est déjà compris dans la valeur du support : il ne compte "
                       "pas comme un versement. Saisissez-le pour calculer la part à purifier.")
            c1, c2 = st.columns(2)
            nature = c1.selectbox("Nature", list(db.NATURES_REVENU_AV),
                                  format_func=db.NATURES_REVENU.get)
            montant = c2.number_input("Montant du dividende en €", min_value=0.0, format="%.2f")
        elif type_op == "revenu":
            c1, c2, c3 = st.columns(3)
            nature = c1.selectbox("Nature du revenu", list(db.NATURES_REVENU),
                                  format_func=db.NATURES_REVENU.get)
            montant = c2.number_input("Valeur reçue en €", min_value=0.0, format="%.2f")
            quantite = c3.number_input(f"Jetons reçus ({a['symbole'] or 'unités'}), si payé en jetons",
                                       min_value=0.0, format="%.8f",
                                       help="Laissez 0 pour un dividende versé en euros.")
        elif a["mode"] == "quantite":
            c3, c4, c5 = st.columns(3)
            quantite = c3.number_input(f"Quantité ({a['symbole'] or 'unités'})",
                                       min_value=0.0, format="%.8f")
            montant = c4.number_input("Montant total en € (hors frais)", min_value=0.0,
                                      format="%.2f")
            frais = c5.number_input("Frais en €", min_value=0.0, format="%.2f")
            if a["enveloppe"] == "Crypto":
                natures = db.NATURES_ACHAT if type_op == "achat" else db.NATURES_VENTE
                nature = st.radio("Payé avec…" if type_op == "achat" else "Vendu contre…",
                                  list(natures), format_func=natures.get, horizontal=True,
                                  help="Important pour les impôts : seul un retour en euros est "
                                       "imposable. Pour un échange BTC → SOL, saisissez une VENTE "
                                       "de BTC « contre une autre crypto » et un ACHAT de SOL "
                                       "« payé avec une autre crypto », avec la valeur en euros.")
        else:
            c3, c4 = st.columns(2)
            montant = c3.number_input("Montant en €", min_value=0.0, format="%.2f")
            frais = 0.0
        note = st.text_input("Note (facultatif)")
        if st.form_submit_button("Ajouter", type="primary"):
            try:
                db.ajouter_operation(conn, a["id"], jour.isoformat(), type_op, montant, quantite,
                                     frais, note or None, nature)
                st.success("Opération ajoutée.")
                st.rerun()
            except ValueError as e:
                st.error(str(e))

    ops = db.lister_operations(conn)
    if ops:
        st.subheader("Historique")
        df = pd.DataFrame([{
            "N°": o["id"], "Date": pd.to_datetime(o["date"]).strftime("%d/%m/%Y"),
            "Compte": o["compte"], "Actif": o["actif"],
            "Type": (f"Revenu — {db.NATURES_REVENU.get(o['nature'], '?').split(' (')[0].lower()}"
                     if o["type"] == "revenu" else
                     f"{o['type'].capitalize()} (échange crypto)" if o["nature"] == "crypto"
                     else o["type"].capitalize()),
            "Quantité": qte(o["quantite"]) if o["mode"] == "quantite" else "",
            "Montant": eur(o["montant_eur"]), "Frais": eur(o["frais_eur"]),
            "Note": o["note"] or "",
        } for o in ops])
        st.dataframe(df, hide_index=True, width="stretch")
        with st.expander("🗑️ Supprimer une opération"):
            o = st.selectbox("Opération", ops, format_func=lambda o: (
                f"n°{o['id']} — {o['date']} — {o['actif']} — {o['type']} {eur(o['montant_eur'])}"))
            if st.button("Supprimer cette opération"):
                db.supprimer_operation(conn, o["id"])
                st.rerun()


# --- Page : valorisations ------------------------------------------------------

def page_valorisations():
    st.title("Valorisations assurance-vie")
    st.markdown("Linxea ne propose pas d'accès automatique. Une fois par mois, ouvrez votre "
                "espace client et **recopiez la valeur de chaque support** (fonds euros, "
                "unités de compte). C'est l'affaire de 5 minutes.")
    actifs = [a for a in db.lister_actifs(conn) if a["mode"] == "valeur"]
    if not actifs:
        st.info("Créez d'abord un support d'assurance-vie dans « Comptes et actifs » "
                "(option « Valeur saisie »).")
        return
    with st.form("nouvelle_valo", clear_on_submit=True):
        c1, c2, c3 = st.columns(3)
        a = c1.selectbox("Support", actifs, format_func=lambda a: f"{a['compte']} — {a['nom']}")
        jour = c2.date_input("Date du relevé", value=date.today(), format="DD/MM/YYYY")
        valeur = c3.number_input("Valeur en €", min_value=0.0, format="%.2f")
        if st.form_submit_button("Enregistrer", type="primary"):
            db.ajouter_valorisation(conn, a["id"], jour.isoformat(), valeur)
            st.success("Valorisation enregistrée.")
            st.rerun()

    valos = db.lister_valorisations(conn)
    if valos:
        df = pd.DataFrame([{"Date": v["date"], "Support": v["actif"], "Valeur": v["valeur_eur"]}
                           for v in valos])
        df["Date"] = pd.to_datetime(df["Date"])
        fig = px.line(df.sort_values("Date"), x="Date", y="Valeur", color="Support", markers=True)
        fig.update_layout(height=300, margin=dict(t=10, b=10, l=10, r=10))
        st.plotly_chart(fig, width="stretch")
        st.dataframe(pd.DataFrame([{
            "Date": pd.to_datetime(v["date"]).strftime("%d/%m/%Y"), "Compte": v["compte"],
            "Support": v["actif"], "Valeur": eur(v["valeur_eur"])} for v in valos]),
            hide_index=True, width="stretch")
        with st.expander("🗑️ Supprimer une valorisation"):
            v = st.selectbox("Valorisation", valos,
                             format_func=lambda v: f"{v['date']} — {v['actif']} — {eur(v['valeur_eur'])}")
            if st.button("Supprimer"):
                db.supprimer_valorisation(conn, v["id"])
                st.rerun()


# --- Page : conformité charia ------------------------------------------------

LIBELLES_REPONSE = {"inconnu": "Je ne sais pas", "oui": "Oui", "non": "Non"}
SANS_STATUT_IMPOSE = "— Calculé automatiquement —"
ORDRE_PROBLEMES = ["Non conforme", "À vérifier", "Non évalué", "Conforme"]
NON_RENSEIGNE = "— Non renseigné —"


def page_conformite():
    st.title("Conformité charia")
    st.caption("L'application applique **vos** règles aux informations que vous renseignez. "
               "Elle ne rend aucun avis religieux : en cas de doute, demandez à une personne "
               "qualifiée, puis imposez le statut en notant sa réponse.")
    actifs = db.lister_actifs(conn)
    if not actifs:
        st.info("Créez d'abord vos actifs dans « Comptes et actifs ».")
        return
    regles = charia.lire_regles(conn)
    vue, analyse, onglet_regles = st.tabs(["Vue d'ensemble", "Analyser un actif", "Mes règles"])

    with vue:
        verdicts = [(a, charia.evaluer_actif(conn, a, regles)) for a in actifs]
        positions = {p.actif_id: p for p in calculs.calculer_positions(conn)}
        cols = st.columns(5)
        for col, statut in zip(cols, db.STATUTS_CHARIA[1:] + ["Non évalué"]):
            n = sum(1 for _, v in verdicts if v.statut == statut)
            col.metric(f"{ICONES_STATUT[statut]} {statut}", n)
        part = calculs.part_conforme_pct(list(positions.values()))
        cols[4].metric("Part conforme (valeur)",
                       "—" if part is None else f"{part:.0f} %".replace(".", ","))
        st.dataframe(pd.DataFrame([{
            "Statut": f"{ICONES_STATUT[v.statut]} {v.statut}",
            "Actif": a["nom"], "Compte": a["compte"],
            "Valeur": eur(positions[a["id"]].valeur_eur, 0),
            "Origine": v.origine.capitalize(),
            "Points à voir": v.resume,
        } for a, v in sorted(verdicts, key=lambda av: ORDRE_PROBLEMES.index(av[1].statut))]),
            hide_index=True, width="stretch")
        st.caption(f"Référentiel : {regles['referentiel']} — dette ≤ {regles['seuil_dette']:g} %, "
                   f"liquidités à intérêt ≤ {regles['seuil_liquidites']:g} %, "
                   f"revenus non conformes ≤ {regles['seuil_revenus']:g} %.")

    with analyse:
        c1, c2 = st.columns(2)
        a = choisir_actif(c1, "Actif à analyser", actifs, "actif_a_analyser")
        fiche = db.lire_fiche(conn, a["id"]) or {}
        type_defaut = fiche.get("type_analyse") or db.TYPE_ANALYSE_PAR_CATEGORIE.get(
            a["categorie"], "libre")
        type_analyse = c2.selectbox("Type de fiche", list(db.TYPES_ANALYSE),
                                    index=list(db.TYPES_ANALYSE).index(type_defaut),
                                    format_func=db.TYPES_ANALYSE.get, key=f"type_{a['id']}")
        anciennes = fiche.get("reponses", {}) if fiche.get("type_analyse") == type_analyse else {}

        with st.form(f"fiche_{a['id']}_{type_analyse}"):
            reponses = {}
            questions = charia.questions_pour(type_analyse, a["categorie"])
            if type_analyse == "fonds_euros":
                st.info("Pas de question : selon les règles usuelles, un fonds euros n'est pas "
                        "conforme car il est adossé à des obligations (intérêts). Si une personne "
                        "qualifiée vous a donné un autre avis, imposez le statut ci-dessous.")
            elif type_analyse == "libre":
                st.info("Pas de critère automatique pour ce type d'actif : imposez le statut "
                        "ci-dessous en expliquant pourquoi.")
            for cle, libelle, genre, aide in questions:
                k = f"q_{a['id']}_{type_analyse}_{cle}"
                if genre == "choix":
                    actuelle = anciennes.get(cle) or "inconnu"
                    actuelle = actuelle if actuelle in charia.REPONSES else "non"
                    reponses[cle] = st.radio(libelle, charia.REPONSES, horizontal=True,
                                             index=charia.REPONSES.index(actuelle),
                                             format_func=LIBELLES_REPONSE.get, help=aide or None,
                                             key=k)
                elif genre == "pourcentage":
                    v = anciennes.get(cle)
                    reponses[cle] = st.number_input(libelle, min_value=0.0, max_value=100.0,
                                                    value=None if v in (None, "") else float(v),
                                                    step=0.1, format="%.1f", help=aide or None,
                                                    placeholder="non renseigné", key=k)
                elif genre == "activite":
                    options = [NON_RENSEIGNE, charia.AUCUNE_ACTIVITE] + charia.ACTIVITES
                    actuelle = anciennes.get(cle) or NON_RENSEIGNE
                    choix = st.selectbox(libelle, options, index=options.index(actuelle)
                                         if actuelle in options else 0, help=aide or None, key=k)
                    reponses[cle] = None if choix == NON_RENSEIGNE else choix
            if type_analyse == "entreprise":
                st.caption("Où trouver ces chiffres ? Les applications **Zoya** ou **Musaffa** "
                           "les affichent pour la plupart des actions cotées.")

            st.markdown("---")
            c3, c4 = st.columns(2)
            source = c3.text_input("Source des informations", value=fiche.get("source") or "",
                                   placeholder="ex. Zoya, rapport annuel 2025, site du projet…")
            options_statut = [SANS_STATUT_IMPOSE] + db.STATUTS_CHARIA
            force = c4.selectbox("Imposer un statut (facultatif)", options_statut,
                                 index=options_statut.index(fiche.get("statut_force") or
                                                            SANS_STATUT_IMPOSE),
                                 help="À utiliser si une personne qualifiée vous a donné un avis.")
            justification = st.text_area("Justification du statut imposé",
                                         value=fiche.get("justification") or "",
                                         placeholder="ex. Avis de l'imam X du 12/03/2026…")
            if st.form_submit_button("Enregistrer la fiche", type="primary"):
                try:
                    charia.enregistrer_fiche(
                        conn, a["id"], type_analyse, reponses,
                        None if force == SANS_STATUT_IMPOSE else force,
                        justification if force != SANS_STATUT_IMPOSE else None, source)
                    st.success("Fiche enregistrée.")
                    st.rerun()
                except ValueError as e:
                    st.error(str(e))

        verdict = charia.evaluer_actif(conn, a, regles)
        st.subheader(f"Verdict : {ICONES_STATUT[verdict.statut]} {verdict.statut}")
        if verdict.origine == "imposé":
            st.write(f"**Statut imposé** — {verdict.justification}")
            st.caption(f"Ce que donnerait le calcul automatique : {verdict.statut_calcule}.")
        for c in verdict.criteres:
            st.write(f"{charia.SYMBOLES[c.resultat]} **{c.libelle}** — {c.detail}")
        if fiche and fiche.get("date_maj"):
            st.caption(f"Fiche mise à jour le {fiche['date_maj']}"
                       + (f" — source : {fiche['source']}" if fiche.get("source") else ""))
        if fiche and st.button("Supprimer cette fiche"):
            db.supprimer_fiche(conn, a["id"])
            charia.recalculer_tout(conn)
            st.rerun()

    with onglet_regles:
        st.write("Les règles appliquées à **tous** vos actifs. Les valeurs par défaut sont "
                 "celles de la norme AAOIFI. Modifiez-les si vous suivez un autre référentiel.")
        with st.form("regles"):
            referentiel = st.text_input("Nom de votre référentiel", value=regles["referentiel"])
            c1, c2, c3 = st.columns(3)
            dette = c1.number_input("Dette à intérêt max (%)", 0.0, 100.0,
                                    float(regles["seuil_dette"]), 1.0)
            liquidites = c2.number_input("Liquidités à intérêt max (%)", 0.0, 100.0,
                                         float(regles["seuil_liquidites"]), 1.0)
            revenus = c3.number_input("Revenus non conformes max (%)", 0.0, 100.0,
                                      float(regles["seuil_revenus"]), 0.5)
            exclues = st.multiselect("Activités exclues", charia.ACTIVITES,
                                     default=[x for x in regles["activites_exclues"]
                                              if x in charia.ACTIVITES])
            staking = st.radio("Revenus de staking", list(charia.TRAITEMENTS_STAKING),
                               index=list(charia.TRAITEMENTS_STAKING).index(regles["staking"]),
                               format_func=charia.TRAITEMENTS_STAKING.get)
            if st.form_submit_button("Enregistrer mes règles", type="primary"):
                try:
                    charia.enregistrer_regles(conn, {
                        "referentiel": referentiel.strip() or charia.REGLES_DEFAUT["referentiel"],
                        "seuil_dette": dette, "seuil_liquidites": liquidites,
                        "seuil_revenus": revenus, "activites_exclues": exclues,
                        "staking": staking})
                    st.success("Règles enregistrées : tous les statuts ont été recalculés.")
                    st.rerun()
                except ValueError as e:
                    st.error(str(e))
        if st.button("Revenir aux règles AAOIFI par défaut"):
            charia.enregistrer_regles(conn, dict(charia.REGLES_DEFAUT))
            st.rerun()


# --- Page : purification ---------------------------------------------------------

def page_purification():
    st.title("Purification")
    st.markdown("La **purification** consiste à donner en aumône la part non conforme de vos "
                "revenus : intérêts reçus, part non conforme des dividendes… Ce n'est pas la "
                "zakat, qui se calcule à part.")
    annees = sorted({int(o["date"][:4]) for o in db.lister_operations(conn)
                     if o["type"] == "revenu"} | {date.today().year}, reverse=True)
    annee = st.selectbox("Année", annees)
    b = charia.bilan_purification(conn, annee)

    c1, c2, c3, c4 = st.columns(4)
    c1.metric("Revenus perçus", eur(b["revenus_eur"]))
    c2.metric("À purifier", eur(b["a_purifier_eur"]))
    c3.metric("Déjà versé", eur(b["verse_eur"]))
    c4.metric("Reste à purifier", eur(b["reste_eur"]))
    if b["nb_a_determiner"]:
        st.warning(f"{b['nb_a_determiner']} revenu(s) dont la part à purifier reste à déterminer "
                   "(colonne « Taux » vide) : complétez la fiche de l'actif ou vos règles. "
                   "Ils ne sont pas comptés dans « À purifier ».")

    if b["lignes"]:
        st.dataframe(pd.DataFrame([{
            "Date": pd.to_datetime(l.date).strftime("%d/%m/%Y"), "Actif": l.actif,
            "Nature": db.NATURES_REVENU.get(l.nature, l.nature),
            "Montant": eur(l.montant_eur),
            "Taux": "" if l.taux_pct is None else f"{l.taux_pct:g} %".replace(".", ","),
            "À purifier": eur(l.a_purifier_eur), "Explication": l.explication,
        } for l in b["lignes"]]), hide_index=True, width="stretch")
    else:
        st.info("Aucun revenu enregistré pour cette année. Ajoutez vos dividendes, récompenses "
                "de staking et intérêts dans « Opérations » (type « Revenu »).")
    st.caption("Assurance-vie : les dividendes ne vous sont pas versés, ils sont réinvestis. "
               "Recopiez ceux indiqués sur votre relevé dans « Opérations » → type "
               "« Dividende réinvesti ».")

    st.subheader("J'ai versé une purification")
    with st.form("nouvelle_purification", clear_on_submit=True):
        c1, c2, c3 = st.columns(3)
        jour = c1.date_input("Date", value=date.today(), format="DD/MM/YYYY")
        montant = c2.number_input("Montant versé (€)", min_value=0.0, format="%.2f")
        note = c3.text_input("Bénéficiaire (facultatif)", placeholder="ex. association…")
        if st.form_submit_button("Enregistrer", type="primary"):
            try:
                db.ajouter_purification(conn, jour.isoformat(), montant, note or None)
                st.success("Versement enregistré.")
                st.rerun()
            except ValueError as e:
                st.error(str(e))
    versements = db.lister_purifications(conn)
    if versements:
        st.dataframe(pd.DataFrame([{
            "Date": pd.to_datetime(v["date"]).strftime("%d/%m/%Y"),
            "Montant": eur(v["montant_eur"]), "Bénéficiaire": v["note"] or ""}
            for v in versements]), hide_index=True, width="stretch")
        with st.expander("🗑️ Supprimer un versement"):
            v = st.selectbox("Versement", versements,
                             format_func=lambda v: f"{v['date']} — {eur(v['montant_eur'])}")
            if st.button("Supprimer ce versement"):
                db.supprimer_purification(conn, v["id"])
                st.rerun()


# --- Page : mes enveloppes ------------------------------------------------------

def page_enveloppes():
    st.title("Mes enveloppes")
    st.markdown("Chaque enveloppe a ses règles fiscales. Les dates d'ouverture comptent : "
                "**5 ans** pour le PEA, **8 ans** pour l'assurance-vie.")
    positions = calculs.calculer_positions(conn)
    par_env = {}
    for p in positions:
        r = par_env.setdefault(p.enveloppe, {"valeur": 0.0, "investi": 0.0})
        r["investi"] += p.investi_eur
        r["valeur"] += p.valeur_eur or 0.0
    if not par_env:
        st.info("Créez d'abord vos comptes dans « Comptes et actifs ».")
        return
    cols = st.columns(max(len(par_env), 1))
    for col, (env, r) in zip(cols, sorted(par_env.items(), key=lambda kv: -kv[1]["valeur"])):
        col.metric(env, eur(r["valeur"], 0), eur(r["valeur"] - r["investi"], 0) + " de gains")

    st.subheader("PEA")
    peas = fiscal.etat_pea(conn)
    if not peas:
        st.info("Pas encore de PEA. Le délai de 5 ans court dès l'ouverture : ouvrir tôt, même "
                "avec peu, « prend date ». Pour un investisseur halal : les ETF islamiques courants "
                "ne sont pas éligibles au PEA, il se construit avec des actions européennes en "
                "direct.")
    for p in peas:
        with st.container(border=True):
            st.markdown(f"**{p['compte']}**")
            if not p["date_ouverture"]:
                st.warning("Date d'ouverture manquante : renseignez-la dans « Comptes et actifs ».")
                continue
            c1, c2, c3 = st.columns(3)
            c1.metric("Ancienneté", f"{p['anciennete_ans']:.1f} ans".replace(".", ","))
            c2.metric("Valeur", eur(p["valeur_eur"], 0), eur(p["gains_eur"], 0) + " de gains")
            c3.metric("Versements" + (" (estimés)" if p["versements_estimes"] else ""),
                      eur(p["versements_eur"], 0),
                      f"reste {eur(p['plafond_restant_eur'], 0)} avant le plafond",
                      delta_color="off")
            st.progress(min(p["anciennete_ans"] / 5, 1.0),
                        text="✅ Plus de 5 ans : gains exonérés d'impôt sur le revenu"
                        if p["plus_de_5_ans"] else
                        f"5 ans le {p['date_5_ans'].strftime('%d/%m/%Y')} : ne rien retirer avant")

    st.subheader("Assurances-vie")
    contrats = fiscal.contrats_av(conn)
    if not contrats:
        st.info("Pas encore de contrat d'assurance-vie.")
    for c in contrats:
        with st.container(border=True):
            st.markdown(f"**{c.compte}**")
            if not c.date_ouverture:
                st.warning("Date d'ouverture manquante : renseignez-la dans « Comptes et actifs ».")
            c1, c2, c3 = st.columns(3)
            c1.metric("Ancienneté", "—" if c.anciennete_ans is None
                      else f"{c.anciennete_ans:.1f} ans".replace(".", ","))
            c2.metric("Valeur", eur(c.valeur_eur, 0))
            c3.metric("Versements nets", eur(c.versements_eur, 0),
                      eur(c.gains_eur, 0) + " de gains")
            if c.date_ouverture:
                st.progress(min(c.anciennete_ans / 8, 1.0),
                            text="✅ Plus de 8 ans : abattement annuel sur les gains retirés"
                            if c.plus_de_8_ans else
                            f"8 ans le {c.date_8_ans.strftime('%d/%m/%Y')}")
            if not c.complet:
                st.caption("⚠️ Un support n'a pas de valorisation : la valeur est incomplète.")

    st.subheader("Comptes à l'étranger")
    etr = fiscal.comptes_etrangers(conn)
    if etr:
        st.dataframe(pd.DataFrame([{"Compte": e["compte"], "Plateforme": e["plateforme"],
                                    "Formulaire annuel": e["formulaire"]} for e in etr]),
                     hide_index=True, width="stretch")
        st.caption("À déclarer chaque année avec la déclaration de revenus, même sans opération.")
    else:
        st.write("Aucun compte marqué « à l'étranger ».")


# --- Page : impôts -----------------------------------------------------------------

def page_impots():
    st.title("Impôts")
    st.warning("**Aide au calcul, pas un conseil fiscal.** Les règles et les taux changent : "
               "vérifiez les paramètres, comparez avec les IFU de vos banques, et faites "
               "relire par un expert-comptable en cas de doute.")
    params = fiscal.lire_params(conn)
    annees = sorted({int(o["date"][:4]) for o in db.lister_operations(conn)}
                    | {date.today().year}, reverse=True)
    annee = st.selectbox("Revenus de l'année", annees,
                         help="La déclaration se fait au printemps de l'année suivante "
                              "(ex. revenus 2026 déclarés en 2027).")
    t_recap, t_crypto, t_cto, t_av, t_conseils, t_params = st.tabs(
        ["Récapitulatif", "Crypto", "CTO et dividendes", "Assurance-vie", "Conseils",
         "Mes paramètres"])

    with t_recap:
        crypto = fiscal.bilan_crypto(conn, annee, params)
        cto = fiscal.bilan_cto(conn, annee)
        comp = fiscal.comparer_pfu_bareme(conn, annee, params)
        rev = fiscal.revenus_annee(conn, annee)
        ps = (cto["imposable_eur"] + rev["dividendes_eur"] + rev["interets_eur"]) \
            * params["taux_ps"] / 100
        c1, c2, c3 = st.columns(3)
        c1.metric("Crypto : impôt estimé", eur(crypto["impot_estime_eur"]),
                  help="Flat tax (impôt + prélèvements sociaux) sur la plus-value nette.")
        c2.metric("CTO et revenus : impôt estimé",
                  eur(min(comp["pfu_eur"], comp["bareme_eur"]) + ps),
                  help="Impôt sur le revenu (option la moins chère) + prélèvements sociaux. "
                       "Une partie est souvent déjà prélevée à la source par votre banque.")
        c3.metric("Comptes à l'étranger à déclarer", len(fiscal.comptes_etrangers(conn)))
        if not crypto["complet"]:
            st.error("Calcul crypto incomplet : il manque la valeur du portefeuille pour au "
                     "moins une vente. Voir l'onglet « Crypto ».")
        lignes = fiscal.recapitulatif(conn, annee, params)
        if lignes:
            for l in lignes:
                with st.container(border=True):
                    c1, c2 = st.columns([1, 3])
                    montant = "" if l["montant_eur"] is None else f" : **{eur(l['montant_eur'], 0)}**"
                    c1.markdown(f"**Case {l['case']}**{montant}  \n:gray[{l['formulaire']}]")
                    c2.write(l["detail"])
            st.caption("Les montants se déclarent arrondis à l'euro. Les cases indiquées sont "
                       "celles des formulaires habituels : vérifiez-les sur le formulaire de "
                       "l'année.")
        else:
            st.info("Rien à déclarer pour cette année d'après vos opérations.")

    with t_crypto:
        st.markdown("**Méthode officielle** : à chaque vente **contre des euros**, "
                    "plus-value = prix de vente − frais − *prix total d'acquisition* × prix de "
                    "vente ÷ *valeur de tout votre portefeuille crypto* au moment de la vente. "
                    "Les échanges entre cryptos ne sont pas imposés. Si le total de vos ventes de "
                    f"l'année ne dépasse pas {params['franchise_crypto']:.0f} €, tout est exonéré.")
        b = fiscal.bilan_crypto(conn, annee, params)
        c1, c2, c3, c4 = st.columns(4)
        c1.metric("Total des ventes", eur(b["total_cessions_eur"]))
        c2.metric("Plus-value nette", eur(b["plus_value_nette_eur"]))
        c3.metric("Imposable", "Exonéré" if b["exonere"] and b["cessions"]
                  else eur(b["imposable_eur"]))
        c4.metric("Impôt estimé", eur(b["impot_estime_eur"]))
        if b["cessions"]:
            st.dataframe(pd.DataFrame([{
                "Date": pd.to_datetime(c.date).strftime("%d/%m/%Y"), "Actif": c.actif,
                "Compte": c.compte, "Prix de vente": eur(c.prix_cession_eur),
                "Frais": eur(c.frais_eur),
                "Valeur du portefeuille": eur(c.valeur_portefeuille_eur, 0),
                "Origine de la valeur": c.source_valeur,
                "Prix d'acquisition total": eur(c.prix_acquisition_avant_eur, 0),
                "Plus-value": eur(c.plus_value_eur),
            } for c in b["cessions"]]), hide_index=True, width="stretch")
            st.caption("Ces colonnes correspondent aux lignes du formulaire 2086 (une colonne "
                       "par vente).")
        else:
            st.info("Aucune vente de crypto contre des euros cette année.")

        manquants = fiscal.prix_historiques_manquants(conn)
        if manquants:
            st.subheader("Valeurs manquantes")
            st.write(f"Il manque {len(manquants)} prix historique(s) pour calculer la valeur du "
                     "portefeuille à la date de certaines ventes. Deux solutions :")
            st.markdown("**1. Les télécharger depuis CoinGecko** (gratuit, limité à environ un an "
                        "d'historique ; environ 3 secondes par prix).")
            if st.button(f"Télécharger jusqu'à 20 prix historiques"):
                barre = st.progress(0.0)
                ok, erreurs = 0, []
                for k, (cg, jour) in enumerate(manquants[:20]):
                    try:
                        p = prix.recuperer_prix_historique(cg, date.fromisoformat(jour))
                        if p is not None:
                            db.enregistrer_prix_historique(conn, cg, jour, p)
                            ok += 1
                        else:
                            erreurs.append(f"{cg} au {jour}")
                    except prix.ErreurPrix as e:
                        erreurs.append(str(e))
                        break
                    barre.progress((k + 1) / min(len(manquants), 20))
                    time.sleep(2.5)       # respecte la limite gratuite de CoinGecko
                st.success(f"{ok} prix téléchargé(s).")
                if erreurs:
                    st.warning("Non trouvés : " + ", ".join(erreurs[:10]) + ". Saisissez la "
                               "valeur du portefeuille à la main (solution 2).")
        cessions_toutes = [c for c in fiscal.cessions_crypto(conn)]
        if cessions_toutes:
            st.markdown("**2. Saisir vous-même la valeur du portefeuille** à la date d'une vente "
                        "(valeur de TOUTES vos cryptos, toutes plateformes et portefeuilles, juste "
                        "avant la vente). Elle a priorité sur le calcul automatique.")
            par_id = {c.operation_id: c for c in cessions_toutes}
            with st.form("valeur_portefeuille"):
                c1, c2 = st.columns(2)
                oid = c1.selectbox("Vente", list(par_id), format_func=lambda i: (
                    f"{par_id[i].date} — {par_id[i].actif} — {eur(par_id[i].prix_cession_eur)}"))
                valeur = c2.number_input("Valeur du portefeuille (€)", min_value=0.0,
                                         value=None, format="%.2f",
                                         placeholder="vide = calcul automatique")
                if st.form_submit_button("Enregistrer", type="primary"):
                    db.enregistrer_valeur_portefeuille(conn, oid, valeur or None)
                    st.rerun()

    with t_cto:
        b = fiscal.bilan_cto(conn, annee)
        c1, c2, c3 = st.columns(3)
        c1.metric("Plus-value nette de l'année", eur(b["plus_value_nette_eur"]))
        c2.metric("Moins-values anciennes utilisées", eur(b["moins_values_imputees_eur"]))
        c3.metric("Imposable", eur(b["imposable_eur"]))
        if b["cessions"]:
            st.dataframe(pd.DataFrame([{
                "Date": pd.to_datetime(c.date).strftime("%d/%m/%Y"), "Actif": c.actif,
                "Compte": c.compte, "Prix de vente net": eur(c.prix_cession_net_eur),
                "Prix de revient (moyen)": eur(c.prix_revient_eur),
                "Plus-value": eur(c.plus_value_eur)} for c in b["cessions"]]),
                hide_index=True, width="stretch")
        if b["reports"]:
            st.write("**Moins-values reportables** (utilisables pendant 10 ans) :")
            st.dataframe(pd.DataFrame([{"Année": r["annee"], "Reste": eur(r["montant_eur"]),
                                        "Utilisable jusqu'en": r["expire_apres"]}
                                       for r in b["reports"]]), hide_index=True)
        comp = fiscal.comparer_pfu_bareme(conn, annee, params)
        st.subheader("Flat tax ou barème progressif ?")
        if comp["base_eur"] <= 0:
            st.write("Pas de revenu de placement imposable cette année.")
        else:
            c1, c2 = st.columns(2)
            c1.metric("Flat tax (12,8 %)", eur(comp["pfu_eur"]))
            c2.metric(f"Barème (tranche {params['tmi']} %)", eur(comp["bareme_eur"]))
            st.write("👉 **" + ("Le barème progressif (case 2OP)" if comp["meilleur"] == "bareme"
                               else "La flat tax") + f"** est l'option la moins chère, de "
                     f"{eur(comp['ecart_eur'])}. Le choix vaut pour tous les revenus de "
                     "placement du foyer de l'année. Les prélèvements sociaux sont dus dans "
                     "les deux cas.")

    with t_av:
        contrats = fiscal.contrats_av(conn)
        if not contrats:
            st.info("Pas de contrat d'assurance-vie.")
        else:
            utilise = fiscal.abattement_av_utilise(conn, annee)
            restant = max(fiscal.abattement_av(params) - utilise, 0.0)
            st.write(f"Abattement annuel ({'couple' if params['situation'] == 'couple' else 'seul'}) : "
                     f"**{eur(fiscal.abattement_av(params), 0)}**, déjà utilisé cette année "
                     f"(estimation) : {eur(utilise, 0)}, **reste {eur(restant, 0)}**. Il est "
                     "partagé entre tous les contrats de plus de 8 ans.")
            st.subheader("Simuler un retrait")
            par_nom = {c.compte: c for c in contrats}
            with st.form("simulation_av"):
                c1, c2 = st.columns(2)
                nom = c1.selectbox("Contrat", list(par_nom))
                montant = c2.number_input("Montant à retirer (€)", min_value=0.0,
                                          value=1_000.0, step=500.0)
                lancer = st.form_submit_button("Calculer", type="primary")
            c = par_nom[nom]
            sim = fiscal.simuler_rachat_av(c, montant, params, restant)
            c1, c2, c3, c4 = st.columns(4)
            c1.metric("Part de gains", eur(sim["gains_eur"]),
                      help="Seule cette part est imposée ; le reste est votre capital.")
            c2.metric("Impôt sur le revenu", eur(sim["impot_revenu_eur"]))
            c3.metric("Prélèvements sociaux", eur(sim["prelevements_sociaux_eur"]))
            c4.metric("Total", eur(sim["total_eur"]))
            if c.plus_de_8_ans:
                st.success(f"Ce contrat a plus de 8 ans : vous pouvez retirer jusqu'à "
                           f"**{eur(fiscal.rachat_sans_impot_sur_le_revenu(c, restant), 0)}** "
                           "cette année sans impôt sur le revenu.")
            elif c.date_8_ans:
                st.info(f"Ce contrat aura 8 ans le {c.date_8_ans.strftime('%d/%m/%Y')} : "
                        "avant, la part de gains est taxée à 12,8 % + prélèvements sociaux.")
            st.caption("Simplifications : versements ≤ 150 000 € ; sur le fonds euros, les "
                       "prélèvements sociaux sont en général déjà prélevés chaque année (le "
                       "montant réel sera alors plus faible).")

    with t_conseils:
        st.markdown("Pistes **légales** pour payer moins, calculées avec vos chiffres. "
                    "Rien n'est automatique : c'est vous qui décidez.")
        for k in fiscal.conseils(conn, annee if annee == date.today().year else None,
                                 params=params):
            with st.container(border=True):
                icone = "🔴" if k["priorite"] == 0 else "⭐" if k["priorite"] == 1 else "💡"
                titre = f"{icone} **{k['titre']}**"
                if k["gain_eur"]:
                    titre += f" — économie possible : environ {eur(k['gain_eur'], 0)}"
                st.markdown(titre)
                st.write(k["texte"])

    with t_params:
        st.info(fiscal.AVERTISSEMENT_TAUX)
        with st.form("params_fiscaux"):
            c1, c2 = st.columns(2)
            situation = c1.radio("Situation", ["couple", "seul"], horizontal=True,
                                 index=0 if params["situation"] == "couple" else 1,
                                 format_func={"couple": "Marié ou pacsé",
                                              "seul": "Célibataire"}.get)
            tmi = c2.selectbox("Tranche marginale d'imposition (TMI)", [0, 11, 30, 41, 45],
                               index=[0, 11, 30, 41, 45].index(params["tmi"]),
                               format_func=lambda t: f"{t} %",
                               help="Indiquée sur votre avis d'impôt (« taux marginal »).")
            c3, c4, c5, c6 = st.columns(4)
            ir = c3.number_input("Flat tax : impôt (%)", 0.0, 100.0, float(params["taux_ir_pfu"]))
            ps = c4.number_input("Prélèvements sociaux (%)", 0.0, 100.0, float(params["taux_ps"]))
            ps_av = c5.number_input("Prél. sociaux assurance-vie (%)", 0.0, 100.0,
                                    float(params["taux_ps_av"]))
            av8 = c6.number_input("Assurance-vie > 8 ans (%)", 0.0, 100.0,
                                  float(params["taux_ir_av_8ans"]))
            if st.form_submit_button("Enregistrer", type="primary"):
                try:
                    fiscal.enregistrer_params(conn, {**params, "situation": situation, "tmi": tmi,
                                                     "taux_ir_pfu": ir, "taux_ps": ps,
                                                     "taux_ps_av": ps_av, "taux_ir_av_8ans": av8})
                    st.success("Paramètres enregistrés.")
                    st.rerun()
                except ValueError as e:
                    st.error(str(e))


# --- Page : import CSV ---------------------------------------------------------

def page_import():
    st.title("Import CSV")
    st.markdown(
        "Pour saisir beaucoup d'opérations d'un coup :\n"
        "1. Téléchargez le **modèle** ci-dessous et ouvrez-le dans Excel.\n"
        "2. Remplissez une ligne par opération. Les colonnes `compte` et `actif` doivent "
        "correspondre **exactement** aux noms créés dans « Comptes et actifs ».\n"
        "3. Enregistrez en **CSV** puis déposez le fichier ici.\n\n"
        "Types possibles : `achat`, `vente`, `revenu` (crypto, actions), `versement`, `retrait`, "
        "`valorisation` (assurance-vie). Pour un `revenu`, remplissez la colonne `nature` : "
        "`dividende`, `staking`, `interet` ou `autre`. Pour un `achat` ou une `vente` de crypto, "
        "la colonne `nature` vaut `euros` (par défaut) ou `crypto` s'il s'agit d'un échange "
        "entre cryptos.\n\n"
        "Si une seule ligne contient une erreur, **rien n'est importé** : corrigez puis "
        "recommencez."
    )
    st.download_button("📄 Télécharger le modèle CSV", importer.MODELE_CSV.encode("utf-8-sig"),
                       "modele_operations.csv", "text/csv")
    fichier = st.file_uploader("Déposez votre fichier CSV", type=["csv"])
    if fichier and st.button("Importer", type="primary"):
        n, erreurs = importer.importer_csv(conn, fichier.getvalue())
        if erreurs:
            st.error("Aucune opération importée. Corrigez ces lignes :")
            for e in erreurs:
                st.write("• " + e)
        else:
            st.success(f"{n} ligne(s) importée(s).")
    st.info("Pour **Kraken**, **OKX** et **SwissBorg**, utilisez plutôt le menu "
            "« Synchronisation » : il lit directement leurs données.")


# --- Page : synchronisation ---------------------------------------------------

PLATEFORMES_SYNCHRO = {"Kraken": ["Connexion API (recommandé)", "Fichier d'export (ledgers.csv)"],
                       "OKX": ["Connexion API"],
                       "SwissBorg": ["Fichier d'export (relevé de compte)"]}

GUIDE_CLE = {
    "Kraken": """
1. Connectez-vous sur **kraken.com** depuis un ordinateur (pas l'application Kraken).
2. Cliquez sur votre profil (en haut à droite) → **Settings** → **API** → **Create API key**
   (« Créer une clé API »).
3. Nom de la clé : `Mon Patrimoine`.
4. Dans les permissions, cochez **uniquement** :
   - **Query Funds** (consulter les fonds) ;
   - **Query Ledger Entries** (consulter l'historique du grand livre).

   ⚠️ **Ne cochez surtout pas** « Deposit », « Withdraw », « Create & Modify Orders »
   ni « Cancel/Close Orders ». Ainsi, même volée, la clé ne permet ni de trader ni de retirer.
5. Cliquez sur **Generate key**. Kraken affiche la **clé** (API Key) et le **secret**
   (Private Key) : copiez-les ci-dessous. Le secret n'est montré qu'une fois.
""",
    "OKX": """
1. Connectez-vous sur **okx.com** (ou dans l'application OKX).
2. Profil → **API** → **Créer une clé API V5**.
3. Nom : `Mon Patrimoine`. Choisissez une **phrase secrète** (passphrase) et notez-la.
4. Permissions : cochez **uniquement « Lecture »** (Read). ⚠️ **Pas** « Trading » ni « Retrait ».
5. Validez (code par e-mail ou SMS). OKX affiche la **clé** et le **secret** : copiez-les
   ci-dessous avec votre phrase secrète.

Limite d'OKX : l'historique des ordres n'est disponible que sur **les 3 derniers mois**.
Synchronisez donc au moins une fois par trimestre.
""",
}

GUIDE_FICHIER = {
    "Kraken": "Sur **kraken.com** : profil → **Documents** → **Exports** → **Create export** → "
              "type **Ledgers**, toutes les dates, format CSV. Téléchargez le fichier ZIP, "
              "décompressez-le (clic droit → Extraire tout), puis déposez ici le fichier "
              "`ledgers.csv`.",
    "SwissBorg": "Dans l'**application SwissBorg** : profil → **Documents** (ou « Relevés ») → "
                 "**Relevé de compte** (Account statement) → toute la période, format **Excel**. "
                 "Le fichier arrive par e-mail : enregistrez-le, puis déposez-le ici.",
}


def _afficher_plan(plan, compte):
    st.subheader("Aperçu avant importation")
    c1, c2, c3, c4 = st.columns(4)
    c1.metric("Opérations à importer", len(plan.operations))
    c2.metric("Déjà importées", plan.deja_importees)
    c3.metric("À saisir à la main", len(plan.a_completer))
    c4.metric("Transferts à vérifier", len(plan.transferts))
    if plan.avant_debut:
        st.caption(f"{plan.avant_debut} mouvement(s) antérieur(s) à la date de début ont été "
                   "laissés de côté.")
    if plan.operations:
        libelles = {"euros": "contre euros", "crypto": "échange crypto"}
        st.dataframe(pd.DataFrame([{
            "Date": pd.to_datetime(o.date).strftime("%d/%m/%Y"), "Actif": o.symbole,
            "Type": o.type_op + (f" ({libelles.get(o.nature, db.NATURES_REVENU.get(o.nature, o.nature))})"
                                 if o.nature else ""),
            "Quantité": qte(o.quantite),
            "Montant": ("≈ " if o.estimee else "") + eur(o.montant_eur),
            "Frais": eur(o.frais_eur), "Détail": o.note} for o in plan.operations]),
            hide_index=True, width="stretch", height=min(400, 38 + 35 * len(plan.operations)))
        if any(o.estimee for o in plan.operations):
            st.caption("≈ : valeur en euros estimée avec le cours du jour (CoinGecko ou cours "
                       "déduit de vos autres échanges du même jour).")
        if plan.nouveaux_actifs:
            st.info("Actifs qui seront créés dans « " + compte["nom"] + " » : "
                    + ", ".join(plan.nouveaux_actifs) + ". Pensez ensuite à les analyser dans "
                    "« Conformité charia ».")
    if plan.a_completer:
        with st.expander(f"⚠️ {len(plan.a_completer)} mouvement(s) à saisir à la main"):
            st.write("L'application n'a pas pu les convertir. Saisissez-les dans « Opérations » "
                     "si nécessaire :")
            for d, texte in plan.a_completer[:200]:
                st.write(f"• {pd.to_datetime(d).strftime('%d/%m/%Y')} — {texte}")
    if plan.transferts:
        with st.expander(f"🔁 {len(plan.transferts)} transfert(s) de crypto à vérifier"):
            st.markdown(
                "Ce sont des cryptos **reçues sur** ou **envoyées depuis** ce compte. Elles ne "
                "sont pas importées automatiquement, car l'application ne sait pas d'où elles "
                "viennent :\n"
                "- **entre deux de vos comptes** (ex. SwissBorg → Kraken) : enregistrez une "
                "« vente » (échange crypto) sur le compte de départ et un « achat » (échange "
                "crypto) sur le compte d'arrivée, du même montant (votre prix de revient). "
                "Ce n'est pas imposable ;\n"
                "- **achetées ailleurs** : enregistrez un « achat » avec votre prix d'achat "
                "d'origine ;\n"
                "- **reçues gratuitement** (airdrop) : enregistrez un « revenu » (nature « autre »).\n\n"
                "Ils ne seront plus signalés après cette importation.")
            st.dataframe(pd.DataFrame([{
                "Date": pd.to_datetime(t.date).strftime("%d/%m/%Y"),
                "Sens": "Reçu" if t.genre == "depot" else "Envoyé",
                "Crypto": (t.recu or t.donne)[0], "Quantité": qte((t.recu or t.donne)[1]),
                "Détail": t.detail} for t in plan.transferts]), hide_index=True, width="stretch")
    if plan.operations or plan.transferts:
        if st.button(f"✅ Importer {len(plan.operations)} opération(s)", type="primary"):
            n = synchro.executer(conn, plan)
            charia.recalculer_tout(conn)
            st.session_state.pop("synchro_plan", None)
            st.session_state["synchro_message"] = f"{n} opération(s) importée(s) dans « {compte['nom']} »."
            st.rerun()
    else:
        st.success("Tout est déjà à jour : rien de nouveau à importer.")


def _afficher_soldes(lignes):
    st.subheader("Vérification des soldes")
    if not lignes:
        st.write("Aucune crypto sur ce compte.")
        return
    st.dataframe(pd.DataFrame([{
        "": "✅" if l["ok"] else "⚠️", "Crypto": l["symbole"],
        "Selon la plateforme": qte(l["plateforme"]), "Selon l'application": qte(l["application"]),
        "Écart": qte(l["ecart"])} for l in lignes]), hide_index=True, width="stretch")
    if all(l["ok"] for l in lignes):
        st.success("Les quantités correspondent à celles de la plateforme.")
    else:
        st.warning("Un écart vient en général d'un transfert ou d'une opération saisie à la main "
                   "en double. Vérifiez les opérations de cette crypto.")


def page_synchronisation():
    st.title("Synchronisation")
    st.markdown("Récupérez automatiquement vos opérations **Kraken**, **OKX** et **SwissBorg**. "
                "Les clés utilisées sont **en lecture seule** : l'application peut lire votre "
                "historique, jamais trader ni retirer. **Rien n'est enregistré avant votre "
                "confirmation**, et une opération n'est jamais importée deux fois.")
    if "synchro_message" in st.session_state:
        st.success(st.session_state.pop("synchro_message"))
    comptes = [c for c in db.lister_comptes(conn)
               if c["plateforme"] in PLATEFORMES_SYNCHRO and c["type"] == "Crypto"]
    if not comptes:
        st.info("Créez d'abord un compte de plateforme Kraken, OKX ou SwissBorg (enveloppe Crypto) "
                "dans « Comptes et actifs ».")
        return
    par_id = {c["id"]: c for c in comptes}
    cid = st.selectbox("Compte", list(par_id), format_func=lambda i: (
        f"{par_id[i]['nom']} ({par_id[i]['plateforme']})"), key="synchro_compte")
    compte = par_id[cid]
    plateforme = compte["plateforme"]
    derniere = db.lire_meta(conn, f"synchro:{cid}")
    st.caption("Dernière synchronisation : " + (
        pd.to_datetime(derniere).strftime("%d/%m/%Y à %H:%M") if derniere else "jamais"))

    with st.expander("Options"):
        depuis = st.date_input(
            "Importer seulement à partir du", value=None, format="DD/MM/YYYY",
            key=f"synchro_depuis_{cid}",
            help="Utile si vous avez déjà saisi à la main vos anciennes opérations : choisissez "
                 "le lendemain de la dernière opération saisie, pour éviter les doublons.")
        nature = st.radio(
            "Les rendements « Earn » / « Smart Yield » sont des :", list(synchro.NATURES_RENDEMENT),
            format_func=synchro.NATURES_RENDEMENT.get, horizontal=True, key=f"synchro_nature_{cid}",
            help="Détermine la purification : un intérêt est purifié à 100 %. Les récompenses "
                 "de staking Kraken sont toujours classées « staking ».")
    depuis_iso = depuis.isoformat() if depuis else None

    methodes = PLATEFORMES_SYNCHRO[plateforme]
    methode = st.radio("Méthode", methodes, horizontal=True, key=f"synchro_methode_{cid}") \
        if len(methodes) > 1 else methodes[0]

    mouvements, soldes = None, None
    if methode.startswith("Connexion API"):
        cle = cles.lire(conn, cid)
        if not cle:
            st.subheader("1. Créer une clé API en lecture seule")
            st.markdown(GUIDE_CLE[plateforme])
            st.subheader("2. L'enregistrer ici")
            with st.form(f"cle_{cid}"):
                cle_api = st.text_input("Clé (API Key)")
                secret = st.text_input("Secret (Private Key / Secret Key)", type="password")
                if plateforme == "OKX":
                    phrase = st.text_input("Phrase secrète (Passphrase)", type="password")
                    domaine = st.radio("Votre compte OKX", list(synchro.DOMAINES_OKX),
                                       format_func=synchro.DOMAINES_OKX.get)
                if st.form_submit_button("Enregistrer la clé", type="primary"):
                    if not cle_api.strip() or not secret.strip() or \
                            (plateforme == "OKX" and not phrase.strip()):
                        st.error("Renseignez tous les champs.")
                    else:
                        donnees = {"cle": cle_api.strip(), "secret": secret.strip()}
                        if plateforme == "OKX":
                            donnees.update(phrase=phrase.strip(), domaine=domaine)
                        ou = cles.enregistrer(conn, cid, donnees)
                        st.session_state["synchro_message"] = f"Clé enregistrée dans {ou}."
                        st.rerun()
            st.caption(f"La clé sera rangée dans {cles.emplacement()}. Elle ne quitte jamais "
                       "votre ordinateur, sauf pour interroger la plateforme.")
            return
        client = (synchro.ClientKraken(cle["cle"], cle["secret"]) if plateforme == "Kraken" else
                  synchro.ClientOKX(cle["cle"], cle["secret"], cle["phrase"],
                                    cle.get("domaine", "https://eea.okx.com")))
        st.caption(f"🔑 Clé enregistrée ({cle['cle'][:6]}…) dans {cles.emplacement()}.")
        b1, b2, b3 = st.columns(3)
        recuperer = b1.button("🔄 Récupérer l'historique", type="primary")
        verifier = b2.button("⚖️ Vérifier les soldes")
        if b3.button("🗑️ Supprimer la clé"):
            cles.supprimer(conn, cid)
            st.session_state.pop("synchro_plan", None)
            st.rerun()
        try:
            if recuperer:
                barre = st.progress(0.0, text=f"Lecture de l'historique {plateforme}…")

                def avancer(fait, total):
                    barre.progress(min(fait / total, 1.0) if total else 1.0,
                                   text=f"Lecture de l'historique {plateforme}… ({fait}/{total})")
                if plateforme == "Kraken":
                    mouvements = synchro.mouvements_kraken(client.ledger(avancer))
                else:
                    mouvements = synchro.mouvements_okx(client.historique(avancer), nature)
                barre.empty()
            if verifier:
                with st.spinner("Lecture des soldes…"):
                    soldes = client.soldes()
        except synchro.ErreurSynchro as e:
            st.error(str(e))
    else:
        st.markdown(GUIDE_FICHIER[plateforme])
        types = ["csv"] if plateforme == "Kraken" else ["xlsx", "xls", "csv"]
        fichier = st.file_uploader("Fichier d'export", type=types, key=f"synchro_fichier_{cid}")
        if fichier is not None and st.button("Analyser le fichier", type="primary"):
            try:
                if plateforme == "Kraken":
                    mouvements = synchro.mouvements_kraken(synchro.lire_csv_kraken(fichier.getvalue()))
                else:
                    mouvements = synchro.mouvements_swissborg(
                        synchro.lire_export_swissborg(fichier.getvalue(), fichier.name), nature)
            except synchro.ErreurSynchro as e:
                st.error(str(e))
            except Exception as e:
                st.error(f"Fichier illisible ({e.__class__.__name__}). Vérifiez qu'il s'agit bien "
                         "de l'export demandé.")

    if mouvements is not None:
        with st.spinner("Préparation : recherche des cours en euros manquants…"):
            valorisateur = synchro.Valorisateur(conn, cid)
            plan = synchro.planifier(conn, cid, mouvements, valorisateur, depuis_iso)
        if valorisateur.erreur:
            st.warning(valorisateur.erreur)
        st.session_state["synchro_plan"] = (cid, plan)
    if soldes is not None:
        _afficher_soldes(synchro.comparer_soldes(conn, cid, soldes))

    enregistre = st.session_state.get("synchro_plan")
    if enregistre and enregistre[0] == cid:
        _afficher_plan(enregistre[1], compte)


# --- Page : entreprise (EVC Academy) ------------------------------------------

GUIDE_STRIPE = """
Une **clé restreinte** (« restricted key ») ne donne accès qu'à ce que vous choisissez : ici,
la **lecture** de vos paiements. Elle ne permet ni de rembourser, ni de virer de l'argent.

1. Connectez-vous sur **dashboard.stripe.com**.
2. **Développeurs** (en bas à gauche, ou en haut à droite) → **Clés API** →
   **Créer une clé restreinte**.
3. Choisissez « Créer une clé pour votre propre usage », nom : `Mon Patrimoine`.
4. Laissez **tout sur « Aucun »**, sauf ces 4 lignes, à mettre sur **« Lecture »** :
   - **Balance** (Solde) ;
   - **Charges** (Paiements / Charges et remboursements) ;
   - **Disputes** (Litiges) ;
   - **Payouts** (Virements).
5. Cliquez sur **Créer la clé**, puis copiez-la : elle commence par **`rk_live_`**.

💡 **Avant le lancement**, vous pouvez faire tout cela en **mode test** (bouton « Mode test »
en haut du tableau de bord Stripe) : la clé commence alors par `rk_test_`, et vos paiements
de test sont rangés à part, effaçables d'un clic.
"""

CHECKLIST_DEMARRAGE = """
1. **Autorisation de cumul d'activités** — en tant qu'agent public (CHU), une activité
   accessoire comme l'enseignement ou la formation est en principe possible, mais **elle doit
   être autorisée par votre employeur avant de commencer**. Demandez-la par écrit à la
   direction des affaires médicales.
2. **Créer la micro-entreprise** sur **formalites.entreprise.gouv.fr** (gratuit). Activité
   à décrire : formation / préparation aux examens en ligne. Demandez au moment de la
   création si votre activité relève des **BNC** (libérale) ou des **BIC** : cela change les
   taux. Pensez à demander l'**ACRE** si vous y avez droit.
3. **Compte bancaire dédié** : obligatoire si le chiffre d'affaires dépasse 10 000 € deux
   années de suite, mais conseillé dès le départ. Un second compte à votre nom dans une
   banque en ligne suffit pour une micro-entreprise ; un compte « pro » n'est pas obligatoire.
4. **Stripe** : relier ce compte bancaire pour les virements.
5. **Mentions légales** : sur le site et les factures, « TVA non applicable, art. 293 B du
   CGI » tant que vous êtes en franchise de TVA ; conditions générales de vente ; droit de
   rétractation.
6. **Livre des recettes** : obligatoire, il est tenu ici automatiquement (onglet dédié).
7. **Assurance responsabilité civile professionnelle** : recommandée pour une activité de
   formation.
"""


def page_entreprise():
    params = entreprise.lire_params(conn)
    st.title(f"🎓 {params['nom']}")
    st.caption("Suivi des paiements, livre des recettes, URSSAF et impôts de votre activité. "
               "Ces chiffres sont **séparés** de votre patrimoine personnel. Aide au suivi, pas "
               "une comptabilité certifiée ni un conseil fiscal.")
    if "entreprise_message" in st.session_state:
        st.success(st.session_state.pop("entreprise_message"))
    annee = st.selectbox("Année", entreprise.annees(conn), key="entreprise_annee")
    onglets = st.tabs(["Tableau de bord", "Stripe", "Livre des recettes", "Saisie manuelle",
                       "URSSAF et impôts", "Réglages", "Avant de démarrer"])

    with onglets[0]:
        s = entreprise.synthese(conn, annee)
        c1, c2, c3, c4 = st.columns(4)
        c1.metric("Chiffre d'affaires", eur(s["chiffre_affaires_eur"]),
                  help="Ventes encaissées − remboursements − litiges perdus. C'est ce montant "
                       "qui se déclare (frais Stripe NON déduits).")
        c2.metric("Ventes", s["ventes"])
        c3.metric("Frais Stripe", eur(s["frais_stripe_eur"]))
        c4.metric("Net encaissé", eur(s["net_encaisse_eur"]),
                  help="Chiffre d'affaires − frais Stripe.")
        c5, c6, c7, c8 = st.columns(4)
        c5.metric("Remboursements", eur(s["remboursements_eur"]))
        c6.metric("Litiges", eur(s["litiges_eur"]))
        c7.metric("Dépenses", eur(s["depenses_eur"]),
                  help="En micro-entreprise, les dépenses ne se déduisent pas : l'abattement "
                       "forfaitaire les remplace. Les suivre reste utile pour connaître votre "
                       "vrai bénéfice.")
        c8.metric("Viré vers la banque", eur(s["vire_banque_eur"]))
        mois = ["Janv.", "Févr.", "Mars", "Avr.", "Mai", "Juin", "Juil.", "Août", "Sept.", "Oct.",
                "Nov.", "Déc."]
        fig = px.bar(pd.DataFrame({"Mois": mois, "Chiffre d'affaires": list(s["par_mois"].values())}),
                     x="Mois", y="Chiffre d'affaires", title=f"Chiffre d'affaires par mois ({annee})")
        fig.update_traces(hovertemplate="%{x} : %{y:,.2f} €", marker_color="#2E7D6B")
        fig.update_layout(height=330, margin=dict(t=50, b=10, l=10, r=10), yaxis_title="€")
        st.plotly_chart(fig, width="stretch")
        g1, g2 = st.columns(2)
        with g1:
            camembert({k: v for k, v in s["par_zone"].items() if v > 0}, "Clients par zone")
        with g2:
            se = entreprise.seuils(conn, annee, params)
            st.markdown("**Seuils de l'année**")
            st.progress(min(max(se["chiffre_affaires_eur"], 0) / se["seuil_tva"], 1.0),
                        text=f"Franchise de TVA : {eur(se['chiffre_affaires_eur'], 0)} sur "
                             f"{eur(se['seuil_tva'], 0)}")
            st.progress(min(max(se["chiffre_affaires_eur"], 0) / se["seuil_ca"], 1.0),
                        text=f"Plafond de la micro-entreprise : {eur(se['chiffre_affaires_eur'], 0)}"
                             f" sur {eur(se['seuil_ca'], 0)}")
            st.progress(min(max(se["ventes_ue_eur"], 0) / 10_000, 1.0),
                        text=f"Ventes à des particuliers de l'UE hors France : "
                             f"{eur(se['ventes_ue_eur'], 0)} sur 10 000 €")
            if se["alerte_tva"]:
                st.warning("Vous approchez du seuil de franchise de TVA : au-delà, il faudra "
                           "facturer la TVA. Parlez-en à un expert-comptable.")
            if se["alerte_ue"]:
                st.warning("Ventes en ligne à des particuliers de l'UE proches de 10 000 € : "
                           "au-delà, la TVA du pays du client peut s'appliquer (guichet OSS).")
            if se["alerte_ca"]:
                st.warning("Vous approchez du plafond de la micro-entreprise.")
            st.caption("Clients hors Union européenne (Maghreb, Afrique, Moyen-Orient…) : la TVA "
                       "française ne s'applique en principe pas aux services en ligne vendus à "
                       "des particuliers hors UE.")

    with onglets[1]:
        cle = cles.lire(conn, "stripe")
        derniere = db.lire_meta(conn, "synchro:stripe") or db.lire_meta(conn, "synchro:stripe_test")
        st.caption("Dernière récupération : " + (
            pd.to_datetime(derniere).strftime("%d/%m/%Y à %H:%M") if derniere else "jamais"))
        if not cle:
            st.subheader("1. Créer une clé Stripe en lecture seule")
            st.markdown(GUIDE_STRIPE)
            st.subheader("2. L'enregistrer ici")
            with st.form("cle_stripe"):
                saisie = st.text_input("Clé restreinte (rk_live_… ou rk_test_…)", type="password")
                if st.form_submit_button("Enregistrer la clé", type="primary"):
                    try:
                        entreprise.ClientStripe(saisie)          # vérifie le format
                        ou = cles.enregistrer(conn, "stripe", {"cle": saisie.strip()})
                        st.session_state["entreprise_message"] = f"Clé enregistrée dans {ou}."
                        st.rerun()
                    except entreprise.ErreurStripe as e:
                        st.error(str(e))
        else:
            test = entreprise.mode_test(cle["cle"])
            source = "stripe_test" if test else "stripe"
            if test:
                st.info("🧪 **Clé de test** : les paiements récupérés sont ceux du mode test de "
                        "Stripe. Ils sont rangés à part et peuvent être effacés d'un clic.")
            st.caption(f"🔑 Clé enregistrée ({cle['cle'][:12]}…) dans {cles.emplacement()}.")
            b1, b2, b3 = st.columns(3)
            if b1.button("🔄 Récupérer les paiements", type="primary"):
                try:
                    zone_texte = st.empty()
                    client = entreprise.ClientStripe(cle["cle"])
                    transactions = client.transactions(
                        progression=lambda n: zone_texte.caption(f"{n} mouvement(s) lus…"))
                    nouveaux, deja = entreprise.importer(conn, entreprise.convertir_stripe(transactions),
                                                         source)
                    st.session_state["entreprise_message"] = (
                        f"{nouveaux} nouveau(x) mouvement(s) importé(s), {deja} déjà présent(s).")
                    st.rerun()
                except entreprise.ErreurStripe as e:
                    st.error(str(e))
            if test and b2.button("🧹 Effacer les paiements de test"):
                n = entreprise.effacer_source(conn, "stripe_test")
                st.session_state["entreprise_message"] = f"{n} mouvement(s) de test effacé(s)."
                st.rerun()
            if b3.button("🗑️ Supprimer la clé"):
                cles.supprimer(conn, "stripe")
                st.rerun()
        with st.expander("Sans clé : importer un export CSV de Stripe"):
            st.markdown("Sur Stripe : **Solde** (Balances) → **Exporter** (les transactions du "
                        "solde), format CSV, colonnes par défaut. Déposez le fichier ici.")
            fichier = st.file_uploader("Export Stripe (CSV)", type=["csv"], key="stripe_csv")
            if fichier is not None and st.button("Importer le fichier"):
                try:
                    nouveaux, deja = entreprise.importer(
                        conn, entreprise.lire_csv_stripe(fichier.getvalue()), "stripe")
                    st.session_state["entreprise_message"] = (
                        f"{nouveaux} nouveau(x) mouvement(s) importé(s), {deja} déjà présent(s).")
                    st.rerun()
                except entreprise.ErreurStripe as e:
                    st.error(str(e))
            st.caption("L'export CSV ne contient pas toujours le nom ni le pays des clients : "
                       "la connexion par clé est plus complète.")

    with onglets[2]:
        st.markdown("Le **livre des recettes** est **obligatoire** pour un micro-entrepreneur : "
                    "la liste, dans l'ordre, de toutes les sommes encaissées, avec le client et "
                    "le mode de paiement. Le voici, tenu automatiquement. Téléchargez-le chaque "
                    "année et conservez-le (10 ans conseillés).")
        livre = entreprise.livre_des_recettes(conn, annee)
        if livre:
            df = pd.DataFrame(livre)
            st.dataframe(df.assign(**{"Montant (€)": df["Montant (€)"].map(eur)}),
                         hide_index=True, width="stretch")
            st.write(f"**Total {annee} : {eur(sum(l['Montant (€)'] for l in livre))}**")
            st.download_button("⬇️ Télécharger (Excel / CSV)", entreprise.export_csv(livre),
                               f"livre_des_recettes_{annee}.csv", "text/csv")
        else:
            st.info("Aucune recette pour cette année.")

    with onglets[3]:
        st.markdown("Pour ce qui ne passe pas par Stripe : un paiement par virement, une "
                    "dépense (hébergement, outils IA, publicité…).")
        with st.form("mouvement_manuel", clear_on_submit=True):
            c1, c2, c3 = st.columns(3)
            type_mvt = c1.selectbox("Type", ["vente", "remboursement", "depense"],
                                    format_func=entreprise.TYPES.get)
            jour = c2.date_input("Date", value=date.today(), format="DD/MM/YYYY")
            montant = c3.number_input("Montant (€)", min_value=0.0, step=1.0, format="%.2f")
            c4, c5, c6 = st.columns(3)
            client = c4.text_input("Client (vente) ou fournisseur (dépense)")
            mode = c5.selectbox("Mode de paiement", entreprise.MODES_PAIEMENT, index=1)
            categorie = c6.selectbox("Catégorie (dépense)", entreprise.CATEGORIES_DEPENSES)
            description = st.text_input("Description", placeholder="ex. Coaching oral 1 h")
            if st.form_submit_button("Ajouter", type="primary"):
                try:
                    entreprise.ajouter_mouvement(
                        conn, jour.isoformat(), type_mvt, montant, client=client,
                        description=description, mode_paiement=mode,
                        categorie=categorie if type_mvt == "depense" else None)
                    st.session_state["entreprise_message"] = "Mouvement ajouté."
                    st.rerun()
                except ValueError as e:
                    st.error(str(e))
        mvts = entreprise.lister_mouvements(conn, annee)
        if mvts:
            st.subheader(f"Tous les mouvements de {annee}")
            st.dataframe(pd.DataFrame([{
                "Date": entreprise.pd_date(m["date"]), "Type": entreprise.TYPES[m["type"]],
                "Montant": eur(m["montant_eur"]), "Frais Stripe": eur(m["frais_eur"]),
                "Client": m["client"] or "", "Pays": m["pays"] or "",
                "Description": m["description"] or m["categorie"] or "",
                "Origine": {"stripe": "Stripe", "stripe_test": "Stripe (test)", "manuel": "Saisie",
                            "demo": "Exemple"}.get(m["source"], m["source"])}
                for m in reversed(mvts)]), hide_index=True, width="stretch", height=350)
            manuels = {m["id"]: m for m in mvts if m["source"] == "manuel"}
            if manuels:
                with st.expander("Supprimer une saisie manuelle"):
                    mid = st.selectbox("Saisie", list(manuels), format_func=lambda i: (
                        f"{entreprise.pd_date(manuels[i]['date'])} — "
                        f"{entreprise.TYPES[manuels[i]['type']]} — {eur(manuels[i]['montant_eur'])}"
                        f" — {manuels[i]['client'] or manuels[i]['description'] or ''}"))
                    if st.button("Supprimer"):
                        entreprise.supprimer_mouvement(conn, mid)
                        st.rerun()

    with onglets[4]:
        st.info(entreprise.AVERTISSEMENT)
        st.subheader("Déclarations URSSAF")
        st.markdown(
            f"Déclaration **{params['periodicite']}** du chiffre d'affaires sur "
            "**autoentrepreneur.urssaf.fr**, même s'il est nul. Les cotisations sont prélevées "
            "à ce moment-là. La **première** déclaration peut couvrir une période plus longue "
            "(du début d'activité à la fin du trimestre suivant) : suivez le courrier de l'URSSAF.")
        periodes = entreprise.periodes_urssaf(conn, annee, params)
        if periodes:
            st.dataframe(pd.DataFrame([{
                "Période": p["periode"], "À déclarer avant le": p["echeance"].strftime("%d/%m/%Y"),
                "Chiffre d'affaires": eur(p["chiffre_affaires_eur"]),
                "Cotisations": eur(p["cotisations_eur"]) + (" (ACRE)" if p["acre"] else ""),
                "Formation pro.": eur(p["cfp_eur"]),
                "Impôt (versement libératoire)": eur(p["versement_liberatoire_eur"]),
                "Total à payer": eur(p["total_eur"]),
                "État": {"à venir": "⏳ à venir", "à déclarer": "🔴 à déclarer",
                         "date passée": "✔️ date passée"}[p["statut"]]}
                for p in periodes]), hide_index=True, width="stretch")
            total = sum(p["total_eur"] for p in periodes)
            st.write(f"**Total estimé {annee} : {eur(total)}** — gardez cette somme de côté au "
                     "fil des ventes.")
        else:
            st.info("Aucune période pour cette année (avant le début d'activité).")

        st.subheader("Impôt sur le revenu")
        tmi = fiscal.lire_params(conn)["tmi"]
        r = entreprise.impot(conn, annee, tmi, params)
        c1, c2, c3 = st.columns(3)
        c1.metric("Chiffre d'affaires de l'année", eur(r["chiffre_affaires_eur"]))
        c2.metric(f"Abattement forfaitaire ({params['abattement']:.0f} %)", eur(r["abattement_eur"]))
        c3.metric("Revenu imposable", eur(r["imposable_eur"]))
        st.markdown(
            f"À la déclaration de revenus (printemps {annee + 1}), formulaire **2042-C-PRO**, "
            f"case **{r['case']}** (à vérifier sur le formulaire de l'année) : le chiffre "
            "d'affaires brut, **pas** le bénéfice ; l'abattement est appliqué par les impôts.")
        if params["versement_liberatoire"]:
            st.write(f"Avec le versement libératoire, l'impôt est déjà payé avec les cotisations : "
                     f"**{eur(r['versement_liberatoire_eur'])}** sur l'année.")
        else:
            st.write(f"Estimation avec votre tranche à {tmi} % (réglable dans Impôts → Mes "
                     f"paramètres) : **{eur(r['impot_bareme_eur'])}** d'impôt en plus.")
        st.caption(
            f"Comparaison : le versement libératoire coûterait {eur(r['versement_liberatoire_eur'])}"
            f" contre {eur(r['impot_bareme_eur'])} au barème. Il n'est accessible que si le "
            "revenu fiscal de référence du foyer d'il y a 2 ans reste sous un plafond (environ "
            "28 800 € par part) : avec un salaire de médecin, ce n'est souvent pas le cas.")

    with onglets[5]:
        st.info(entreprise.AVERTISSEMENT)
        with st.form("params_entreprise"):
            c1, c2 = st.columns(2)
            nom = c1.text_input("Nom de l'activité", value=params["nom"])
            debut = c2.date_input("Date de début d'activité", format="DD/MM/YYYY",
                                  value=date.fromisoformat(params["date_debut"])
                                  if params["date_debut"] else None)
            c3, c4 = st.columns(2)
            regime = c3.radio("Catégorie", ["BNC", "BIC"], horizontal=True,
                              index=["BNC", "BIC"].index(params["regime"]),
                              format_func={"BNC": "BNC (libérale)", "BIC": "BIC (services)"}.get,
                              help="Indiquée sur votre attestation d'immatriculation / par l'URSSAF.")
            periodicite = c4.radio("Déclaration URSSAF", ["trimestrielle", "mensuelle"],
                                   index=["trimestrielle", "mensuelle"].index(params["periodicite"]),
                                   horizontal=True)
            c5, c6, c7, c8 = st.columns(4)
            taux = c5.number_input("Cotisations (%)", 0.0, 100.0, float(params["taux_cotisations"]))
            cfp = c6.number_input("Formation pro. (%)", 0.0, 100.0, float(params["taux_cfp"]))
            taux_vl = c7.number_input("Versement libératoire (%)", 0.0, 100.0, float(params["taux_vl"]))
            abatt = c8.number_input("Abattement fiscal (%)", 0.0, 100.0, float(params["abattement"]))
            c9, c10, c11 = st.columns(3)
            vl = c9.checkbox("J'ai opté pour le versement libératoire", value=params["versement_liberatoire"])
            acre = c10.checkbox("Je bénéficie de l'ACRE", value=params["acre"])
            red = c11.number_input("Réduction ACRE (%)", 0.0, 100.0, float(params["reduction_acre"]))
            c12, c13 = st.columns(2)
            seuil_ca = c12.number_input("Plafond micro-entreprise (€)", 0.0, value=float(params["seuil_ca"]),
                                        step=100.0)
            seuil_tva = c13.number_input("Seuil de franchise de TVA (€)", 0.0,
                                         value=float(params["seuil_tva"]), step=100.0)
            appliquer = st.checkbox("Remplacer les 4 taux par les valeurs par défaut de la "
                                    "catégorie choisie")
            if st.form_submit_button("Enregistrer", type="primary"):
                nouveaux = {**params, "nom": nom.strip() or "EVC Academy",
                            "date_debut": debut.isoformat() if debut else None, "regime": regime,
                            "periodicite": periodicite, "taux_cotisations": taux, "taux_cfp": cfp,
                            "taux_vl": taux_vl, "abattement": abatt, "versement_liberatoire": vl,
                            "acre": acre, "reduction_acre": red, "seuil_ca": seuil_ca,
                            "seuil_tva": seuil_tva}
                if appliquer:
                    nouveaux.update(entreprise.TAUX_PAR_REGIME[regime])
                try:
                    entreprise.enregistrer_params(conn, nouveaux)
                    st.session_state["entreprise_message"] = "Réglages enregistrés."
                    st.rerun()
                except ValueError as e:
                    st.error(str(e))

    with onglets[6]:
        st.markdown(CHECKLIST_DEMARRAGE)


# --- Page : paramètres ---------------------------------------------------------

def page_parametres():
    st.title("Paramètres")

    st.subheader("Sauvegarde")
    st.write(f"Toutes vos données sont dans ce fichier : `{db.CHEMIN_DB}`")
    if db.CHEMIN_DB.exists():
        st.download_button("💾 Télécharger une copie de sauvegarde", db.CHEMIN_DB.read_bytes(),
                           f"patrimoine_{date.today().isoformat()}.db")
    st.caption("Conseil : faites une copie de sauvegarde une fois par mois, sur une clé USB "
               "ou un disque externe.")

    st.subheader("Données d'exemple")
    st.write("Remplace TOUT le contenu par des données fictives pour tester l'application.")
    if st.checkbox("Je comprends que mes données actuelles seront effacées", key="ok_demo"):
        if st.button("Charger les données d'exemple"):
            demo.charger_demo(conn)
            st.rerun()

    st.subheader("Tout effacer")
    st.write("Pour repartir de zéro (par exemple après la démonstration).")
    if st.checkbox("Je confirme vouloir tout effacer", key="ok_effacer"):
        if st.button("🗑️ Tout effacer", type="primary"):
            db.tout_effacer(conn)
            st.rerun()

    st.subheader("Trouver l'identifiant CoinGecko d'une crypto")
    st.markdown(
        "1. Allez sur **coingecko.com** et cherchez la crypto.\n"
        "2. L'identifiant est le dernier mot de l'adresse de la page : "
        "`coingecko.com/fr/pi%C3%A8ces/`**`swissborg`** → `swissborg`.\n\n"
        "Symboles déjà reconnus automatiquement : "
        + ", ".join(sorted(prix.SYMBOLES_CONNUS)) + "."
    )


PAGES = {
    "Tableau de bord": page_tableau_de_bord,
    "Mes enveloppes": page_enveloppes,
    "Comptes et actifs": page_comptes_actifs,
    "Opérations": page_operations,
    "Valorisations assurance-vie": page_valorisations,
    "Conformité charia": page_conformite,
    "Purification": page_purification,
    "Impôts": page_impots,
    "Synchronisation": page_synchronisation,
    "Import CSV": page_import,
    NOM_ENTREPRISE: page_entreprise,
    "Paramètres": page_parametres,
}
PAGES[page]()
