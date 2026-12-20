"""Données d'exemple FICTIVES, pour découvrir l'application sans saisir vos vrais chiffres."""

from datetime import date, timedelta

from . import charia, db

# Prix d'exemple (fictifs) utilisés tant que vous n'avez pas cliqué sur « Actualiser les prix ».
PRIX_EXEMPLE = {
    "bitcoin": 82_000.0,
    "ethereum": 2_900.0,
    "pax-gold": 3_700.0,
    "swissborg": 0.18,
    "solana": 160.0,
    "usd-coin": 0.95,
}


def charger_demo(conn, aujourd_hui: date | None = None):
    aujourd_hui = aujourd_hui or date.today()
    db.tout_effacer(conn)

    def il_y_a(jours):
        return (aujourd_hui - timedelta(days=jours)).isoformat()

    kraken = db.ajouter_compte(conn, "Kraken", "Kraken", "Crypto")
    swissborg = db.ajouter_compte(conn, "SwissBorg", "SwissBorg", "Crypto")
    linxea = db.ajouter_compte(conn, "Linxea Vie", "Linxea Vie", "Assurance-vie")
    courtier = db.ajouter_compte(conn, "Compte-titres (exemple)", "Courtier", "Autre")

    btc = db.ajouter_actif(conn, kraken, "Bitcoin", "Crypto", "quantite", "BTC",
                           "coingecko", "bitcoin")
    eth = db.ajouter_actif(conn, kraken, "Ethereum", "Crypto", "quantite", "ETH",
                           "coingecko", "ethereum")
    paxg = db.ajouter_actif(conn, kraken, "Or tokenisé PAXG", "Or tokenisé", "quantite", "PAXG",
                            "coingecko", "pax-gold",
                            note="Exemple : adossé à de l'or physique.")
    borg = db.ajouter_actif(conn, swissborg, "SwissBorg BORG", "Crypto", "quantite", "BORG",
                            "coingecko", "swissborg")
    sol = db.ajouter_actif(conn, swissborg, "Solana", "Crypto", "quantite", "SOL",
                           "coingecko", "solana")
    usdc = db.ajouter_actif(conn, swissborg, "USDC", "Stablecoin", "quantite", "USDC",
                            "coingecko", "usd-coin",
                            note="Exemple : attention aux produits de rendement (intérêts).")
    msci = db.ajouter_actif(conn, linxea, "UC MSCI World Islamic (exemple)", "Unité de compte",
                            "valeur")
    fonds_euros = db.ajouter_actif(conn, linxea, "Fonds euros (exemple)", "Fonds euros", "valeur",
                                   note="Exemple : adossé à des obligations (intérêts).")

    action = db.ajouter_actif(conn, courtier, "Exemple Industrie SA", "Action", "quantite", "EXI",
                              "manuel", prix_manuel_eur=52.0,
                              note="Entreprise fictive, pour montrer les filtres AAOIFI.")

    # Achats crypto : investissement programmé (DCA) sur le Bitcoin
    for i, jours in enumerate([400, 340, 280, 220, 160, 100, 60, 30]):
        prix_btc = [58_000, 61_000, 66_000, 72_000, 79_000, 85_000, 80_000, 83_000][i]
        db.ajouter_operation(conn, btc, il_y_a(jours), "achat", 200.0,
                             quantite=round(200.0 / prix_btc, 6), frais_eur=0.5)
    db.ajouter_operation(conn, eth, il_y_a(300), "achat", 1_200.0, quantite=0.5, frais_eur=3.0)
    db.ajouter_operation(conn, eth, il_y_a(45), "vente", 400.0, quantite=0.12, frais_eur=1.0)
    db.ajouter_operation(conn, paxg, il_y_a(200), "achat", 1_000.0, quantite=0.33, frais_eur=2.0)
    db.ajouter_operation(conn, borg, il_y_a(250), "achat", 300.0, quantite=1_500.0, frais_eur=3.0)
    db.ajouter_operation(conn, sol, il_y_a(150), "achat", 500.0, quantite=3.2, frais_eur=5.0)
    db.ajouter_operation(conn, usdc, il_y_a(20), "achat", 500.0, quantite=530.0, frais_eur=0.0)

    db.ajouter_operation(conn, action, il_y_a(330), "achat", 1_000.0, quantite=20, frais_eur=2.0)

    # Revenus (pour la purification)
    db.ajouter_operation(conn, action, il_y_a(120), "revenu", 40.0, nature="dividende",
                         note="Dividende annuel")
    db.ajouter_operation(conn, sol, il_y_a(40), "revenu", 8.0, quantite=0.05, nature="staking",
                         note="Récompenses de staking")
    db.ajouter_operation(conn, usdc, il_y_a(10), "revenu", 12.0, quantite=12.6, nature="interet",
                         note="Produit Earn (exemple)")

    # Assurance-vie : versements puis valorisations relevées sur l'espace client
    db.ajouter_operation(conn, msci, il_y_a(500), "versement", 5_000.0)
    db.ajouter_operation(conn, msci, il_y_a(180), "versement", 2_000.0)
    db.ajouter_operation(conn, fonds_euros, il_y_a(500), "versement", 3_000.0)
    db.ajouter_valorisation(conn, msci, il_y_a(90), 7_650.0)
    db.ajouter_valorisation(conn, msci, il_y_a(5), 7_980.0)
    db.ajouter_valorisation(conn, fonds_euros, il_y_a(5), 3_105.0)

    # Fiches de conformité : de quoi voir chaque cas du moteur de règles
    fiches = {
        btc: ("crypto", {"activite_interdite": "non", "rendement_interet": "non", "utilite": "oui"}),
        eth: ("crypto", {"activite_interdite": "non", "utilite": "oui"}),  # une réponse manque
        paxg: ("crypto", {"activite_interdite": "non", "rendement_interet": "non",
                          "utilite": "oui"}),
        sol: ("crypto", {"activite_interdite": "non", "rendement_interet": "non", "utilite": "oui"}),
        usdc: ("crypto", {"activite_interdite": "non", "rendement_interet": "oui",
                          "utilite": "oui", "reserves_interet": "oui"}),
        msci: ("fonds", {"certifie": "oui"}),
        fonds_euros: ("fonds_euros", {}),
        action: ("entreprise", {"activite": charia.AUCUNE_ACTIVITE, "ratio_dette": 22,
                                "ratio_liquidites": 12, "ratio_revenus": 3}),
    }
    for actif_id, (type_analyse, reponses) in fiches.items():
        db.enregistrer_fiche(conn, actif_id, type_analyse, reponses,
                             source="Données d'exemple", date_maj=aujourd_hui.isoformat())
    # BORG reste « Non évalué » : pas encore de fiche.
    charia.recalculer_tout(conn)

    for cg_id, p in PRIX_EXEMPLE.items():
        db.enregistrer_prix(conn, cg_id, p, "prix d'exemple")

    db.ecrire_meta(conn, "demo", "1")
    db.ecrire_meta(conn, "demo_prix", "1")
