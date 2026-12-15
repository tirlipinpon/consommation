# Proposition IA : remettre en tête selon le Créneau et le Retour d’essai

Pour CONSO-91, la **Proposition IA** remet en tête une action seulement lorsqu’un **Retour d’essai** clair (`aide`) tombe dans le même **Créneau** que l’**Envie** en cours, sur la **Substance coachée** déjà filtrée par la recherche. L’ordre est décidé après le modèle, à partir des **Situations similaires** déjà retrouvées (ADR 0024) : on n’y change pas quels voisins remontent. La **Justification** cite la date et l’heure de ce souvenir. Une suite « aide, puis un peu » dans le même **Créneau** ne compte pas comme une aide franche. « Pas aujourd’hui » informe le choix (l’action ne passe pas en tête) et, si l’action reste affichée, la phrase dit qu’elle n’a pas aidé ce jour-là — jamais une « journée difficile ».

Créneaux, heure locale de l’**Envie** : matin 5 h–11 h, après-midi 11 h–17 h, soir 17 h–22 h, nuit 22 h–5 h. Sans heure connue, le souvenir ne peut pas justifier une tête de liste. Parmi plusieurs aides franches du même **Créneau**, la **Situation similaire** la plus proche l’emporte, puis la plus récente. La **Liste personnelle** ne change pas. Le rejeu sous **Quota IA** réaffiche l’ordre et les faits déjà enregistrés (ADR 0009).

## Considered Options

- Remettre toujours la dernière action qui a aidé, quel que soit le moment — rejeté : la même action reviendrait du matin au soir.
- Laisser le modèle seul décider de l’ordre — rejeté pour 91 : le biais de prompt (ADR 0025) ne garantit pas que l’action du bon **Créneau** soit en tête.
- Réécrire l’index ou les poids de similarité à chaque retour — rejeté : les souvenirs doivent rester retrouvables ; seul le choix d’action change.
- Retirer l’action après un « Pas aujourd’hui » — rejeté : un mauvais jour ne l’interdit pas, il évite seulement de la vendre comme un succès.
- Caler sur l’heure exacte — rejeté : trop étroit pour un souvenir utile à une heure voisine.
