"""Mon Patrimoine — tableau de bord personnel (V1).

Lancement : double-cliquez sur « lancer.bat » (Windows), ou tapez :
    streamlit run app.py
"""

from datetime import date

import pandas as pd
import plotly.express as px
import streamlit as st

from core import calculs, db, demo, importer, prix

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


COULEURS_CHARIA = {"Conforme": "#2e7d32", "À vérifier": "#f9a825",
                   "Non conforme": "#c62828", "Non évalué": "#9e9e9e"}


@st.cache_resource
def connexion():
    return db.connecter()


conn = connexion()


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
     "Import CSV", "Paramètres"],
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
    c5, c6, c7, _ = st.columns(4)
    c5.metric("Investi cette année",
              eur(calculs.investi_depuis(conn, date(aujourd_hui.year, 1, 1)), 0))
    c6.metric("Plus-values réalisées", eur(t["plus_value_realisee_eur"], 0),
              help="Gains (ou pertes) déjà encaissés lors de vos ventes.")
    c7.metric("Part « Conforme »", "—" if part is None else f"{part:.0f} %".replace(".", ","),
              help="Part du patrimoine dont vous avez marqué le statut « Conforme ». "
                   "Le moteur de règles automatique arrive en V2.")

    if t["nb_sans_valeur"]:
        st.warning(f"{t['nb_sans_valeur']} actif(s) sans valeur connue : ils ne sont pas comptés "
                   "dans les totaux. Voir les alertes sous le tableau.")

    g1, g2, g3 = st.columns(3)
    with g1:
        camembert(calculs.repartition(positions, "categorie"), "Par type d'actif")
    with g2:
        camembert(calculs.repartition(positions, "plateforme"), "Par plateforme")
    with g3:
        camembert(calculs.repartition(positions, "statut_charia"), "Statut charia (déclaré)",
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
            statut = st.selectbox("Statut charia (votre évaluation)", db.STATUTS_CHARIA)
            note = st.text_input("Note (facultatif)")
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
                                         cg_id, prix_manuel or None, statut, note or None)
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
        a = st.selectbox("Actif", actifs, format_func=lambda a: f"{a['compte']} — {a['nom']}")
        with st.form(f"modifier_{a['id']}"):
            c1, c2 = st.columns(2)
            statut = c1.selectbox("Statut charia", db.STATUTS_CHARIA,
                                  index=db.STATUTS_CHARIA.index(a["statut_charia"]))
            note = c2.text_input("Note", value=a["note"] or "")
            champs = {"statut_charia": statut, "note": note or None}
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
    a = st.selectbox("Actif", actifs, format_func=lambda a: f"{a['compte']} — {a['nom']}")
    with st.form("nouvelle_operation", clear_on_submit=True):
        types = db.TYPES_OPERATION[a["mode"]]
        c1, c2 = st.columns(2)
        jour = c1.date_input("Date", value=date.today(), format="DD/MM/YYYY")
        type_op = c2.selectbox("Type", types, format_func=str.capitalize)
        quantite = 0.0
        if a["mode"] == "quantite":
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
                                     frais, note or None)
                st.success("Opération ajoutée.")
                st.rerun()
            except ValueError as e:
                st.error(str(e))

    ops = db.lister_operations(conn)
    if ops:
        st.subheader("Historique")
        df = pd.DataFrame([{
            "N°": o["id"], "Date": pd.to_datetime(o["date"]).strftime("%d/%m/%Y"),
            "Compte": o["compte"], "Actif": o["actif"], "Type": o["type"].capitalize(),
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


# --- Page : import CSV ---------------------------------------------------------

def page_import():
    st.title("Import CSV")
    st.markdown(
        "Pour saisir beaucoup d'opérations d'un coup :\n"
        "1. Téléchargez le **modèle** ci-dessous et ouvrez-le dans Excel.\n"
        "2. Remplissez une ligne par opération. Les colonnes `compte` et `actif` doivent "
        "correspondre **exactement** aux noms créés dans « Comptes et actifs ».\n"
        "3. Enregistrez en **CSV** puis déposez le fichier ici.\n\n"
        "Types possibles : `achat`, `vente` (crypto), `versement`, `retrait`, `valorisation` "
        "(assurance-vie). Si une seule ligne contient une erreur, **rien n'est importé** : "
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
    "Import CSV": page_import,
    "Paramètres": page_parametres,
}
PAGES[page]()
