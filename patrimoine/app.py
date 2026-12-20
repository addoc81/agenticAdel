"""Mon Patrimoine — tableau de bord personnel (V2).

Lancement : double-cliquez sur « lancer.bat » (Windows), ou tapez :
    streamlit run app.py
"""

from datetime import date

import pandas as pd
import plotly.express as px
import streamlit as st

from core import calculs, charia, db, demo, importer, prix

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
page = st.sidebar.radio(
    "Menu",
    ["Tableau de bord", "Comptes et actifs", "Opérations", "Valorisations assurance-vie",
     "Conformité charia", "Purification", "Import CSV", "Paramètres"],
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

    g1, g2, g3 = st.columns(3)
    with g1:
        camembert(calculs.repartition(positions, "categorie"), "Par type d'actif")
    with g2:
        camembert(calculs.repartition(positions, "plateforme"), "Par plateforme")
    with g3:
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
    st.markdown("Un **compte** = une plateforme (Kraken, SwissBorg, Linxea Vie…). "
                "Un **actif** = ce que vous détenez dans ce compte (Bitcoin, un fonds…).")

    with st.expander("➕ Ajouter un compte", expanded=not db.lister_comptes(conn)):
        with st.form("nouveau_compte", clear_on_submit=True):
            c1, c2, c3 = st.columns(3)
            plateforme = c1.selectbox("Plateforme", db.PLATEFORMES)
            nom = c2.text_input("Nom du compte", placeholder="ex. Kraken")
            type_compte = c3.selectbox("Type", db.TYPES_COMPTE)
            if st.form_submit_button("Créer le compte", type="primary"):
                try:
                    db.ajouter_compte(conn, nom or plateforme, plateforme, type_compte)
                    st.success("Compte créé.")
                    st.rerun()
                except Exception:
                    st.error("Un compte porte déjà ce nom.")

    comptes = db.lister_comptes(conn)
    if not comptes:
        return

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
            source, cg_id, prix_manuel, symbole = "manuel", None, None, None
            if mode == "quantite":
                c4, c5, c6 = st.columns(3)
                symbole = c4.text_input("Symbole", placeholder="ex. BTC")
                source = c5.selectbox("Prix", list(db.SOURCES_PRIX), format_func=db.SOURCES_PRIX.get)
                cg_id = c6.text_input("Identifiant CoinGecko (si automatique)",
                                      placeholder="laisser vide = deviné d'après le symbole")
                prix_manuel = st.number_input("Prix unitaire en € (si saisi à la main)",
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
                                         cg_id, prix_manuel or None, note=note or None)
                        st.success("Actif créé.")
                        st.rerun()
                    except Exception:
                        st.error("Cet actif existe déjà dans ce compte.")

    actifs = db.lister_actifs(conn)
    if actifs:
        st.subheader("Mes actifs")
        st.dataframe(pd.DataFrame([{
            "Compte": a["compte"], "Actif": a["nom"], "Symbole": a["symbole"] or "",
            "Catégorie": a["categorie"], "Valeur": db.MODES[a["mode"]],
            "Prix": (db.SOURCES_PRIX[a["source_prix"]] + (f" ({a['coingecko_id']})"
                     if a["coingecko_id"] else "")) if a["mode"] == "quantite" else "",
            "Charia": a["statut_charia"], "Note": a["note"] or "",
        } for a in actifs]), hide_index=True, width="stretch")

        st.subheader("Modifier un actif")
        a = choisir_actif(st, "Actif", actifs, "actif_a_modifier")
        with st.form(f"modifier_{a['id']}"):
            note = st.text_input("Note", value=a["note"] or "")
            champs = {"note": note or None}
            if a["mode"] == "quantite":
                c3, c4, c5 = st.columns(3)
                src = c3.selectbox("Prix", list(db.SOURCES_PRIX), format_func=db.SOURCES_PRIX.get,
                                   index=list(db.SOURCES_PRIX).index(a["source_prix"]))
                cg = c4.text_input("Identifiant CoinGecko", value=a["coingecko_id"] or "")
                pm = c5.number_input("Prix manuel (€)", min_value=0.0,
                                     value=float(a["prix_manuel_eur"] or 0.0), format="%.6f")
                champs.update(source_prix=src, coingecko_id=cg.strip().lower() or None,
                              prix_manuel_eur=pm or None)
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
    type_op = c00.selectbox("Type", db.TYPES_OPERATION[a["mode"]], format_func=str.capitalize,
                            help="« Revenu » : dividende, récompense de staking ou intérêt reçu.")
    with st.form("nouvelle_operation", clear_on_submit=True):
        jour = st.date_input("Date", value=date.today(), format="DD/MM/YYYY")
        quantite, nature, frais = 0.0, None, 0.0
        if type_op == "revenu":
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
                     if o["type"] == "revenu" else o["type"].capitalize()),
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
        "`dividende`, `staking`, `interet` ou `autre`. Si une seule ligne contient une erreur, **rien n'est importé** : "
        "corrigez puis recommencez."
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
    st.info("Les imports directs des exports **Kraken** et **SwissBorg** arrivent en V3.")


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
    "Comptes et actifs": page_comptes_actifs,
    "Opérations": page_operations,
    "Valorisations assurance-vie": page_valorisations,
    "Conformité charia": page_conformite,
    "Purification": page_purification,
    "Import CSV": page_import,
    "Paramètres": page_parametres,
}
PAGES[page]()
