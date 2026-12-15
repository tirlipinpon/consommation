# Edge `coach-memory`

**Pack mémoire factuelle** pour un **Compte** JWT (ADR 0019 / CONSO-87). Pas d’OpenAI.

Lit `coach_profiles`, `events`, `coach_zero_days` via le client utilisateur (RLS). Le `user_id` du body est ignoré.

## Contract

`POST /functions/v1/coach-memory`

Headers:

- `Authorization: Bearer <user jwt>`

Body (l’un des deux) :

- `{ "period": 7 | 30 | 90 }`
- `{ "from": "YYYY-MM-DD", "to": "YYYY-MM-DD" }` (≤ 90 jours locaux inclus)

Response `200` : `{ "pack": { substance, timezone, from, to, total, days[], cadre } }`

`days[].state` : `zero_confirme` | `conso` | `sans_saisie` (ADR 0005).

Erreurs : `401` unauthorized · `400` `period_invalid` / `period_too_long` / `profile_required` · `405`.

## Miroir

Logique pure : `pack.ts` ↔ `js/coach-memory-pack.js` (tests Node).
