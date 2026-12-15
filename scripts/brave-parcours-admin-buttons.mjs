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
const page = pages.find((p) => p.type === 'page' && p.url.includes('localhost:3000'));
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
await send('Page.navigate', { url: 'http://localhost:3000/admin.html' });
await new Promise((r) => setTimeout(r, 2500));

const value = await send('Runtime.evaluate', {
  expression: `(() => (async () => {
  document.querySelector('[data-admin-tab="parcours"]')?.click();
  await new Promise((r) => setTimeout(r, 800));
  const cards = [...document.querySelectorAll('.admin-parcours-card')].map((c) => ({
    id: c.dataset.parcoursId,
    btn: c.querySelector('button')?.textContent?.trim(),
  }));
  return {
    loadButtons: cards.filter((c) => c.btn === 'Charger ce parcours').length,
    prepButtons: cards.filter((c) => c.btn === 'Préparer la vérif').length,
    cards,
  };
})())()`,
  awaitPromise: true,
  returnByValue: true,
});
console.log(JSON.stringify(value.result?.value ?? value, null, 2));
ws.close();
