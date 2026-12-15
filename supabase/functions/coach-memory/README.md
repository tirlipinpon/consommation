# Edge `coach-memory`

**Pack mémoire factuelle** pour un **Compte** JWT (ADR 0019 / 0020, CONSO-87 / 135). Pas d’OpenAI.

Lit `coach_profiles`, `events`, `coach_zero_days`, `coach_plans`, `coach_rappels`, `coach_essai_fin_rappels`, `coach_essais`, `coach_retours` via le client utilisateur (RLS + filtre `user_id` JWT). Le `user_id` du body est ignoré. Exige `SUPABASE_ANON_KEY` (pas de repli service-role).

## Contract

`POST /functions/v1/coach-memory`

Headers:

- `Authorization: Bearer <user jwt>`

Body (l’un des deux) :

- `{ "period": 7 | 30 | 90 }`
- `{ "from": "YYYY-MM-DD", "to": "YYYY-MM-DD" }` (≤ 90 jours locaux inclus)

Response `200` : `{ "pack": { substance, timezone, from, to, total, days[], cadre, plan, rappels[], essaiFinRappels[], essais[], retours[] } }`

`days[].state` : `zero_confirme` | `conso` | `sans_saisie` (ADR 0005).

Extension (ADR 0020) : `plan` actif ou `null` ; rappels `enabled` ; fin d’essai `active` ; essais / retours de la fenêtre (pas de `texte` libre).

Erreurs : `401` unauthorized · `400` `period_invalid` / `period_too_long` / `profile_required` · `500` `*_load_failed` · `405`.

## Miroir

Logique pure : `pack.ts` ↔ `js/coach-memory-pack.js` (tests Node).
