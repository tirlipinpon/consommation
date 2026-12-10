/**
 * Phrases figées confidentialité (audio / Dictée / Coach IA).
 * Source unique pour privacy.html et la future UI Dictée.
 */

/** @type {string} */
export const AUDIO_NONE_STORED =
  "Aucun audio n'est stocké par l'app ni envoyé à Supabase ou au modèle.";

/** @type {string} */
export const AUDIO_SPEECH_BROWSER =
  "À l'activation de la dictée, Web Speech / le navigateur peut envoyer l'audio à son propre service.";

/** @type {string} */
export const COACH_IA_SUMMARY =
  "Le Coach optionnel envoie un résumé limité (champs fixes) à notre Edge / modèle. La réponse ne contient que des IDs d'actions, pas de texte libre du modèle.";
