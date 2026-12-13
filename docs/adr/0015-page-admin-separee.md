# Page admin séparée pour les Outils admin

Les **Outils admin** (données démo, socle IA, journal tokens, opt-in / effacement, push test) vivent sur une **Page admin** (`admin.html`) entrée depuis **Compte**, pas dans un menu bas de l’app carnet. Même **Compte** Supabase ; gate email client pour la coquille (rôle serveur = tickets suivants) ; refus explicite si non admin. Les **Données démo** restent hors **Sync** et hors affichage **Carnet** — preuve opérateur = compteur / boutons sur la page admin. On a rejeté le hub collé dans `index` pour ne pas mélanger parcours utilisateur et surface opérateur, et pour isoler le code admin du carnet / coach.

## Considered Options

- Menu bas / hub dans l’app utilisateur — rejeté (fuite visuelle et mélange `app.js`).
- Second backend (Nest / appv4-back) — rejeté (Supabase + Edge admin suffisent pour la suite).
- Afficher les **Données démo** dans le carnet en session admin — rejeté (pollue le quotidien opérateur).

## Consequences

- CONSO-124 = coquille page + déplacement démo / push ; sections IA / tokens / opt-in = « bientôt » jusqu’aux tickets liés.
- Écriture sensible socle IA : Edge admin + rôle serveur, pas PostgREST client (hors scope de la coquille).
