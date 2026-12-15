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

async function connect() {
  const pages = await getJson('http://127.0.0.1:9222/json/list');
  const page = pages.find((p) => p.type === 'page' && p.url.includes('localhost:3000'));
  if (!page) throw new Error('page manquante');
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

const { ws, send } = await connect();
await send('Network.setCacheDisabled', { cacheDisabled: true });
await send('Page.navigate', { url: 'http://localhost:3000/index.html' });
await new Promise((r) => setTimeout(r, 2000));

await evalAsync(
  send,
  `(() => (async () => {
  const loadMod = await import('/js/parcours-load.js?' + Date.now());
  const cat = await (await fetch('/data/parcours/catalogue.json?t=' + Date.now(), { cache: 'no-store' })).json();
  const entry = cat.parcours.find((p) => p.id === 'carnet-annuler');
  if (!entry?.verified) throw new Error('carnet-annuler not verified');
  await loadMod.loadParcours(entry);
  return { loaded: true, active: entry.id };
})())()`,
);

await send('Page.reload', { ignoreCache: true });
await new Promise((r) => setTimeout(r, 2000));

const during = await evalAsync(
  send,
  `(() => ({
  count: document.getElementById('today-count-smoke')?.textContent,
  undoDisabled: document.getElementById('undo-smoke')?.disabled,
}))()`,
);

const clickResult = await evalAsync(
  send,
  `(() => (async () => {
  const undo = document.getElementById('undo-smoke');
  if (!undo || undo.disabled) return { clicked: false };
  undo.click();
  await new Promise((r) => setTimeout(r, 1200));
  return {
    clicked: true,
    count: document.getElementById('today-count-smoke')?.textContent,
    undoDisabled: document.getElementById('undo-smoke')?.disabled,
  };
})())()`,
);

const afterUndo = {
  count: clickResult.count,
  undoDisabled: clickResult.undoDisabled,
  clicked: clickResult.clicked,
};

await evalAsync(
  send,
  `(() => (async () => {
  const loadMod = await import('/js/parcours-load.js?' + Date.now());
  await loadMod.unloadParcours();
  return true;
})())()`,
);
await send('Page.reload', { ignoreCache: true });
await new Promise((r) => setTimeout(r, 2000));

const restored = await evalAsync(
  send,
  `(() => ({
  count: document.getElementById('today-count-smoke')?.textContent,
  active: localStorage.getItem('conso-parcours-active'),
}))()`,
);

const report = {
  during,
  afterUndo,
  restored,
  undidOk: during.count === '1' && afterUndo.count === '0',
  sessionCleared: restored.active == null,
};
console.log(JSON.stringify(report, null, 2));
if (!report.undidOk || !report.sessionCleared) process.exitCode = 1;
ws.close();
