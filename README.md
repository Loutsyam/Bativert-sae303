# Bativert — site dataviz (SAÉ 3.Crea.03)

Site one-page en scrollytelling : *Comment le climat, la géographie et les traditions locales ont-ils façonné l'évolution des habitations ?*

## Lancer le site

Ouvrir `index.html` dans un navigateur, ou mieux avec un petit serveur local (extension **Live Server** de VS Code, ou `npx serve .`).
Une connexion internet est nécessaire pour GSAP (cdnjs) et les polices (Google Fonts).

## Arborescence

```
habiter-le-climat/
├── index.html        Structure HTML (aucun style inline)
├── css/style.css     Styles, nommage BEM
├── js/main.js        Animations GSAP + ScrollTrigger, sons, graphiques
├── img/              Illustrations (PNG détourés depuis Illustrator)
└── snd/              Sons (MP3), chargés au clic sur « Son »
```

## Méthode BEM

`bloc__élément--modificateur`, un bloc = un composant autonome :

| Bloc | Rôle | Exemples |
|---|---|---|
| `nav` | barre fixe | `nav__brand`, `nav__brand-logo`, `nav__link` |
| `btn` | bouton pilule | `btn--sand`, `btn--small` |
| `hero` | ouverture | `hero__title`, `hero__house--hutte` |
| `chapter` | un chapitre | `chapter--blue`, `chapter__title` |
| `scene` | animation figée au scroll | `scene__stage--a4`, `scene__item`, `scene__ground` |
| `data-panel` | chiffre dans une scène | `data-panel__value`, `data-panel__source`, `data-panel--right` |
| `tag` | étiquette dans une scène | — |
| `stat` | chiffre + carte sous une scène | `stat--reverse`, `stat__value` |
| `card` | carte crème | `card__legend`, `card__image` |
| `chart-donut`, `chart-bars`, `chart-waffle`, `chart-gestures` | graphiques | `chart-bars__fill`… |
| `heat-chart`, `wall-thermo`, `windmill`, `cracks` | éléments propres aux scènes | `heat-chart__bar--record`, `windmill__part--rotor` |
| `transition`, `footer`, `wave` | transition, pied de page, vagues | `footer__brand`, `footer__logo-card`, `wave--blue`… |

Les variables CSS (couleurs, polices) sont dans `:root`. Dans les scènes, les tailles sont en **`cqw`** (container query : % de la largeur du plateau) pour que tout garde les mêmes proportions quelle que soit la taille d'écran.

## Responsive : mobile first

Les styles de base sont ceux du mobile (wireframe 390 px), puis des `@media (min-width: …)` enrichissent la mise en page : 641px (pied de page en 3 colonnes), 761px (deux colonnes, scènes plein écran), 821px (liens de navigation). Sur mobile, les scènes gardent leur hauteur naturelle et sont figées au centre de l'écran.

## Fonctionnement des animations (`js/main.js`)

1. **`Build`** pose les illustrations de chaque scène (positions en % du plateau).
2. **`Timelines`** décrit chaque animation avec une timeline GSAP, en « secondes de vidéo » (reprises des vidéos d'origine).
3. **`createScene()`** relie la timeline au scroll : `ScrollTrigger` avec `pin: true` (la scène reste figée) et `scrub` (l'animation suit la molette). Longueur de scroll = durée × 40 % de l'écran ; 3 s de pause à la fin pour lire la dernière info.
4. **`Sound`** : sons désactivés par défaut, chargés au premier clic, joués seulement quand on descend.
5. **`animateCards()`** : les graphiques des cartes se dessinent une fois quand ils entrent à l'écran.

Accessibilité : `prefers-reduced-motion` affiche directement l'état final, sans animation ; focus visible ; textes alternatifs sur les images.

À noter : pas de `scroll-behavior: smooth` en CSS (il décale les scènes figées) ; le défilement doux des liens d'ancre est fait en JS.

## Sources des données

INSEE, Géorisques, France Assureurs, CCR, Météo-France, Copernicus, ADEME, PNUE, ministère de la Transition écologique, loi Climat et résilience, Passivhaus Institut, P. Bairoch.
