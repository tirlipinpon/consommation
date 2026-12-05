/**
 * Day timeline: two horizontal lanes (cigarette, verre) placed at the real minute,
 * on an axis that starts and ends at the hours which actually occur.
 *
 * Callers pass events and, when a prise can be removed, one callback.
 * Chart scales, lane alignment, and the compact chip row stay inside.
 */

const LANE_SMOKE = 1;
const LANE_VERRE = 0;
const FONT = '"Atkinson Hyperlegible", system-ui, sans-serif';
/** Room a short label needs so neighbouring ticks do not collide. */
const AXIS_LABEL_PX = 32;

/**
 * @typedef {{
 *   at: number | string,
 *   type: string,
 *   label: string,
 *   id?: number,
 * }} TimelineEvent
 */

/**
 * @typedef {{ x: number, y: number, label: string }} TimelinePoint
 */

/**
 * @param {TimelineEvent} event
 */
function minuteOf(event) {
  const at = event.at;
  if (typeof at === 'number' && at > 24 * 60) {
    const date = new Date(at);
    return date.getHours() * 60 + date.getMinutes();
  }
  if (typeof at === 'number') return at;
  const match = /(\d{1,2})\D+(\d{2})/.exec(String(at));
  if (!match) return 0;
  return Number(match[1]) * 60 + Number(match[2]);
}

/**
 * @param {number[]} minutes
 */
function hourSpan(minutes) {
  if (!minutes.length) return { min: 0, max: 24 * 60 };
  const first = Math.min(...minutes);
  const last = Math.max(...minutes);
  const min = Math.floor(first / 60) * 60;
  let max = Math.ceil(last / 60) * 60;
  if (max <= min) max = Math.min(24 * 60, min + 60);
  if (last % 60 === 0) max = Math.min(24 * 60, last + 60);
  return { min, max };
}

/**
 * Place each event on its lane at its real minute.
 * A cigarette and a drink at the same minute share x, so the two tracks line up.
 * @param {TimelineEvent[]} events
 * @returns {{ smoke: TimelinePoint[], verre: TimelinePoint[], min: number, max: number }}
 */
/**
 * Quarter hours when each 15 minutes has room, otherwise half hours, otherwise hours.
 * @param {number} widthPx
 * @param {number} spanMinutes
 * @returns {15 | 30 | 60}
 */
export function minuteStepForWidth(widthPx, spanMinutes) {
  const span = Math.max(1, Number(spanMinutes) || 1);
  const width = Math.max(0, Number(widthPx) || 0);
  const pxPerMinute = width / span;
  if (pxPerMinute * 15 >= AXIS_LABEL_PX) return 15;
  if (pxPerMinute * 30 >= AXIS_LABEL_PX) return 30;
  return 60;
}

/**
 * Hours stay "6h". Marks between them are only the minute, so the axis stays light.
 * @param {number} minute
 */
export function formatAxisMinute(minute) {
  const n = Number(minute);
  if (!Number.isFinite(n)) return '';
  if (n % 60 === 0) return `${n / 60}h`;
  return String(n % 60);
}

export function layoutDayTimeline(events) {
  /** @type {TimelinePoint[]} */
  const smoke = [];
  /** @type {TimelinePoint[]} */
  const verre = [];
  const ordered = events.slice().sort((a, b) => minuteOf(a) - minuteOf(b));
  for (const event of ordered) {
    const x = minuteOf(event);
    const point = { x, y: event.type === 'verre' ? LANE_VERRE : LANE_SMOKE, label: event.label };
    if (event.type === 'verre') verre.push(point);
    else smoke.push(point);
  }
  const span = hourSpan(ordered.map(minuteOf));
  return { smoke, verre, min: span.min, max: span.max };
}

/**
 * @param {TimelineEvent[]} events
 * @param {(type: string) => string} mark
 */
function chipRow(events, mark) {
  let smokeIndex = 0;
  let verreIndex = 0;
  const items = events
    .slice()
    .sort((a, b) => minuteOf(a) - minuteOf(b))
    .map((event) => {
      const word = event.type === 'verre' ? 'verre' : 'cigarette';
      const pill = event.type === 'verre' ? 'time-pill-verre' : 'time-pill-smoke';
      const icon = mark ? mark(event.type) : '';
      const id = event.id == null ? '' : String(event.id);
      const datasetIndex = event.type === 'verre' ? 1 : 0;
      const index = event.type === 'verre' ? verreIndex++ : smokeIndex++;
      const kind = event.type === 'verre' ? 'verre' : 'cigarette';
      return `<li class="${pill}"><button class="time-focus" type="button" data-set="${datasetIndex}" data-index="${index}" aria-pressed="false" aria-label="Montrer ${event.label} ${word} sur la ligne du temps"><time class="time-stamp" datetime="${event.label}">${event.label}</time><span class="time-kind">${icon}<span class="visually-hidden">${word}</span></span></button><button class="time-remove" type="button" data-id="${id}" data-kind="${kind}" data-label="${event.label}" aria-label="Retirer ${word} ${event.label}">×</button></li>`;
    })
    .join('');
  return `<ul class="time-list" aria-label="Prises de la journée">${items}</ul>`;
}

/**
 * Highlight one prise on the chart and open its tooltip.
 * @param {import('chart.js').Chart} chart
 * @param {number} datasetIndex
 * @param {number} index
 */
function revealPoint(chart, datasetIndex, index) {
  const element = chart.getDatasetMeta(datasetIndex).data[index];
  if (!element) return;
  const active = [{ datasetIndex, index }];
  chart.setActiveElements(active);
  const pos = typeof element.getCenterPoint === 'function'
    ? element.getCenterPoint()
    : { x: element.x, y: element.y };
  chart.tooltip?.setActiveElements(active, pos);
  chart.update();
}

/**
 * Ask before a prise is deleted. Resolves true only when the user confirms.
 * @param {'verre' | 'cigarette'} kind
 * @param {string} label
 */
function confirmRemove(kind, label) {
  return new Promise((resolve) => {
    const dialog = document.createElement('dialog');
    dialog.className = 'confirm-dialog';
    const text = document.createElement('p');
    text.className = 'confirm-text';
    text.id = 'confirm-remove-text';
    text.textContent = kind === 'verre'
      ? `Retirer le verre de ${label} ?`
      : `Retirer la cigarette de ${label} ?`;
    const actions = document.createElement('div');
    actions.className = 'confirm-actions';
    const cancel = document.createElement('button');
    cancel.className = 'btn';
    cancel.type = 'button';
    cancel.textContent = 'Annuler';
    const ok = document.createElement('button');
    ok.className = 'btn btn-accent';
    ok.type = 'button';
    ok.textContent = 'Retirer';
    actions.append(cancel, ok);
    dialog.append(text, actions);
    dialog.setAttribute('aria-labelledby', 'confirm-remove-text');
    let settled = false;
    const finish = (accepted) => {
      if (settled) return;
      settled = true;
      if (dialog.open) dialog.close();
      dialog.remove();
      resolve(accepted);
    };
    cancel.addEventListener('click', () => finish(false));
    ok.addEventListener('click', () => finish(true));
    dialog.addEventListener('cancel', (event) => {
      event.preventDefault();
      finish(false);
    });
    dialog.addEventListener('click', (event) => {
      if (event.target === dialog) finish(false);
    });
    document.body.appendChild(dialog);
    dialog.showModal();
    cancel.focus();
  });
}

function timelineColors() {
  const style = getComputedStyle(document.documentElement);
  const read = (name, fallback) => style.getPropertyValue(name).trim() || fallback;
  return {
    ink: read('--chart-ink', 'rgba(26, 58, 50, 0.5)'),
    grid: read('--chart-grid', 'rgba(26, 58, 50, 0.12)'),
    tooltip: read('--chart-tooltip', '#1a3a32'),
    pointBorder: read('--chart-point-border', '#fff8ef'),
  };
}

/**
 * @param {HTMLCanvasElement} canvas
 * @param {ReturnType<typeof layoutDayTimeline>} laid
 * @param {ReturnType<typeof timelineColors>} colors
 */
function mountChart(canvas, laid, colors) {
  const Chart = window.Chart;
  const dataset = (label, data, color) => ({
    label,
    data,
    showLine: true,
    tension: 0,
    borderColor: color,
    backgroundColor: color,
    pointBackgroundColor: color,
    pointBorderColor: colors.pointBorder,
    pointRadius: data.length ? 4 : 0,
    pointHoverRadius: 8,
    pointHitRadius: 12,
    pointBorderWidth: 1.5,
    pointHoverBorderWidth: 3,
    borderWidth: 2,
  });
  return new Chart(canvas, {
    type: 'scatter',
    data: {
      datasets: [
        dataset('Cigarettes', laid.smoke, '#c45c26'),
        dataset('Verres', laid.verre, '#3d6b8a'),
      ],
    },
    plugins: [
      {
        id: 'axisDensity',
        afterLayout(chart) {
          const x = chart.options.scales?.x;
          const scale = chart.scales?.x;
          if (!x?.ticks || !scale) return;
          const width = chart.chartArea.right - chart.chartArea.left;
          const step = minuteStepForWidth(width, scale.max - scale.min);
          if (x.ticks.stepSize === step) return;
          x.ticks.stepSize = step;
          chart.update('none');
        },
      },
      {
        id: 'priseFocus',
        afterDatasetsDraw(chart) {
          const active = chart.getActiveElements();
          if (!active.length || !active[0].element) return;
          const { x } = active[0].element.getCenterPoint();
          const { top, bottom } = chart.chartArea;
          const color = chart.data.datasets[active[0].datasetIndex]?.borderColor || colors.ink;
          const ctx = chart.ctx;
          ctx.save();
          ctx.beginPath();
          ctx.setLineDash([3, 4]);
          ctx.strokeStyle = String(color);
          ctx.lineWidth = 1.5;
          ctx.moveTo(x, top);
          ctx.lineTo(x, bottom);
          ctx.stroke();
          ctx.restore();
        },
      },
    ],
    options: {
      responsive: true,
      maintainAspectRatio: false,
      events: ['mousemove', 'click', 'touchstart', 'touchmove'],
      interaction: { mode: 'nearest', intersect: true },
      plugins: {
        legend: { display: false },
        tooltip: {
          backgroundColor: colors.tooltip,
          titleFont: { family: FONT },
          bodyFont: { family: FONT },
          padding: 8,
          callbacks: {
            title(items) {
              const raw = items[0]?.raw;
              if (raw && typeof raw === 'object' && 'label' in raw) return String(raw.label);
              return '';
            },
            label(ctx) {
              return ctx.datasetIndex === 1 ? 'Verre' : 'Cigarette';
            },
          },
        },
      },
      scales: {
        x: {
          type: 'linear',
          min: laid.min,
          max: laid.max,
          ticks: {
            stepSize: 60,
            autoSkip: false,
            maxTicksLimit: 120,
            maxRotation: 0,
            color: colors.ink,
            font: { family: FONT, size: 11 },
            callback(value) {
              return formatAxisMinute(Number(value));
            },
          },
          grid: {
            color(ctx) {
              const minute = Number(ctx.tick && ctx.tick.value);
              return minute % 60 === 0 ? colors.grid : 'transparent';
            },
          },
          border: { display: false },
        },
        y: {
          min: -0.55,
          max: 1.55,
          ticks: {
            stepSize: 1,
            autoSkip: false,
            color: colors.ink,
            font: { family: FONT, size: 11 },
            callback(value) {
              if (value === LANE_SMOKE) return 'Clope';
              if (value === LANE_VERRE) return 'Verre';
              return '';
            },
          },
          grid: {
            color(ctx) {
              const value = ctx.tick && ctx.tick.value;
              return value === LANE_SMOKE || value === LANE_VERRE ? colors.grid : 'transparent';
            },
          },
          border: { display: false },
        },
      },
    },
  });
}

/**
 * Fill host with the horizontal timeline. When onRemove is set, the prises wrap
 * onto extra lines so each one can be deleted without a scrollbar.
 * @param {HTMLElement} host
 * @param {TimelineEvent[]} events
 * @param {{ onRemove?: (id: number) => Promise<void> | void, mark?: (type: string) => string, previous?: import('chart.js').Chart | null }} [opts]
 */
export function renderDayTimeline(host, events, opts = {}) {
  if (opts.previous) opts.previous.destroy();
  const laid = layoutDayTimeline(events);
  const chips = opts.onRemove ? chipRow(events, opts.mark) : '';
  host.innerHTML = `<div class="day-timeline"><canvas aria-label="Ligne du temps"></canvas></div>${chips}`;
  const canvas = host.querySelector('canvas');
  if (!(canvas instanceof HTMLCanvasElement)) return null;
  const chart = mountChart(canvas, laid, timelineColors());
  if (opts.onRemove && chart) {
    host.querySelectorAll('.time-remove').forEach((button) => {
      button.addEventListener('click', async () => {
        const kind = button.dataset.kind === 'verre' ? 'verre' : 'cigarette';
        const accepted = await confirmRemove(kind, button.dataset.label || '');
        if (!accepted) return;
        button.disabled = true;
        try {
          await opts.onRemove(Number(button.dataset.id));
        } catch (err) {
          button.disabled = false;
          throw err;
        }
      });
    });
    host.querySelectorAll('.time-focus').forEach((button) => {
      button.addEventListener('click', () => {
        const datasetIndex = Number(button.dataset.set);
        const index = Number(button.dataset.index);
        host.querySelectorAll('.time-list li').forEach((item) => {
          item.classList.remove('is-on-timeline');
          const focus = item.querySelector('.time-focus');
          if (focus instanceof HTMLButtonElement) focus.setAttribute('aria-pressed', 'false');
        });
        button.setAttribute('aria-pressed', 'true');
        button.closest('li')?.classList.add('is-on-timeline');
        chart.$pinned = { datasetIndex, index };
        revealPoint(chart, datasetIndex, index);
      });
    });
    canvas.addEventListener('mouseleave', () => {
      const pin = chart.$pinned;
      if (!pin) return;
      revealPoint(chart, pin.datasetIndex, pin.index);
    });
  }
  return chart;
}

/**
 * @param {import('chart.js').Chart | null} chart
 */
export function paintDayTimeline(chart) {
  if (!chart) return;
  const colors = timelineColors();
  const tooltip = chart.options.plugins?.tooltip;
  if (tooltip) tooltip.backgroundColor = colors.tooltip;
  const x = chart.options.scales?.x;
  const y = chart.options.scales?.y;
  if (x?.ticks) x.ticks.color = colors.ink;
  if (x?.grid) {
    x.grid.color = (ctx) => {
      const minute = Number(ctx.tick && ctx.tick.value);
      return minute % 60 === 0 ? colors.grid : 'transparent';
    };
  }
  if (y?.ticks) y.ticks.color = colors.ink;
  if (y?.grid) {
    y.grid.color = (ctx) => {
      const value = ctx.tick && ctx.tick.value;
      return value === LANE_SMOKE || value === LANE_VERRE ? colors.grid : 'transparent';
    };
  }
  for (const dataset of chart.data.datasets) {
    dataset.pointBorderColor = colors.pointBorder;
  }
  chart.update('none');
}
