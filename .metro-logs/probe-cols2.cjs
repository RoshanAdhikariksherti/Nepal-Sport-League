const fs = require('fs');
const path = require('path');

function readEnv(name) {
  const env = fs.readFileSync(path.join(__dirname, '..', '.env'), 'utf8');
  return env.match(new RegExp('^' + name + '=(.*)$', 'm'))[1].trim();
}

const url = readEnv('EXPO_PUBLIC_SUPABASE_URL');
const key = readEnv('EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY');

const checks = {
  profiles: ['status', 'email_verified', 'phone_verified', 'display_name', 'avatar_path', 'area', 'id'],
  teams: ['name', 'logo_path', 'sport_id', 'home_area', 'skill', 'deleted_at', 'id'],
  team_stats: ['team_id', 'rating_avg', 'played'],
  user_follows: ['follower_id', 'following_id', 'created_at'],
  team_follows: ['follower_id', 'team_id', 'created_at'],
  referral_attributions: ['inviter_id', 'invitee_id', 'status'],
  referral_badge_definitions: ['key', 'title', 'description', 'icon', 'threshold', 'sort_order'],
  user_badges: ['badge_key'],
};

(async () => {
  const out = [];
  for (const [t, cols] of Object.entries(checks)) {
    for (const c of cols) {
      try {
        const r = await fetch(`${url}/rest/v1/${t}?select=${c}&limit=1`, {
          headers: { apikey: key, Authorization: 'Bearer ' + key },
          signal: AbortSignal.timeout(10000),
        });
        const b = await r.text().catch(() => '');
        out.push(`${t}.${c}: HTTP ${r.status}${r.status >= 400 ? ' ' + b.slice(0, 130) : ''}`);
      } catch (e) {
        out.push(`${t}.${c}: FAIL ${e.name}`);
      }
    }
  }
  const text = out.join('\n');
  console.log(text);
  fs.writeFileSync(path.join(__dirname, 'col-probe2.txt'), text, 'utf8');
})();
