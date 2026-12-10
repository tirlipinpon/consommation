# Consommation

PWA Android-first pour noter chaque cigarette et chaque verre en un geste, puis voir le calendrier et les courbes.

## Fonctions v1

- Raccourci / page `log.html` → **+1 cigarette** (date/heure)
- Hero dual : +1 clope / +1 verre, undo séparé par piste
- Calendrier mensuel (clopes · verres / jour) + détail chronologique mélangé
- Courbes 1 jour (par heure) / 7 / 30 / 90 jours / mois en cours (cigarettes + verres)
- Stockage **local** IndexedDB (`type`: `cigarette` | `verre`)
- Export JSON / CSV avec champ `type`
- QR code pour ouvrir / installer l’app depuis un autre appareil
- Page **Confidentialité** (`privacy.html`, lien depuis l’accueil) : carnet + sync si compte ; audio / Dictée ; Coach optionnel (résumé → IDs)

## Lancer en local

Il faut un serveur HTTP (les modules ES + PWA ne marchent pas en `file://`).

```bash
npx --yes serve .
```

Puis ouvre l’URL affichée (souvent `http://localhost:3000`) sur le PC, ou depuis le téléphone sur le même Wi‑Fi avec l’IP de la machine.

## Installer sur Android

URL déployée : https://black-sky-09690540f.6.azurestaticapps.net/

1. Ouvre l’app dans **Chrome** (ou scanne le QR dans l’app)
2. Menu → **Installer l’application** (ou le bouton Installer)
3. Sur l’icône de l’app : appui long → raccourci **+1 cigarette** (si proposé par Android)

## Hors v1

Objectifs anti-tabac / anti-alcool, UI Dictée / Coach complète, CRUD Rappels produit, raccourci +1 verre, polish iOS, stats avancées.  
Notification push serveur : possible avec Compte sur Android Chrome (spike go) ; pas promis sans Compte / hors Android.

Compte optionnel = sync cloud (événements + profil coach). Détail données / audio / IA : page Confidentialité.
