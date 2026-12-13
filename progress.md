# Progress — /ship-ticket CONSO-94

## Statut

En cours
Dernière mise à jour — 2026-12-13 15:10

## Étapes prévues

- [x] Trancher le design (grill + glossaire / ADR 0016) (CONSO-94)
- [x] Spec + résumé parcours (GitHub #63)
- [x] Tranches Jira CONSO créées / liées (CONSO-128 → CONSO-129)
- [x] Prototype variantes (page admin, onglet Tokens)
- [x] STOP validation variante → **B** (registre)
- [x] /impeccable sur variante B (tableau, chiffres tabulaires, accent sur le focus)
- [x] implement-spec (branche feature/conso-94-plafonds-ia)
- [ ] PR vers develop + merge si CI smoke verte
- [ ] Vérif browser + Terminé(e) Jira
- [ ] Proposer le prochain ticket

## Étape actuelle

Étape 8/11 — ouvrir la PR vers develop, puis merger si le smoke check est vert.

## Dernier résultat utile

Variante B retenue. Les plafonds sont un nombre de réussites (tests quota verts). L’onglet Tokens de la page admin affiche le tableau. Sans session, la page admin reste « Accès refusé ».

## Prochaine action

PR vers develop, CI, merge, puis vérif sur develop.

## Blocages

La migration et la fonction `admin-ai-quota` ne sont pas encore appliquées sur le projet Supabase distant : tant qu’elles ne le sont pas, l’onglet Tokens affiche une erreur de lecture, pas un zéro inventé. « J’ai envie » en production continue avec l’ancien drapeau tant que la nouvelle Edge n’est pas déployée.
