# admin-ai-rates

Admin-only Edge for **Tarif modèle** (CONSO-130).

## Actions (POST JSON)

- `list` → `{ rates, candidates }`
- `refresh` `{ model }` → force `model_pricing` via Responses API + `web_search` (vérif pages pricing), upsert seulement si `verified:true`, sinon erreur (`unverified` / `absurd_price`) sans écraser

Auth: Bearer JWT + email allowlist (`tonyski3d@gmail.com`).

Secrets Edge :
- `OPENAI_API_KEY` — requis pour le refresh (Responses + web_search / `model_pricing`)
- `DEEPSEEK_API_KEY` — stocké pour un futur branchement multi-provider ; les modèles `deepseek-chat` / `deepseek-reasoner` apparaissent déjà dans les candidats tarif (le prix est vérifié via OpenAI + web)
