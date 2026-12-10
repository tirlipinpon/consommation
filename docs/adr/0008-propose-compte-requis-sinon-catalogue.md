# Proposition IA via Edge seulement avec Compte ; sinon catalogue local

La génération d’une **Proposition IA** passe par `coach-propose` (JWT **Compte**, ADR 0002). Sans session, hors ligne, ou 401 : on n’invente pas d’IDs — la personne choisit dans le **Catalogue** (et la **Liste personnelle** locale si elle existe). Le quota et l’idempotence restent côté serveur ; CONSO-31 couvre le rejeu quand le quota est déjà consommé.

## Considered Options

- Bloquer tout le parcours sans Compte — rejeté : le Coach local doit rester utile hors sync.
- Appeler le modèle depuis le navigateur en secours — rejeté (clé exposée, ADR 0002).
