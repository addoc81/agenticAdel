# Mon Patrimoine — V5

Votre tableau de bord personnel : crypto (Kraken, SwissBorg, OKX…), assurances-vie Linxea,
PEA et compte-titres (Fortuneo, BoursoBank, Trade Republic…), prix de revient, plus-values,
répartition, **moteur de règles de finance islamique**, **calcul de la purification**,
**suivi des enveloppes fiscales**, **aide au calcul des impôts** et **synchronisation
automatique** de Kraken, OKX et SwissBorg.
Plus un espace séparé pour votre activité **EVC Academy** : paiements Stripe, livre des
recettes, déclarations URSSAF et impôts.

**Vos données restent sur votre ordinateur.** Elles sont dans un seul fichier
(`donnees/patrimoine.db`) qui n'est jamais envoyé sur Internet ni sur GitHub.
Seule exception : pour connaître les prix, l'application demande à CoinGecko le cours des
cryptos (par exemple « bitcoin, solana ») et à Yahoo Finance le cours des actions et ETF
(par exemple « AI.PA »), sans rien envoyer de vos quantités ni de vos montants.
Si vous activez la synchronisation, l'application interroge aussi Kraken et OKX avec **vos
clés en lecture seule** : elle lit votre historique, elle ne peut ni trader ni retirer.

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
   - `Kraken` (enveloppe Crypto)
   - `SwissBorg` (enveloppe Crypto)
   - **un compte par contrat Linxea** (enveloppe Assurance-vie), par exemple
     `Linxea Avenir 2` et `Linxea Spirit 2` ;
   - plus tard : votre PEA et votre compte-titres (enveloppes PEA et CTO).

   Pour chaque compte, renseignez la **date d'ouverture** (sur vos relevés) : elle compte
   pour les 8 ans de l'assurance-vie et les 5 ans du PEA. La case « Compte détenu à
   l'étranger » est pré-cochée pour Kraken, SwissBorg, OKX et Trade Republic.
4. **Créer vos actifs** (« Ajouter un actif ») :
   - Pour une crypto : choisissez « Quantité × prix », tapez le symbole (BTC, ETH, BORG…).
     Le prix sera automatique.
   - Pour un support Linxea (fonds euros, chaque unité de compte) : choisissez
     « Valeur saisie (assurance-vie) ».
   - Pour une action ou un ETF (PEA, CTO) : choisissez « Quantité × prix », source
     « Yahoo Finance », et tapez son code Yahoo : `.PA` pour Paris (ex. `AI.PA` pour
     Air Liquide), `.AS` Amsterdam, `.DE` Francfort, `.L` Londres. Vous le trouvez en
     cherchant le nom de l'action sur finance.yahoo.com.
5. **Kraken, OKX, SwissBorg : le plus simple est le menu « Synchronisation »** (voir § 8),
   qui récupère vos opérations tout seul.
   **Sinon, saisissez vos opérations** (menu « Opérations ») :
   - Crypto : chaque **achat** / **vente** avec la quantité, le montant en euros et les frais.
     Vous trouvez ces chiffres dans l'historique de Kraken et SwissBorg.
     ⚠️ Indiquez si l'opération s'est faite **contre des euros** ou **contre une autre
     crypto** (échange) : c'est décisif pour les impôts.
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
| Dividende d'un fonds qui purifie lui-même | 0 % (réponse « Oui » dans sa fiche) |
| Dividende d'un fonds certifié qui ne purifie pas | Son % s'il est connu, sinon 5 % (estimation prudente, réglable dans « Mes règles ») |
| Staking | Selon votre règle (à vérifier / 0 % / 100 %) |

**Assurance-vie** : les dividendes ne vous sont pas versés, ils sont réinvestis dans le
support. Recopiez ceux indiqués sur votre relevé dans « Opérations » → type
**« Dividende réinvesti »**. Ils servent seulement à la purification : ils ne comptent ni comme
un versement, ni comme un revenu imposable (l'assurance-vie n'est imposée qu'au retrait).

Le menu « Purification » affiche, année par année : revenus perçus, montant à purifier,
versements déjà faits et **reste à purifier**. Enregistrez chaque don avec « J'ai versé une
purification ».

---

## 6. Mes enveloppes (nouveau en V3)

Le menu « Mes enveloppes » montre, pour chaque enveloppe (crypto, assurance-vie, PEA, CTO) :
valeur, gains, et surtout **les dates qui comptent** :
- **PEA** : date des 5 ans, versements et place restante avant le plafond de 150 000 € ;
- **Assurance-vie** : ancienneté de chaque contrat et date des 8 ans ;
- **Comptes à l'étranger** : la liste des comptes à déclarer chaque année.

---

## 7. Impôts (nouveau en V4)

> ⚠️ **Aide au calcul, pas un conseil fiscal.** Les règles et les taux changent (par exemple
> les prélèvements sociaux). Vérifiez les paramètres de l'onglet « Mes paramètres »,
> comparez avec les IFU que vos banques vous envoient, et faites relire par un
> expert-comptable en cas de doute. L'application ne propose que des pistes **légales**.

Le menu « Impôts », pour l'année choisie :

| Onglet | Contenu |
|---|---|
| **Récapitulatif** | Les cases à remplir (3AN/3BN crypto, 3VG/3VH CTO, 2DC dividendes, 2TR intérêts) et les comptes étrangers à déclarer (3916 / 3916-bis, cases 8UU / 8TT) |
| **Crypto** | Le calcul officiel de chaque vente contre des euros (formulaire 2086), la franchise de 305 €, et la récupération des prix historiques |
| **CTO et dividendes** | Les plus-values au prix moyen, les moins-values reportables 10 ans, et la comparaison **flat tax / barème progressif** |
| **Assurance-vie** | Simulateur de retrait, abattement de 4 600 € / 9 200 € après 8 ans, montant retirable sans impôt sur le revenu |
| **Conseils** | Les pistes légales chiffrées avec vos données |
| **Mes paramètres** | Situation (marié / célibataire), tranche d'imposition, taux |

### La règle crypto, en bref
- Les **échanges entre cryptos** ne sont **pas imposés**. Seule une vente contre des euros
  (ou un achat de bien) l'est.
- La plus-value d'une vente = prix de vente − frais − (prix d'achat total de tout le
  portefeuille × prix de vente ÷ valeur de **tout** le portefeuille crypto au moment de la
  vente).
- Pour cette « valeur de tout le portefeuille », l'application la calcule avec les prix
  historiques (bouton de téléchargement depuis CoinGecko, environ 1 an d'historique gratuit),
  **ou** vous la saisissez vous-même.
- Si le total de vos ventes de l'année ne dépasse pas **305 €**, tout est exonéré.

---

## 8. Synchronisation Kraken, OKX, SwissBorg (nouveau en V5)

Menu « Synchronisation » : choisissez le compte, puis la méthode.

| Plateforme | Méthode | Ce qui est récupéré |
|---|---|---|
| **Kraken** | Clé API en lecture seule (recommandé), ou fichier d'export `ledgers.csv` | Tout l'historique : achats, ventes, échanges, récompenses de staking, dépôts et retraits |
| **OKX** | Clé API en lecture seule | Ordres, conversions, intérêts « Simple Earn », dépôts et retraits des **3 derniers mois** (limite d'OKX) : synchronisez au moins une fois par trimestre |
| **SwissBorg** | Fichier « Relevé de compte » (Excel) | Achats, ventes, échanges, rendements (Smart Yield, etc.), dépôts et retraits. SwissBorg n'a pas de clé API pour les particuliers |

Le guide pas à pas pour créer chaque clé (avec les seules cases à cocher) est affiché dans
l'application.

**Comment ça marche :**
1. L'application lit l'historique et affiche un **aperçu** : opérations à importer, déjà
   importées, à saisir à la main, transferts à vérifier. **Rien n'est enregistré à ce stade.**
2. Vous cliquez sur « Importer » : les opérations sont ajoutées, et les cryptos nouvelles
   sont créées automatiquement dans le compte.
3. La fois suivante, seules les **nouvelles** opérations sont proposées : pas de doublon.
4. Bouton « Vérifier les soldes » (Kraken, OKX) : compare les quantités de la plateforme
   avec celles de l'application, pour repérer un oubli.

**Bon à savoir :**
- **Vous avez déjà saisi des opérations à la main ?** Dans « Options », choisissez une date
  de début (le lendemain de votre dernière saisie), sinon elles seront en double. Ou
  supprimez vos saisies manuelles et importez tout.
- **Échanges entre cryptos** (ex. BTC → ETH) : il faut leur valeur en euros. L'application
  la prend chez SwissBorg (qui la fournit), ou la déduit de vos autres échanges du jour, ou
  la demande à CoinGecko (gratuit : environ la dernière année). Sinon, l'opération est listée
  « à saisir à la main ». Une valeur estimée est marquée « ≈ ».
- **Transferts** (crypto envoyée d'une plateforme à une autre, ou depuis un portefeuille) :
  ils ne sont pas importés automatiquement, car l'application ne sait pas d'où vient la
  crypto. L'aperçu explique quoi saisir dans chaque cas.
- **Où sont rangées les clés ?** Dans le Gestionnaire d'identification de Windows (le
  coffre-fort du système). Jamais sur GitHub. Vous pouvez supprimer une clé à tout moment
  dans l'application, et la révoquer sur le site de la plateforme.
- Les rendements « Earn » / « Smart Yield » sont classés **« intérêt »** par défaut (donc
  purifiés à 100 %) ; vous pouvez changer ce choix dans « Options ».

---

## 9. EVC Academy : paiements, URSSAF et impôts (nouveau)

Menu « 🎓 EVC Academy ». Ces chiffres sont **séparés** de votre patrimoine personnel.
Réglages par défaut : **micro-entreprise**, activité libérale (BNC). Tout est modifiable
dans l'onglet « Réglages » (catégorie BIC, déclaration mensuelle, ACRE, versement
libératoire, taux et seuils).

| Onglet | Contenu |
|---|---|
| **Tableau de bord** | Chiffre d'affaires, ventes, frais Stripe, remboursements, dépenses, chiffre d'affaires par mois, clients par zone (France / UE / hors UE), seuils de TVA et de la micro-entreprise |
| **Stripe** | Récupération automatique des paiements avec une **clé restreinte en lecture seule** (guide pas à pas dans l'application), ou import d'un export CSV. Une **clé de test** (`rk_test_`) permet d'essayer avant le lancement ; ses données sont effaçables d'un clic |
| **Livre des recettes** | Le registre **obligatoire** des micro-entrepreneurs, tenu automatiquement, téléchargeable pour Excel |
| **Saisie manuelle** | Paiements hors Stripe (virement…) et dépenses (hébergement, outils IA, publicité…) |
| **URSSAF et impôts** | Chaque période à déclarer, avec sa date limite, le chiffre d'affaires et les cotisations estimées ; l'impôt sur le revenu (abattement, case de la déclaration, comparaison avec le versement libératoire) |
| **Avant de démarrer** | La liste des démarches : autorisation de cumul (agent public), création, compte bancaire, mentions légales… |

**Ce qui compte comme chiffre d'affaires** : les ventes encaissées (montant payé par le
client, **avant** les frais Stripe), moins les remboursements et les litiges perdus. Les
virements Stripe → banque ne sont **pas** du chiffre d'affaires : c'est votre propre argent
qui change de compte.

**La banque** : quelle que soit la banque en ligne choisie, rien à changer ici. Stripe y
vire l'argent, et l'onglet « Tableau de bord » affiche le total viré, pour vérifier.

> ⚠️ Aide au suivi, pas une comptabilité certifiée ni un conseil fiscal. Les taux par défaut
> sont ceux connus pour 2026 : vérifiez-les sur autoentrepreneur.urssaf.fr.

---

## 10. Sauvegarde

Tout est dans `donnees/patrimoine.db`. Une fois par mois : menu « Paramètres » →
« Télécharger une copie de sauvegarde », et rangez la copie sur une clé USB ou un disque externe.

---

### Mettre à jour vers une nouvelle version
1. Téléchargez à nouveau le ZIP de la branche (étape 2 de l'installation).
2. Copiez les nouveaux fichiers par-dessus les anciens, **sans toucher au dossier `donnees`**
   (il contient vos chiffres).
3. Relancez `lancer.bat` : la base est mise à jour toute seule, vos données sont conservées.

---

## 11. Prochaines versions

- ~~**V2** — Moteur de règles de finance islamique et purification~~ ✅
- ~~**V3** — Enveloppes : plusieurs contrats Linxea, PEA, CTO, cours des actions et ETF~~ ✅
- ~~**V4** — Aide au calcul des impôts et pistes légales d'optimisation~~ ✅
- ~~**V5** — Synchronisation Kraken (clé API ou export), OKX (clé API), SwissBorg (export)~~ ✅
- **V5.1** — Lecture des relevés Linxea en PDF.
- **V6** — Questions en langage naturel (« Combien ai-je investi ce trimestre ? »),
  historique mensuel de la valeur, suivi du DCA.
- **V7** — Tableau de bord de vie : échéances administratives, documents, rappels, objectifs.

---

## Pour le développeur (vérifications)

```
pip install -r requirements.txt pytest
python -m pytest -q
streamlit run app.py
```
