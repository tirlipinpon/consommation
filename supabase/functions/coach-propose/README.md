# Edge `coach-propose`

Authenticated coach IA proposals (IDs only). See ADR 0002 and CONSO-18.

## Secrets (Supabase Dashboard → Edge Functions → Secrets)

- `OPENAI_API_KEY` — required for successful generations
- Optional: `OPENAI_MODEL` (default `gpt-4o-mini`)

`SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY` are provided by the platform.

## Contract

`POST /functions/v1/coach-propose`

Headers:

- `Authorization: Bearer <user jwt>`
- `Idempotency-Key: <string>`

Body (whitelist): `substance`, `timezone`, `local_date`, `texte_envie_valide`, `ids_catalogue_autorises`, optional `ids_liste_perso`, `mode`, conso fields…

Response: `{ "ids": string[] }` (0–3) or errors `401` / `400` / `429` / `502`.
