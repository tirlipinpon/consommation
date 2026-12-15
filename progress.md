# Progress — Fix refresh tarif model_pricing (anti-invention)

## Statut

Terminé
Dernière mise à jour — 2026-12-15 15:00

## Étapes prévues

- [x] Empêcher l’IA d’inventer un tarif (prompt + parse refus si non vérifié)
- [x] Miroir Edge + migration prompt v2 + Responses/web_search
- [x] Tests unitaires (26 pass)
- [x] Déployer admin-ai-rates / coach-propose et vérifier un refresh live

## Étape actuelle

Terminé.

## Dernier résultat utile

Refresh live OK :
- `gpt-4o-mini` → **0,15 / 0,60** USD/1M
- `deepseek-reasoner` → **0,14 / 2,19** USD/1M (plus inventé)

Branche locale : `feature/model-pricing-no-invent` (pas encore commit/PR).

## Prochaine action

Commit + PR vers develop si demandé.

## Blocages

Aucun
