// Ad-hoc UX audit harness: emulates a viewport, visits routes, and extracts a
// layout/text inventory from the rendered DOM. Not shipped with the app.
//
//   node scripts/cdp-audit.mjs <width> <height> <route>[,<route>...] [waitMs] [jsonOut]
//
// Per route it records: horizontal overflow, elements clipped at the right
// edge, text smaller than 11px, sub-44px interactive targets, and the visible
// text of the screen.
import fs from 'fs';

const PORT = process.env.CDP_PORT || '9333';
const BASE = 'http://localhost:4173';
const [, , widthArg, heightArg, routeList, waitArg = '4500', jsonOut] = process.argv;
const width = Number(widthArg);
const height = Number(heightArg);
const wait = Number(waitArg);
const routes = routeList.split(',').map((r) => (r.startsWith('/') ? r : `/${r}`));

const extract = String.raw`(() => {
  const vw = window.innerWidth;
  const shown = (s) => s.visibility !== 'hidden' && s.display !== 'none' && Number(s.opacity) > 0.05;
  const label = (el) => (el.innerText || el.getAttribute('aria-label') || el.placeholder || '').replace(/\s+/g, ' ').trim().slice(0, 48);
  const els = [...document.querySelectorAll('body *')];
  const clipped = [];
  const smallText = [];
  const smallTargets = [];
  for (const el of els) {
    const s = getComputedStyle(el);
    if (!shown(s)) continue;
    const r = el.getBoundingClientRect();
    if (!r.width || !r.height) continue;
    if (r.right > vw + 1 && s.overflowX !== 'hidden' && s.overflowX !== 'scroll' && s.overflowX !== 'auto') {
      clipped.push({ tag: el.tagName.toLowerCase(), l: Math.round(r.left), r: Math.round(r.right), w: Math.round(r.width), t: label(el) });
    }
    if (!el.children.length && el.textContent.trim()) {
      const fs = parseFloat(s.fontSize);
      if (fs && fs < 11) smallText.push({ fs, t: el.textContent.trim().slice(0, 32), c: s.color });
    }
    if (el.getAttribute('role') === 'button' && el.getAttribute('aria-hidden') !== 'true') {
      if (r.height < 44 || r.width < 44) smallTargets.push({ w: Math.round(r.width), h: Math.round(r.height), t: label(el) });
    }
  }
  const imgsNoAlt = [...document.querySelectorAll('img')].filter((i) => !i.getAttribute('alt') && !i.getAttribute('aria-hidden')).length;
  return {
    path: location.pathname,
    scrollW: document.documentElement.scrollWidth,
    vw,
    clipped: clipped.slice(0, 12),
    smallTextCount: smallText.length,
    smallText: smallText.slice(0, 10),
    smallTargetCount: smallTargets.length,
    smallTargets: smallTargets.slice(0, 10),
    imgsNoAlt,
    text: document.body.innerText.slice(0, 500),
  };
})()`;

const version = await (await fetch(`http://127.0.0.1:${PORT}/json/version`)).json();
const ws = new WebSocket(version.webSocketDebuggerUrl);
const waiters = new Set();
ws.addEventListener('message', (e) => {
  const msg = JSON.parse(e.data);
  for (const fn of waiters) fn(msg);
});
await new Promise((res, rej) => {
  ws.addEventListener('open', () => res());
  ws.addEventListener('error', rej);
});

let nextId = 0;
function send(method, params = {}, sessionId) {
  return new Promise((resolve, reject) => {
    const id = ++nextId;
    const handler = (msg) => {
      if (msg.id !== id) return;
      waiters.delete(handler);
      clearTimeout(timer);
      if (msg.error) reject(new Error(`${method}: ${JSON.stringify(msg.error)}`));
      else resolve(msg.result);
    };
    const timer = setTimeout(() => {
      waiters.delete(handler);
      reject(new Error(`timeout ${method}`));
    }, 120000);
    waiters.add(handler);
    ws.send(JSON.stringify(sessionId ? { id, method, params, sessionId } : { id, method, params }));
  });
}

const list = await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json();
const page = list.find((t) => t.type === 'page' && t.url.includes('localhost:4173'));
if (!page) throw new Error('audit page not found');
const { sessionId } = await send('Target.attachToTarget', { targetId: page.id, flatten: true });

await send('Emulation.setDeviceMetricsOverride', {
  width,
  height,
  deviceScaleFactor: 1,
  mobile: width < 700,
  screenWidth: width,
  screenHeight: height,
}, sessionId);

const results = [];
for (const route of routes) {
  await send('Page.navigate', { url: `${BASE}${route}` }, sessionId);
  await new Promise((r) => setTimeout(r, wait));
  const { result } = await send('Runtime.evaluate', { expression: extract, returnByValue: true }, sessionId);
  results.push({ route, ...result.value });
  console.log(route, JSON.stringify(result.value));
}
if (jsonOut) fs.writeFileSync(jsonOut, JSON.stringify(results, null, 2));
ws.close();
