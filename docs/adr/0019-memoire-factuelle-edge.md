# La mémoire factuelle du Compte se lit côté Edge, en pack minimal

Pour personnaliser l’aide sans renvoyer tout l’IndexedDB, une Edge JWT dédiée assemble un **Pack mémoire factuelle** depuis les tables déjà syncées : conso agrégée + série journalière, états de jour (`zero_confirme` | `conso` | `sans_saisie`, ADR 0005), et cadre **Objectif** / mode du **Profil coach**. Le `user_id` vient uniquement du JWT. Période = preset 7 / 30 / 90 ou plage `from`–`to` ≤ 90 **Jours locaux**, fuseau = profil. Plan, rappels, essais / retours sont volontairement hors de ce premier pack (story sœur).

## Considered Options

- Faire envoyer un résumé client (comme `coach-propose`) — rejeté : le serveur doit s’appuyer sur les faits syncés du Compte, pas sur un dump client.
- Une seule Edge « mémoire complète » (plan + essais + rappels inclus) — rejeté pour ce ticket : livrer d’abord le socle conso / zéros / objectif.
- RPC PostgREST seule, sans Edge — rejeté : agrégation multi-tables + règles ADR 0005 + auth testable comme les autres Edges coach.
- Chemin service-role avec `user_id` body — reporté : JWT seul pour ce lot.
