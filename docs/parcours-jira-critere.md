# Critère Jira — onglet Parcours

## Phrase à ajouter (étapes de vérification)

> Le happy path figure dans l’onglet Parcours des Outils admin, avec son jeu de données. Le bouton de chargement est présent une fois le parcours vérifié.

## Périmètre

Tickets CONSO qui décrivent un parcours **Carnet** ou **Coach** (saisie, jour zéro, bilan, onboarding, check-in, envie, plan, objectif, compteur, économies, réglages J+1, sync compte). Pas admin / spike / infra seuls.

## Statut de la reprise

- Règle Cursor [`.cursor/rules/jira-ticket-wording.mdc`](../.cursor/rules/jira-ticket-wording.mdc) : à jour.
- API Jira / Atlassian : **non disponible** dans cette session (pas de token, pas de MCP). À reprendre dès que l’API est joignable : ajouter la phrase aux descriptions des tickets de parcours **sans changer leur statut**.

## Mapping catalogue → domaine ticket

| id catalogue | Domaine |
| --- | --- |
| carnet-plus-cigarette | Carnet |
| carnet-plus-verre | Carnet |
| carnet-annuler | Carnet |
| carnet-calendrier-jour | Carnet |
| carnet-bilan-7j | Bilan / Carnet |
| coach-onboarding-complet | Coach |
| coach-check-in | Coach |
| coach-jour-zero | Coach |
| coach-envie-plan | Coach |
| coach-objectif | Coach |
| coach-compteur | Coach |
| coach-economies | Coach |
| coach-reglages-jplus1 | Coach |
| compte-sync | Auth / Sync (verified false tant que OAuth non rejoué) |
