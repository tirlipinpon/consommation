# 0004 — Réglages coach pending (effet J+1)

## Status

Accepted

## Context

Changer le cadre coach (substance, mode, conso, prix, pourquoi) en cours de **Jour local** fausserait le jour en cours. Les réglages doivent s’appliquer au prochain jour civil du fuseau du **Profil coach**.

## Decision

- Stocker un objet `pending` (+ `pendingSince`, `pendingScheduledFor`) sur le profil local et cloud (`coach_profiles.pending` jsonb, `pending_since`, `pending_scheduled_for`).
- `schedulePending` / `cancelPending` / `applyPendingIfDue` / `getEffectiveProfile` forment le seam (`js/coach-settings.js`).
- `applyPendingIfDue` tourne au chargement de l’accueil ; fusion seulement si le jour local ≥ `pendingScheduledFor`.

## Consequences

- Sync LWW continue de porter tout le profil, y compris le pending.
- Pas d’onglet Profil : l’UI d’édition vit sous le hero (feuille).
