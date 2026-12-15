# Socle IA : config par feature, prompts versionnés, journal d’appels

Les appels modèle du **Coach** (aujourd’hui « J’ai envie » via Edge `coach-propose`) passent par un **Socle IA** côté serveur : une **Fonctionnalité IA** a une config (modèle, limites, outils autorisés), un **Prompt versionné**, et chaque tentative est une ligne du **Journal d’appels IA** (tokens, coût estimé, statut, `prompt_version`) **sans** `texteValide` ni note perso. La **génération** et les **embeddings** sont deux runners distincts ; le **Quota IA** produit reste sur `coach_ai_quota` / idempotence, tandis que le journal est la source unique du coût affiché (le plafond qui bloque est le **Quota IA**, ADR 0016). ADR 0002 reste vrai (Edge + OpenAI, réponse IDs only) ; ce socle remplace le prompt inline et l’absence de traçabilité.

## Considered Options

- Garder prompt + modèle en dur dans `coach-propose` — rejeté (chaque feature recopierait le bricolage).
- Un seul runner pour embeddings et génération — rejeté (coût et sémantique différents ; similarité = embeddings + pgvector, pas un completion par lookup).
- Deuxième table de métriques pour les budgets — rejeté (ledger unique avec CONSO-94).
- Logger le texte d’envie pour le debug — rejeté (confidentialité ; glossaire **Envie** / **Proposition IA**).

## Consequences

- Migrer `coach-propose` vers la feature `envie_propose` est le critère de fin de CONSO-120 ; embeddings / why / UI bilans restent hors scope.
- Changer modèle ou prompt = nouvelle version active ; les lignes passées gardent l’ancienne `prompt_version` + tokens.
