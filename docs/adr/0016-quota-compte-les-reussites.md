# Le plafond IA compte les réussites, le journal affiche le coût

Pour CONSO-94, ce qui bloque un nouvel appel est le **Quota IA** : un nombre de générations réussies par **Fonctionnalité IA** et par **Compte**, sur une fenêtre. Le **Journal d’appels IA** reste la seule trace du coût (tokens, estimation) et ne coupe personne. Les plafonds se règlent sur la page admin. « J’ai envie » garde son rejeu local (ADR 0009). Les écrans bilan et chat restent éteints jusqu’à leurs tickets.

## Considered Options

- Plafond en dollars estimés — rejeté : un changement de tarif couperait l’aide alors que la personne n’a pas « trop demandé ».
- Nombre et dollars, le premier atteint bloque — rejeté : deux motifs de blocage, message illisible.
- Une table de coûts à part du journal — rejeté (ADR 0014).

## Consequences

- Défauts : envie 1 / **Jour local** / **Substance coachée** ; bilan 1 / semaine civile locale (lundi–dimanche, même fuseau) / **Substance coachée** ; chat 0 / **Jour local** / **Compte** (les deux pistes partagent le seau) tant qu’un admin ne relève pas le plafond.
- Un échec technique ne consomme pas le quota. Une recherche de situations passées non plus.
- Une nouvelle demande dans la fenêtre : pas d’appel modèle, pas de renvoi du texte (la copie reste sur l’appareil, ADR 0009). La même **Clé d’idempotence** renvoie encore le résultat déjà produit, sans compter une deuxième réussite.
- Changer le plafond dans l’admin s’applique à la fenêtre déjà ouverte.
- Le journal enregistre aussi le refus (ce n’est pas une réussite). Il n’est pas le compteur : le **Quota IA** reste un état produit distinct.
- Page admin : trois lignes (envie, bilan, chat). Chacune montre le plafond modifiable, les réussites de tous les comptes sur la fenêtre de l’admin (son jour, ou sa semaine pour le bilan) et le coût estimé de ces appels. Pas de liste de comptes. L’horloge qui bloque une personne reste la sienne.
- Écrire un plafond passe par un contrôle serveur de l’email admin (ADR 0015), pas par une écriture directe depuis le navigateur.
- ADR 0014 tient pour le socle ; ce texte précise seulement qui bloque.
