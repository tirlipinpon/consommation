# Situations similaires : contrat `find_similar` enrichi

Pour CONSO-89, `find_similar` (Edge mémoire sémantique) renvoie jusqu’à **5 Situations similaires** enrichies (texte lu depuis la source, dates envie/essai quand un **Jour local** est réellement stocké, `actionId`, retour retenu ou inconnu), sans toucher « J’ai envie » ni `coach-propose` (CONSO-90). Corpus défaut = envies ; `sourceTypes` optionnel. Seuil cosine défaut 0,55 (`minScore` surchargeable). Opt-in OFF → 403 ; sinon liste vide s’il n’y a pas de voisin. Si plusieurs essais sur une envie, on retient le retour le plus utile (`aide` > `un_peu` > `pas_aujourdhui` > absent), à égalité le plus récent. L’embedding de requête est journalisé (`memoire_embedding`) et ne consomme pas le quota envie/bilan/chat. Sans `local_date` sur l’envie cloud, `envieLocalDate` reste null (pas de jour UTC dérivé de `opened_at`).

## Considered Options

- Brancher propose / UI dans 89 — rejeté : frontière CONSO-90.
- Toujours top-N sans seuil — rejeté : voisins trop faibles pour un why honnête.
- Couper à 30/90 jours par défaut — rejeté : trop arbitraire ; filtre période plus tard si besoin.
- Opt-in OFF → `[]` silencieux — rejeté : le consommateur doit distinguer refus de consentement et historique insuffisant.
- Dernier essai seulement — rejeté : un échec récent écraserait un succès plus utile.
- Ne pas renvoyer le texte (ids seuls) — rejeté : force un 2ᵉ fetch pour CONSO-90 ; le texte reste en source, pas dans la table vecteurs.
