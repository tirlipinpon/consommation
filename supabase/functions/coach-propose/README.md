# Edge `coach-propose`

Authenticated coach IA proposals (IDs only). See ADR 0002, ADR 0014, CONSO-120.

Passes through the **Socle IA** (`envie_propose` + versioned prompt + `coach_ai_call_log`). HTTP contract for the PWA is unchanged.

## Secrets (Supabase Dashboard → Edge Functions → Secrets)

- `OPENAI_API_KEY` — required for successful generations
- Optional: `OPENAI_MODEL` (overrides model from `coach_ai_feature_config` when set)

`SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY` are provided by the platform.

## Tables (service-role)

- `coach_ai_feature_config` / `coach_ai_prompt_versions` — feature registry
- `coach_ai_call_log` — token ledger (no `texteValide`)
- `coach_ai_quota` / `coach_ai_idempotency` — product quota + replay

## Contract

`POST /functions/v1/coach-propose`

Headers:

- `Authorization: Bearer <user jwt>`
- `Idempotency-Key: <string>`

Body (whitelist): `substance`, `timezone`, `local_date`, `texte_envie_valide`, `ids_catalogue_autorises`, optional `ids_liste_perso`, `mode`, conso fields…

Response: `{ "ids": string[] }` (0–3) or errors `401` / `400` / `429` / `502`.
