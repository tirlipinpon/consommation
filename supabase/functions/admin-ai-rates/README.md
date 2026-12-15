# admin-ai-rates

Admin-only Edge for **Tarif modèle** (CONSO-130).

## Actions (POST JSON)

- `list` → `{ rates, candidates }`
- `refresh` `{ model }` → force `model_pricing` via Runner OpenAI, upsert `coach_ai_model_rates`, return updated list

Auth: Bearer JWT + email allowlist (`tonyski3d@gmail.com`).

Secrets Edge :
- `OPENAI_API_KEY` — requis pour le refresh (Runner OpenAI / `model_pricing`)
- `DEEPSEEK_API_KEY` — stocké pour un futur branchement multi-provider ; les modèles `deepseek-chat` / `deepseek-reasoner` apparaissent déjà dans les candidats tarif (le prix est encore demandé via OpenAI)
