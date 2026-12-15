# coach-memory-index (CONSO-88)

Indexation **Mémoire sémantique** + Opt-in embeddings + smoke `find_similar`.

## Actions (POST JWT)

- `get_opt_in` — flag du Compte connecté
- `set_opt_in` — admin only ; `{ embeddingsOptIn: true|false }` ; ON déclenche backfill
- `reindex_user` — même job (kick post-sync / backfill)
- `find_similar` — `{ queryText, substance, limit? }` ; filtre compte + substance

## Secrets

`OPENAI_API_KEY`, service role (écriture vecteurs / opt-in).
