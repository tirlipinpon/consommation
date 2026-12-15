# Tarif modèle : table dédiée et refresh admin

Le coût estimé du **Journal d’appels IA** lit un **Tarif modèle** stocké (in/out USD / 1M tokens, jour UTC), pas seulement le bootstrap figé. Rafraîchissement : bouton admin (sélecteur d’un modèle, force à chaque clic) via `model_pricing` + **Runner OpenAI** ; filet lazy uniquement s’il n’existe **aucun** tarif pour ce modèle. On a rejeté de dériver le barème du journal seul, de le coller sur `coach_ai_feature_config`, et un lazy quotidien systématique (l’admin pilote le refresh ; le filet évite un trou pour un nouveau produit).

## Considered Options

- Relire le dernier succès `model_pricing` dans le journal comme barème — rejeté (lecture floue ; journal ≠ source de prix).
- Lazy avant chaque estimation produit — rejeté (appels prix au mauvais moment ; admin suffit pour le refresh courant).
- Cron / job sans UI — rejeté pour le premier livrable (bouton Tokens + filet sans tarif).

## Consequences

- `estimateChatCostUsd` prend le **Tarif modèle** enregistré, sinon bootstrap.
- Une demande `model_pricing` refuse les nombres absurdes (non finis, négatifs, ou > 1000 USD / 1M) sans écraser l’existant.
- Ne consomme pas le **Quota IA** envie / bilan / chat (`quota_max` null sur `model_pricing`).
