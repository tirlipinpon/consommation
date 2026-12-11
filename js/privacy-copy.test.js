import assert from 'node:assert/strict';
import test from 'node:test';
import {
  AUDIO_NONE_STORED,
  AUDIO_SPEECH_BROWSER,
  COACH_IA_SUMMARY,
} from './privacy-copy.js';

test('phrase audio : aucun stockage ni envoi app/Supabase/modèle', () => {
  assert.equal(
    AUDIO_NONE_STORED,
    "Aucun audio n'est stocké par l'app ni envoyé à Supabase ou au modèle.",
  );
});

test('phrase dictée : Web Speech / navigateur peut envoyer à son service', () => {
  assert.equal(
    AUDIO_SPEECH_BROWSER,
    "À l'activation de la dictée, Web Speech / le navigateur peut envoyer l'audio à son propre service.",
  );
});

test('phrase coach : résumé limité → Edge/modèle, réponse = IDs seulement', () => {
  assert.equal(
    COACH_IA_SUMMARY,
    "Le Coach optionnel envoie un résumé limité (champs fixes) à notre Edge / modèle. La réponse ne contient que des IDs d'actions, pas de texte libre du modèle.",
  );
  assert.match(COACH_IA_SUMMARY, /résumé limité/i);
  assert.match(COACH_IA_SUMMARY, /IDs d'actions/);
});
