// Ad-hoc UX audit harness: emulates a device viewport and captures full-page
// screenshots from the running Chrome over the browser-level DevTools endpoint.
// Not shipped with the app.
//
//   node scripts/cdp-shot.mjs <width> <height> <route>[,<route>...] [outDir] [waitMs]
//
// Routes are visited in order; each PNG is written to outDir (default shots/).
// The viewport override is applied before navigating, so each page lays out
// for the requested width.
import fs from 'fs';
import path from 'path';

const PORT = process.env.CDP_PORT || '9333';
const BASE = 'http://localhost:4173';
const [, , widthArg, heightArg, routeList, outArg = 'shots', waitArg = '4500'] = process.argv;
const width = Number(widthArg);
const height = Number(heightArg);
const wait = Number(waitArg);
const outDir = path.resolve(outArg);
const routes = routeList.split(',').map((r) => (r.startsWith('/') ? r : `/${r}`));
fs.mkdirSync(outDir, { recursive: true });

const version = await (await fetch(`http://127.0.0.1:${PORT}/json/version`)).json();
const ws = new WebSocket(version.webSocketDebuggerUrl);
let nextId = 0;
const pending = new Map();

ws.addEventListener('message', (event) => {
  const msg = JSON.parse(event.data);
  if (!msg.id) return;
  const p = pending.get(msg.id);
  if (!p) return;
  pending.delete(msg.id);
  if (msg.error) p.reject(new Error(`${p.method}: ${JSON.stringify(msg.error)}`));
  else p.resolve(msg.result);
});

await new Promise((resolve, reject) => {
  ws.addEventListener('open', resolve);
  ws.addEventListener('error', reject);
});

function send(method, params = {}, sessionId) {
  return new Promise((resolve, reject) => {
    const id = ++nextId;
    pending.set(id, { resolve, reject, method });
    ws.send(JSON.stringify(sessionId ? { id, method, params, sessionId } : { id, method, params }));
    setTimeout(() => {
      if (pending.delete(id)) reject(new Error(`timeout ${method}`));
    }, 120000);
  });
}

const targets = await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json();
const page = targets.find((t) => t.type === 'page' && t.url.includes('localhost:4173'));
if (!page) throw new Error('audit page not found');

const { sessionId } = await send('Target.attachToTarget', { targetId: page.id, flatten: true });

await send('Page.enable', {}, sessionId);
await send('Emulation.setDeviceMetricsOverride', {
  width,
  height,
  deviceScaleFactor: 1,
  mobile: width < 700,
  screenWidth: width,
  screenHeight: height,
}, sessionId);

for (const route of routes) {
  await send('Page.navigate', { url: `${BASE}${route}` }, sessionId);
  await new Promise((r) => setTimeout(r, wait));
  const { data } = await send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: true }, sessionId);
  const file = path.join(outDir, `${width}${route.replace(/\//g, '_') || '_root'}.png`);
  fs.writeFileSync(file, data, 'base64');
  const info = await send('Runtime.evaluate', {
    expression: '({path: location.pathname, h: document.documentElement.scrollHeight, text: document.body.innerText.slice(0, 80)})',
    returnByValue: true,
  }, sessionId).catch(() => null);
  console.log(file, info ? JSON.stringify(info.result.value) : '');
}

ws.close();
