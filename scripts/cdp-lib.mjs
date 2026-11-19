// Shared CDP helper for audit scripts (browser endpoint, flatten sessions).
export const PORT = process.env.CDP_PORT || '9333';
export const BASE = 'http://localhost:4173';
export const DEFAULT_WAIT = 4500;

export async function connect() {
  const version = await (await fetch(`http://127.0.0.1:${PORT}/json/version`)).json();
  const ws = new WebSocket(version.webSocketDebuggerUrl);
  const waiters = new Set();
  ws.addEventListener('message', (e) => {
    const msg = JSON.parse(e.data);
    for (const fn of [...waiters]) fn(msg);
  });
  await new Promise((res, rej) => {
    ws.addEventListener('open', () => res());
    ws.addEventListener('error', rej);
  });
  return { ws, send: makeSend(ws, waiters) };
}

function makeSend(ws, waiters) {
  let nextId = 0;
  return (method, params = {}, sessionId) =>
    new Promise((resolve, reject) => {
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
      }, Number(process.env.CDP_TIMEOUT || 60000));
      waiters.add(handler);
      ws.send(JSON.stringify(sessionId ? { id, method, params, sessionId } : { id, method, params }));
    });
}

export async function attach(send) {
  const list = await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json();
  const page = list.find((t) => t.type === 'page' && t.url.includes('localhost:4173'));
  if (!page) throw new Error('audit page not found');
  const { sessionId } = await send('Target.attachToTarget', { targetId: page.id, flatten: true });
  return sessionId;
}

export async function viewport(send, sessionId, width, height) {
  await send('Emulation.setDeviceMetricsOverride', {
    width, height, deviceScaleFactor: 1, mobile: width < 700, screenWidth: width, screenHeight: height,
  }, sessionId);
}

export async function goto(send, sessionId, route, wait = DEFAULT_WAIT) {
  await send('Page.navigate', { url: `${BASE}${route}` }, sessionId);
  await new Promise((r) => setTimeout(r, wait));
}

export async function evalIn(send, sessionId, expression) {
  const { result, exceptionDetails } = await send('Runtime.evaluate', { expression, returnByValue: true }, sessionId);
  if (exceptionDetails) throw new Error(exceptionDetails.exception?.description || exceptionDetails.text);
  return result.value;
}
