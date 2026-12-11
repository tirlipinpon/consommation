# Essai à Minuteur in-app ; Liste personnelle via Retour positif

Un **Essai** se joue dans l’app : **Minuteur** visible, fermer = stop. On ne programme pas de **Notification push** ni d’alarme système pour la fin de ce décompte (le canal push reste celui des **Rappels**, CONSO-33). Après l’essai (terminé ou arrêté), un **Retour d’essai** à trois verdicts fixe le résultat. Seuls `aide` et `un_peu` ajoutent l’ID d’action à la **Liste personnelle** (y compris un ID déjà présent au **Catalogue**, traité comme favori). On ne crée pas de tips free-text.

## Considered Options

- Fin d’essai en **Notification push** / alarme — rejeté pour CONSO-32 (AC « minuteur non-notif ») ; les rappels produit viennent plus tard.
- **Liste personnelle** = uniquement IDs hors **Catalogue** — rejeté : les retours positifs portent surtout sur des actions catalogue ; un favori catalogue doit pouvoir remonter dans les propositions.
- Remplacer le **Retour** libre (`texte`) sans verdict — rejeté : le ticket impose trois libellés métier ; le champ libre n’alimente pas la liste.
