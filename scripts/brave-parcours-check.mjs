import http from 'node:http';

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
const page = pages.find((p) => p.type === 'page' && p.url.includes('admin'));
if (!page) throw new Error('admin page not found');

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

const expression = `(() => {
  const tab = document.querySelector('[data-admin-tab="parcours"]');
  if (!tab) return Promise.resolve({ ok: false, reason: 'no tab' });
  tab.click();
  return new Promise((resolve) => {
    setTimeout(async () => {
      try {
        const { fetchParcoursCatalogue, loadParcours, unloadParcours, parcoursSessionStatus } =
          await import('/js/parcours-load.js');
        const cat = await fetchParcoursCatalogue();
        const entry = cat.parcours.find((p) => p.id === 'carnet-annuler');
        const loaded = await loadParcours(entry, { allowUnverified: true });
        const statusAfter = await parcoursSessionStatus();
        const list = document.getElementById('admin-parcours-list');
        const status = document.getElementById('admin-parcours-status');
        const cards = [...(list?.querySelectorAll('.admin-parcours-card') || [])].map((c) => ({
          id: c.dataset.parcoursId,
          title: c.querySelector('h3')?.textContent,
          meta: c.querySelector('.admin-parcours-meta')?.textContent,
          buttons: [...c.querySelectorAll('button')].map((b) => b.textContent.trim()),
        }));
        await unloadParcours();
        resolve({
          ok: true,
          status: status?.textContent,
          cardCount: cards.length,
          sample: cards.slice(0, 3),
          loaded,
          statusAfter,
          hubHidden: document.getElementById('admin-hub')?.hidden,
          refusHidden: document.getElementById('admin-refus')?.hidden,
          catalogue: cat.parcours.length,
        });
      } catch (err) {
        resolve({ ok: false, error: String(err && err.message ? err.message : err) });
      }
    }, 600);
  });
})()`;

const result = await send('Runtime.evaluate', {
  expression,
  awaitPromise: true,
  returnByValue: true,
});
console.log(JSON.stringify(result.result?.value ?? result, null, 2));
ws.close();
