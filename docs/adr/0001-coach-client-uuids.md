# Coach entities use client-generated UUIDs

The carnet **Événements** keep IndexedDB autoIncrement ids plus optional `remote_id`. New **Coach** entities instead get a UUID at local creation and use that same id in Supabase.

We chose this so multi-device sync and idempotent upserts stay simple for mutable coach rows (profil, check-ins, plans), without teaching every coach table the events `remote_id` pattern. Changing it later means a data migration on device and in Supabase.

## Considered Options

- Same as events (`autoIncrement` + `remote_id`) — rejected for coach to avoid dual-key complexity on mutable documents.
- Server-assigned ids only — rejected: breaks offline-first creation before **Sync**.
