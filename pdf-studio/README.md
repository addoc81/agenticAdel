# Folio : éditeur PDF dans le navigateur

Folio est un lecteur et éditeur PDF original, écrit de zéro avec deux bibliothèques libres :
[pdf.js](https://github.com/mozilla/pdf.js) (Mozilla, licence Apache 2.0) pour afficher les pages
et [pdf-lib](https://github.com/Hopding/pdf-lib) (licence MIT) pour écrire le PDF final.
Les fichiers restent sur l'appareil : rien n'est envoyé sur internet.

## Ce qu'il sait faire

| Besoin | Outil |
| --- | --- |
| Corriger le texte existant du PDF | **Modifier le texte** (touche E) : cliquez sur une ligne, réécrivez-la. Folio masque l'ancienne ligne et réécrit la nouvelle avec la même police (sans, serif ou mono), la même taille et la même couleur. Videz la ligne pour l'effacer. Bouton « Texte d'origine » pour revenir en arrière. |
| Ajouter du texte, une note | **Texte** (T), **Note** (N) |
| Annoter | **Surligner** (H), **Dessin** (D), **Rectangle** (R), **Masquer** une zone (B) |
| Signer | **Signer** : dessinez ou tapez votre nom ; la signature est mémorisée sur l'appareil |
| Remplir un formulaire PDF | Outil **Sélection** (V), cliquez dans les champs |
| Organiser les pages | Colonne de gauche : glisser-déposer, monter/descendre, pivoter, supprimer, page blanche |
| Fusionner | **Fusionner** ajoute un ou plusieurs PDF à la fin |
| Lire | Zoom (Ctrl + molette), recherche sans tenir compte des accents (Ctrl+F) |
| Enregistrer, imprimer | **Enregistrer** (Ctrl+S) produit un vrai fichier PDF ; **Imprimer** |

Annuler / rétablir : Ctrl+Z / Ctrl+Y. Supprimer l'élément sélectionné : Suppr. Déplacer finement : flèches.

## Logiciel de bureau (Windows, Mac, Linux)

Folio existe aussi en logiciel à installer, construit avec Electron. En plus de la version web :
menus en français, boîtes « Ouvrir » et « Enregistrer sous » de votre système, double-clic sur un PDF
pour l'ouvrir dans Folio, alerte si vous fermez sans enregistrer, fonctionnement 100 % hors ligne.

### Récupérer l'installateur

1. Sur GitHub, ouvrez l'onglet **Actions** du dépôt, puis l'exécution la plus récente de **Folio - logiciel de bureau**.
2. En bas de la page, rubrique **Artifacts**, téléchargez :
   - `Folio-Windows` : contient `Folio Setup 1.0.0.exe` ;
   - `Folio-macOS` : contient `Folio-1.0.0-universal.dmg` (Mac Intel et Apple Silicon) ;
   - `Folio-Linux` : contient `Folio-1.0.0.AppImage`.
3. Décompressez le fichier `.zip` téléchargé.

### Installer

Le logiciel n'est pas encore « signé » (certificat payant, environ 100 à 400 € par an selon le système),
donc votre ordinateur affiche un avertissement la première fois :

- **Windows** : lancez `Folio Setup 1.0.0.exe`. Si « Windows a protégé votre ordinateur » s'affiche,
  cliquez sur **Informations complémentaires**, puis **Exécuter quand même**.
- **Mac** : ouvrez le `.dmg`, glissez Folio dans **Applications**. Au premier lancement, si le Mac refuse,
  ouvrez **Réglages système > Confidentialité et sécurité**, puis cliquez sur **Ouvrir quand même** en bas.
- **Linux** : rendez le fichier exécutable (`chmod +x Folio-1.0.0.AppImage`) puis lancez-le.

### Construire soi-même

Avec [Node.js](https://nodejs.org) installé, dans ce dossier :

```bash
npm install
```

```bash
npm start
```

lance Folio en mode développement, et `npm run dist` fabrique l'installateur du système sur lequel vous êtes.

## Lancer la version web sur votre ordinateur

Le navigateur refuse d'exécuter ce type d'application en double-cliquant sur `index.html` :
il faut un petit serveur local. Dans un terminal, depuis ce dossier :

```bash
python3 -m http.server 8000
```

puis ouvrez http://localhost:8000 dans Chrome, Edge, Firefox ou Safari.

## Limites connues

- La correction de texte remplace une ligne entière par du texte en police standard
  (Helvetica, Times ou Courier) : très proche, mais pas toujours identique à une police spéciale.
  Les caractères hors alphabet latin (grec, arabe, emoji) sont remplacés par « ? » dans le fichier enregistré.
- Le texte écrit en biais ou à la verticale ne peut pas être corrigé (on peut le masquer et réécrire par-dessus).
- Un formulaire rempli est « aplati » à l'enregistrement : les valeurs deviennent du contenu fixe.
- Les PDF protégés par un mot de passe s'ouvrent, mais un PDF chiffré peut être mal réenregistré.

## Fichiers

- `index.html`, `style.css`, `app.js` : l'application.
- `desktop/` : le logiciel de bureau (fenêtre, menus, accès aux fichiers) et son icône.
- `fonts/` : polices incluses (SIL OFL / Apache 2.0) pour fonctionner hors ligne.
- `vendor/` : pdf.js 6.5.438 (version « legacy », compatible navigateurs plus anciens) et pdf-lib 1.17.1, avec leurs licences.
