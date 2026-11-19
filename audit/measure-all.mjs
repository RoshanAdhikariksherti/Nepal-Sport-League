// Page-level overflow probe: does the document scroll horizontally, and which
// elements stick out past the viewport? Read-only.
//   node audit/measure-all.mjs <width> <routes.json> [out.json] [waitMs]
import fs from 'fs';
import { connect, attach, viewport, goto, evalIn } from '../scripts/cdp-lib.mjs';

const [, , width, routesFile, outFile, waitMs] = process.argv;
const routes = JSON.parse(fs.readFileSync(routesFile, 'utf8')).map((r) => (typeof r === 'string' ? r : r.url));
const { ws, send } = await connect();
const s = await attach(send);

const PROBE = `(() => {
  const vw = window.innerWidth;
  function clippedByAncestor(el) {
    for (let p = el; p && p !== document.body; p = p.parentElement) {
      const st = getComputedStyle(p);
      const ox = st.overflowX;
      if (ox !== 'visible') return true;
    }
    return false;
  }
  const over = [];
  for (const el of document.querySelectorAll('body *')) {
    const r = el.getBoundingClientRect();
    if (!r.width || !r.height) continue;
    if (r.right <= vw + 1 && r.left >= -1) continue;
    if (clippedByAncestor(el)) continue;
    const txt = (el.textContent || '').trim().replace(/\\s+/g, ' ').slice(0, 32);
    over.push([el.tagName, Math.round(r.left), Math.round(r.right), txt]);
  }
  return { vw, sw: document.documentElement.scrollWidth, bw: document.body.scrollWidth, over: over.slice(0, 10) };
})()`;

const out = [];
await viewport(send, s, Number(width), 900);
for (const route of routes) {
  await goto(send, s, route, 3500);
  await goto(send, s, route, Number(waitMs || 5000));
  out.push({ route, ...(await evalIn(send, s, PROBE)) });
}
const bad = out.filter((x) => x.sw > x.vw + 1);
console.log('width', width, 'routes', out.length, 'overflow', bad.length);
for (const x of bad) console.log(x.route, 'sw', x.sw, JSON.stringify(x.over));
if (outFile) fs.writeFileSync(outFile, JSON.stringify(out, null, 1));
