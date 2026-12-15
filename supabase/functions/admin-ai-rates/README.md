# admin-ai-rates

Admin-only Edge for **Tarif modèle** (CONSO-130).

## Actions (POST JSON)

- `list` → `{ rates, candidates }`
- `refresh` `{ model }` → force `model_pricing` via Runner OpenAI, upsert `coach_ai_model_rates`, return updated list

Auth: Bearer JWT + email allowlist (`tonyski3d@gmail.com`). Requires `OPENAI_API_KEY` for refresh.
