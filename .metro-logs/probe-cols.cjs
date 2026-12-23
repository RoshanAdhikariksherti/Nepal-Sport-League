const fs = require('fs');
const path = require('path');

function readEnv(name) {
  const env = fs.readFileSync(path.join(__dirname, '..', '.env'), 'utf8');
  const m = env.match(new RegExp('^' + name + '=(.*)$', 'm'));
  return m ? m[1].trim() : '';
}

const url = readEnv('EXPO_PUBLIC_SUPABASE_URL');
const key = readEnv('EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY');

async function probeSelect(table, select) {
  const r = await fetch(`${url}/rest/v1/${table}?select=${encodeURIComponent(select)}&limit=1`, {
    headers: { apikey: key, Authorization: 'Bearer ' + key },
    signal: AbortSignal.timeout(12000),
  });
  const body = await r.text().catch(() => '');
  return `HTTP ${r.status} ${body.slice(0, 160)}`;
}

(async () => {
  const out = [];
  // player_stats columns used by evaluate_my_badges
  const cols = ['user_id', 'matches_played', 'wins', 'rating_avg', 'r_count', 'reliability_pct'];
  for (const c of cols) {
    out.push(`player_stats.${c}: ` + (await probeSelect('player_stats', c).catch((e) => `FAIL ${e.message}`)));
  }
  // user_badges columns
  for (const c of ['user_id', 'badge_key']) {
    out.push(`user_badges.${c}: ` + (await probeSelect('user_badges', c).catch((e) => `FAIL ${e.message}`)));
  }
  // featured_profile_eligibility columns
  for (const c of ['user_id', 'eligible', 'enabled', 'updated_at']) {
    out.push(`fpe.${c}: ` + (await probeSelect('featured_profile_eligibility', c).catch((e) => `FAIL ${e.message}`)));
  }
  // team_members role values / matches columns
  for (const c of ['team_id', 'user_id', 'role']) {
    out.push(`team_members.${c}: ` + (await probeSelect('team_members', c).catch((e) => `FAIL ${e.message}`)));
  }
  for (const c of ['team_a', 'team_b']) {
    out.push(`matches.${c}: ` + (await probeSelect('matches', c).catch((e) => `FAIL ${e.message}`)));
  }
  const text = out.join('\n');
  console.log(text);
  fs.writeFileSync(path.join(__dirname, 'col-probe.txt'), text, 'utf8');
})();
