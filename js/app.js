import {
  addSmoke,
  countForDay,
  dailyCounts,
  dayBounds,
  dayKey,
  deleteSmoke,
  getAllSmokes,
  getLastSmoke,
  getSmokesBetween,
} from './db.js';

const Chart = window.Chart;

const todayCountEl = document.getElementById('today-count');
const logNowBtn = document.getElementById('log-now');
const undoLastBtn = document.getElementById('undo-last');
const calTitleEl = document.getElementById('cal-title');
const calGridEl = document.getElementById('cal-grid');
const calPrevBtn = document.getElementById('cal-prev');
const calNextBtn = document.getElementById('cal-next');
const dayDetailEl = document.getElementById('day-detail');
const chartCanvas = document.getElementById('chart');
const chartDetailEl = document.getElementById('chart-detail');
const analysisEl = document.getElementById('analysis');
const rangeBtns = document.querySelectorAll('[data-range]');
const exportJsonBtn = document.getElementById('export-json');
const exportCsvBtn = document.getElementById('export-csv');
const installBtn = document.getElementById('install-btn');
const toastEl = document.getElementById('toast');

let viewYear;
let viewMonth;
let chartRange = 30;
/** @type {string|null} YYYY-MM-DD of the day selected in the calendar */
let selectedDayKey = null;
/** Average cigarettes/day for the selected analysis period */
let periodAverage = null;
/** @type {Chart|null} */
let chart = null;
/** @type {{ dates: Date[], hoursByDay: string[][] }} */
let chartMeta = { dates: [], hoursByDay: [] };
/** @type {BeforeInstallPromptEvent|null} */
let deferredInstall = null;
/** @type {ReturnType<typeof setTimeout>|null} */
let dayAddTimer = null;
let dayAddGeneration = 0;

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

function toast(msg) {
  toastEl.textContent = msg;
  toastEl.hidden = false;
  clearTimeout(toast._t);
  toast._t = setTimeout(() => {
    toastEl.hidden = true;
  }, 2200);
}

async function refreshToday() {
  const n = await countForDay(new Date());
  todayCountEl.textContent = String(n);
  const last = await getLastSmoke();
  undoLastBtn.disabled = !last;
}

async function refreshViews() {
  await refreshToday();
  await renderCalendar();
  await renderChart();
  if (dayDetailEl.dataset.day) {
    await showDay(new Date(dayDetailEl.dataset.day));
  }
}

async function logNow() {
  logNowBtn.disabled = true;
  try {
    await addSmoke();
    toast('Enregistré');
    await refreshViews();
  } catch (err) {
    console.error(err);
    toast('Erreur d’enregistrement');
  } finally {
    logNowBtn.disabled = false;
  }
}

async function undoLast() {
  const last = await getLastSmoke();
  if (!last) return;
  await deleteSmoke(last.id);
  toast('Dernière cigarette annulée');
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
  const counts = await dailyCounts(from, to);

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
    const n = counts.get(key) || 0;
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

    if (!isFuture && n > 0) {
      const bucket = vsAverage(n, periodAverage);
      if (bucket) btn.classList.add('has-data', `vs-${bucket}`);
    }

    btn.innerHTML = `<span class="cal-num">${d}</span><span class="cal-count">${n || '·'}</span>`;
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

async function showDay(date) {
  dayAddGeneration += 1;
  clearTimeout(dayAddTimer);
  markSelectedDay(dayKey(date));
  const { start, end } = dayBounds(date);
  const rows = (await getSmokesBetween(start, end)).slice().sort((a, b) => a.ts - b.ts || a.id - b.id);
  dayDetailEl.dataset.day = date.toISOString();
  const label = date.toLocaleDateString('fr-FR', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
  });
  const countLine = rows.length
    ? `<p><strong>${rows.length}</strong> cigarette${rows.length > 1 ? 's' : ''}</p>`
    : `<p class="muted">Aucune cigarette ce jour-là.</p>`;
  const times = rows
    .map((r) => {
      const t = new Date(r.ts).toLocaleTimeString('fr-FR', {
        hour: '2-digit',
        minute: '2-digit',
      });
      return `<li><span>${t}</span><button class="time-remove" type="button" data-id="${r.id}">Retirer</button></li>`;
    })
    .join('');
  const list = rows.length ? `<ul class="time-list">${times}</ul>` : '';
  const form = isFutureDay(date)
    ? ''
    : `<form class="day-add" id="day-add">
        <label for="day-time">Heure</label>
        <input id="day-time" type="time" step="60" />
        <button class="btn" id="day-add-btn" type="submit" disabled>Ajouter</button>
        <p class="day-add-hint" id="day-add-hint" hidden>Cette heure n’est pas encore passée.</p>
      </form>`;
  dayDetailEl.innerHTML = `<h3>${label}</h3>${countLine}${list}${form}`;

  dayDetailEl.querySelectorAll('.time-remove').forEach((btn) => {
    btn.addEventListener('click', async () => {
      btn.disabled = true;
      try {
        await deleteSmoke(Number(btn.dataset.id));
        toast('Cigarette retirée');
        await refreshViews();
      } catch (err) {
        console.error(err);
        toast('Impossible de retirer');
        btn.disabled = false;
      }
    });
  });

  const addForm = dayDetailEl.querySelector('#day-add');
  if (!addForm) return;
  const timeInput = dayDetailEl.querySelector('#day-time');
  const addBtn = dayDetailEl.querySelector('#day-add-btn');
  const hintEl = dayDetailEl.querySelector('#day-add-hint');

  function syncAddControl() {
    const value = timeInput.value;
    const future = Boolean(value) && isFutureMinute(date, value);
    hintEl.hidden = !future;
    addBtn.disabled = !value || future;
  }

  timeInput.addEventListener('input', syncAddControl);
  timeInput.addEventListener('change', syncAddControl);
  armDayAddClock(date, syncAddControl);

  addForm.addEventListener('submit', async (event) => {
    event.preventDefault();
    const stamp = timeOnDay(date, timeInput.value);
    if (!stamp || isFutureMinute(date, timeInput.value)) return;
    addBtn.disabled = true;
    try {
      await addSmoke(stamp.getTime());
      toast('Enregistré');
      await refreshViews();
    } catch (err) {
      console.error(err);
      toast('Erreur d’enregistrement');
      syncAddControl();
    }
  });
}

function rangeWindow(days) {
  const end = new Date();
  const start = new Date();
  if (days === 'month') {
    start.setDate(1);
  } else {
    start.setDate(start.getDate() - (Number(days) - 1));
  }
  start.setHours(0, 0, 0, 0);
  end.setHours(23, 59, 59, 999);
  return { start, end };
}

function rangeLabel(days) {
  if (days === 'month') return 'ce mois';
  return `${days} derniers jours`;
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
 * @param {string|number} range
 */
function renderAnalysis(stats, range) {
  const avgTxt = stats.average.toLocaleString('fr-FR', {
    minimumFractionDigits: 0,
    maximumFractionDigits: 1,
  });
  const trendMap = {
    up: { label: 'En hausse', note: 'La 2ᵉ moitié de la période est plus élevée que la 1ʳᵉ.' },
    down: { label: 'En baisse', note: 'La 2ᵉ moitié de la période est plus basse que la 1ʳᵉ.' },
    stable: { label: 'Stable', note: 'Peu d’écart entre le début et la fin de la période.' },
  };
  const t = trendMap[stats.trend];
  const deltaAbs = Math.abs(stats.delta).toLocaleString('fr-FR', {
    maximumFractionDigits: 1,
  });
  const deltaSign =
    stats.delta > 0 ? '+' : stats.delta < 0 ? '−' : '';

  analysisEl.innerHTML = `
    <div class="analysis-grid">
      <div>
        <p class="analysis-label">Moyenne · ${rangeLabel(range)}</p>
        <p class="analysis-value">${avgTxt} / jour</p>
      </div>
      <div>
        <p class="analysis-label">Tendance</p>
        <p class="analysis-value" data-trend="${stats.trend}">${t.label}</p>
      </div>
      <div>
        <p class="analysis-label">Total période</p>
        <p class="analysis-value">${stats.total}</p>
      </div>
      <div>
        <p class="analysis-label">Écart 1ʳᵉ → 2ᵉ moitié</p>
        <p class="analysis-value" data-trend="${stats.trend}">${deltaSign}${deltaAbs}</p>
      </div>
    </div>
    <p class="analysis-note">${t.note}</p>
  `;
}

function formatHour(ts) {
  return new Date(ts).toLocaleTimeString('fr-FR', {
    hour: '2-digit',
    minute: '2-digit',
  });
}

/**
 * @param {number} index
 */
function showChartDay(index) {
  const date = chartMeta.dates[index];
  const hours = chartMeta.hoursByDay[index] || [];
  if (!date) return;

  const label = date.toLocaleDateString('fr-FR', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
  });

  if (!hours.length) {
    chartDetailEl.innerHTML = `<h3>${label}</h3><p class="muted">Aucune cigarette ce jour-là.</p>`;
    return;
  }

  const times = hours.map((t) => `<li>${t}</li>`).join('');
  chartDetailEl.innerHTML = `<h3>${label}</h3><p><strong>${hours.length}</strong> cigarette${hours.length > 1 ? 's' : ''}</p><ul class="time-list">${times}</ul>`;
}

async function renderChart() {
  const { start, end } = rangeWindow(chartRange);
  const counts = await dailyCounts(start, end);
  const rows = await getSmokesBetween(start.getTime(), end.getTime() + 1);
  /** @type {Map<string, string[]>} */
  const hoursMap = new Map();
  for (const row of rows) {
    const key = dayKey(new Date(row.ts));
    const list = hoursMap.get(key) || [];
    list.push(formatHour(row.ts));
    hoursMap.set(key, list);
  }

  const labels = [];
  const values = [];
  const dates = [];
  const hoursByDay = [];
  const cursor = new Date(start);
  while (cursor <= end) {
    const key = dayKey(cursor);
    labels.push(
      cursor.toLocaleDateString('fr-FR', { day: '2-digit', month: '2-digit' }),
    );
    values.push(counts.get(key) || 0);
    dates.push(new Date(cursor));
    hoursByDay.push(hoursMap.get(key) || []);
    cursor.setDate(cursor.getDate() + 1);
  }
  chartMeta = { dates, hoursByDay };

  const stats = analyzePeriod(values);
  periodAverage = stats.average;
  renderAnalysis(stats, chartRange);
  drawChart(labels, values);
  await renderCalendar();
}

/**
 * @param {string[]} labels
 * @param {number[]} values
 */
function drawChart(labels, values) {
  const ink = 'rgba(26, 58, 50, 0.5)';
  const grid = 'rgba(26, 58, 50, 0.12)';
  const accent = '#c45c26';

  if (chart) {
    chart.data.labels = labels;
    chart.data.datasets[0].data = values;
    chart.update();
    return;
  }

  chart = new Chart(chartCanvas, {
    type: 'line',
    data: {
      labels,
      datasets: [
        {
          label: 'Cigarettes',
          data: values,
          borderColor: accent,
          backgroundColor: 'rgba(196, 92, 38, 0.22)',
          borderWidth: 2.5,
          tension: 0.3,
          fill: true,
          pointRadius: 4,
          pointHoverRadius: 6,
          pointBackgroundColor: accent,
          pointBorderColor: '#fff8ef',
          pointBorderWidth: 1.5,
        },
      ],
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
        legend: { display: false },
        tooltip: {
          backgroundColor: '#1a3a32',
          titleFont: { family: '"Atkinson Hyperlegible", system-ui, sans-serif' },
          bodyFont: { family: '"Atkinson Hyperlegible", system-ui, sans-serif' },
          footerFont: { family: '"Atkinson Hyperlegible", system-ui, sans-serif' },
          padding: 10,
          callbacks: {
            label(ctx) {
              const n = ctx.parsed.y ?? 0;
              return `${n} cigarette${n > 1 ? 's' : ''}`;
            },
            afterBody(items) {
              const index = items[0]?.dataIndex;
              if (index == null) return [];
              const hours = chartMeta.hoursByDay[index] || [];
              if (!hours.length) return ['Aucune heure'];
              const shown = hours.slice(0, 8);
              const extra = hours.length > 8 ? [`… +${hours.length - 8}`] : [];
              return ['Heures :', ...shown, ...extra];
            },
          },
        },
      },
      scales: {
        x: {
          ticks: {
            color: ink,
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
            color: ink,
            precision: 0,
            font: { family: '"Atkinson Hyperlegible", system-ui, sans-serif', size: 12 },
          },
          grid: { color: grid },
          border: { display: false },
        },
      },
    },
  });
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
  const lines = ['id,timestamp_iso,timestamp_ms'];
  for (const r of rows) {
    lines.push(`${r.id},${new Date(r.ts).toISOString()},${r.ts}`);
  }
  download(`consommation-${dayKey()}.csv`, lines.join('\n'), 'text/csv');
  toast('Export CSV prêt');
}

logNowBtn.addEventListener('click', logNow);
undoLastBtn.addEventListener('click', undoLast);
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
    await renderChart();
  });
});
exportJsonBtn.addEventListener('click', exportJson);
exportCsvBtn.addEventListener('click', exportCsv);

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

initMonth();
document.querySelector('[data-range="30"]').classList.add('active');
refreshToday();
renderChart();
