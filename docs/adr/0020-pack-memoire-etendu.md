# Le Pack mémoire factuelle inclut aussi plan, rappels et essais

Une fois le pack minimal livré (ADR 0019), la même Edge JWT enrichit la réponse avec le **Plan** actif (max `updatedAt`), les **Rappels** récurrents **activés**, les **Rappels fin d’essai** encore `active` (tous, hors filtre de période), et les **Essais** / **Retours d’essai** dont la date locale tombe dans la fenêtre (substance du profil ; retours orphelins datés inclus). Snapshots métier (ids, kinds, verdict, libellés courts) — pas de `texte` libre de retour, pas d’OpenAI, pas d’embeddings. Une table extension en échec fait échouer toute la requête (comme events / zéros), pour ne pas renvoyer un pack « complet » amputé.

## Considered Options

- Nouvelle Edge ou URL `v2` — rejeté : un seul contrat `coach-memory`, champs additifs.
- Inclure rappels désactivés et fin d’essai annulés/consommés — rejeté : bruit pour la personnalisation.
- Renvoyer le pack minimal si une extension échoue — rejeté : silence trompeur.
- Réécrire ADR 0019 à la place — rejeté : 0019 reste le socle conso / zéros / cadre ; celui-ci documente l’extension.
