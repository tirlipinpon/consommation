# 0013 — Économies seulement après 7/7 Jours zéro (dérivé, fuseau local, J+1)

Les **Économies** du **Tableau de bord mince** ne s’affichent en montant que si les **7 Jours locaux** de la fenêtre glissante (aujourd’hui + 6, fuseau du **Profil coach**) ont chacun un **Jour zéro** encore compatible (ADR 0005). Hors éligibilité : empty state clair (`N/7` ou « Dès 7/7 confirmés »), jamais un montant inventé. Le montant éligible est dérivé : `floor(7 × consoHabituelleJour × prixUnitaire)` en euros entiers, avec `consoHabituelleJour` et `prixUnitaire` du cadre **effectif** du jour (`getEffectiveProfile`, effet J+1) — pas de table « économies » persistée. La conso 7 j reste affichée même si la fenêtre n’est pas 7/7.

## Considered Options

- Déduire « jour sans conso » de l’absence d’**Événement** (rejeté : ADR 0005 — ce n’est pas une confirmation).
- Économies dès que `(habitude − conso) × prix > 0` sans 7 zéros (rejeté : le ticket et le bandeau exigent la réussite 7/7 confirmée avant tout montant).
- Appliquer un pending prix/conso mid-day (rejeté : même contrat J+1 que les **Réglages coach**).
- Stocker un solde économies (rejeté : dérivé des données réelles ; `real-data-only`).

## Consequences

- Un **+1** qui invalide un **Jour zéro** peut faire chuter l’éligibilité sous 7/7 et retirer le montant le jour même.
- Mode arrêt et réduction : même règle d’éligibilité ; pas d’entité « réussite » séparée.
- CONSO-36 (tests transverses zéro vs vide, etc.) reste le filet QA autour de ces règles.
