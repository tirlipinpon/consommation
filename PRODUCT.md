# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

Personne qui veut suivre sa propre consommation au quotidien, surtout sur téléphone Android (PWA). Le job : noter un geste en une seconde, puis relire le jour, le mois et la tendance — prise de conscience, pas coaching.

## Product Purpose

**Consommation** (raccourci « Conso ») enregistre localement chaque cigarette et chaque verre, puis montre le calendrier et l’évolution. Succès = logger sans friction et comprendre comment ça bouge dans le temps, sans compte ni serveur.

## Positioning

Suivi multi-pistes (cigarette + verre) entièrement sur l’appareil : +1 immédiat, undo par piste, calendrier et courbes sur les mêmes écrans. Aucun cloud, aucun objectif « arrêt » imposé.

## Operating Context

- Usage principal : téléphone, portrait, souvent hors ligne une fois installée.
- Gestes : raccourci PWA « +1 cigarette » (`log.html`), boutons hero, détail d’un jour (heures), export JSON/CSV.
- Données dans IndexedDB du navigateur ; pas de sync.

## Capabilities and Constraints

**Confirmé**
- Événements horodatés : cigarette et verre (1 clic = 1 unité).
- Même app, pas d’écran dédié alcool : hero dual, calendrier dual, deux courbes, analyses séparées.
- Undo séparé par piste ; détail jour chronologique mélangé ; coloration calendrier vs moyenne = cigarettes seulement.
- Stockage local IndexedDB ; export avec `type` (`cigarette` | `verre`) ; anciens exports sans type = cigarettes.
- Pas de raccourci PWA « +1 verre » pour l’instant.
- UI en français.

**Hors scope actuel (README)**
- Objectifs anti-tabac / anti-alcool, notifications, sync cloud, polish iOS poussé, stats avancées.

**Confirmé (UI)**
- Accent verre : bleu ardoise `#3d6b8a` (distinct de la terre cuite clope).

## Brand Commitments

- Nom produit : **Consommation** ; short name **Conso**.
- Voix : directe, courte, française (libellés métier : cigarette, verre, aujourd’hui, évolution).

## Evidence on Hand

- App runnable : `index.html`, `log.html`, `css/styles.css`, `js/*`, `manifest.webmanifest`, icônes dans `icons/`.
- Pas de témoignages, benchmarks, ni assets marketing à inventer.

## Product Principles

1. Un geste, un événement — la friction d’enregistrement reste minimale.
2. Les données restent sur l’appareil ; la confiance prime sur les features cloud.
3. Deux pistes visibles ensemble, jamais un second produit « alcool ».
4. Montrer l’évolution claire (jour / mois / courbe) avant tout discours motivationnel.
5. Préserver ce qui marche déjà (PWA Android-first, undo, export) en étendant, pas en remplaçant.
