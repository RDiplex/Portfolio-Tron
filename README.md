# Portfolio-Tron

Portfolio de Martin Houziaux dans l'esprit de *Tron : L'Héritage* : une intro 3D où le nom s'allume en néon entre les immeubles, puis une Grille à parcourir au défilement.

## Lancer le site

```bash
npm install
npm run dev            # serveur local
npm run build          # version à mettre en ligne, dans dist/
npm run build:single   # tout le site dans un seul fichier HTML, dans dist-single/
```

## Où modifier quoi

| Fichier | Rôle |
| --- | --- |
| `index.html` | Tous les textes du site |
| `public/` | Icône du site et image de partage (LinkedIn, messageries) |
| `src/images/` | Les images des fiches ; `anneaux.webp` et `ecrans.webp` regroupent celles affichées dans la scène |
| `src/style.css` | Couleurs, typographie, mise en page |
| `src/intro.js` | L'intro : ville, caméra, rythme (les clés `[seconde, valeur]`) |
| `src/grid.js` | La Grille : décor et position de la caméra pour chaque section |
| `src/glyphs.js` | Le lettrage du nom |
| `src/bike.js` | La moto lumineuse : itinéraire, arrêts, traînée |
| `src/derez.js` | La dérésolution : le texte se brise en cubes et se recompose |
| `src/duel.js`, `src/match.js` | Le mini-jeu caché : l'arène, puis les règles et l'adversaire (`LEVELS`) |
| `src/neon.js`, `src/blocks.js`, `src/post.js` | Néon, immeubles, halo et rendu final |

## Mettre en ligne

Copier le contenu de `dist/` à la racine de martinhouziaux.com. Seul `index.html` y est remplacé : laisser en place `.htaccess`, `robots.txt`, `sitemap.xml`, `img/`, le CV en PDF et les anciennes pages.

## Comportement

- L'intro dure 14,6 secondes et se joue en entier à chaque ouverture, sauf si l'adresse vise une section (`#projets`).
- Le bouton « Passer l'intro » et la touche Échap mènent directement au site.
- Si l'appareil peine, la définition baisse, puis le halo est retiré.
- Avec les animations réduites ou sans WebGL, le contenu reste lisible sans intro.
- Le bouton « Clu » échange le cyan et l'orange dans toute l'image (`src/post.js` pour la 3D, `.clu` dans `src/style.css` pour les textes).
- Un geste (molette, doigt, flèches) mène à l'étape suivante : chaque projet dans son anneau, puis chaque section. `plan()` dans `src/main.js` règle ces étapes. Avec les animations réduites, le défilement reste celui du navigateur.
- Sur écran étroit, les compétences s'ouvrent une par une et défilent toutes seules.
- Un duel de motos est caché : taper `tron` au clavier, ou toucher cinq fois le nom en haut de l'écran. La fiche « Jeux vidéo » donne l'indice. Trois manches gagnantes ; l'adversaire progresse à chaque point qu'on lui prend.
