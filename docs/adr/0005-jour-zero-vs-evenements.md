# 0005 — Jour zéro incompatible avec un Événement le même jour

Un **Jour zéro** est une confirmation explicite « pas de conso », pas une déduction depuis l’absence de saisie. Si un **Événement** de la **Substance coachée** existe déjà pour ce **Jour local**, on refuse la confirmation. Si un **+1** arrive après confirmation, on retire le **Jour zéro** du jour (delete + sync pending) pour ne pas mentir à la future règle 7/7.

## Considered Options

- Garder zéro et événements indépendants (rejeté : un jour « confirmé zéro » avec une cigarette le même jour trompe le bilan).
- Empêcher le +1 tant qu’un zéro est actif (rejeté : le carnet +1 reste prioritaire et immédiat).

## Consequences

- L’UI « Zéro aujourd’hui » est désactivée / explique le refus quand la conso du jour > 0.
- Le flux +1 (et undo qui remonte à 0) doit rafraîchir l’état zéro du jour.
