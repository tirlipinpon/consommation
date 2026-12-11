# Rappel fin d’essai : ponctuel, opt-in, hors des 3 slots

Un **Rappel fin d’essai** est une intention **ponctuelle** liée à un **Essai** chronométré : il ne part **que** si l’utilisateur a coché un opt-in explicite au démarrage du **Minuteur**. Il ne consomme **pas** les 3 slots de **Rappel** récurrents (ADR 0011). Le **Minuteur** reste non-notif par défaut (ADR 0010) : sans opt-in, aucune **Notification push** ni due de fin. Fermer l’essai ou déposer un **Retour d’essai** annule le rappel ponctuel. Livraison garantie = due à l’ouverture (reprise vers le Retour) ; push app fermée = best-effort avec **Compte** + permission (ADR 0003 / CONSO-47 go), jamais sans opt-in.

## Considered Options

- Push automatique à chaque fin de **Minuteur** — rejeté : contredit ADR 0010 et l’AC « pas envoyé sans opt-in ».
- Réutiliser une ligne `coach_rappels` / un 4ᵉ slot — rejeté : modèle quotidien ≠ événement ponctuel ; ADR 0011 les sépare déjà.
- Opt-in seulement dans les réglages globaux — rejeté : le lien à **cet** essai (durée, action) serait flou ; l’opt-in vit sur l’écran Essai chronométré.
- Essais sans durée (`J’ai essayé`) — pas de **Rappel fin d’essai** : il n’y a pas d’instant de fin planifié.
