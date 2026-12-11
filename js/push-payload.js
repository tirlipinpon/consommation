/** Contenu neutre d’une Notification push (spike / canal). */

export const MINIMAL_PUSH_TITLE = 'Rappel Consommation';
export const MINIMAL_PUSH_BODY = 'Ouvre l’app pour voir ton rappel.';

/** @returns {{ title: string, body: string }} */
export function buildMinimalPushPayload() {
  return {
    title: MINIMAL_PUSH_TITLE,
    body: MINIMAL_PUSH_BODY,
  };
}
