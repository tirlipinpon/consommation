# Proposition IA : situations similaires + Justifications structurées

Pour CONSO-90, `coach-propose` précharge `find_similar` (ADR 0024) côté Edge, injecte les **Situations similaires** dans le prompt pour biaiser les IDs, et renvoie avec les IDs des **faits de Justification** (pas une phrase LLM). Le client assemble la **Justification** affichée (libellé catalogue / perso local) seulement si l’`actionId` de la situation égale l’ID de la carte. Sans voisin utile, Opt-in OFF ou sans Compte : propose / catalogue comme aujourd’hui (ADR 0008) plus un message explicite « pas assez d’historique proche » ; why absent. Les faits de Justification sont persistés avec la **Proposition IA** et rejoués sous **Quota IA** (ADR 0009). La politique « quelle action remettre en tête selon le retour et le moment » est tranchée dans ADR 0026 (CONSO-91). ADR 0002 reste : pas de free-text modèle stocké ; seuls IDs filtrés + faits structurés.

## Considered Options

- Why généré en free-text par le modèle — rejeté : contredit la confidentialité / filtrabilité d’ADR 0002.
- Why template entièrement côté Edge (chaîne complète) — rejeté : labels perso surtout locaux ; risque de libellé faux.
- `find_similar` appelé par le client puis renvoyé dans le body — rejeté : consentement / coût / cohérence JWT mieux centralisés Edge.
- Forcer au moins un ID issu d’une situation dans le top 3 — rejeté pour 90 : biais prompt suffit ; forçage trop rigide.
- Absorber CONSO-91 (priorisation retour) dans 90 — rejeté : frontière ticket claire.
