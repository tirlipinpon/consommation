# push-essai-fin

Envoie une **Notification push** minimale pour les **Rappels fin d’essai** dus (`status=active`, `push_requested`, `ends_at <= now`, pas encore `push_sent_at`).

## Auth

- JWT utilisateur : flush uniquement ses lignes.
- Ou `Authorization: Bearer $PUSH_ESSAI_FIN_CRON_SECRET` (secret Edge) : flush global (à brancher sur un cron plateforme).

## Appel

`POST /functions/v1/push-essai-fin` avec corps `{}`.

Sans opt-in / sans `push_requested` : aucun envoi (CONSO-34 / ADR 0012).
