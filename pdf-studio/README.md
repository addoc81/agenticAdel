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

## Lancer Folio sur votre ordinateur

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
- `vendor/` : pdf.js 6.5.438 (version « legacy », compatible navigateurs plus anciens) et pdf-lib 1.17.1, avec leurs licences.
