// Audit helper — not part of the app, not committed.
// Creates (or resets) one throwaway demo auth user on the NSL project via the
// admin API, writes audit/session.json so the browser can be pre-seeded, and
// prints the profile row the demo user will see.
//
//   node audit/seed-session.mjs
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { execFileSync } from 'child_process';

const here = path.dirname(fileURLToPath(import.meta.url));
const env = fs.readFileSync(path.resolve(here, '../.env'), 'utf8');
const url = /EXPO_PUBLIC_SUPABASE_URL=(.*)/.exec(env)[1].trim();
const anonKey = /EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY=(.*)/.exec(env)[1].trim();

function serviceRole() {
  const out = execFileSync('npx', ['supabase', 'projects', 'api-keys', '--project-ref', 'hqpaaswzpgpaqgttacam'], {
    encoding: 'utf8',
    shell: true,
    cwd: path.resolve(here, '..'),
  });
  // Rows look like `service_role | eyJ...` (padded to 2+ spaces when piped).
  const line = out.split('\n').find((l) => l.includes('service_role'));
  const token = line.split('|').map((c) => c.trim()).pop();
  if (!token) throw new Error('service_role key not found in CLI output');
  return token;
}

const sr = serviceRole();
const email = process.env.AUDIT_EMAIL || 'ux.audit.demo@example.com';
const password = process.env.AUDIT_PASSWORD || 'UxAudit-Demo-2026!';

async function admin(method, p, body) {
  return fetch(`${url}/auth/v1/admin/${p}`, {
    method,
    headers: { apikey: sr, Authorization: `Bearer ${sr}`, 'Content-Type': 'application/json' },
    body: body ? JSON.stringify(body) : undefined,
  });
}

// Find or create.
let user = null;
const list = await fetch(`${url}/auth/v1/admin/users?per_page=200`, {
  headers: { apikey: sr, Authorization: `Bearer ${sr}` },
});
if (list.ok) {
  const page = await list.json();
  user = page.users?.find((u) => u.email === email) ?? null;
}
if (!user) {
  const created = await admin('POST', 'users', { email, password, email_confirm: true });
  user = created.ok ? await created.json() : null;
  if (!user) throw new Error(`create user failed ${created.status}: ${await created.text()}`);
  console.log('created demo auth user');
} else {
  await admin('PUT', `users/${user.id}`, { password, email_confirm: true });
  console.log('reusing demo auth user', user.id);
}

const res = await fetch(`${url}/auth/v1/token?grant_type=password`, {
  method: 'POST',
  headers: { apikey: anonKey, 'Content-Type': 'application/json' },
  body: JSON.stringify({ email, password }),
});
const body = await res.json();
if (!res.ok) throw new Error(`sign-in failed ${res.status}: ${JSON.stringify(body).slice(0, 300)}`);

const session = {
  access_token: body.access_token,
  refresh_token: body.refresh_token,
  token_type: body.token_type,
  expires_in: body.expires_in,
  expires_at: body.expires_at,
  user: body.user,
};
fs.writeFileSync(path.join(here, 'session.json'), JSON.stringify(session));
fs.writeFileSync(path.join(here, 'creds.json'), JSON.stringify({ email, password }, null, 2));
console.log('wrote audit/session.json for', body.user.email, body.user.id);
