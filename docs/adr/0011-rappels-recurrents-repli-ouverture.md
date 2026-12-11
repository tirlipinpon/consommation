# Rappels récurrents : CRUD local + repli à l’ouverture

Un **Rappel** produit (CONSO-33) est une intention **récurrente quotidienne** (heure = `minuteOfDay` sur le **Jour local**), typée `checkin` | `habitude` | `anticipation`, plafonnée à **3** lignes. La livraison garantie du lot est le **Rappel dû** à l’ouverture de l’app ; la **Notification push** reste best-effort (Compte + permission + canal ADR 0003), demandée au **premier passage enabled**, sans bloquer le CRUD si refus. Le `rappelAt` d’un **Plan** et le rappel fin d’**Essai** (CONSO-34) ne consomment pas ces 3 slots et restent hors de ce ticket.

## Considered Options

- Fréquences hebdo / créneaux multiples — reporté : le socle data n’a que `minuteOfDay` ; daily suffit pour l’AC.
- Cron serveur obligatoire dès CONSO-33 — reporté : l’AC exige CRUD + comportement dégradé ; le tuyau push existe (`push-send-test`), la planification horaire peut suivre sans bloquer le repli ouverture.
- Auto-créer un **Rappel** depuis `Plan.rappelAt` — rejeté : couple deux modèles et surprend si on édite le plan ; les 3 slots restent manuels.
- Plus de 3 ou types libres — rejeté : wording produit « 3 rappels » + 3 types nommés.
