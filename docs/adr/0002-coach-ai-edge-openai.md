# Coach IA via Supabase Edge + OpenAI, réponse IDs only

La génération de **Proposition IA** passe par une Edge Function Supabase authentifiée (JWT **Compte**). Le modèle est OpenAI (clé en secret Edge). La réponse client est uniquement une liste d’IDs (**Catalogue** serveur ∩ autorisés + liste perso), jamais le texte libre du modèle.

On centralise quota (**Quota IA** : 1 succès / Jour local / Substance coachée / Compte) et **Clé d’idempotence** en tables service-role (pas d’accès RLS client) pour qu’un double clic ou une reprise ne rachète pas un appel modèle. Changer de fournisseur ou exposer du free-text casserait le contrat UI et la confidentialité du résumé.

## Considered Options

- Appeler le modèle depuis le navigateur — rejeté (clé exposée).
- Réponse free-text LLM — rejeté (hors glossaire **Proposition IA**, difficile à filtrer).
- Quota seulement côté client — rejeté (contournable).
