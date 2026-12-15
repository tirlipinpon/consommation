# Question de lieu : départager deux aides réelles, sans nouvel appel modèle

Pour CONSO-99, la **Question de lieu** est fixe : « Chez toi ou dehors ? ». Elle s’affiche seulement lorsque deux aides déjà revenues d’un **Retour d’essai** clair (`aide`), au même **Créneau**, se disputeraient la première place selon le lieu. Côté maison : tisane, mains à l’eau froide. Côté dehors : marcher dix minutes, ouvrir la fenêtre ou sortir deux minutes. Une aide neutre ou une **Liste personnelle** ne forme pas un côté à elle seule. La réponse met l’aide du lieu choisi devant l’autre. Passer affiche l’ordre déjà décidé sans tenir compte du lieu. Répondre ou passer est retenu pour cette **Envie**. Une autre **Envie** le même **Jour local** peut reposer la question à partir de ses propres **Situations similaires** et changer l’aide en tête, sans nouvel appel de **Proposition IA** et sans consommer le **Quota IA**. Hors ligne, sans **Compte**, ou sans ces deux aides : pas de question. Le modèle continue de proposer la liste d’IDs à partir du texte de l’**Envie** et des **Situations similaires**.

## Considered Options

- Renvoyer la réponse au modèle pour qu’il propose une nouvelle liste adaptée au contexte — rejeté : deuxième appel, **Quota IA** du **Jour local** consommé, et l’aide en tête peut n’avoir jamais été essayée dans ce lieu.
- Laisser le modèle inventer la question — rejeté : une seule question, toujours le lieu ; une contrainte de durée reste un autre ticket.
