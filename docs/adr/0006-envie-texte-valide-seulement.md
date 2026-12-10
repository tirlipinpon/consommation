# 0006 — Texte d’envie stocké seulement à la validation

Une **Envie** est créée `ouverte` dès l’ouverture du parcours « J’ai envie ». Le texte tapé reste local à l’UI jusqu’à validation ; on ne persiste `texteValide` que sur le passage à `validee`. Une fermeture avant validation passe en `abandonnee` sans texte. Alternative rejetée : autosave du brouillon (récupération après crash) — on privilégie la règle produit « stocker uniquement le texte validé » (CONSO-29) et on évite de synchroniser des demi-phrases.
