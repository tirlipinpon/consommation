# admin-ai-rates

Admin-only Edge for **Tarif modèle** (CONSO-130).

## Actions (POST JSON)

- `list` → `{ rates, candidates, defaultProductModel }` (`defaultProductModel` = `envie_propose.model`)
- `refresh` `{ model }` → force `model_pricing` via Responses API + `web_search` (vérif pages pricing), upsert seulement si `verified:true`, sinon erreur (`unverified` / `absurd_price`) sans écraser
- `set_default` `{ model }` → pose le modèle Envies (`envie_propose`) si OpenAI vivant (`gpt-6-luna` aujourd’hui)

Auth: Bearer JWT + email allowlist (`tonyski3d@gmail.com`).

Secrets Edge :
- `OPENAI_API_KEY` — requis pour le refresh (Responses + web_search / `model_pricing`)
- `DEEPSEEK_API_KEY` — stocké pour un futur branchement multi-provider ; candidats Tokens : famille GPT-6 chat (`gpt-6-luna` … `gpt-6.3-astra`) + `deepseek-flash` / `deepseek-v4-pro` (retirés / bientôt coupés exclus)
