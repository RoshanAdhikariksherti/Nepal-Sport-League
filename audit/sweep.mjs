// Audit helper: measures layout + target sizes for many routes at one width.
//   node audit/sweep.mjs <width> <height> <waitMs> <routeList|manifest> <out.json>
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { connect, attach, viewport, goto, evalIn } from '../scripts/cdp-lib.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const [, , w, h, waitArg, routesArg, outArg] = process.argv;
const wait = Number(waitArg);
const routes = routesArg.endsWith('.json')
  ? JSON.parse(fs.readFileSync(path.resolve(here, routesArg), 'utf8')).map((r) => r.url)
  : routesArg.split(',').map((r) => (r.startsWith('/') ? r : `/${r}`));

const MEASURE = String.raw`(() => {
  const vw = window.innerWidth;
  const out = { path: location.pathname, vw, sw: document.documentElement.scrollWidth };
  const body = document.body.innerText;
  out.text = body.slice(0, 240);
  out.blank = body.trim().length === 0;
  out.notFound = /does not exist|Uncaught|Something went wrong/i.test(body);
  const shown = (s) => s.visibility !== 'hidden' && s.display !== 'none' && Number(s.opacity) > 0.05;
  const els = [...document.querySelectorAll('body *')];
  const clipped = [];
  const small = [];
  const target = [];
  const sizes = {};
  for (const el of els) {
    const s = getComputedStyle(el);
    if (!shown(s)) continue;
    const r = el.getBoundingClientRect();
    if (!r.width || !r.height) continue;
    if (r.right > vw + 1 && s.overflowX !== 'hidden' && s.overflowX !== 'scroll' && s.overflowX !== 'auto') {
      clipped.push(el.tagName.toLowerCase() + '@' + Math.round(r.left) + '+' + Math.round(r.width) + ':' + (el.innerText || '').replace(/\s+/g, ' ').trim().slice(0, 30));
    }
    if (!el.children.length && el.textContent.trim()) {
      const fs = parseFloat(s.fontSize);
      const key = fs + '|' + s.color;
      sizes[key] = (sizes[key] || 0) + 1;
      if (fs < 11) small.push(fs + ' ' + el.textContent.trim().slice(0, 26));
    }
    if (el.getAttribute('role') === 'button' && el.getAttribute('aria-hidden') !== 'true') {
      if (r.height < 44 || r.width < 44) target.push(Math.round(r.width) + 'x' + Math.round(r.height) + ' ' + (el.innerText || el.getAttribute('aria-label') || '').replace(/\s+/g, ' ').trim().slice(0, 28));
    }
  }
  const seen = new Set();
  out.clipped = clipped.filter((c) => { const k = c.slice(0, 40); if (seen.has(k)) return false; seen.add(k); return true; }).slice(0, 8);
  out.smallText = small.slice(0, 8); out.smallTextTotal = small.length;
  out.targets = [...new Set(target)].slice(0, 8); out.targetTotal = target.length;
  out.fonts = Object.entries(sizes).sort((a, b) => b[1] - a[1]).slice(0, 6);
  out.imgsNoAlt = [...document.querySelectorAll('img')].filter((i) => !i.getAttribute('alt')).length;
  return out;
})()`;

const { ws, send } = await connect();
const session = await attach(send);
await viewport(send, session, Number(w), Number(h));
const results = [];
for (const route of routes) {
  try {
    await goto(send, session, route, wait);
    const v = await evalIn(send, session, MEASURE);
    results.push({ route, ...v });
    console.log(`${route} sw=${v.sw} clipped=${v.clipped.length} small=${v.smallTextTotal} targets=${v.targetTotal} imgs=${v.imgsNoAlt}${v.blank ? ' BLANK' : ''}`);
  } catch (e) {
    results.push({ route, error: e.message });
    console.log(route, 'ERROR', e.message.slice(0, 120));
  }
}
fs.writeFileSync(path.resolve(here, outArg), JSON.stringify(results, null, 2));
ws.close();
