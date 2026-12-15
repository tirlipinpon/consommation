# Edge `coach-propose`

Authenticated coach IA proposals (IDs only). See ADR 0002, ADR 0014, CONSO-120.

Passes through the **Socle IA** (`envie_propose` + versioned prompt + `coach_ai_call_log`) via the shared **Runner OpenAI** (`runOpenAiChatCompletion`). HTTP contract for the PWA is unchanged. `model_pricing` is seeded for CONSO-130 (rate refresh) and does not consume envie/bilan/chat quotas.

## Secrets (Supabase Dashboard → Edge Functions → Secrets)

- `OPENAI_API_KEY` — required for successful generations
- Optional: `OPENAI_MODEL` — used only when feature config cannot be loaded (fallback)

`SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY` are provided by the platform.

## Tables (service-role)

- `coach_ai_feature_config` / `coach_ai_prompt_versions` — feature registry (`user_template` with `{{allowed_ids}}` / `{{substance}}` / `{{mode_line}}` / `{{texte_envie}}`)
- `coach_ai_call_log` — token ledger (no `texteValide`); `kind` = `generation` | `embedding`
- `coach_ai_quota` / `coach_ai_idempotency` — product quota + replay
- Stub `memoire_embedding` (inactive) + `reindex_hook` for CONSO-88

## Contract

`POST /functions/v1/coach-propose`

Headers:

- `Authorization: Bearer <user jwt>`
- `Idempotency-Key: <string>`

Body (whitelist): `substance`, `timezone`, `local_date`, `texte_envie_valide`, `ids_catalogue_autorises`, optional `ids_liste_perso`, `mode`, conso fields…

Response: `{ "ids": string[] }` (0–3) or errors `401` / `400` / `429` / `502`.
