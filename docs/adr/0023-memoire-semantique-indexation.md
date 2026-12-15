# Mémoire sémantique : index serveur gated par Opt-in embeddings

Pour CONSO-88, les textes éligibles (**Envie** validée, **note de check-in** non vide) d’un **Compte** sont indexés côté serveur (embeddings + pgvector) seulement si l’**Opt-in embeddings** du compte est ON. Le texte reste dans la source ; la table d’index garde le lien (compte, substance, type, id) et le vecteur. L’indexation part à l’écriture cloud (et au backfill via le même job). La similarité technique (smoke) filtre compte + substance ; l’API enrichie `find_similar` est CONSO-89 / ADR 0024 ; le branchement « J’ai envie » / why reste CONSO-90. L’écran utilisateur d’opt-in reste CONSO-92 ; un toggle admin minimal permet de tester le flag.

## Considered Options

- Résumé LLM avant embedding — rejeté (coût, second appel, texte moins fidèle).
- Indexation depuis le navigateur après sync — rejeté (l’app fermée juste après sync raterait l’index).
- Copier le texte dans la table vecteurs — rejeté (double PII ; orphelins si source effacée).
- Attendre CONSO-92 avant toute infra — rejeté : flag défaut OFF suffit pour ne rien envoyer ; 92 livre l’écran.
- Brancher `find_similar` dans propose dès 88 — rejeté : retrieval enrichi CONSO-89, UI/why CONSO-90.
