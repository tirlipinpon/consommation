# Consommation

PWA Android-first pour noter chaque cigarette en un geste, puis voir le calendrier et la courbe.

## Fonctions v1

- Raccourci / page `log.html` → **+1** (date/heure)
- Undo 15 s sur le log + « Annuler la dernière » dans l’app
- Calendrier mensuel (nombre / jour) + détail des heures
- Courbe 7 / 30 / 90 jours / mois en cours
- Stockage **local** IndexedDB
- Export JSON / CSV

## Lancer en local

Il faut un serveur HTTP (les modules ES + PWA ne marchent pas en `file://`).

```bash
npx --yes serve .
```

Puis ouvre l’URL affichée (souvent `http://localhost:3000`) sur le PC, ou depuis le téléphone sur le même Wi‑Fi avec l’IP de la machine.

## Installer sur Android

1. Ouvre l’app dans **Chrome**
2. Menu → **Installer l’application** (ou le bouton Installer)
3. Sur l’icône de l’app : appui long → raccourci **+1 cigarette** (si proposé par Android)

## Hors v1

Objectifs anti-tabac, notifications, sync cloud, polish iOS, stats avancées.
