# push-send-test

Envoi manuel d’une Notification push de test (payload minimal) aux abonnements du **Compte** authentifié.

## Secrets requis

- `VAPID_PUBLIC_KEY`
- `VAPID_PRIVATE_KEY`
- `VAPID_SUBJECT` (ex. `mailto:tonyski3d@gmail.com`)

```bash
npx supabase secrets set --project-ref qajztjsacarxxgoqplak --yes \
  VAPID_PUBLIC_KEY="..." \
  VAPID_PRIVATE_KEY="..." \
  VAPID_SUBJECT="mailto:tonyski3d@gmail.com"
```

## Appel

`POST /functions/v1/push-send-test` avec JWT utilisateur. Corps `{}`.
