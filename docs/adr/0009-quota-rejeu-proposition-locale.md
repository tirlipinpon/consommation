# Quota épuisé → rejeu de la Proposition IA locale, pas de nouvel appel modèle

Quand le **Quota IA** est déjà consommé pour le **Jour local** / **Substance coachée** / **Compte**, on ne déclenche pas un nouvel appel modèle. On réaffiche la dernière **Proposition IA** persistée localement (IndexedDB, sync si Compte) et on laisse toujours choisir dans le **Catalogue** (et la **Liste personnelle** si elle existe). L’Edge peut répondre `429` une fois ; ensuite le client évite de rappeler pour ce jour. On ne demande pas à l’Edge de « renvoyer la dernière génération » : la vérité affichée est la **Proposition IA** déjà enregistrée (real-data-only). L’absence de **Plan** actif n’interdit pas l’aide ni le catalogue.

## Considered Options

- Faire renvoyer par Edge les IDs du dernier succès sur `429` — rejeté : double source de vérité, hors contrat actuel `{ error, ids: [] }`, et inutile une fois la **Proposition IA** persistée côté client (CONSO-30).
- Bloquer tout le parcours « J’ai envie » hors quota — rejeté : le Coach doit rester utile via le **Catalogue**.
- Inventer de nouveaux IDs côté client — rejeté (ADR 0008, real-data-only).
