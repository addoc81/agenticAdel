# Simulateur d'ALR échoguidée (EVC Academy)

**Pour l'utiliser sur PC : double-cliquez sur `simulateur-alr.html`.** Rien à installer.

La souris déplace la sonde, le clavier fait le reste (les touches sont affichées à l'écran, clavier AZERTY).

| Fichier | Rôle |
|---|---|
| `blocs.js` | Les 13 blocs : anatomie en mm et texte des fiches. **C'est ici qu'on corrige un texte ou un volume.** |
| `echo.js` | Moteur d'image : coupe 3D, speckle, ombres, Doppler, aiguille, diffusion |
| `corps.js` | Dessins du corps et de la sonde |
| `app.js`, `style.css`, `index.html` | Écrans, score, clavier |
| `construire.sh` | Régénère `simulateur-alr.html` après une modification |
| `test.js` | `node test.js` : vérifie que chaque bloc est réalisable et que le trajet conseillé est sûr |

Anatomie simplifiée, contenu à relire par un médecin avant diffusion à des candidats.
