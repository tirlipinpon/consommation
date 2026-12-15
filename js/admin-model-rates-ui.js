/**
 * Tokens — section Tarif modèle (variante A + tri colonnes). CONSO-130 / CONSO-141.
 */
import { isOpenAiProductModel, sortModelRateRows } from './coach-ai-socle.js';
import { requestAdminRates } from './admin-ai-rates.js';

/**
 * @param {{
 *   root: HTMLElement,
 *   toast?: (msg: string) => void,
 * }} opts
 */
export function mountAdminModelRates(opts) {
  const root = opts.root;
  const toast = opts.toast || (() => {});

  /** @type {{ model: string, inPerMillionUsd: number, outPerMillionUsd: number, rateDate: string }[]} */
  let rates = [];
  /** @type {string[]} */
  let candidates = [];
  /** @type {string|null} */
  let defaultProductModel = null;
  let selected = '';
  let sortKey = /** @type {'model'|'inPerMillionUsd'|'outPerMillionUsd'|'rateDate'} */ (
    'model'
  );
  let sortDir = /** @type {'asc'|'desc'} */ ('asc');
  let busy = false;
  let statusText = '';
  let statusKind = /** @type {'idle'|'ok'|'err'} */ ('idle');

  function money(n) {
    return (
      Number(n).toLocaleString('fr-FR', {
        minimumFractionDigits: 2,
        maximumFractionDigits: 4,
      }) + ' $'
    );
  }

  function selectorModels() {
    return [...new Set([...candidates, ...rates.map((r) => r.model)])].sort();
  }

  function canSetDefault(model) {
    return isOpenAiProductModel(model);
  }

  function setStatus(kind, text) {
    statusKind = kind;
    statusText = text;
  }

  function render() {
    const models = selectorModels();
    if (!selected && models.length) selected = models[0];
    if (selected && !models.includes(selected) && models.length) {
      selected = models[0];
    }

    const opts = models
      .map((m) => {
        const mark = m === defaultProductModel ? ' (Envies)' : '';
        return `<option value="${m}" ${m === selected ? 'selected' : ''}>${m}${mark}</option>`;
      })
      .join('');

    const statusClass =
      statusKind === 'ok'
        ? 'admin-rates-status is-ok'
        : statusKind === 'err'
          ? 'admin-rates-status is-err'
          : 'admin-rates-status';

    let tableHtml = `<p class="muted">Aucun Tarif modèle stocké — bootstrap figé jusqu’au premier refresh.</p>`;
    if (rates.length) {
      const sorted = sortModelRateRows(rates, sortKey, sortDir);
      const cols = [
        ['model', 'Modèle'],
        ['inPerMillionUsd', 'In / 1M'],
        ['outPerMillionUsd', 'Out / 1M'],
        ['rateDate', 'Date'],
      ];
      const heads = cols
        .map(([key, label]) => {
          const aria =
            sortKey !== key
              ? 'none'
              : sortDir === 'asc'
                ? 'ascending'
                : 'descending';
          const ind =
            sortKey !== key ? '↕' : sortDir === 'asc' ? '↑' : '↓';
          return `<th scope="col" class="sortable">
            <button type="button" data-sort="${key}" aria-sort="${aria}">
              ${label}<span class="sort-ind" aria-hidden="true">${ind}</span>
            </button>
          </th>`;
        })
        .join('');
      const rows = sorted
        .map((r) => {
          const envies =
            r.model === defaultProductModel
              ? ' <span class="muted">· Envies</span>'
              : '';
          return `<tr>
            <td><code>${r.model}</code>${envies}</td>
            <td>${money(r.inPerMillionUsd)}</td>
            <td>${money(r.outPerMillionUsd)}</td>
            <td>${r.rateDate} UTC</td>
          </tr>`;
        })
        .join('');
      tableHtml = `<div class="admin-quota-scroll">
        <table class="admin-quota-table admin-rates-table">
          <caption class="visually-hidden">Tarifs modèle stockés, colonnes triables</caption>
          <thead><tr>${heads}</tr></thead>
          <tbody>${rows}</tbody>
        </table>
      </div>`;
    }

    const defaultLabel = defaultProductModel
      ? `<code>${defaultProductModel}</code>`
      : '—';
    const setDefaultDisabled =
      busy || !selected || !canSetDefault(selected) || selected === defaultProductModel
        ? 'disabled'
        : '';

    root.innerHTML = `
      <div class="admin-rates-block">
        <h2>Tarifs modèle</h2>
        <p class="muted">Barème du journal · un clic force une demande. Colonnes triables.</p>
        <p class="muted">Modèle Envies (défaut) : ${defaultLabel}</p>
        <div class="admin-rates-toolbar">
          <label class="admin-rates-label">Modèle
            <select id="admin-rates-model" ${busy ? 'disabled' : ''}>${opts || '<option value="">—</option>'}</select>
          </label>
          <button type="button" class="btn btn-primary" id="admin-rates-refresh" ${busy || !selected ? 'disabled' : ''}>
            ${busy ? 'Rafraîchissement…' : 'Rafraîchir les tarifs'}
          </button>
          <button type="button" class="btn" id="admin-rates-set-default" ${setDefaultDisabled}>
            Utiliser pour les Envies
          </button>
        </div>
        <p class="${statusClass}" role="status" id="admin-rates-status">${statusText || ' '}</p>
        ${tableHtml}
      </div>
      <h2>Journal</h2>
    `;

    const sel = root.querySelector('#admin-rates-model');
    if (sel) {
      sel.addEventListener('change', () => {
        selected = /** @type {HTMLSelectElement} */ (sel).value;
        render();
      });
    }
    const btn = root.querySelector('#admin-rates-refresh');
    if (btn) {
      btn.addEventListener('click', () => {
        void refresh();
      });
    }
    const btnDefault = root.querySelector('#admin-rates-set-default');
    if (btnDefault) {
      btnDefault.addEventListener('click', () => {
        void setDefault();
      });
    }
    root.querySelectorAll('[data-sort]').forEach((el) => {
      el.addEventListener('click', () => {
        const key = /** @type {'model'|'inPerMillionUsd'|'outPerMillionUsd'|'rateDate'} */ (
          el.getAttribute('data-sort')
        );
        if (sortKey === key) sortDir = sortDir === 'asc' ? 'desc' : 'asc';
        else {
          sortKey = key;
          sortDir = key === 'model' || key === 'rateDate' ? 'asc' : 'desc';
        }
        render();
      });
    });
  }

  function applyPayload(body) {
    if (Array.isArray(body?.rates)) {
      rates = body.rates.map((r) => ({
        model: String(r.model),
        inPerMillionUsd: Number(r.inPerMillionUsd),
        outPerMillionUsd: Number(r.outPerMillionUsd),
        rateDate: String(r.rateDate),
      }));
    }
    if (Array.isArray(body?.candidates)) {
      candidates = body.candidates.map(String);
    }
    if (body?.defaultProductModel != null) {
      defaultProductModel = String(body.defaultProductModel || '') || null;
    }
  }

  async function load() {
    setStatus('idle', 'Lecture des tarifs…');
    render();
    try {
      const { status, body } = await requestAdminRates('list');
      if (status === 200 && Array.isArray(body?.rates)) {
        applyPayload(body);
        setStatus('idle', rates.length ? '' : 'Aucun tarif enregistré.');
        render();
        return;
      }
      setStatus(
        'err',
        status === 403
          ? 'Ce compte ne peut pas lire les tarifs.'
          : 'Impossible de lire les tarifs.',
      );
      render();
    } catch {
      setStatus('err', 'Hors ligne — les tarifs ne sont pas affichés.');
      render();
    }
  }

  async function refresh() {
    if (!selected || busy) return;
    busy = true;
    setStatus('idle', 'Demande model_pricing…');
    render();
    try {
      const { status, body } = await requestAdminRates('refresh', {
        model: selected,
      });
      if (status === 200 && body?.ok) {
        applyPayload(body);
        setStatus(
          'ok',
          `OK — ${body.model} · ${money(body.inPerMillionUsd)} in / ${money(body.outPerMillionUsd)} out · ${body.rateDate} UTC`,
        );
        toast('Tarif mis à jour');
      } else {
        applyPayload(body || {});
        const reason = String(body?.error || '');
        const provider = String(body?.detail || '').trim();
        const detail =
          reason === 'unverified'
            ? 'prix non confirmé (l’IA a refusé d’inventer)'
            : reason === 'absurd_price'
              ? 'prix hors plage crédible'
              : reason === 'provider_error' && provider
                ? `provider: ${provider.slice(0, 160)}`
                : reason
                  ? reason
                  : 'réponse absurde, hors ligne ou panne';
        setStatus('err', `Échec — tarif inchangé (${detail}).`);
        toast('Refresh impossible');
      }
    } catch {
      setStatus('err', 'Hors ligne — tarif inchangé.');
      toast('Hors ligne');
    } finally {
      busy = false;
      render();
    }
  }

  async function setDefault() {
    if (!selected || busy || !canSetDefault(selected)) return;
    busy = true;
    setStatus('idle', 'Mise à jour du modèle Envies…');
    render();
    try {
      const { status, body } = await requestAdminRates('set_default', {
        model: selected,
      });
      if (status === 200 && body?.ok) {
        applyPayload(body);
        setStatus(
          'ok',
          `Envies → ${body.defaultProductModel || selected}`,
        );
        toast('Modèle Envies mis à jour');
      } else {
        applyPayload(body || {});
        const reason = String(body?.error || '');
        setStatus(
          'err',
          reason === 'model_not_allowed'
            ? 'Ce modèle ne peut pas servir les Envies (OpenAI vivant seulement).'
            : 'Impossible de changer le modèle Envies.',
        );
        toast('Changement impossible');
      }
    } catch {
      setStatus('err', 'Hors ligne — modèle Envies inchangé.');
      toast('Hors ligne');
    } finally {
      busy = false;
      render();
    }
  }

  return { load, render };
}
