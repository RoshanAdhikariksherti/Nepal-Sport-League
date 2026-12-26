const http = require('http');
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');

const PORT = Number(process.env.PORT || 3000);
const HOST = process.env.HOST || '127.0.0.1';
const distDir = path.resolve(__dirname, 'dist');
const distIndex = path.join(distDir, 'index.html');
if (!fs.existsSync(distIndex)) {
  console.error('Error: dist/index.html not found. Run "npm run build" before starting server.js.');
  process.exit(1);
}
const ROOT_DIR = fs.realpathSync(distDir);

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.ttf': 'font/ttf',
  '.xml': 'application/xml',
  '.txt': 'text/plain; charset=utf-8',
};

const COMPRESSIBLE_EXTS = new Set([
  '.html',
  '.css',
  '.js',
  '.mjs',
  '.json',
  '.svg',
  '.xml',
  '.txt',
]);

const GZIP_MIN_BYTES = 1024;
const MAX_GZIP_CACHE_ENTRIES = 100;
const gzipCache = new Map();

function getCacheControl(filePath, ext) {
  if (ext === '.html') {
    return 'no-cache';
  }
  const normalized = filePath.replace(/\\/g, '/');
  if (normalized.includes('/_expo/static/') || normalized.includes('/assets/')) {
    return 'public, max-age=31536000, immutable';
  }
  return 'public, max-age=3600';
}

function acceptsGzip(req) {
  const encoding = req.headers['accept-encoding'];
  return typeof encoding === 'string' && /\bgzip\b/i.test(encoding);
}

function makeEtag(stats) {
  return `W/"${stats.size.toString(16)}-${Math.floor(stats.mtimeMs).toString(16)}"`;
}

function getGzippedBuffer(filePath, stats, rawBuffer, callback) {
  const cached = gzipCache.get(filePath);
  if (cached && cached.mtimeMs === stats.mtimeMs && cached.size === stats.size) {
    callback(null, cached.gzipped);
    return;
  }
  zlib.gzip(rawBuffer, { level: zlib.constants.Z_DEFAULT_COMPRESSION }, (err, gzipped) => {
    if (err) {
      callback(err);
      return;
    }
    if (gzipCache.size >= MAX_GZIP_CACHE_ENTRIES) {
      const oldestKey = gzipCache.keys().next().value;
      if (oldestKey !== undefined) gzipCache.delete(oldestKey);
    }
    gzipCache.set(filePath, { mtimeMs: stats.mtimeMs, size: stats.size, gzipped });
    callback(null, gzipped);
  });
}

function sendBuffer(req, res, statusCode, headers, body) {
  res.writeHead(statusCode, headers);
  if (req.method === 'HEAD') {
    res.end();
    return;
  }
  res.end(body);
}

const server = http.createServer((req, res) => {
  // Security Headers (no wildcard CORS for static assets)
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('Content-Security-Policy', "default-src 'self' https: wss: data: blob: 'unsafe-inline'; frame-ancestors 'none';");

  if (req.method === 'OPTIONS') {
    res.writeHead(204);
    res.end();
    return;
  }

  if (req.method !== 'GET' && req.method !== 'HEAD') {
    res.writeHead(405, { 'Content-Type': 'text/plain', Allow: 'GET, HEAD, OPTIONS' });
    res.end('Method Not Allowed');
    return;
  }

  // Parse path safely (guard malformed Host header)
  let parsedUrl;
  let pathname;
  try {
    parsedUrl = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`);
    pathname = decodeURIComponent(parsedUrl.pathname);
  } catch {
    res.writeHead(400, { 'Content-Type': 'text/plain' });
    res.end('Bad Request');
    return;
  }

  // Block dotfiles / hidden segments and null bytes
  if (pathname.includes('\0') || pathname.split('/').some((seg) => seg.startsWith('.') && seg !== '.well-known')) {
    res.writeHead(403, { 'Content-Type': 'text/plain' });
    res.end('Forbidden');
    return;
  }

  // Normalize path safely within ROOT_DIR
  let safePath = path.resolve(ROOT_DIR, '.' + pathname);
  if (safePath !== ROOT_DIR && !safePath.startsWith(ROOT_DIR + path.sep)) {
    res.writeHead(403, { 'Content-Type': 'text/plain' });
    res.end('Forbidden');
    return;
  }

  // Check if file exists
  fs.stat(safePath, (err, stats) => {
    if (!err && stats.isDirectory()) {
      safePath = path.join(safePath, 'index.html');
      fs.stat(safePath, (indexErr, indexStats) => {
        if (!indexErr && indexStats.isFile()) {
          serveFile(safePath, indexStats, req, res);
        } else {
          serveSpaFallback(req, res);
        }
      });
      return;
    }

    if (!err && stats.isFile()) {
      fs.realpath(safePath, (realErr, realPath) => {
        if (realErr || (realPath !== ROOT_DIR && !realPath.startsWith(ROOT_DIR + path.sep))) {
          res.writeHead(403, { 'Content-Type': 'text/plain' });
          res.end('Forbidden');
          return;
        }
        serveFile(realPath, stats, req, res);
      });
      return;
    }

    // If file not found and request accepts HTML, fallback to index.html (SPA)
    const accept = req.headers['accept'] || '';
    if (accept.includes('text/html') || !path.extname(pathname)) {
      serveSpaFallback(req, res);
    } else {
      sendBuffer(req, res, 404, { 'Content-Type': 'text/plain' }, 'Not Found');
    }
  });
});

function serveFile(filePath, stats, req, res, overrideCacheControl) {
  const ext = path.extname(filePath).toLowerCase();
  const contentType = MIME_TYPES[ext] || 'application/octet-stream';
  const cacheControl = overrideCacheControl || getCacheControl(filePath, ext);
  const etag = makeEtag(stats);
  const canCompress = COMPRESSIBLE_EXTS.has(ext) && stats.size >= GZIP_MIN_BYTES;

  const baseHeaders = {
    'Content-Type': contentType,
    'Cache-Control': cacheControl,
    ETag: etag,
  };
  if (canCompress) {
    baseHeaders.Vary = 'Accept-Encoding';
  }

  if (req.headers['if-none-match'] === etag) {
    res.writeHead(304, baseHeaders);
    res.end();
    return;
  }

  fs.readFile(filePath, (err, data) => {
    if (err) {
      sendBuffer(req, res, 500, { 'Content-Type': 'text/plain' }, 'Internal Server Error');
      return;
    }

    if (canCompress && acceptsGzip(req)) {
      getGzippedBuffer(filePath, stats, data, (zipErr, gzipped) => {
        if (zipErr || !gzipped || gzipped.length >= data.length) {
          sendBuffer(req, res, 200, { ...baseHeaders, 'Content-Length': data.length }, data);
          return;
        }
        sendBuffer(
          req,
          res,
          200,
          {
            ...baseHeaders,
            'Content-Encoding': 'gzip',
            'Content-Length': gzipped.length,
          },
          gzipped,
        );
      });
      return;
    }

    sendBuffer(req, res, 200, { ...baseHeaders, 'Content-Length': data.length }, data);
  });
}

function serveSpaFallback(req, res) {
  const indexPath = path.join(ROOT_DIR, 'index.html');
  fs.stat(indexPath, (err, stats) => {
    if (err || !stats.isFile()) {
      sendBuffer(req, res, 404, { 'Content-Type': 'text/plain' }, 'index.html not found');
      return;
    }
    serveFile(indexPath, stats, req, res, 'no-cache');
  });
}

server.listen(PORT, HOST, () => {
  console.log(`Nepal Sports League server running at http://${HOST}:${PORT}`);
});
