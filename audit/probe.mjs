// Evaluate an expression on one route at one width. Read-only.
//   node audit/probe.mjs <width> <route> <expr file>
import fs from 'fs';
import { connect, attach, viewport, goto, evalIn } from '../scripts/cdp-lib.mjs';

const [, , width, route, file] = process.argv;
const expr = fs.readFileSync(file, 'utf8');
const { ws, send } = await connect();
const s = await attach(send);
await viewport(send, s, Number(width), 900);
await goto(send, s, route, 3500);
await goto(send, s, route, 5000);
console.log(JSON.stringify(await evalIn(send, s, expr), null, 1));
ws.close();
process.exit(0);
