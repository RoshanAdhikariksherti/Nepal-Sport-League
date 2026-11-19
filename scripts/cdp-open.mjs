// (Re)open the audit page at a given viewport width and route. Read-only helper.
//   node scripts/cdp-open.mjs <width> <height> <route> [waitMs]
import { connect, attach, viewport, goto } from './cdp-lib.mjs';

const [, , w, h, route, wait] = process.argv;
const { ws, send } = await connect();
const s = await attach(send);
await viewport(send, s, Number(w), Number(h), { mobile: Number(w) >= 700 });
await goto(send, s, route, Number(wait || 5000));
ws.close();
process.exit(0);
