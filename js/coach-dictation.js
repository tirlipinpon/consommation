/**
 * Dictée Web Speech pour brouillon d’Envie (pas d’audio stocké par l’app).
 */

/**
 * @returns {boolean}
 */
export function isDictationSupported() {
  return Boolean(
    globalThis.SpeechRecognition || globalThis.webkitSpeechRecognition,
  );
}

/**
 * @param {{
 *   lang?: string,
 *   onPartial?: (text: string) => void,
 *   onFinal?: (text: string) => void,
 *   onError?: (code: string) => void,
 *   onEnd?: () => void,
 * }} [opts]
 */
export function startDictation(opts = {}) {
  const Ctor =
    globalThis.SpeechRecognition || globalThis.webkitSpeechRecognition;
  if (!Ctor) {
    opts.onError?.('unsupported');
    return { stop() {} };
  }
  const rec = new Ctor();
  rec.lang = opts.lang || 'fr-FR';
  rec.interimResults = true;
  rec.continuous = false;
  rec.onresult = (ev) => {
    let interim = '';
    let finalText = '';
    for (let i = ev.resultIndex; i < ev.results.length; i += 1) {
      const r = ev.results[i];
      const t = r[0]?.transcript || '';
      if (r.isFinal) finalText += t;
      else interim += t;
    }
    if (interim) opts.onPartial?.(interim);
    if (finalText) opts.onFinal?.(finalText);
  };
  rec.onerror = (ev) => {
    opts.onError?.(String(ev.error || 'error'));
  };
  rec.onend = () => {
    opts.onEnd?.();
  };
  try {
    rec.start();
  } catch {
    opts.onError?.('start_failed');
  }
  return {
    stop() {
      try {
        rec.stop();
      } catch {
        /* ignore */
      }
    },
  };
}
