// Ad-hoc UX audit harness: drives a running Chrome over the DevTools Protocol.
// Not shipped with the app.
//
//   node scripts/ux-audit.mjs list
//   node scripts/ux-audit.mjs eval <page-url-substring> "<expression>"
//
// The expression runs in the page; a Promise result is awaited.
const PORT = process.env.CDP_PORT || '9333';

async function listTargets() {
  const res = await fetch(`http://127.0.0.1:${PORT}/json/list`);
  return res.json();
}

async function evaluate(wsUrl, expression) {
  const ws = new WebSocket(wsUrl);
  let id = 0;
  const pending = new Map();

  const send = (method, params = {}) =>
    new Promise((resolve, reject) => {
      const myId = ++id;
      pending.set(myId, { resolve, reject });
      ws.send(JSON.stringify({ id: myId, method, params }));
      setTimeout(() => {
        if (pending.has(myId)) {
          pending.delete(myId);
          reject(new Error(`timeout ${method}`));
        }
      }, 60000);
    });

  ws.addEventListener('message', (msg) => {
    const data = JSON.parse(msg.data);
    if (data.id && pending.has(data.id)) {
      const p = pending.get(data.id);
      pending.delete(data.id);
      if (data.error) p.reject(new Error(JSON.stringify(data.error)));
      else p.resolve(data.result);
    }
  });

  await new Promise((resolve, reject) => {
    ws.addEventListener('open', () => resolve());
    ws.addEventListener('error', reject);
  });

  try {
    return await send('Runtime.evaluate', {
      expression,
      awaitPromise: true,
      returnByValue: true,
    });
  } finally {
    ws.close();
  }
}

const [, , cmd, match = 'localhost', expression] = process.argv;
const targets = await listTargets();

if (cmd === 'list' || !cmd) {
  console.log(JSON.stringify(targets.map((t) => ({ type: t.type, url: t.url })), null, 2));
} else if (cmd === 'eval') {
  const target = targets.find((t) => t.type === 'page' && t.url.includes(match));
  if (!target) {
    console.error('no page matching', match);
    process.exit(2);
  }
  const result = await evaluate(target.webSocketDebuggerUrl, expression);
  console.log(JSON.stringify(result, null, 2));
} else {
  console.error('usage: list | eval <match> <expr>');
  process.exit(2);
}
