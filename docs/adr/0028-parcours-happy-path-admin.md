# Jeux de données happy path (origin parcours) distincts des Données démo

Les happy paths Carnet / Coach se listent dans l’onglet **Parcours** des **Outils admin**. Chaque entrée a des étapes et un fichier de seed. Le bouton de chargement n’apparaît qu’après vérification (`verified: true` dans le catalogue). Les lignes portent `origin: parcours` et un `parcoursId` ; elles sont visibles dans l’accueil seulement pendant la session active, hors **Sync**, et ne remplacent pas le carnet réel (caché le temps du parcours). On a rejeté de réutiliser `origin: demo` (ADR 0015 : démo invisible dans le carnet) et d’effacer IndexedDB au chargement.

## Considered Options

- Réutiliser `origin: demo` pour les seeds de parcours — rejeté : la démo doit rester invisible dans le carnet.
- Remplacer tout le contenu local au chargement — rejeté : perte des vraies saisies.
- Bouton de chargement dès la création du catalogue — rejeté : le bouton prouve qu’un humain a rejoué les étapes.

## Consequences

- Filtre UI partagé (`visibleEvents` / `visibleCoachRows`) ; sync via adaptateurs « sync-safe » qui ignorent `parcours` et `demo`.
- Catalogue versionné : `data/parcours/catalogue.json` + un JSON par parcours.
- Critère Jira : le happy path figure dans l’onglet avec jeu de données ; bouton présent une fois vérifié.
