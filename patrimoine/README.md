# Mon Patrimoine — V2

Votre tableau de bord personnel : crypto (Kraken, SwissBorg, OKX…), assurance-vie Linxea Vie,
prix de revient, plus-values, répartition, **moteur de règles de finance islamique** et
**calcul de la purification**.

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
   - **Revenus** : dividendes, récompenses de staking, intérêts (produits « Earn »). Indiquez
     leur valeur en euros, et la quantité de jetons reçus s'ils sont payés en crypto.
   - Linxea : chaque **versement** / **retrait**.
   - Beaucoup d'opérations ? Utilisez le menu « Import CSV » avec le modèle Excel fourni.
6. **Linxea, une fois par mois** (menu « Valorisations assurance-vie ») : recopiez la valeur
   de chaque support affichée sur votre espace client Linxea. 5 minutes.
7. Sur le tableau de bord, cliquez sur **« Actualiser les prix »**.
8. **Analysez chaque actif** dans le menu « Conformité charia » (voir ci-dessous).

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
| **Part « Conforme »** | Part de la valeur du patrimoine jugée « Conforme » |
| **Reste à purifier** | Part non conforme des revenus de l'année, moins ce que vous avez déjà donné |

---

## 4. Conformité charia (nouveau en V2)

**Principe : l'application applique VOS règles aux informations que VOUS renseignez.
Elle ne rend aucun avis religieux.** En cas de doute, le statut est « À vérifier ».

### Mes règles (onglet « Mes règles »)
Par défaut, les règles de la norme **AAOIFI n°21** :
- dette portant intérêt ≤ **30 %** de la capitalisation boursière ;
- liquidités et placements à intérêt ≤ **30 %** de la capitalisation ;
- revenus non conformes ≤ **5 %** du chiffre d'affaires ;
- activités exclues : banque et assurance conventionnelles, alcool, porc, tabac, jeux d'argent,
  armement, divertissement pour adultes.

Vous pouvez changer chaque seuil, la liste des activités exclues, et choisir comment traiter
le **staking** (à vérifier / conforme / à purifier). Tous les statuts sont recalculés aussitôt.

### Analyser un actif (onglet « Analyser un actif »)
Une fiche de questions selon le type d'actif :

| Type | Ce qui est vérifié |
|---|---|
| **Action** | Activité + les 3 ratios AAOIFI (chiffres disponibles dans les applications Zoya ou Musaffa) |
| **Fonds / ETF / unité de compte** | Fonds certifié islamique ? Sinon, composition vérifiée ? |
| **Fonds euros** | Non conforme par nature (adossé à des obligations) |
| **Crypto** | Activité interdite ? Détenu dans un produit à intérêt ? Utilité réelle ? Pour un stablecoin : réserves placées à intérêt ? |
| **Liquidités** | Compte rémunéré par des intérêts ? |

Résultat : ✅ critère respecté, ❌ critère non respecté, ❔ information manquante ou point débattu.
- un seul ❌ → **Non conforme** ;
- au moins un ❔ → **À vérifier** ;
- tout ✅ → **Conforme**.

**Imposer un statut** : si une personne qualifiée vous a donné un avis, vous pouvez imposer le
statut. Une justification est obligatoire (ex. « Avis de l'imam X du 12/03/2026 »).
L'application affiche toujours ce que donnerait le calcul automatique, pour comparaison.

Si vous aviez saisi des statuts dans la V1, ils sont **conservés** comme statuts imposés.

---

## 5. Purification (nouveau en V2)

La part non conforme de vos revenus est à donner en aumône. Ce n'est pas la zakat.

| Revenu | Part à purifier |
|---|---|
| Intérêt (Earn, prêt…) | 100 % |
| Revenu d'un actif « Non conforme » | 100 % |
| Dividende | % de revenus non conformes de l'entreprise (renseigné dans sa fiche) |
| Dividende d'un fonds certifié | 0 % par défaut (le fonds purifie en principe lui-même : vérifiez) |
| Staking | Selon votre règle (à vérifier / 0 % / 100 %) |

Le menu « Purification » affiche, année par année : revenus perçus, montant à purifier,
versements déjà faits et **reste à purifier**. Enregistrez chaque don avec « J'ai versé une
purification ».

---

## 6. Sauvegarde

Tout est dans `donnees/patrimoine.db`. Une fois par mois : menu « Paramètres » →
« Télécharger une copie de sauvegarde », et rangez la copie sur une clé USB ou un disque externe.

---

## 7. Prochaines versions

- ~~**V2** — Moteur de règles de finance islamique et purification~~ ✅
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
