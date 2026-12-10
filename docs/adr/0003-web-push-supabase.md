# Notification push via Supabase (Web Push + VAPID)

Les **Notification push** app fermée passent par Web Push (VAPID) : abonnements liés au **Compte** (table RLS multi-device), envoi depuis une Edge Function Supabase avec secrets VAPID serveur. Le client ne détient que la clé publique. Le payload reste minimal (pas de texte d’**Envie** ni de conso).

On a prouvé le canal sur Android Chrome PWA installée, app tuée (spike CONSO-20 / CONSO-46). Sans **Compte**, permission refusée, ou hors Android Chrome, on ne promet pas l’app fermée : les **Rappels** se dégradent vers l’ouverture de l’app (CONSO-33).

## Considered Options

- Notifications locales planifiées uniquement (pas de serveur) — insuffisant pour app tuée fiable sur Android PWA ; gardé comme repli produit.
- Envoi depuis Azure Functions — rejeté pour ce lot : même host que `coach-propose` (Supabase Edge + secrets).
- Push sans Compte — rejeté : pas d’identité stable pour stocker / cibler les abonnements.
