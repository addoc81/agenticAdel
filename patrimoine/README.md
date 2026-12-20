# Mon Patrimoine — V1

Votre tableau de bord personnel : crypto (Kraken, SwissBorg, OKX…), assurance-vie Linxea Vie,
prix de revient, plus-values, répartition, statut charia de chaque actif.

**Vos données restent sur votre ordinateur.** Elles sont dans un seul fichier
(`donnees/patrimoine.db`) qui n'est jamais envoyé sur Internet ni sur GitHub.
Seule exception : pour connaître les prix, l'application demande à CoinGecko le cours des
cryptos (par exemple « bitcoin, solana »), sans rien envoyer de vos quantités ni de vos montants.

---

## 1. Installation sur Windows (une seule fois, environ 15 minutes)

### Étape 1 — Installer Python
1. Allez sur **https://www.python.org/downloads/** et cliquez sur le gros bouton jaune
   « Download Python 3.x ».
2. Ouvrez le fichier téléchargé.
3. ⚠️ **Très important** : en bas de la première fenêtre, **cochez la case
   « Add python.exe to PATH »**.
4. Cliquez sur « Install Now », puis « Close » à la fin.

### Étape 2 — Récupérer l'application
**Option simple (sans Git)** :
1. Sur GitHub, ouvrez votre dépôt `agenticAdel`.
2. En haut à gauche, dans le menu des branches (il affiche « main »), choisissez la branche
   `claude/blissful-wozniak-9s1vy9`.
3. Cliquez sur le bouton vert **« Code »** → **« Download ZIP »**.
4. Faites un clic droit sur le fichier ZIP → **« Extraire tout »**, et choisissez par exemple
   `Documents`.
5. Ouvrez le dossier extrait, puis le sous-dossier **`patrimoine`**.

**Option avec Git** (si Git est installé) : dans PowerShell, tapez :
```
git clone -b claude/blissful-wozniak-9s1vy9 https://github.com/addoc81/agenticAdel.git
```

### Étape 3 — Lancer
1. Dans le dossier `patrimoine`, **double-cliquez sur `lancer.bat`**.
2. Si Windows affiche « Windows a protégé votre ordinateur », cliquez sur
   **« Informations complémentaires »** → **« Exécuter quand même »**
   (c'est normal pour un fichier que vous avez créé vous-même).
3. La première fois, une fenêtre noire installe les composants : **1 à 3 minutes**.
4. Votre navigateur s'ouvre tout seul sur l'application (adresse `http://localhost:8501`).

**Pour arrêter** : fermez la fenêtre noire.
**Les fois suivantes** : double-cliquez simplement sur `lancer.bat` (quelques secondes).

Astuce : clic droit sur `lancer.bat` → « Envoyer vers » → « Bureau (créer un raccourci) »
pour avoir l'icône sur votre bureau.

---

## 2. Première utilisation

1. **Découvrir avec des données fictives** : sur le tableau de bord, cliquez sur
   « Charger les données d'exemple ». Promenez-vous dans les menus.
2. **Passer à vos vrais chiffres** : menu « Paramètres » → cochez la confirmation →
   « Tout effacer ».
3. **Créer vos comptes** (menu « Comptes et actifs » → « Ajouter un compte ») :
   - `Kraken` (type Crypto)
   - `SwissBorg` (type Crypto)
   - `Linxea Vie` (type Assurance-vie)
4. **Créer vos actifs** (« Ajouter un actif ») :
   - Pour une crypto : choisissez « Quantité × prix », tapez le symbole (BTC, ETH, BORG…).
     Le prix sera automatique.
   - Pour un support Linxea (fonds euros, chaque unité de compte) : choisissez
     « Valeur saisie (assurance-vie) ».
5. **Saisir vos opérations** (menu « Opérations ») :
   - Crypto : chaque **achat** / **vente** avec la quantité, le montant en euros et les frais.
     Vous trouvez ces chiffres dans l'historique de Kraken et SwissBorg.
   - Linxea : chaque **versement** / **retrait**.
   - Beaucoup d'opérations ? Utilisez le menu « Import CSV » avec le modèle Excel fourni.
6. **Linxea, une fois par mois** (menu « Valorisations assurance-vie ») : recopiez la valeur
   de chaque support affichée sur votre espace client Linxea. 5 minutes.
7. Sur le tableau de bord, cliquez sur **« Actualiser les prix »**.

---

## 3. Ce que calcule l'application

| Indicateur | Signification |
|---|---|
| **Valeur totale** | Ce que vaut votre patrimoine aujourd'hui |
| **Argent investi (net)** | Ce que vous avez réellement mis de votre poche (frais compris) pour ce que vous détenez encore |
| **Plus-value latente** | Valeur − investi : gain ou perte **si vous vendiez aujourd'hui** |
| **Plus-values réalisées** | Gains ou pertes **déjà encaissés** lors de vos ventes |
| **Prix de revient unitaire** | Prix moyen payé par unité, frais compris (méthode du prix moyen pondéré) |
| **Investi ce trimestre / cette année** | Achats + versements − ventes − retraits sur la période |
| **Part « Conforme »** | Part du patrimoine que **vous** avez marquée « Conforme » |

Le statut charia est, dans cette V1, **votre propre évaluation** actif par actif.
L'application ne rend aucun avis religieux.

---

## 4. Sauvegarde

Tout est dans `donnees/patrimoine.db`. Une fois par mois : menu « Paramètres » →
« Télécharger une copie de sauvegarde », et rangez la copie sur une clé USB ou un disque externe.

---

## 5. Prochaines versions

- **V2** — Moteur de règles de finance islamique : filtres d'activité, ratios AAOIFI
  (dette < 30 %, liquidités à intérêt < 30 %, revenus non conformes < 5 %), seuils paramétrables,
  calcul de la purification des dividendes.
- **V3** — Connexion automatique Kraken (et OKX) par clé API **en lecture seule**, import
  direct des exports SwissBorg, lecture des relevés Linxea en PDF.
- **V4** — Questions en langage naturel (« Combien ai-je investi ce trimestre ? »),
  historique mensuel de la valeur, suivi du DCA.
- **V5** — Tableau de bord de vie : échéances administratives, documents, rappels, objectifs.

---

## Pour le développeur (vérifications)

```
pip install -r requirements.txt pytest
python -m pytest -q
streamlit run app.py
```
