# Consommation

Suivi personnel de consommation (carnet) avec un **Coach** optionnel.

## Language

**Événement**:
Une unité horodatée de consommation sur une **Piste** (`cigarette` ou `verre`). C’est la donnée du carnet.
_Avoid_: Smoke, log, hit, entry

**Piste**:
Une catégorie de consommation suivie dans le carnet : cigarette ou verre. Les deux coexistent dans la même app.
_Avoid_: Track, substance (sauf dans le **Profil coach**)

**Carnet**:
Le suivi local des **Événements** (saisie +1, undo, calendrier, bilans). Existe sans **Coach**.
_Avoid_: Journal, tracker, diary

**Coach**:
Couche optionnelle d’accompagnement (objectif, check-in, envie, plan) activée seulement après onboarding **complet** (pourquoi non vide). N’impose pas un programme d’arrêt.
_Avoid_: Coaching program, therapy, quit plan imposé

**Onboarding coach**:
Parcours opt-in qui crée puis complète le **Profil coach** (substance / conso / mode, puis pourquoi + prix). Sans pourquoi non vide, le Coach n’est pas « complet » (features gated) ; le **Carnet** reste utilisable.
_Avoid_: Forced signup wall, onglet Profil

**Profil coach**:
Les réglages d’accompagnement pour **une** substance active (mode, conso habituelle/jour, prix, pourquoi, début d’abstinence). Distinct du compte de connexion. Profil sans pourquoi = onboarding incomplet.
_Avoid_: User profile, compte, settings génériques

**Réglages coach**:
Modification du **Profil coach** depuis le résumé sous le hero (pas d’onglet Profil). Les changements passent en **pending** et s’appliquent au prochain **Jour local** (effet J+1).
_Avoid_: Settings instantanés mid-day, onglet Profil

**Pending (réglages)**:
Brouillon de cadre coach enregistré pour demain ; le cadre actif du jour en cours reste inchangé jusqu’à `applyPendingIfDue`.
_Avoid_: Draft UI-only non persisté, soft delete

**Objectif (réduction)**:
Plafond semaine de la **Substance coachée** en mode réduction, dérivé par défaut de `floor(consoHabituelleJour × 7 × 0,9)`, affiché face à la conso 7 j sur le **Tableau de bord mince**.
_Avoid_: Goal carnet (petit pas), Compteur d’arrêt, plafond inventé hors formule / profil

**Compteur d’arrêt**:
Temps écoulé (j / h / min) depuis `debutAbstinence` sur le **Profil coach** en mode arrêt, affiché dans le slot Compteur du **Tableau de bord mince**. Début corrigeable immédiatement ; un **+1** sur la **Substance coachée** remet le début à maintenant. Ne crée pas d’entité « réussite » : l’historique reste les **Événements** (et jours zéro s’ils existent).
_Avoid_: Streak gamifié, segments d’abstinence séparés, reset sur l’autre piste

**Pending (objectif)**:
Nouveau plafond semaine programmé pour le prochain **Jour local** ; le plafond actif du jour reste inchangé jusqu’à `applyPendingObjectifIfDue`. Indépendant du **Pending (réglages)**.
_Avoid_: Édition instantanée mid-day, conflation avec pending réglages

**Tableau de bord mince**:
Bandeau sous le hero (après résumé / Modifier) pour un Coach complet : pourquoi, conso 7 j de la substance coachée, Check-in, **Jour zéro**, emplacement Objectif ou Compteur, slot **Économies**. Pas de santé / cagnotte / badges.
_Avoid_: Dashboard riche, onglet dédié, stats inventées

**Fenêtre 7 j**:
Sept **Jours locaux** glissants (aujourd’hui inclus + 6 avant) dans le fuseau du **Profil coach**, commune à la conso 7 j et à l’éligibilité des **Économies**.
_Avoid_: Semaine ISO, jour UTC, mois calendaire

**Économies**:
Montant dérivé affiché sur le **Tableau de bord mince** seulement si la **Fenêtre 7 j** est **7/7** (**Jour zéro** compatible chaque jour). Formule : `floor(7 × consoHabituelleJour × prixUnitaire)` euros entiers, cadres **effectifs** du jour (J+1). Sinon empty state (`N/7` / « Dès 7/7 confirmés »), sans solde stocké.
_Avoid_: Cagnotte, badge réussite, solde cloud, montant inventé, jour vide déduit

**7/7**:
État d’éligibilité des **Économies** : les sept jours de la **Fenêtre 7 j** ont chacun un **Jour zéro** encore compatible (pas « aucune saisie »).
_Avoid_: Streak gamifié, 7 jours d’événements, réussite entité séparée

**Compte**:
Session authentifiée (Supabase) qui autorise la **Sync**. Sans compte, carnet et coach restent sur l’appareil.
_Avoid_: Account cloud obligatoire, user profile métier

**Outils admin**:
Surface opérateur (hors parcours carnet / coach) pour données démo, socle IA, journal tokens, opt-in / effacement et push test. Entrée depuis **Compte** seulement si session admin ; page dédiée, pas un menu bas dans l’app.
_Avoid_: Menu bas admin, réglages utilisateur, Profil coach

**Page admin**:
Page séparée (`admin.html`) qui porte les **Outils admin**. Même **Compte** Supabase ; refus explicite si non admin.
_Avoid_: Onglet dans index, second produit, second login

**Données démo**:
Événements locaux marqués `origin: demo`, hors **Sync**, destinés aux tests opérateur. Invisibles dans le **Carnet** ; ajout / retrait et preuve (compteur) seulement via les **Outils admin**.
_Avoid_: Seed produit, fake stats UI, démo visible sur l’accueil

**Parcours (happy path)**:
Jeu de données de test opérateur (`origin: parcours` + `parcoursId`) listé dans l’onglet **Parcours** des **Outils admin**. Visible dans l’accueil seulement pendant la session active ; hors **Sync** ; ne remplace pas le carnet réel (caché le temps du parcours). Le bouton de chargement n’apparaît qu’après vérification des étapes.
_Avoid_: Données démo, seed produit, inventer des stats UI

**Sync**:
Alignement bidirectionnel des données locales avec le cloud **uniquement si** un **Compte** est connecté. Inclut l’**Essai** et le lien porté par le **Retour d’essai** / **Rappel fin d’essai**. Le local reste utilisable hors ligne.
_Avoid_: Backup seul, « toujours online »

**Pack mémoire factuelle**:
Vue serveur, pour un **Compte** connecté, des faits déjà syncés sur une période de **Jours locaux** : conso agrégée et série journalière de la **Substance coachée**, état de chaque jour (`zero_confirme` / `conso` / `sans_saisie`), cadre **Objectif (réduction)** ou **Compteur d’arrêt** du **Profil coach**, plus le **Plan** actif, les **Rappels** activés, les **Rappels fin d’essai** actifs, et les **Essais** / **Retours d’essai** de la fenêtre (snapshots structurés, sans texte libre de retour). Ce n’est pas un résumé inventé par le client.
_Avoid_: Dump IndexedDB, résumé client libre, confondre avec la **Mémoire sémantique**

**Mémoire sémantique**:
Index serveur, par **Compte**, des textes éligibles (**Envie** validée, **note de check-in** non vide) pour retrouver des situations proches. Distinct du **Pack mémoire factuelle**. Aucune écriture sans **Opt-in embeddings**.
_Avoid_: Pack factuel, dump carnet, résumé inventé, similarité sans index

**Situation similaire**:
Voisin retrouvé dans la **Mémoire sémantique** pour une requête (même **Compte** et **Substance coachée**) : texte source, score, date et heure d’**Envie** si connues, `actionId` éventuellement lié, et **Retours d’essai** liés (retenu ou inconnu). Au plus cinq par recherche. Ce n’est pas une **Proposition IA**. Sert de base factuelle à une **Justification** quand l’action proposée correspond.
_Avoid_: Match embedding brut, voisin technique sans faits, why inventé

**Créneau**:
Partie du **Jour local** — matin, après-midi, soir ou nuit — à laquelle une **Envie** est rattachée. Une action n’est remise en tête que si un **Retour d’essai** clair tombe dans le même **Créneau**.
_Avoid_: Heure exacte, fuseau, slot de **Rappel**

**Question de lieu**:
Question « Chez toi ou dehors ? » pendant une **Envie**. Elle n’apparaît que si une aide à la maison et une aide dehors se disputent la première place parmi des **Situations similaires** au même **Créneau**, chacune avec un **Retour d’essai** clair. La réponse désigne laquelle passe devant. Répondre ou passer est retenu pour cette **Envie**. Ce n’est pas une nouvelle **Proposition IA**.
_Avoid_: Créneau, question libre du modèle, contrainte de durée

**Justification**:
Phrase courte affichée avec une action d’une **Proposition IA**, assemblée côté client à partir des faits d’une **Situation similaire** (date, heure de l’**Envie** si connue, action, **Retour d’essai**) dont l’`actionId` est celui de la carte. Ce n’est pas du texte libre du modèle.
_Avoid_: Why inventé, free-text LLM, conseil générique, justification sans situation

**Opt-in embeddings**:
Consentement par **Compte** (défaut OFF) qui autorise l’indexation pour la **Mémoire sémantique**. Sans opt-in, aucun appel embedding ; l’écran utilisateur d’activation est hors de ce terme (ticket dédié).
_Avoid_: Opt-in push, permission micro, accord implicite

**Note de check-in**:
Texte libre optionnel d’un **Check-in**. Seule une note non vide (après trim) peut entrer dans la **Mémoire sémantique** ; le niveau seul ne suffit pas.
_Avoid_: Niveau de check-in, commentaire essai, texte d’envie

**Substance coachée**:
La seule **Piste** pour laquelle le **Profil coach** est actif (cigarette **ou** verre). L’autre piste reste **Carnet** seul.
_Avoid_: Dual coach, multi-substance coach

**Check-in**:
Relevé quotidien d’état (4 niveaux + **note de check-in** optionnelle) pour la **Substance coachée**. Le geste check-in n’appelle pas l’IA ; la note peut alimenter la **Mémoire sémantique** seulement avec **Opt-in embeddings**.
_Avoid_: Mood, journal émotionnel, daily review

**Envie**:
Trace d’une envie ouverte par l’utilisateur. Statuts : `ouverte` (parcours en cours), `abandonnee` (fermeture avant validation), `validee` (texte accepté). Seul le texte validé (`texteValide`) est une donnée métier ; un brouillon de saisie n’est pas persisté.
_Avoid_: Craving log flou, « urge » sans statut, brouillon autosauvegardé

**Proposition IA**:
Liste d’IDs catalogue (éventuellement + liste perso) renvoyée pour une **Envie** validée, avant acceptation d’un **Plan**, avec éventuellement des **Justifications** structurées (faits, pas free-text modèle) persistées pour le rejeu sous **Quota IA**.
_Avoid_: Advice free-text, réponse LLM brute stockée

**Catalogue**:
Liste versionnée d’actions d’aide, chacune avec un ID stable. Seuls ces IDs (plus la liste perso) peuvent figurer dans une **Proposition IA**.
_Avoid_: Free-text tips, prompts bruts stockés

**Quota IA**:
Plafond d’une **Fonctionnalité IA** : nombre de générations réussies par **Compte** sur une fenêtre ; un échec ne compte pas, le coût du **Journal d’appels IA** ne bloque pas, et une recherche de situations passées ne compte pas. Envie : une par **Substance coachée** et **Jour local** (puis réaffichage de la **Proposition IA**) ; bilan : une par **Substance coachée** et semaine civile locale ; chat : zéro par **Jour local** pour tout le **Compte**.
_Avoid_: Budget en euros, rate limit HTTP, plafond mensuel, confondre avec les tokens

**Clé d’idempotence**:
Identifiant fourni par le client pour une demande de génération ; une même clé rejouée renvoie le même résultat sans second appel modèle.
_Avoid_: Request id opaque non garanti

**Socle IA**:
Couche serveur commune aux appels modèle du **Coach** : registre de **Fonctionnalité IA**, **Prompt versionné**, runners génération vs embeddings (dont le **Runner OpenAI** partagé), et **Journal d’appels IA**. Ne remplace pas le **Catalogue** ni le contrat « IDs only » de la **Proposition IA**.
_Avoid_: SDK OpenAI côté navigateur, couche IA générique hors Coach

**Runner OpenAI**:
Client d’appel modèle partagé côté Edge : une clé secret, un endpoint provider, journalisation via le **Socle IA**. Toutes les **Fonctionnalité IA** de génération y passent ; pas de `fetch` OpenAI recopié par Edge ni d’appel depuis le navigateur.
_Avoid_: Gateway IA publique, SDK navigateur, second client par feature

**Fonctionnalité IA**:
Entrée du registre du **Socle IA** (ex. `envie_propose`, `model_pricing`) avec modèle, limites, outils autorisés et **Prompt versionné** actif. Une feature n’écrit jamais seule un **Plan**, un objectif ou un **Rappel** : confirmation utilisateur requise.
_Avoid_: Endpoint ad hoc par écran, « le modèle » sans nom de feature

**Prompt versionné**:
Texte serveur (objectif, consignes, données utilisables, format JSON attendu) versionné pour une **Fonctionnalité IA**. Chaque appel du **Journal d’appels IA** enregistre la version utilisée ; l’actif peut changer sans réécrire l’historique.
_Avoid_: Prompt inline non versionné, prompt côté client

**Journal d’appels IA**:
Ledger technique d’un appel (feature, modèle réel, version de **Prompt versionné**, tokens in/out, coût estimé, durée, statut), sans `texteValide` ni note perso. Il affiche le coût et ne décide pas du **Quota IA**.
_Avoid_: Logs console seuls, seconde table de coûts, budget qui bloque, dump du résumé utilisateur

**Tarif modèle**:
Prix public courant (USD pour 1 million de tokens en entrée et en sortie) d’un modèle, stocké avec la date du jour UTC, utilisé pour estimer le coût d’une ligne du **Journal d’appels IA**. Bootstrap figé tant qu’aucun **Tarif modèle** n’existe ; rafraîchi via la **Fonctionnalité IA** `model_pricing` (bouton admin, ou filet si aucun tarif stocké).
_Avoid_: Facture provider, budget qui bloque, confondre avec le **Quota IA**, tarif figé permanent dans le code

**Dictée**:
Saisie vocale d’une **Envie** via l’API Web Speech du navigateur. L’app ne stocke ni n’envoie l’audio ; le navigateur peut le traiter chez son fournisseur.
_Avoid_: Enregistrement audio app, upload micro vers Supabase

**Plan**:
Engagement accepté par l’utilisateur (action, libellé de situation, durée en jours, éventuel **Rappel** à une heure choisie), distinct de la **Proposition IA** seulement affichée. Un seul **Plan** est actif à la fois ; un brouillon de remplacement n’écrase l’actif qu’à confirmation.
_Avoid_: Suggestion, tip, remplacement silencieux mid-édition

**Essai**:
Tentative enregistrée d’une action d’aide, déclenchée après une **Envie** validée (souvent depuis une **Proposition IA**). Le jour et la **Substance coachée** sont ceux du moment où l’essai commence. Sans **Retour d’essai**, le résultat est inconnu. Plusieurs essais peuvent suivre la même envie. Supprimer l’envie ne supprime pas l’essai. Avec un **Compte**, l’essai participe à la **Sync**. Distinct du **Plan**. Fermer l’écran arrête le minuteur ; l’essai déjà commencé reste.
_Avoid_: Plan, session coaching, retour sans verdict

**Minuteur**:
Compte à rebours visible dans l’app pendant un **Essai**. Sans opt-in, aucune **Notification push** ni alarme système pour ce décompte (AC CONSO-32 / ADR 0010).
_Avoid_: Rappel, **Rappel fin d’essai**, alarm

**Retour d’essai**:
Verdict structuré déposé sur un **Essai** déjà commencé : `aide` (« Ça m’a aidé »), `un_peu` (« Un peu »), ou `pas_aujourdhui` (« Pas aujourd’hui »). Un essai a au plus un retour. L’inconnu n’est pas un verdict : c’est l’absence de retour. Le lien vers l’essai (et les copies jour / substance / proposition) voyage avec la **Sync** ; un retour plus ancien peut exister sans ce lien. Ce n’est pas une note libre.
_Avoid_: Feedback free-text, rating 1–5, commentaire coach, quatrième verdict « inconnu »

**Liste personnelle**:
IDs d’actions retenus après un **Retour d’essai** positif (`aide` ou `un_peu`), proposables au même titre que le **Catalogue** (favoris, y compris des IDs déjà catalogue). Pas de texte libre. Vide tant qu’aucun retour positif n’existe. `pas_aujourdhui` n’ajoute rien.
_Avoid_: Custom tips free-text, catalogue éditable utilisateur, perso = seulement IDs hors catalogue

**Rappel**:
Intention récurrente du **Coach** (libellé, heure du **Jour local**, activé ou non), typée `checkin` | `habitude` | `anticipation`. Au plus trois **Rappels** au total. Distinct du `rappelAt` optionnel d’un **Plan** et du **Rappel fin d’essai**.
_Avoid_: Alarm générique, notification (le canal), cron, **Minuteur** in-app, rappelAt de Plan, **Rappel fin d’essai**

**Rappel fin d’essai**:
Intention **ponctuelle** de prévenir à la fin prévue d’un **Essai** chronométré, créée seulement après opt-in explicite. N’occupe aucun des trois slots de **Rappel**. Annulée si l’essai est fermé ou si un **Retour d’essai** est déposé.
_Avoid_: Rappel (récurrent), Minuteur, alarme système obligatoire

**Rappel dû**:
**Rappel** activé dont l’heure du **Jour local** est passée et qui n’a pas encore été acquitté ce jour — à montrer au moins à l’ouverture de l’app (repli si pas de **Notification push**). Un **Rappel fin d’essai** échu non annulé se montre aussi à l’ouverture (reprise vers le Retour).
_Avoid_: Inbox générique, badge seul, toast marketing

**Notification push**:
Livraison système d’un message alors que l’app est fermée (Web Push + service worker), réservée aux utilisateurs avec **Compte**. Ce n’est pas le **Rappel** ni le **Rappel fin d’essai** eux-mêmes.
_Avoid_: Rappel, toast in-app, badge seul

**Jour zéro**:
Jour local explicitement confirmé sans consommation pour la **Substance coachée** (ce n’est pas « aucune saisie »). Incompatible avec un **Événement** de cette substance le même **Jour local**.
_Avoid_: Jour vide, jour sans événement déduit, zéro automatique

**Jour local**:
Calendrier civil de l’utilisateur (`YYYY-MM-DD` dans son fuseau), utilisé pour **Check-in**, **Jour zéro** et fenêtres d’objectif — pas le jour UTC serveur.
_Avoid_: Jour UTC, midnight serveur
