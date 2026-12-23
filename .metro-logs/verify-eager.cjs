const fs = require('fs');
const path = require('path');

async function main() {
  const out = [];
  const log = (s) => {
    out.push(s);
    fs.writeFileSync(path.join(__dirname, 'verify-eager.txt'), out.join('\n'), 'utf8');
  };

  // 1. Fetch the served HTML shell and find the entry bundle URL.
  const t0 = Date.now();
  const htmlRes = await fetch('http://localhost:8081/', { signal: AbortSignal.timeout(600000) });
  const html = await htmlRes.text();
  log(`HTML status ${htmlRes.status} in ${Date.now() - t0}ms, length ${html.length}`);
  const urls = [...html.matchAll(/src="([^"]*\.bundle[^"]*)"/g)].map((m) => m[1]);
  urls.forEach((u) => log(`BUNDLE URL: ${u}`));
  log(`asyncRoutes flag in bundle URL: ${urls.some((u) => u.includes('transform.asyncRoutes=true'))}`);

  // 2. Fetch the entry bundle and check whether route bodies are inlined (eager).
  if (urls.length > 0) {
    const u = urls[0].startsWith('/') ? 'http://localhost:8081' + urls[0] : urls[0];
    const t1 = Date.now();
    const bRes = await fetch(u, { signal: AbortSignal.timeout(600000) });
    const body = await bRes.text();
    log(`BUNDLE status ${bRes.status} in ${Date.now() - t1}ms, bytes ${body.length}`);
    // Literals that live inside route files:
    log(`inlined home.tsx literal "Find players": ${body.includes('Find players')}`);
    log(`inlined myfollowingscreen literal "My Following": ${body.includes('My Following')}`);
    log(`inlined blockedusers literal "Blocked Users": ${body.includes('Blocked Users')}`);
    // The async-require runtime builds chunk URLs with these params; absent => no chunk fetches.
    log(`async-require marker "modulesOnly=true": ${body.includes('modulesOnly=true')}`);
  }
  log('DONE');
}

main().catch((e) => {
  fs.writeFileSync(path.join(__dirname, 'verify-eager.txt'), 'ERROR: ' + e.message, 'utf8');
});
