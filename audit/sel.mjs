import { connect, attach, evalIn } from '../scripts/cdp-lib.mjs';
const [, , expr] = process.argv;
const { ws, send } = await connect();
const s = await attach(send);
console.log(JSON.stringify(await evalIn(send, s, expr), null, 1));
ws.close();
