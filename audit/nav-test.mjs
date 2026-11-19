import fs from 'fs';
import { connect, attach, viewport, evalIn, BASE } from '../scripts/cdp-lib.mjs';

const [, , width, route, file] = process.argv;
console.log('ARGV width=', JSON.stringify(width), 'route=', JSON.stringify(route), 'file=', JSON.stringify(file));
const expr = fs.readFileSync(file, 'utf8');
console.log('EXPR_LEN', expr.length);
const { ws, send } = await connect();
const s = await attach(send);
console.log('SESSION', s);
await viewport(send, s, Number(width), 900);
try {
  await send('Page.navigate', { url: BASE + '/home' }, s);
  console.log('NAVED');
} catch (e) { console.log('NAV_ERR', e.message); }
ws.close();
process.exit(0);
