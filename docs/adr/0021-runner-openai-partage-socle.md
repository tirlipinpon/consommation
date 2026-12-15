# Runner OpenAI partagé derrière le Socle IA

Les appels modèle du **Coach** passent par un **runner OpenAI partagé** côté Edge (même secret, même journalisation), derrière le **Socle IA** (registre de **Fonctionnalité IA**, **Prompt versionné**, **Journal d’appels IA**). « J’ai envie » migre dessus ; les features suivantes (tarif modèle, bilan, chat…) réutilisent la même prise. On a rejeté de recopier un `fetch` OpenAI dans chaque Edge, et une gateway HTTP appelée depuis le navigateur (pas de SDK / clé côté client). Clé absente ou panne provider : même repli qu’aujourd’hui pour l’envie (catalogue local) ; pas d’invention de réponse.

## Considered Options

- Laisser l’appel OpenAI en dur dans `coach-propose` — rejeté (tarif / bilan / chat recopieraient le même bricolage).
- Edge « AI gateway » exposée au navigateur — rejeté (clé et outils hors JWT Compte / hors Socle).
- Multi-providers dès le premier branchement — rejeté (une prise OpenAI d’abord ; ADR ultérieur si besoin).

## Consequences

- CONSO-130 (tarif par modèle) est bloqué jusqu’à ce runner + une 2ᵉ **Fonctionnalité IA** seedée pouvant l’appeler.
- ADR 0002 et 0014 restent vrais ; ce ticket précise *où* vit l’appel provider.
