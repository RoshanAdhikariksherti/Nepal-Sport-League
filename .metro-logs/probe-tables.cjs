const fs = require('fs');
const path = require('path');

function readEnv(name) {
  const env = fs.readFileSync(path.join(__dirname, '..', '.env'), 'utf8');
  const m = env.match(new RegExp('^' + name + '=(.*)$', 'm'));
  return m ? m[1].trim() : '';
}

const url = readEnv('EXPO_PUBLIC_SUPABASE_URL');
const key = readEnv('EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY');
const out = [];

const tables = ['referral_attributions','team_members','matches','profiles','player_stats','referral_badge_definitions','featured_profile_eligibility','user_badges'];

async function probe(pathname, init) {
  const r = await fetch(url + pathname, {
    ...init,
    headers: { apikey: key, Authorization: 'Bearer ' + key, 'Content-Type': 'application/json' },
    signal: AbortSignal.timeout(12000),
  });
  const body = await r.text().catch(() => '');
  return { status: r.status, body: body.slice(0, 140) };
}

(async () => {
  for (const t of tables) {
    try {
      const r = await probe(`/rest/v1/${t}?select=*&limit=1`, { method: 'GET' });
      out.push(`${t}: HTTP ${r.status} ${r.body}`);
    } catch (e) {
      out.push(`${t}: FAIL ${e.name} ${e.message}`);
    }
  }
  fs.writeFileSync(path.join(__dirname, 'table-probe.txt'), out.join('\n'), 'utf8');
  console.log(out.join('\n'));
})();
