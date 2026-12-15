/**
 * Vérifie chaque parcours dans Brave (CDP :9222) : charge, lit IndexedDB filtrée, retire.
 * Usage : Brave lancé avec --remote-debugging-port=9222 sur admin ou index.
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

const pages = await getJson('http://127.0.0.1:9222/json/list');
const page =
  pages.find((p) => p.type === 'page' && p.url.includes('localhost:3000')) ||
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

const expression = `(() => (async () => {
  const loadMod = await import('/js/parcours-load.js');
  const db = await import('/js/db.js');
  const profile = await import('/js/coach-profile.js');
  const days = await import('/js/coach-days.js');
  const eco = await import('/js/coach-economies.js');
  const settings = await import('/js/coach-settings.js');
  const cat = await loadMod.fetchParcoursCatalogue();
  const out = [];
  const before = (await db.getAllSmokes()).length;

  for (const entry of cat.parcours) {
    try {
      const loaded = await loadMod.loadParcours(entry, { allowUnverified: true });
      const events = await db.getAllSmokes();
      const prof = await profile.getProfile(profile.createIdbProfileStore());
      const zeros = await days.createIdbZeroStore().list();
      let economies = null;
      if (entry.id === 'coach-economies' && prof) {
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
      out.push({
        id: entry.id,
        ok: true,
        loaded,
        events: events.length,
        hasProfile: Boolean(prof),
        mode: prof?.mode || null,
        zeros: zeros.length,
        economies,
        active: db.getActiveParcoursId(),
      });
    } catch (err) {
      out.push({ id: entry.id, ok: false, error: String(err?.message || err) });
    }
  }

  await loadMod.unloadParcours();
  const after = (await db.getAllSmokes()).length;
  return { before, after, restored: before === after, results: out };
})())()`;

const result = await send('Runtime.evaluate', {
  expression,
  awaitPromise: true,
  returnByValue: true,
});
const value = result.result?.value;
console.log(JSON.stringify(value, null, 2));

if (!value?.restored) {
  console.error('FAIL: carnet réel non restauré');
  process.exit(1);
}

const failed = (value.results || []).filter((r) => !r.ok);
if (failed.length) {
  console.error('FAIL parcours', failed);
  process.exit(1);
}

// Marque verified:true sauf compte-sync (OAuth humain)
const catPath = path.join(
  process.cwd(),
  'data',
  'parcours',
  'catalogue.json',
);
const catalogue = JSON.parse(fs.readFileSync(catPath, 'utf8'));
for (const p of catalogue.parcours) {
  if (p.id === 'compte-sync') {
    p.verified = false;
    continue;
  }
  const row = value.results.find((r) => r.id === p.id);
  if (!row?.ok) continue;
  if (p.id === 'coach-economies') {
    if (row.zeros < 7 || !row.economies?.eligible) {
      console.warn('economies incomplete', row);
      p.verified = false;
      continue;
    }
  }
  p.verified = true;
}
fs.writeFileSync(catPath, JSON.stringify(catalogue, null, 2) + '\n');
console.log(
  'catalogue updated',
  catalogue.parcours.map((p) => `${p.id}:${p.verified}`).join(', '),
);
ws.close();
