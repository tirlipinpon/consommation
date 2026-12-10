# Remplacement du Plan seulement à confirmation

Quand une nouvelle **Proposition IA** mène à un brouillon de **Plan**, l’ancien **Plan** actif reste la vérité métier jusqu’à confirmation explicite du nouveau. On refuse le remplacement silencieux à l’ouverture du parcours ou à l’affichage des IDs : l’utilisateur peut abandonner sans perdre l’engagement en cours.

## Considered Options

- Remplacer dès la validation d’**Envie** — rejeté : une envie n’est pas encore un plan accepté.
- Remplacer dès la persistance de la **Proposition IA** — rejeté : la proposition est affichée, pas engagée.
