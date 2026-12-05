import {
  TYPE_CIGARETTE,
  TYPE_VERRE,
  addEvent,
  countForDay,
  dailyCounts,
  dailyCountsBoth,
  dayBounds,
  dayKey,
  deleteSmoke,
  getAllSmokes,
  getEventById,
  getLastOfType,
  getSmokesBetween,
} from './db.js';
import { bindAuthUi } from './auth.js';
import { bindThemeToggle } from './theme.js';
import { deleteRemoteEventBackground, pushEventBackground } from './sync.js';
import { APP_RELEASE_DATE, APP_VERSION } from './version.js';
import { paintDayTimeline, renderDayTimeline } from './timeline.js?v=25';

const Chart = window.Chart;

const todaySmokeEl = document.getElementById('today-count-smoke');
const todayVerreEl = document.getElementById('today-count-verre');
const logSmokeBtn = document.getElementById('log-smoke');
const logVerreBtn = document.getElementById('log-verre');
const undoSmokeBtn = document.getElementById('undo-smoke');
const undoVerreBtn = document.getElementById('undo-verre');
const calTitleEl = document.getElementById('cal-title');
const calGridEl = document.getElementById('cal-grid');
const calPrevBtn = document.getElementById('cal-prev');
const calNextBtn = document.getElementById('cal-next');
const dayDetailEl = document.getElementById('day-detail');
const chartCanvas = document.getElementById('chart');
const chartDetailEl = document.getElementById('chart-detail');
const analysisEl = document.getElementById('analysis');
const dayRangeNavEl = document.getElementById('day-range-nav');
const chartDayLabelEl = document.getElementById('chart-day-label');
const chartDayPrevBtn = document.getElementById('chart-day-prev');
const chartDayNextBtn = document.getElementById('chart-day-next');
const rangeBtns = document.querySelectorAll('[data-range]');
const exportJsonBtn = document.getElementById('export-json');
const exportCsvBtn = document.getElementById('export-csv');
const installBtn = document.getElementById('install-btn');
const toastEl = document.getElementById('toast');

let viewYear;
let viewMonth;
/** @type {number|'month'} */
let chartRange = 30;
/** Selected calendar day when chartRange === 1 */
let chartDay = startOfLocalDay(new Date());
/** @type {string|null} YYYY-MM-DD of the day selected in the calendar */
let selectedDayKey = null;
/** Average cigarettes/day for the selected analysis period (calendar colors) */
let periodAverage = null;
/** @type {Chart|null} */
let chart = null;
/** @type {Chart|null} */
let dayTimeline = null;
/** @type {Chart|null} */
let detailTimeline = null;
/**
 * @type {{
 *   mode: 'day' | 'hour',
 *   dates: Date[],
 *   hoursByDay: {cigarette: string[], verre: string[]}[],
 *   hoursByHour: {cigarette: string[], verre: string[]}[]
 * }}
 */
let chartMeta = { mode: 'day', dates: [], hoursByDay: [], hoursByHour: [] };
/** @type {BeforeInstallPromptEvent|null} */
let deferredInstall = null;
/** @type {ReturnType<typeof setTimeout>|null} */
let dayAddTimer = null;
let dayAddGeneration = 0;
/** Remembers HH:MM in the day-add form across re-renders for the selected day */
let dayAddTimeMemory = { key: /** @type {string|null} */ (null), value: '' };

const MONTHS = [
  'janvier',
  'février',
  'mars',
  'avril',
  'mai',
  'juin',
  'juillet',
  'août',
  'septembre',
  'octobre',
  'novembre',
  'décembre',
];

const ACCENT_SMOKE = '#c45c26';
const ACCENT_VERRE = '#3d6b8a';

/** Track marks (drawn SVG, not emoji). */
const ICO_SMOKE_PATHS = `<path d="M1.5 6.2h6.2a.6.6 0 0 1 .6.6v.2a.6.6 0 0 1-.6.6H1.5a.6.6 0 0 1-.6-.6v-.2a.6.6 0 0 1 .6-.6z" fill="currentColor"/><path d="M8.4 6.2h2.2c.4 0 .7.3.6.7l-.3 1.1c-.1.3-.4.5-.7.5H8.4V6.2z" fill="currentColor" opacity=".55"/><path d="M10.6 4.2c.35-.5.7-1 .7-1.5" fill="none" stroke="currentColor" stroke-width="1" stroke-linecap="round" opacity=".7"/>`;
const ICO_VERRE_PATHS = `<path d="M3.2 1.8h5.6L7.6 6.2a1.8 1.8 0 0 1-3.2 0L3.2 1.8z" fill="none" stroke="currentColor" stroke-width="1.15" stroke-linejoin="round"/><path d="M6 6.4v3.2M4.4 10.2h3.2" fill="none" stroke="currentColor" stroke-width="1.15" stroke-linecap="round"/>`;

/**
 * @param {'cigarette'|'verre'} type
 * @param {string} [sizeClass]
 */
function trackIcon(type, sizeClass = '') {
  const isVerre = type === TYPE_VERRE;
  const cls = `track-ico${sizeClass ? ` ${sizeClass}` : ''}${
    isVerre ? ' track-ico-verre' : ' track-ico-smoke'
  }`;
  const paths = isVerre ? ICO_VERRE_PATHS : ICO_SMOKE_PATHS;
  return `<svg class="${cls}" viewBox="0 0 12 12" aria-hidden="true" focusable="false">${paths}</svg>`;
}

/**
 * Icon plus the visible track name. The icon does not carry the word alone.
 * @param {'cigarette'|'verre'} type
 * @param {string} word
 * @param {string} [sizeClass]
 */
function trackName(type, word, sizeClass = '') {
  return `<span class="track-title">${trackIcon(type, sizeClass)}<span>${word}</span></span>`;
}

/**
 * @param {number} nSmoke
 * @param {number} nVerre
 * @param {string} [sizeClass]
 */
function countsWithIcons(nSmoke, nVerre, sizeClass = '') {
  return `<span class="track-pair"><span class="track-stat track-stat-smoke"><strong>${nSmoke}</strong>${trackIcon(TYPE_CIGARETTE, sizeClass)}</span><span class="track-pair-sep" aria-hidden="true">·</span><span class="track-stat track-stat-verre"><strong>${nVerre}</strong>${trackIcon(TYPE_VERRE, sizeClass)}</span></span>`;
}

function toast(msg) {
  toastEl.textContent = msg;
  toastEl.hidden = false;
  clearTimeout(toast._t);
  toast._t = setTimeout(() => {
    toastEl.hidden = true;
  }, 2200);
}

async function refreshToday() {
  const [nSmoke, nVerre, lastSmoke, lastVerre] = await Promise.all([
    countForDay(new Date(), TYPE_CIGARETTE),
    countForDay(new Date(), TYPE_VERRE),
    getLastOfType(TYPE_CIGARETTE),
    getLastOfType(TYPE_VERRE),
  ]);
  todaySmokeEl.textContent = String(nSmoke);
  todayVerreEl.textContent = String(nVerre);
  undoSmokeBtn.disabled = !lastSmoke;
  undoVerreBtn.disabled = !lastVerre;
}

async function refreshViews() {
  await refreshToday();
  await renderCalendar();
  await renderChart();
  if (dayDetailEl.dataset.day) {
    await showDay(new Date(dayDetailEl.dataset.day));
  }
}

/**
 * @param {typeof TYPE_CIGARETTE | typeof TYPE_VERRE} type
 * @param {HTMLButtonElement} btn
 */
async function logNow(type, btn) {
  btn.disabled = true;
  try {
    const created = await addEvent(type);
    pushEventBackground(created);
    toast(type === TYPE_VERRE ? 'Verre enregistré' : 'Cigarette enregistrée');
    await refreshViews();
  } catch (err) {
    console.error(err);
    toast('Erreur d’enregistrement');
  } finally {
    btn.disabled = false;
  }
}

/**
 * @param {typeof TYPE_CIGARETTE | typeof TYPE_VERRE} type
 */
async function undoLast(type) {
  const last = await getLastOfType(type);
  if (!last) return;
  await deleteSmoke(last.id);
  deleteRemoteEventBackground(last);
  toast(type === TYPE_VERRE ? 'Dernier verre annulé' : 'Dernière cigarette annulée');
  await refreshViews();
}

function initMonth() {
  const now = new Date();
  viewYear = now.getFullYear();
  viewMonth = now.getMonth();
}

/**
 * Compare a day count to the period average.
 * @param {number} n
 * @param {number|null} avg
 * @returns {'below'|'avg'|'above'|null}
 */
function vsAverage(n, avg) {
  if (avg == null || avg <= 0) {
    if (n <= 0) return null;
    return 'above';
  }
  if (n <= 0) return 'below';
  const tol = Math.max(0.35, avg * 0.12);
  if (n < avg - tol) return 'below';
  if (n > avg + tol) return 'above';
  return 'avg';
}

async function renderCalendar() {
  calTitleEl.textContent = `${MONTHS[viewMonth]} ${viewYear}`;
  const first = new Date(viewYear, viewMonth, 1);
  const startPad = (first.getDay() + 6) % 7; // Monday-first
  const daysInMonth = new Date(viewYear, viewMonth + 1, 0).getDate();
  const from = new Date(viewYear, viewMonth, 1);
  const to = new Date(viewYear, viewMonth, daysInMonth);
  const counts = await dailyCountsBoth(from, to);

  calGridEl.replaceChildren();
  const weekdays = ['L', 'M', 'M', 'J', 'V', 'S', 'D'];
  for (const w of weekdays) {
    const el = document.createElement('div');
    el.className = 'cal-dow';
    el.textContent = w;
    calGridEl.appendChild(el);
  }

  for (let i = 0; i < startPad; i++) {
    const el = document.createElement('div');
    el.className = 'cal-cell empty';
    calGridEl.appendChild(el);
  }

  const today = dayKey(new Date());
  const now = new Date();
  for (let d = 1; d <= daysInMonth; d++) {
    const date = new Date(viewYear, viewMonth, d);
    const key = dayKey(date);
    const bucket = counts.get(key) || { cigarette: 0, verre: 0 };
    const nSmoke = bucket.cigarette;
    const nVerre = bucket.verre;
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'cal-cell';
    btn.dataset.day = key;
    if (key === today) btn.classList.add('today');
    if (key === selectedDayKey) btn.classList.add('selected');
    if (key === selectedDayKey) btn.setAttribute('aria-current', 'date');

    const isFuture =
      date.getFullYear() > now.getFullYear() ||
      (date.getFullYear() === now.getFullYear() &&
        date.getMonth() > now.getMonth()) ||
      (date.getFullYear() === now.getFullYear() &&
        date.getMonth() === now.getMonth() &&
        d > now.getDate());

    if (!isFuture && nSmoke > 0) {
      const vs = vsAverage(nSmoke, periodAverage);
      if (vs) btn.classList.add('has-data', `vs-${vs}`);
    }

    btn.innerHTML = `<span class="cal-num">${d}</span><span class="cal-count">${countsWithIcons(nSmoke, nVerre)}</span>`;
    btn.setAttribute(
      'aria-label',
      `${d} ${MONTHS[viewMonth]} : ${nSmoke} cigarette${nSmoke > 1 ? 's' : ''}, ${nVerre} verre${nVerre > 1 ? 's' : ''}`,
    );
    btn.addEventListener('click', () => showDay(date));
    calGridEl.appendChild(btn);
  }
}

function markSelectedDay(key) {
  selectedDayKey = key;
  calGridEl.querySelectorAll('.cal-cell.selected').forEach((el) => {
    el.classList.remove('selected');
    el.removeAttribute('aria-current');
  });
  const cell = calGridEl.querySelector(`.cal-cell[data-day="${key}"]`);
  if (cell) {
    cell.classList.add('selected');
    cell.setAttribute('aria-current', 'date');
  }
}

function startOfDay(date) {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate());
}

function isFutureDay(date) {
  return startOfDay(date) > startOfDay(new Date());
}

function isToday(date) {
  const now = new Date();
  return (
    date.getFullYear() === now.getFullYear() &&
    date.getMonth() === now.getMonth() &&
    date.getDate() === now.getDate()
  );
}

/** @returns {Date|null} */
function timeOnDay(date, value) {
  const match = /^(\d{2}):(\d{2})$/.exec(value);
  if (!match) return null;
  const hours = Number(match[1]);
  const minutes = Number(match[2]);
  if (hours > 23 || minutes > 59) return null;
  return new Date(date.getFullYear(), date.getMonth(), date.getDate(), hours, minutes, 0, 0);
}

/** Current minute is allowed. The next minute is not. */
function isFutureMinute(date, value) {
  if (!isToday(date)) return false;
  const stamp = timeOnDay(date, value);
  if (!stamp) return false;
  const now = new Date();
  const limit = new Date(
    now.getFullYear(),
    now.getMonth(),
    now.getDate(),
    now.getHours(),
    now.getMinutes(),
    0,
    0,
  );
  return stamp > limit;
}

function armDayAddClock(date, sync) {
  const generation = ++dayAddGeneration;
  clearTimeout(dayAddTimer);
  dayAddTimer = null;
  if (!isToday(date)) return;
  const now = new Date();
  const wait = (60 - now.getSeconds()) * 1000 - now.getMilliseconds() + 40;
  dayAddTimer = setTimeout(() => {
    if (generation !== dayAddGeneration) return;
    sync();
    if (generation !== dayAddGeneration) return;
    armDayAddClock(date, sync);
  }, wait);
}

function typeLabel(type, n) {
  if (type === TYPE_VERRE) return `verre${n > 1 ? 's' : ''}`;
  return `cigarette${n > 1 ? 's' : ''}`;
}

/** Visible mark: icon only (screen readers use surrounding aria / typeLabel). */
function typeMark(type) {
  return trackIcon(type, 'track-ico-md');
}

/** Options 00–max for 24h selects (empty choice first). */
function timeSelectOptions(max, selected) {
  let html = '<option value="">--</option>';
  for (let i = 0; i <= max; i += 1) {
    const v = String(i).padStart(2, '0');
    html += `<option value="${v}"${v === selected ? ' selected' : ''}>${v}</option>`;
  }
  return html;
}

async function showDay(date) {
  dayAddGeneration += 1;
  clearTimeout(dayAddTimer);
  if (dayTimeline) {
    dayTimeline.destroy();
    dayTimeline = null;
  }
  markSelectedDay(dayKey(date));
  const { start, end } = dayBounds(date);
  const rows = (await getSmokesBetween(start, end))
    .slice()
    .sort((a, b) => a.ts - b.ts || a.id - b.id);
  dayDetailEl.dataset.day = date.toISOString();
  const label = date.toLocaleDateString('fr-FR', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
  });
  const nSmoke = rows.filter((r) => r.type === TYPE_CIGARETTE).length;
  const nVerre = rows.filter((r) => r.type === TYPE_VERRE).length;
  const countLine =
    nSmoke || nVerre
      ? `<p class="counts-line">${countsWithIcons(nSmoke, nVerre, 'track-ico-md')}</p>`
      : `<p class="muted">Rien enregistré ce jour-là.</p>`;
  const timelineHost = rows.length ? `<div id="day-timeline-host"></div>` : '';
  const dayKeyStr = dayKey(date);
  if (dayAddTimeMemory.key !== dayKeyStr) {
    dayAddTimeMemory = { key: dayKeyStr, value: '' };
  }
  const remembered = /^(\d{2}):(\d{2})$/.exec(dayAddTimeMemory.value);
  const rememberedHour = remembered ? remembered[1] : '';
  const rememberedMinute = remembered ? remembered[2] : '';
  const form = isFutureDay(date)
    ? ''
    : `<form class="day-add" id="day-add">
        <span class="day-time-label" id="day-time-label">Heure</span>
        <div class="day-time" role="group" aria-labelledby="day-time-label">
          <select id="day-hour" aria-label="Heure (0–23)">${timeSelectOptions(23, rememberedHour)}</select>
          <span class="day-time-sep" aria-hidden="true">:</span>
          <select id="day-minute" aria-label="Minutes">${timeSelectOptions(59, rememberedMinute)}</select>
        </div>
        <button class="btn btn-accent btn-with-ico" id="day-add-smoke" type="submit" data-type="${TYPE_CIGARETTE}" aria-label="+ clope" disabled>+ ${trackIcon(TYPE_CIGARETTE, 'track-ico-md')}</button>
        <button class="btn btn-verre btn-with-ico" id="day-add-verre" type="button" data-type="${TYPE_VERRE}" aria-label="+ verre" disabled>+ ${trackIcon(TYPE_VERRE, 'track-ico-md')}</button>
        <p class="day-add-hint" id="day-add-hint" hidden>Cette heure n’est pas encore passée.</p>
      </form>`;
  dayDetailEl.innerHTML = `<h3>${label}</h3>${countLine}${timelineHost}${form}`;
  const host = dayDetailEl.querySelector('#day-timeline-host');
  if (host instanceof HTMLElement) {
    dayTimeline = renderDayTimeline(
      host,
      rows.map((r) => ({ at: r.ts, type: r.type, label: formatHour(r.ts), id: r.id })),
      {
        mark: typeMark,
        onRemove: async (id) => {
          try {
            const snapshot = await getEventById(id);
            await deleteSmoke(id);
            if (snapshot) deleteRemoteEventBackground(snapshot);
            toast('Retiré');
            await refreshViews();
          } catch (err) {
            console.error(err);
            toast('Impossible de retirer');
            throw err;
          }
        },
      },
    );
  }

  const addForm = dayDetailEl.querySelector('#day-add');
  if (!addForm) return;
  const hourSelect = /** @type {HTMLSelectElement} */ (dayDetailEl.querySelector('#day-hour'));
  const minuteSelect = /** @type {HTMLSelectElement} */ (dayDetailEl.querySelector('#day-minute'));
  const addSmokeBtn = /** @type {HTMLButtonElement} */ (dayDetailEl.querySelector('#day-add-smoke'));
  const addVerreBtn = /** @type {HTMLButtonElement} */ (dayDetailEl.querySelector('#day-add-verre'));
  const hintEl = dayDetailEl.querySelector('#day-add-hint');

  function selectedTimeValue() {
    if (!hourSelect.value || !minuteSelect.value) return '';
    return `${hourSelect.value}:${minuteSelect.value}`;
  }

  function syncAddControl() {
    const value = selectedTimeValue();
    dayAddTimeMemory = { key: dayKeyStr, value };
    const future = Boolean(value) && isFutureMinute(date, value);
    hintEl.hidden = !future;
    const disabled = !value || future;
    addSmokeBtn.disabled = disabled;
    addVerreBtn.disabled = disabled;
  }

  /**
   * @param {typeof TYPE_CIGARETTE | typeof TYPE_VERRE} type
   * @param {HTMLButtonElement} btn
   */
  async function addAtTime(type, btn) {
    const value = selectedTimeValue();
    const stamp = timeOnDay(date, value);
    if (!stamp || isFutureMinute(date, value)) return;
    dayAddTimeMemory = { key: dayKeyStr, value };
    addSmokeBtn.disabled = true;
    addVerreBtn.disabled = true;
    try {
      const created = await addEvent(type, stamp.getTime());
      pushEventBackground(created);
      toast(type === TYPE_VERRE ? 'Verre enregistré' : 'Cigarette enregistrée');
      await refreshViews();
    } catch (err) {
      console.error(err);
      toast('Erreur d’enregistrement');
      syncAddControl();
    }
  }

  hourSelect.addEventListener('change', syncAddControl);
  minuteSelect.addEventListener('change', syncAddControl);
  syncAddControl();
  armDayAddClock(date, syncAddControl);

  addForm.addEventListener('submit', async (event) => {
    event.preventDefault();
    await addAtTime(TYPE_CIGARETTE, addSmokeBtn);
  });
  addVerreBtn.addEventListener('click', async () => {
    await addAtTime(TYPE_VERRE, addVerreBtn);
  });
}

/** @param {Date} d */
function startOfLocalDay(d) {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate());
}

/** @param {Date} d @param {number} n */
function addLocalDays(d, n) {
  const next = startOfLocalDay(d);
  next.setDate(next.getDate() + n);
  return next;
}

function rangeWindow(days) {
  const end = new Date();
  const start = new Date();
  if (days === 'month') {
    start.setDate(1);
  } else if (Number(days) === 1) {
    const day = startOfLocalDay(chartDay);
    return {
      start: day,
      end: new Date(day.getFullYear(), day.getMonth(), day.getDate(), 23, 59, 59, 999),
    };
  } else {
    start.setDate(start.getDate() - (Number(days) - 1));
  }
  start.setHours(0, 0, 0, 0);
  end.setHours(23, 59, 59, 999);
  return { start, end };
}

/**
 * @param {number[]} values
 */
function analyzePeriod(values) {
  const days = values.length;
  const total = values.reduce((a, b) => a + b, 0);
  const average = days ? total / days : 0;

  if (days < 2) {
    return {
      average,
      total,
      days,
      trend: /** @type {'stable'} */ ('stable'),
      delta: 0,
      firstAvg: average,
      secondAvg: average,
    };
  }

  const mid = Math.floor(days / 2);
  const first = values.slice(0, mid);
  const second = values.slice(mid);
  const firstAvg = first.reduce((a, b) => a + b, 0) / first.length;
  const secondAvg = second.reduce((a, b) => a + b, 0) / second.length;
  const delta = secondAvg - firstAvg;
  const tol = Math.max(0.25, average * 0.1);

  /** @type {'up'|'down'|'stable'} */
  let trend = 'stable';
  if (delta > tol) trend = 'up';
  else if (delta < -tol) trend = 'down';

  return { average, total, days, trend, delta, firstAvg, secondAvg };
}

/**
 * @param {ReturnType<typeof analyzePeriod>} stats
 * @param {string} title
 */
function analysisBlock(stats, title) {
  const avgTxt = stats.average.toLocaleString('fr-FR', {
    minimumFractionDigits: 0,
    maximumFractionDigits: 1,
  });
  const comparable = stats.days >= 2;
  const trendLabels = {
    up: 'En hausse',
    down: 'En baisse',
    stable: 'Stable',
  };
  const deltaAbs = Math.abs(stats.delta).toLocaleString('fr-FR', {
    maximumFractionDigits: 1,
  });
  const deltaSign = stats.delta > 0 ? '+' : stats.delta < 0 ? '−' : '';
  const trendLabel = comparable ? trendLabels[stats.trend] : '—';
  const deltaText = comparable ? `${deltaSign}${deltaAbs}` : '—';
  const trendAttr = comparable ? ` data-trend="${stats.trend}"` : '';
  let note = 'Entre la première et la deuxième moitié de la période.';
  if (!comparable) {
    note = 'Au moins deux jours pour comparer le début et la fin.';
  } else if (stats.trend === 'stable') {
    note = 'L’écart entre les deux moitiés est trop faible pour une hausse ou une baisse.';
  }

  return `
    <div class="analysis-block">
      <p class="analysis-block-title">${title}</p>
      <div class="analysis-grid">
        <div>
          <p class="analysis-label">Moyenne</p>
          <p class="analysis-value">${avgTxt} par jour</p>
        </div>
        <div>
          <p class="analysis-label">Tendance</p>
          <p class="analysis-value"${trendAttr}>${trendLabel}</p>
        </div>
        <div>
          <p class="analysis-label">Total</p>
          <p class="analysis-value">${stats.total}</p>
        </div>
        <div>
          <p class="analysis-label">Écart par jour</p>
          <p class="analysis-value"${trendAttr}>${deltaText}</p>
        </div>
      </div>
      <p class="analysis-note">${note}</p>
    </div>
  `;
}

/**
 * @param {ReturnType<typeof analyzePeriod>} smokeStats
 * @param {ReturnType<typeof analyzePeriod>} verreStats
 * @param {string|number} range
 */
function renderAnalysis(smokeStats, verreStats, range) {
  const heading = range === 'month' ? 'Sur ce mois' : `Sur les ${range} derniers jours`;
  analysisEl.innerHTML = `
    <p class="analysis-period">${heading}</p>
    ${analysisBlock(smokeStats, trackName(TYPE_CIGARETTE, 'Cigarettes', 'track-ico-md'))}
    ${analysisBlock(verreStats, trackName(TYPE_VERRE, 'Verres', 'track-ico-md'))}
  `;
}

/**
 * @param {{ cigarette: string[], verre: string[] }} hours
 */
function renderDayAnalysis(hours) {
  const nSmoke = hours.cigarette.length;
  const nVerre = hours.verre.length;
  const allTimes = [...hours.cigarette, ...hours.verre].sort();
  const firstHour = allTimes[0] ?? '—';
  const lastHour = allTimes.length ? allTimes[allTimes.length - 1] : '—';

  const timeCells = allTimes.length
    ? `
        <div>
          <p class="analysis-label">Dès</p>
          <p class="analysis-value">${firstHour}</p>
        </div>
        <div>
          <p class="analysis-label">Jusqu’à</p>
          <p class="analysis-value">${lastHour}</p>
        </div>`
    : '';
  const note = allTimes.length
    ? 'Les heures mêlent cigarettes et verres.'
    : 'Rien enregistré ce jour-là.';

  analysisEl.innerHTML = `
    <div class="analysis-block">
      <div class="analysis-grid">
        <div>
          <p class="analysis-label">${trackName(TYPE_CIGARETTE, 'Cigarettes')}</p>
          <p class="analysis-value">${nSmoke}</p>
        </div>
        <div>
          <p class="analysis-label">${trackName(TYPE_VERRE, 'Verres')}</p>
          <p class="analysis-value">${nVerre}</p>
        </div>
        ${timeCells}
      </div>
      <p class="analysis-note">${note}</p>
    </div>
  `;
}

function formatHour(ts) {
  return new Date(ts).toLocaleTimeString('fr-FR', {
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });
}

/**
 * @param {{ cigarette: string[], verre: string[] }} hours
 * @param {string} label
 * @param {'day'|'hour'} [scope]
 */
function renderHoursDetail(hours, label, scope = 'day') {
  if (detailTimeline) {
    detailTimeline.destroy();
    detailTimeline = null;
  }
  const nSmoke = hours.cigarette.length;
  const nVerre = hours.verre.length;
  if (!nSmoke && !nVerre) {
    chartDetailEl.innerHTML = `<h3>${label}</h3><p class="muted">Rien enregistré ${
      scope === 'hour' ? 'à cette heure.' : 'ce jour-là.'
    }</p>`;
    return;
  }

  chartDetailEl.innerHTML = `
    <h3>${label}</h3>
    <p class="counts-line">${countsWithIcons(nSmoke, nVerre, 'track-ico-md')}</p>
    <div id="detail-timeline-host"></div>
  `;
  const host = chartDetailEl.querySelector('#detail-timeline-host');
  if (!(host instanceof HTMLElement)) return;
  const events = [
    ...hours.cigarette.map((t) => ({ at: t, type: TYPE_CIGARETTE, label: t })),
    ...hours.verre.map((t) => ({ at: t, type: TYPE_VERRE, label: t })),
  ];
  detailTimeline = renderDayTimeline(host, events);
}

/**
 * @param {number} index
 */
function showChartDay(index) {
  if (chartMeta.mode === 'hour') {
    const hours = chartMeta.hoursByHour[index] || { cigarette: [], verre: [] };
    const label = `${String(index).padStart(2, '0')} h`;
    renderHoursDetail(hours, label, 'hour');
    return;
  }

  const date = chartMeta.dates[index];
  const hours = chartMeta.hoursByDay[index] || { cigarette: [], verre: [] };
  if (!date) return;

  const label = date.toLocaleDateString('fr-FR', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
  });
  renderHoursDetail(hours, label);
}

function syncDayRangeNav() {
  const on = chartRange === 1;
  dayRangeNavEl.hidden = !on;
  if (!on) return;
  chartDayLabelEl.textContent = chartDay.toLocaleDateString('fr-FR', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
  });
  const today = startOfLocalDay(new Date());
  chartDayNextBtn.disabled = dayKey(chartDay) >= dayKey(today);
}

/** Calendar colors stay on a multi-day average even in 1j mode. */
async function averageForCalendar() {
  if (chartRange !== 1) return null;
  const { start, end } = rangeWindow(30);
  const smokeCounts = await dailyCounts(start, end, TYPE_CIGARETTE);
  const values = [];
  const cursor = new Date(start);
  while (cursor <= end) {
    values.push(smokeCounts.get(dayKey(cursor)) || 0);
    cursor.setDate(cursor.getDate() + 1);
  }
  return analyzePeriod(values).average;
}

async function renderHourlyChart() {
  syncDayRangeNav();
  const { start, end } = rangeWindow(1);
  const rows = await getSmokesBetween(start.getTime(), end.getTime() + 1);

  /** @type {{cigarette: string[], verre: string[]}[]} */
  const hoursByHour = Array.from({ length: 24 }, () => ({
    cigarette: [],
    verre: [],
  }));
  /** @type {{cigarette: string[], verre: string[]}} */
  const dayHours = { cigarette: [], verre: [] };

  for (const row of rows) {
    const h = new Date(row.ts).getHours();
    const time = formatHour(row.ts);
    if (row.type === TYPE_VERRE) {
      hoursByHour[h].verre.push(time);
      dayHours.verre.push(time);
    } else {
      hoursByHour[h].cigarette.push(time);
      dayHours.cigarette.push(time);
    }
  }

  const labels = hoursByHour.map((_, i) => `${String(i).padStart(2, '0')}h`);
  const smokeValues = hoursByHour.map((h) => h.cigarette.length);
  const verreValues = hoursByHour.map((h) => h.verre.length);

  chartMeta = {
    mode: 'hour',
    dates: [new Date(chartDay)],
    hoursByDay: [dayHours],
    hoursByHour,
  };

  periodAverage = (await averageForCalendar()) ?? 0;
  renderDayAnalysis(dayHours);
  drawChart(labels, smokeValues, verreValues);
  renderHoursDetail(
    dayHours,
    chartDay.toLocaleDateString('fr-FR', {
      weekday: 'long',
      day: 'numeric',
      month: 'long',
    }),
  );
  await renderCalendar();
}

async function renderChart() {
  if (chartRange === 1) {
    await renderHourlyChart();
    return;
  }

  syncDayRangeNav();
  const { start, end } = rangeWindow(chartRange);
  const [smokeCounts, verreCounts, rows] = await Promise.all([
    dailyCounts(start, end, TYPE_CIGARETTE),
    dailyCounts(start, end, TYPE_VERRE),
    getSmokesBetween(start.getTime(), end.getTime() + 1),
  ]);

  /** @type {Map<string, {cigarette: string[], verre: string[]}>} */
  const hoursMap = new Map();
  for (const row of rows) {
    const key = dayKey(new Date(row.ts));
    const bucket = hoursMap.get(key) || { cigarette: [], verre: [] };
    if (row.type === TYPE_VERRE) bucket.verre.push(formatHour(row.ts));
    else bucket.cigarette.push(formatHour(row.ts));
    hoursMap.set(key, bucket);
  }

  const labels = [];
  const smokeValues = [];
  const verreValues = [];
  const dates = [];
  /** @type {{cigarette: string[], verre: string[]}[]} */
  const hoursByDay = [];
  const cursor = new Date(start);
  while (cursor <= end) {
    const key = dayKey(cursor);
    labels.push(
      cursor.toLocaleDateString('fr-FR', { day: '2-digit', month: '2-digit' }),
    );
    smokeValues.push(smokeCounts.get(key) || 0);
    verreValues.push(verreCounts.get(key) || 0);
    dates.push(new Date(cursor));
    hoursByDay.push(hoursMap.get(key) || { cigarette: [], verre: [] });
    cursor.setDate(cursor.getDate() + 1);
  }
  chartMeta = { mode: 'day', dates, hoursByDay, hoursByHour: [] };

  const smokeStats = analyzePeriod(smokeValues);
  const verreStats = analyzePeriod(verreValues);
  periodAverage = smokeStats.average;
  renderAnalysis(smokeStats, verreStats, chartRange);
  drawChart(labels, smokeValues, verreValues);
  if (detailTimeline) {
    detailTimeline.destroy();
    detailTimeline = null;
  }
  chartDetailEl.innerHTML =
    '<p class="muted">Touche un point de la courbe pour voir les heures.</p>';
  await renderCalendar();
}

function cssVar(name, fallback) {
  const value = getComputedStyle(document.documentElement)
    .getPropertyValue(name)
    .trim();
  return value || fallback;
}

function chartTheme() {
  return {
    ink: cssVar('--chart-ink', 'rgba(26, 58, 50, 0.5)'),
    grid: cssVar('--chart-grid', 'rgba(26, 58, 50, 0.12)'),
    legend: cssVar('--chart-legend', '#1a3a32'),
    tooltip: cssVar('--chart-tooltip', '#1a3a32'),
    pointBorder: cssVar('--chart-point-border', '#fff8ef'),
  };
}

function applyChartTheme() {
  const t = chartTheme();
  if (chart) {
    chart.options.plugins.legend.labels.color = t.legend;
    chart.options.plugins.tooltip.backgroundColor = t.tooltip;
    chart.options.scales.x.ticks.color = t.ink;
    chart.options.scales.y.ticks.color = t.ink;
    chart.options.scales.y.grid.color = t.grid;
    for (const ds of chart.data.datasets) {
      ds.pointBorderColor = t.pointBorder;
    }
    chart.update('none');
  }
  paintDayTimeline(dayTimeline);
  paintDayTimeline(detailTimeline);
}

/**
 * @param {string[]} labels
 * @param {number[]} smokeValues
 * @param {number[]} verreValues
 */
function drawChart(labels, smokeValues, verreValues) {
  const t = chartTheme();

  if (chart) {
    chart.data.labels = labels;
    chart.data.datasets[0].data = smokeValues;
    if (chart.data.datasets[1]) {
      chart.data.datasets[1].data = verreValues;
    } else {
      chart.data.datasets.push(verreDataset(verreValues));
    }
    chart.options.plugins.legend.display = true;
    applyChartTheme();
    return;
  }

  chart = new Chart(chartCanvas, {
    type: 'line',
    data: {
      labels,
      datasets: [smokeDataset(smokeValues), verreDataset(verreValues)],
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      interaction: {
        mode: 'index',
        intersect: false,
      },
      onClick(_event, elements) {
        if (!elements.length) return;
        showChartDay(elements[0].index);
      },
      plugins: {
        legend: {
          display: true,
          labels: {
            color: t.legend,
            font: { family: '"Atkinson Hyperlegible", system-ui, sans-serif', size: 12 },
            boxWidth: 12,
            usePointStyle: true,
          },
        },
        tooltip: {
          backgroundColor: t.tooltip,
          titleFont: { family: '"Atkinson Hyperlegible", system-ui, sans-serif' },
          bodyFont: { family: '"Atkinson Hyperlegible", system-ui, sans-serif' },
          footerFont: { family: '"Atkinson Hyperlegible", system-ui, sans-serif' },
          padding: 10,
          callbacks: {
            label(ctx) {
              const n = ctx.parsed.y ?? 0;
              const isVerre = ctx.datasetIndex === 1;
              return isVerre
                ? `${n} verre${n > 1 ? 's' : ''}`
                : `${n} cigarette${n > 1 ? 's' : ''}`;
            },
            afterBody(items) {
              const index = items[0]?.dataIndex;
              if (index == null) return [];
              const hours =
                chartMeta.mode === 'hour'
                  ? chartMeta.hoursByHour[index] || { cigarette: [], verre: [] }
                  : chartMeta.hoursByDay[index] || { cigarette: [], verre: [] };
              const lines = [];
              if (hours.cigarette.length) {
                lines.push('Clopes :', ...hours.cigarette.slice(0, 6));
                if (hours.cigarette.length > 6) {
                  lines.push(`… +${hours.cigarette.length - 6}`);
                }
              }
              if (hours.verre.length) {
                lines.push('Verres :', ...hours.verre.slice(0, 6));
                if (hours.verre.length > 6) {
                  lines.push(`… +${hours.verre.length - 6}`);
                }
              }
              if (!lines.length) return ['Aucune heure'];
              return lines;
            },
          },
        },
      },
      scales: {
        x: {
          ticks: {
            color: t.ink,
            maxRotation: 0,
            autoSkip: true,
            maxTicksLimit: 6,
            font: { family: '"Atkinson Hyperlegible", system-ui, sans-serif', size: 11 },
          },
          grid: { display: false },
          border: { display: false },
        },
        y: {
          beginAtZero: true,
          ticks: {
            color: t.ink,
            precision: 0,
            font: { family: '"Atkinson Hyperlegible", system-ui, sans-serif', size: 12 },
          },
          grid: { color: t.grid },
          border: { display: false },
        },
      },
    },
  });
}

/** @param {number[]} data */
function smokeDataset(data) {
  return {
    label: 'Cigarettes',
    data,
    borderColor: ACCENT_SMOKE,
    backgroundColor: 'rgba(196, 92, 38, 0.14)',
    borderWidth: 2.5,
    tension: 0.3,
    fill: false,
    pointRadius: 4,
    pointHoverRadius: 6,
    pointBackgroundColor: ACCENT_SMOKE,
    pointBorderColor: chartTheme().pointBorder,
    pointBorderWidth: 1.5,
  };
}

/** @param {number[]} data */
function verreDataset(data) {
  return {
    label: 'Verres',
    data,
    borderColor: ACCENT_VERRE,
    backgroundColor: 'rgba(61, 107, 138, 0.14)',
    borderWidth: 2.5,
    tension: 0.3,
    fill: false,
    pointRadius: 4,
    pointHoverRadius: 6,
    pointBackgroundColor: ACCENT_VERRE,
    pointBorderColor: chartTheme().pointBorder,
    pointBorderWidth: 1.5,
  };
}

function download(filename, text, type) {
  const blob = new Blob([text], { type });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

async function exportJson() {
  const rows = await getAllSmokes();
  const payload = {
    exportedAt: new Date().toISOString(),
    count: rows.length,
    smokes: rows.map((r) => ({
      id: r.id,
      ts: r.ts,
      type: r.type,
      iso: new Date(r.ts).toISOString(),
    })),
  };
  download(
    `consommation-${dayKey()}.json`,
    JSON.stringify(payload, null, 2),
    'application/json',
  );
  toast('Export JSON prêt');
}

async function exportCsv() {
  const rows = await getAllSmokes();
  const lines = ['id,type,timestamp_iso,timestamp_ms'];
  for (const r of rows) {
    lines.push(`${r.id},${r.type},${new Date(r.ts).toISOString()},${r.ts}`);
  }
  download(`consommation-${dayKey()}.csv`, lines.join('\n'), 'text/csv');
  toast('Export CSV prêt');
}

logSmokeBtn.addEventListener('click', () => logNow(TYPE_CIGARETTE, logSmokeBtn));
logVerreBtn.addEventListener('click', () => logNow(TYPE_VERRE, logVerreBtn));
undoSmokeBtn.addEventListener('click', () => undoLast(TYPE_CIGARETTE));
undoVerreBtn.addEventListener('click', () => undoLast(TYPE_VERRE));
calPrevBtn.addEventListener('click', async () => {
  viewMonth -= 1;
  if (viewMonth < 0) {
    viewMonth = 11;
    viewYear -= 1;
  }
  await renderCalendar();
});
calNextBtn.addEventListener('click', async () => {
  viewMonth += 1;
  if (viewMonth > 11) {
    viewMonth = 0;
    viewYear += 1;
  }
  await renderCalendar();
});
rangeBtns.forEach((btn) => {
  btn.addEventListener('click', async () => {
    rangeBtns.forEach((b) => b.classList.remove('active'));
    btn.classList.add('active');
    chartRange = btn.dataset.range === 'month' ? 'month' : Number(btn.dataset.range);
    if (chartRange === 1) chartDay = startOfLocalDay(new Date());
    await renderChart();
  });
});
chartDayPrevBtn.addEventListener('click', async () => {
  chartDay = addLocalDays(chartDay, -1);
  await renderChart();
});
chartDayNextBtn.addEventListener('click', async () => {
  const today = startOfLocalDay(new Date());
  if (dayKey(chartDay) >= dayKey(today)) return;
  chartDay = addLocalDays(chartDay, 1);
  await renderChart();
});
exportJsonBtn.addEventListener('click', exportJson);
exportCsvBtn.addEventListener('click', exportCsv);

const shareQrEl = document.getElementById('share-qr');
const shareUrlEl = document.getElementById('share-url');
const copyShareUrlBtn = document.getElementById('copy-share-url');
/** @type {InstanceType<typeof window.QRCode>|null} */
let shareQr = null;

/** Lien public Azure (QR / partage) — pas l’URL locale. */
const APP_PUBLIC_URL = 'https://black-sky-09690540f.6.azurestaticapps.net/';

function appShareUrl() {
  return APP_PUBLIC_URL;
}

function renderShareQr() {
  if (!shareQrEl || typeof window.QRCode !== 'function') return;
  const url = appShareUrl();
  if (shareUrlEl) shareUrlEl.textContent = url;
  shareQrEl.replaceChildren();
  shareQr = new window.QRCode(shareQrEl, {
    text: url,
    width: 160,
    height: 160,
    colorDark: '#1a3a32',
    colorLight: '#ffffff',
    correctLevel: window.QRCode.CorrectLevel.M,
  });
}

copyShareUrlBtn?.addEventListener('click', async () => {
  const url = appShareUrl();
  try {
    await navigator.clipboard.writeText(url);
    toast('Lien copié');
  } catch {
    toast(url);
  }
});

window.addEventListener('beforeinstallprompt', (e) => {
  e.preventDefault();
  deferredInstall = e;
  installBtn.hidden = false;
});
installBtn.addEventListener('click', async () => {
  if (!deferredInstall) return;
  deferredInstall.prompt();
  await deferredInstall.userChoice;
  deferredInstall = null;
  installBtn.hidden = true;
});

if ('serviceWorker' in navigator) {
  navigator.serviceWorker.register('./sw.js').catch(() => {});
}

bindThemeToggle(/** @type {HTMLButtonElement | null} */ (document.getElementById('theme-toggle')));
document.addEventListener('conso:theme', () => applyChartTheme());
document.addEventListener('conso:synced', () => {
  refreshViews().catch(() => {});
});
bindAuthUi({ toast });

const appVersionEl = document.getElementById('app-version');
if (appVersionEl) {
  const release = new Date(`${APP_RELEASE_DATE}T12:00:00`);
  const dateLabel = Number.isNaN(release.getTime())
    ? APP_RELEASE_DATE
    : release.toLocaleDateString('fr-FR', {
        day: 'numeric',
        month: 'short',
        year: 'numeric',
      });
  appVersionEl.textContent = `Version ${APP_VERSION} · ${dateLabel}`;
}

initMonth();
document.querySelector('[data-range="30"]').classList.add('active');
renderShareQr();
(async () => {
  await refreshToday();
  await renderChart();
  await showDay(new Date());
})();
