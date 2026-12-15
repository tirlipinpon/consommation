/**
 * Re-vérifie dans Brave que tous les parcours sont listés, chargeables,
 * et que l’accueil montre bien l’état attendu pour l’utilisateur.
 */
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';

function getJson(url) {
  return new Promise((resolve, reject) => {
    http
      .get(url, (res) => {
        let d = '';
        res.on('data', (c) => (d += c));
        res.on('end', () => resolve(JSON.parse(d)));
      })
      .on('error', reject);
  });
}

async function connect(urlHint = 'localhost:3000') {
  const pages = await getJson('http://127.0.0.1:9222/json/list');
  const page =
    pages.find((p) => p.type === 'page' && p.url.includes(urlHint)) ||
    pages.find((p) => p.type === 'page');
  if (!page) throw new Error('aucune page Brave');
  const ws = new WebSocket(page.webSocketDebuggerUrl);
  let id = 0;
  const pending = new Map();
  function send(method, params = {}) {
    const msgId = ++id;
    return new Promise((resolve, reject) => {
      pending.set(msgId, { resolve, reject });
      ws.send(JSON.stringify({ id: msgId, method, params }));
    });
  }
  ws.addEventListener('message', (ev) => {
    const msg = JSON.parse(String(ev.data));
    if (msg.id && pending.has(msg.id)) {
      const { resolve, reject } = pending.get(msg.id);
      pending.delete(msg.id);
      if (msg.error) reject(new Error(JSON.stringify(msg.error)));
      else resolve(msg.result);
    }
  });
  await new Promise((r, j) => {
    ws.addEventListener('open', r, { once: true });
    ws.addEventListener('error', j, { once: true });
  });
  await send('Runtime.enable');
  await send('Network.setCacheDisabled', { cacheDisabled: true });
  return { ws, send };
}

async function evalAsync(send, expression) {
  const result = await send('Runtime.evaluate', {
    expression,
    awaitPromise: true,
    returnByValue: true,
  });
  if (result.exceptionDetails) {
    throw new Error(JSON.stringify(result.exceptionDetails));
  }
  return result.result?.value;
}

const root = process.cwd();
const catalogue = JSON.parse(
  fs.readFileSync(path.join(root, 'data/parcours/catalogue.json'), 'utf8'),
);

const fileCheck = catalogue.parcours.map((p) => {
  const filePath = path.join(root, 'data/parcours', p.file);
  const exists = fs.existsSync(filePath);
  let keys = null;
  if (exists) {
    const data = JSON.parse(fs.readFileSync(filePath, 'utf8'));
    keys = Object.keys(data);
  }
  return { id: p.id, file: p.file, exists, keys, verified: p.verified };
});

const { ws, send } = await connect();

await send('Page.navigate', { url: 'http://localhost:3000/admin.html' });
await new Promise((r) => setTimeout(r, 2200));

const admin = await evalAsync(
  send,
  `(() => (async () => {
  const tab = document.querySelector('[data-admin-tab="parcours"]');
  if (!tab) return { ok: false, reason: 'tab manquant' };
  tab.click();
  await new Promise((r) => setTimeout(r, 900));
  const cards = [...document.querySelectorAll('.admin-parcours-card')].map((c) => ({
    id: c.dataset.parcoursId,
    title: c.querySelector('h3')?.textContent?.trim(),
    meta: c.querySelector('.admin-parcours-meta')?.textContent?.trim(),
    steps: [...c.querySelectorAll('ol li')].map((li) => li.textContent.trim()),
    button: c.querySelector('button')?.textContent?.trim() || null,
  }));
  return {
    ok: true,
    hubHidden: document.getElementById('admin-hub')?.hidden,
    cardCount: cards.length,
    cards,
  };
})())()`,
);

const expectedIds = catalogue.parcours.map((p) => p.id);
const listedIds = (admin.cards || []).map((c) => c.id);
const missingInUi = expectedIds.filter((id) => !listedIds.includes(id));
const extraInUi = listedIds.filter((id) => !expectedIds.includes(id));

const uiChecks = [];
for (const entry of catalogue.parcours) {
  const card = (admin.cards || []).find((c) => c.id === entry.id);
  const expectLoad = entry.verified
    ? 'Charger ce parcours'
    : 'Préparer la vérif';
  uiChecks.push({
    id: entry.id,
    listed: Boolean(card),
    titleOk: card?.title === entry.title,
    stepsOk: (card?.steps?.length || 0) === entry.steps.length,
    button: card?.button || null,
    buttonOk: card?.button === expectLoad || card?.button === 'Parcours chargé',
  });
}

// Charge chaque parcours vérifié et contrôle l’accueil
const homeChecks = [];
for (const entry of catalogue.parcours.filter((p) => p.verified)) {
  const result = await evalAsync(
    send,
    `(() => (async () => {
  const loadMod = await import('/js/parcours-load.js?' + Date.now());
  const cat = await (await fetch('/data/parcours/catalogue.json?t=' + Date.now(), { cache: 'no-store' })).json();
  const e = cat.parcours.find((p) => p.id === ${JSON.stringify(entry.id)});
  await loadMod.loadParcours(e);
  return true;
})())()`,
  );
  if (!result) {
    homeChecks.push({ id: entry.id, ok: false, error: 'load failed' });
    continue;
  }
  await send('Page.navigate', { url: 'http://localhost:3000/index.html' });
  await new Promise((r) => setTimeout(r, 3200));

  const probe = await evalAsync(
    send,
    `(() => (async () => {
  const db = await import('/js/db.js');
  const profile = await import('/js/coach-profile.js');
  const days = await import('/js/coach-days.js');
  const eco = await import('/js/coach-economies.js');
  const settings = await import('/js/coach-settings.js');
  const events = await db.getAllSmokes();
  const prof = await profile.getProfile(profile.createIdbProfileStore());
  const zeros = await days.createIdbZeroStore().list();
  const smokeCount = document.getElementById('today-count-smoke')?.textContent;
  const verreCount = document.getElementById('today-count-verre')?.textContent;
  const hasEnvie = Boolean(document.querySelector('button') && [...document.querySelectorAll('button')].some((b) => /envie/i.test(b.textContent || '')));
  const hasZero = Boolean([...document.querySelectorAll('button')].some((b) => /z[eé]ro/i.test(b.textContent || '')));
  const hasCheckin = Boolean([...document.querySelectorAll('button')].some((b) => /bien|difficile|moyen/i.test(b.textContent || '')));
  const onboard = document.getElementById('coach-onboard-root')?.innerText?.slice(0, 120) || null;
  const dash = document.getElementById('coach-dashboard-root')?.innerText?.slice(0, 200) || null;
  let economies = null;
  if (prof) {
    const eff = settings.getEffectiveProfile(prof) || prof;
    economies = eco.getEconomiesView({
      zeros,
      events,
      substance: eff.substance,
      timeZone: eff.timezone || 'Europe/Paris',
      consoHabituelleJour: eff.consoHabituelleJour,
      prixUnitaire: eff.prixUnitaire,
      now: Date.now(),
    });
  }
  return {
    active: db.getActiveParcoursId(),
    events: events.length,
    hasProfile: Boolean(prof),
    mode: prof?.mode || null,
    zeros: zeros.length,
    smokeCount,
    verreCount,
    hasEnvie,
    hasZero,
    hasCheckin,
    onboard,
    dash,
    economies,
    bilanText: document.querySelector('#bilan, [data-bilan], .bilan')?.innerText?.slice(0, 80) ||
      [...document.querySelectorAll('h2')].find((h) => /7 derniers/i.test(h.textContent || ''))?.parentElement?.innerText?.slice(0, 120) || null,
  };
})())()`,
  );

  /** @type {{ id: string, ok: boolean, issues: string[], probe: any }} */
  const check = { id: entry.id, ok: true, issues: [], probe };
  if (probe.active !== entry.id) {
    check.ok = false;
    check.issues.push(`active=${probe.active}`);
  }

  if (entry.id.startsWith('carnet-plus')) {
    // empty seed: user can +1
    if (probe.events !== 0) check.issues.push(`events=${probe.events}`);
  }
  if (entry.id === 'carnet-annuler' && probe.smokeCount !== '1') {
    check.ok = false;
    check.issues.push(`smokeCount=${probe.smokeCount}`);
  }
  if (entry.id === 'carnet-calendrier-jour' && probe.events < 3) {
    check.ok = false;
    check.issues.push(`events=${probe.events}`);
  }
  if (entry.id === 'carnet-bilan-7j' && probe.events < 7) {
    check.ok = false;
    check.issues.push(`events=${probe.events}`);
  }
  if (entry.id === 'coach-onboarding-complet') {
    if (probe.hasProfile) {
      check.ok = false;
      check.issues.push('profil déjà présent (onboarding devrait être vide)');
    }
  }
  if (
    ['coach-check-in', 'coach-jour-zero', 'coach-envie-plan', 'coach-objectif', 'coach-economies', 'coach-reglages-jplus1'].includes(
      entry.id,
    )
  ) {
    if (!probe.hasProfile) {
      check.ok = false;
      check.issues.push('profil manquant');
    }
    if (!probe.hasCheckin && entry.id === 'coach-check-in') {
      check.ok = false;
      check.issues.push('check-in UI absente');
    }
    if (!probe.hasZero && entry.id === 'coach-jour-zero') {
      check.ok = false;
      check.issues.push('bouton zéro absent');
    }
    if (!probe.hasEnvie && entry.id === 'coach-envie-plan') {
      check.ok = false;
      check.issues.push('bouton envie absent');
    }
  }
  if (entry.id === 'coach-compteur') {
    if (probe.mode !== 'arret') {
      check.ok = false;
      check.issues.push(`mode=${probe.mode}`);
    }
  }
  if (entry.id === 'coach-economies') {
    if (!probe.economies?.eligible || probe.zeros < 7) {
      check.ok = false;
      check.issues.push(`economies=${JSON.stringify(probe.economies)} zeros=${probe.zeros}`);
    }
  }
  if (check.issues.length) check.ok = false;
  homeChecks.push(check);
}

// Cleanup
await evalAsync(
  send,
  `(() => (async () => {
  const loadMod = await import('/js/parcours-load.js?' + Date.now());
  await loadMod.unloadParcours();
  return true;
})())()`,
);

const report = {
  catalogueCount: catalogue.parcours.length,
  fileCheck,
  missingFiles: fileCheck.filter((f) => !f.exists).map((f) => f.id),
  admin: {
    ok: admin.ok,
    hubHidden: admin.hubHidden,
    cardCount: admin.cardCount,
    missingInUi,
    extraInUi,
  },
  uiChecks,
  uiFailures: uiChecks.filter((c) => !c.listed || !c.titleOk || !c.stepsOk || !c.buttonOk),
  homeChecks,
  homeFailures: homeChecks.filter((c) => !c.ok),
};

const allOk =
  report.missingFiles.length === 0 &&
  report.admin.missingInUi.length === 0 &&
  report.uiFailures.length === 0 &&
  report.homeFailures.length === 0;

console.log(JSON.stringify({ allOk, ...report }, null, 2));
ws.close();
process.exitCode = allOk ? 0 : 1;
