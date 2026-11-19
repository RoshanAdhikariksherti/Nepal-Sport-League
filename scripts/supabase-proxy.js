const http = require('http');
const https = require('https');

const TARGET_HOST = 'hqpaaswzpgpaqgttacam.supabase.co';
const PORT = 54321;

const server = http.createServer((clientReq, clientRes) => {
  const options = {
    hostname: TARGET_HOST,
    port: 443,
    path: clientReq.url,
    method: clientReq.method,
    headers: {
      ...clientReq.headers,
      host: TARGET_HOST,
    },
  };

  const proxyReq = https.request(options, (targetRes) => {
    clientRes.writeHead(targetRes.statusCode, targetRes.headers);
    targetRes.pipe(clientRes, { end: true });
  });

  proxyReq.on('error', (err) => {
    console.error('Proxy error:', err.message);
    if (!clientRes.headersSent) {
      clientRes.writeHead(502, { 'Content-Type': 'application/json' });
      clientRes.end(JSON.stringify({ error: 'Proxy error', message: err.message }));
    }
  });

  clientReq.pipe(proxyReq, { end: true });
});

const HOST = '127.0.0.1';

server.listen(PORT, HOST, () => {
  console.log(`Supabase proxy listening on ${HOST}:${PORT} -> https://${TARGET_HOST}`);
});
