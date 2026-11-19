// Audit helper: contrast of every rendered text node against its nearest
// shaded ancestor background. Flags < 4.5 (or < 3 for large text).
//   node audit/contrast.mjs <width> <height> <route> [waitMs] [theme]
// Theme is applied through the same storage key the app reads on boot.
import { connect, attach, viewport, goto, evalIn } from '../scripts/cdp-lib.mjs';

const [, , w, h, route, theme = 'white', wait = '6000'] = process.argv;

const EXPR = String.raw`(() => {
  const parse = (c) => {
    const m = /rgba?[(]([^)]+)/.exec(c);
    if (!m) return null;
    const p = m[1].split(',').map((n) => parseFloat(n));
    return { r: p[0], g: p[1], b: p[2], a: p[3] == null ? 1 : p[3] };
  };
  const over = (fg, bg) => ({
    r: fg.r * fg.a + bg.r * (1 - fg.a),
    g: fg.g * fg.a + bg.g * (1 - fg.a),
    b: fg.b * fg.a + bg.b * (1 - fg.a),
  });
  const lum = (c) => {
    const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); };
    return 0.2126 * f(c.r) + 0.7152 * f(c.g) + 0.0722 * f(c.b);
  };
  const ratio = (a, b) => { const x = lum(a); const y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
  const bgOf = (el) => {
    const layers = [];
    let node = el;
    while (node && node !== document.documentElement) {
      const s = getComputedStyle(node);
      if (s.backgroundImage && s.backgroundImage.includes('gradient')) return null;
      const c = parse(s.backgroundColor);
      if (c && c.a > 0.05) {
        layers.push(c);
        if (c.a > 0.55) {
          let base = { r: 255, g: 255, b: 255 };
          for (let i = layers.length - 1; i >= 0; i--) base = over(layers[i], base);
          return base;
        }
      }
      node = node.parentElement;
    }
    let base = { r: 255, g: 255, b: 255 };
    for (let i = layers.length - 1; i >= 0; i--) base = over(layers[i], base);
    return base;
  };
  const out = [];
  const seen = new Set();
  let gradientArea = 0;
  for (const el of document.querySelectorAll('body *')) {
    if (el.children.length) continue;
    const txt = (el.textContent || '').trim();
    if (!txt) continue;
    const s = getComputedStyle(el);
    if (s.visibility === 'hidden' || s.display === 'none' || Number(s.opacity) < 0.3) continue;
    const r = el.getBoundingClientRect();
    if (!r.width || !r.height) continue;
    const fg = parse(s.color);
    const bg = bgOf(el);
    if (!fg) continue;
    if (!bg) { gradientArea += 1; continue; }
    const c = ratio(over(fg, bg), bg);
    const size = parseFloat(s.fontSize);
    const bold = Number(s.fontWeight) >= 600;
    const large = size >= 24 || (size >= 18.66 && bold);
    const key = txt.slice(0, 40) + '|' + s.color + '|' + size;
    if (seen.has(key)) continue;
    seen.add(key);
    if (c >= (large ? 3 : 4.5)) continue;
    out.push({
      c: Math.round(c * 100) / 100,
      size,
      txt: txt.slice(0, 34),
      color: s.color,
      bg: 'rgb(' + Math.round(bg.r) + ',' + Math.round(bg.g) + ',' + Math.round(bg.b) + ')',
    });
  }
  return { totalText: seen.size, gradientArea, list: out.sort((a, b) => a.c - b.c).slice(0, 40) };
})()`;

const { ws, send } = await connect();
const session = await attach(send);
await viewport(send, session, Number(w), Number(h));
await evalIn(send, session, `localStorage.setItem('nepal-sport-league:theme', ${JSON.stringify(theme)})`);
await goto(send, session, route, Number(wait));
const res = await evalIn(send, session, EXPR);
for (const r of res.list) console.log(`${r.c}\t${r.size}px\t${r.txt}\tfg=${r.color}\tbg=${r.bg}`);
console.log('total', res.totalText, 'onGradient', res.gradientArea, 'failing', res.list.length);
ws.close();
