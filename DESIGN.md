---
name: Consommation
description: Carnet local de cigarettes et verres — papier chaud, encre forêt, pastilles franches.
colors:
  terre-cuite: "#c45c26"
  terre-cuite-soft: "rgba(196, 92, 38, 0.14)"
  ardoise-verre: "#3d6b8a"
  ardoise-verre-soft: "rgba(61, 107, 138, 0.16)"
  encre-foret: "#1a3a32"
  encre-foret-soft: "rgba(26, 58, 50, 0.62)"
  papier-chaud: "#f3efe6"
  papier-profond: "#e7e0d2"
  carte: "rgba(255, 252, 246, 0.72)"
  ligne: "rgba(26, 58, 50, 0.12)"
  surface-cream: "#fffaf3"
  on-accent: "#fff8f0"
  on-ink: "#f7f3ea"
  sous-moyenne: "#2f6b4f"
  sous-moyenne-soft: "rgba(47, 107, 79, 0.22)"
  moyenne-soft: "rgba(26, 58, 50, 0.1)"
  erreur: "#9b2c2c"
typography:
  display:
    fontFamily: "Syne, Segoe UI, sans-serif"
    fontSize: "clamp(1.8rem, 6vw, 2.4rem)"
    fontWeight: 800
    lineHeight: 1
    letterSpacing: "-0.03em"
  hero-count:
    fontFamily: "Syne, Segoe UI, sans-serif"
    fontSize: "clamp(4.5rem, 18vw, 6.5rem)"
    fontWeight: 800
    lineHeight: 0.9
    letterSpacing: "-0.05em"
  title:
    fontFamily: "Syne, Segoe UI, sans-serif"
    fontSize: "1.25rem"
    fontWeight: 700
    letterSpacing: "-0.02em"
  body:
    fontFamily: "Atkinson Hyperlegible, Segoe UI, sans-serif"
    fontSize: "1rem"
    fontWeight: 400
    lineHeight: 1.45
  label:
    fontFamily: "Atkinson Hyperlegible, Segoe UI, sans-serif"
    fontSize: "0.75rem"
    fontWeight: 400
    letterSpacing: "0.08em"
rounded:
  section: "18px"
  hero: "22px"
  cell: "12px"
  analysis: "14px"
  pill: "999px"
spacing:
  xs: "0.35rem"
  sm: "0.6rem"
  md: "1.1rem"
  lg: "1.5rem"
  app-pad-x: "1.1rem"
  app-pad-y: "1.25rem"
components:
  button-default:
    backgroundColor: "{colors.surface-cream}"
    textColor: "{colors.encre-foret}"
    rounded: "{rounded.pill}"
    padding: "0.7rem 1rem"
  button-accent:
    backgroundColor: "{colors.terre-cuite}"
    textColor: "{colors.on-accent}"
    rounded: "{rounded.pill}"
    padding: "0.7rem 1rem"
  button-primary:
    backgroundColor: "{colors.encre-foret}"
    textColor: "{colors.on-ink}"
    rounded: "{rounded.pill}"
    padding: "0.7rem 1rem"
  button-ghost:
    backgroundColor: "transparent"
    textColor: "{colors.encre-foret}"
    rounded: "{rounded.pill}"
    padding: "0.7rem 1rem"
  chip:
    backgroundColor: "transparent"
    textColor: "{colors.encre-foret-soft}"
    rounded: "{rounded.pill}"
    padding: "0.35rem 0.7rem"
  chip-active:
    backgroundColor: "{colors.encre-foret}"
    textColor: "{colors.on-ink}"
    rounded: "{rounded.pill}"
    padding: "0.35rem 0.7rem"
  section-card:
    backgroundColor: "{colors.carte}"
    textColor: "{colors.encre-foret}"
    rounded: "{rounded.section}"
    padding: "1.1rem 1rem 1.2rem"
  toast:
    backgroundColor: "{colors.encre-foret}"
    textColor: "{colors.on-ink}"
    rounded: "{rounded.pill}"
    padding: "0.7rem 1rem"
---

# Design System: Consommation

## Overview

**Creative North Star: "Le carnet de bar"**

Consommation se lit comme un carnet qu’on ouvre pour cocher un geste — cigarette ou verre — sans sermon. L’interface est chaude, lisible, densifiée pour le téléphone : fond papier, cartes translucides, chiffres Syne massifs, actions en pastilles. L’accent terre cuite est rare et utile (CTA, alerte « au-dessus »), jamais décoratif en nappe.

Le système actuel est **light**. Un **dark mode** est prévu : mêmes rôles (papier / encre / accent / sous-moyenne), pas un dashboard tech sombre générique. Jusqu’à ce qu’il existe en code, le light documenté ici fait autorité.

**Key Characteristics:**
- Papier chaud + encre forêt + un seul accent terre cuite
- Colonnes étroites (`min(560px)`), portrait-first
- Pastilles (boutons, chips, toasts, heures)
- Profondeur tonale + blur léger, presque sans ombre
- Accessible body (Atkinson Hyperlegible) ; display (Syne) pour marque et chiffres

## Colors

Palette chaude, contrastée, semi-plate : un accent, une encre, un papier.

### Primary
- **Terre cuite** (`#c45c26`): CTA accent (`btn-accent`), lien, tendance « au-dessus », theme log. Soft (`rgba(196, 92, 38, 0.14)` / `0.28`) pour pastilles d’heure et cellules vs-above.

### Neutral
- **Encre forêt** (`#1a3a32`): texte, chrome actif (chip selected, `btn-primary`, toast, theme-color app). Soft (`rgba(26, 58, 50, 0.62)`) pour lede, labels, muted.
- **Papier chaud** (`#f3efe6`) → **Papier profond** (`#e7e0d2`): fond en dégradé vertical + glows radiaux accent/encre.
- **Carte** (`rgba(255, 252, 246, 0.72)`): surfaces hero/section avec `backdrop-filter: blur(8px)`.
- **Ligne** (`rgba(26, 58, 50, 0.12)`): bordures.
- **Surface cream** (`#fffaf3`): boutons secondaires, cellules cal, inputs time.

### Semantic (calendar / trend)
- **Sous moyenne** (`#2f6b4f` + soft): jours / tendances bas.
- **Moyenne soft** (`rgba(26, 58, 50, 0.1)`): jours ≈ moyenne.
- **Erreur** (`#9b2c2c`): états log en erreur.

**The One Accent Rule.** La terre cuite n’occupe qu’une minorité de l’écran : CTA principal du moment, signal « au-dessus », jamais fond plein de section.

**The Role-First Dark Rule.** Le dark mode futur remappe les mêmes rôles ; il n’introduit pas une seconde identité « neon / glassmorphism dashboard ».

## Typography

**Display Font:** Syne (Segoe UI)
**Body Font:** Atkinson Hyperlegible (Segoe UI)

**Character:** Syne porte la marque et les totaux (carré, lourd, tracking négatif). Atkinson porte la lecture quotidienne (clair, honnête, mobile-friendly).

### Hierarchy
- **Display / brand** (800, `clamp(1.8rem, 6vw, 2.4rem)`, tracking `-0.03em`): titre `Consommation`.
- **Hero count** (800, `clamp(4.5rem, 18vw, 6.5rem)`, lh `0.9`): total du jour — signal dominant.
- **Title** (Syne ~700–800, `1.25rem`): titres de section, valeurs d’analyse.
- **Body** (400, `1rem`, lh `1.45`): copy, listes, hints. Lede plafonné ~`28ch`.
- **Label** (uppercase, `0.75rem`, tracking `0.08em`): « Aujourd’hui », labels d’analyse, jours de semaine.

**The Big Number Rule.** Le total du jour est le plus grand élément de type de l’écran ; rien d’autre ne le concurrence.

## Layout

Colonne unique centrée `width: min(560px, 100%)`, padding `1.25rem 1.1rem 2.5rem`. Rythme vertical : hero ~`1.6rem` de marge, sections ~`1.5rem`. Grille calendrier 7 colonnes, gap `0.35rem`. Analyse en grille 2×2 (1 colonne sous `380px`). Densité « outil de poche » : beaucoup d’info, peu de chrome.

## Elevation & Depth

Plat par défaut. La profondeur vient du **tonal layering** (papier → carte translucide → cream) et d’un blur `8px` sur les cartes. Une seule ombre structurelle notable : toast (`0 10px 30px rgba(26, 58, 50, 0.25)`). Sélection calendrier : outline + scale léger, pas de drop shadow lourde.

**The Flat-By-Default Rule.** Pas de multi-layer shadows ni glow néon ; l’ombre sert le toast (et éventuellement des états focus), pas la décoration.

## Shapes

Rayon de section généreux (`18px`, hero `22px`), cellules `12px`, **pastilles** `999px` pour boutons, chips, toasts, heures, inputs time. Icon-buttons circulaires `2.4rem`.

**The Pill Actions Rule.** Toute action primaire/secondaire tactile est une pastille, pas un rectangle sharp.

## Components

### Buttons
Pastilles franches, border `1px` ligne sauf accent/primary. Hover : `translateY(-1px)`. Disabled : opacity `0.45`.
- **Default:** cream / encre
- **Accent:** terre cuite / on-accent — geste « +1 »
- **Primary:** encre / on-ink — navigation forte (ex. « Voir les stats »)
- **Ghost:** transparent

### Chips
Filtres de période. Idle : transparent + texte soft. Active : fond encre, texte on-ink.

### Cards / Containers
Sections et hero : fond carte, bordure ligne, radius section/hero, blur. Analysis : cream soft, radius `14px`.

### Inputs / Fields
`input[type=time]` : pastille cream, bordure ligne. Pas de champ texte libre dominant.

### Calendar cells
Carrés arrondis `12px`, états `today` / `selected` / `vs-*`. Signature du produit.

### Toast
Pastille encre fixe en bas, ombre unique du système.

### Motion
`rise` (entrée sections), `pop` (log). Respect strict de `prefers-reduced-motion: reduce`.

## Do's and Don'ts

### Do:
- **Do** garder la colonne ≤560px et le hero-count comme ancre visuelle.
- **Do** utiliser terre cuite pour l’action / le signal, encre pour le chrome.
- **Do** prévoir le dark mode comme remap de rôles (papier/encre/accent/sémantique), pas comme rebrand.
- **Do** conserver Atkinson + Syne et les pastilles pour les actions.

### Don't:
- **Don't** introduire une seconde accent « AI purple » ou un look wellness pastel quit-smoking.
- **Don't** empiler des ombres ou des glows sur les sections.
- **Don't** faire concurrencer un titre secondaire avec le hero-count.
- **Don't** traiter le dark mode futur comme un dashboard SaaS sombre générique.
