# Progress — Ship CONSO-120 Socle IA

## Statut

En cours
Dernière mise à jour — 2026-12-11 14:15

## Étapes prévues

- [x] Choisir le ticket (CONSO-120)
- [x] Stabiliser le modèle métier (grill-with-docs → ADR 0014 / glossaire)
- [x] Publier la spec (GitHub #58)
- [x] Découper et lier les tickets CONSO (121→122→123)
- [x] Prototype jetable — **skip** (Edge/data, pas de surface UI à juger)
- [x] STOP validation variante — **skip**
- [x] /impeccable — **skip**
- [ ] Implémenter (TDD) + PR vers develop
- [ ] Revue + merge develop + vérif browser + Terminé

## Étape actuelle

Étape 7/10 — implement-spec : branche depuis develop, TDD, CONSO-121 → 122 → 123

## Dernier résultat utile

- Spec : https://github.com/tirlipinpon/consommation/issues/58
- ADR 0014 + termes glossaire Socle IA
- Graphe : **CONSO-121** (Data) → **CONSO-122** (Edge) → **CONSO-123** (Test)
- Proto UI sauté : contrat client inchangé

## Prochaine action

Créer la branche depuis `develop` à jour et implémenter le registre + migration Edge.

## Blocages

Aucun

## Clés Jira touchées

CONSO-120 (En cours), CONSO-121, CONSO-122, CONSO-123
