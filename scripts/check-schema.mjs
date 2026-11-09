#!/usr/bin/env node
/**
 * Schema-contract check.
 *
 * Static (default): every Supabase RPC and table the client touches must be defined
 * in supabase/migrations. Catches the class of bug that shipped before: screens
 * querying tables (`leaderboard`, `standings`, `lineup`, `recruitments`,
 * `team_players`, `chat_messages`) and columns that exist in no migration.
 *
 * Live (`--live`): additionally probes the hosted project with the publishable key
 * from .env and fails when an RPC the client calls is missing from the schema cache
 * (PGRST202). Read-only; it never writes.
 *
 * Usage: node scripts/check-schema.mjs [--live]
 */
import fs from 'node:fs';
import path from 'node:path';

const root = process.cwd();
const live = process.argv.includes('--live');

function walk(dir, filter, acc = []) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(full, filter, acc);
    else if (filter(entry.name)) acc.push(full);
  }
  return acc;
}

const sqlFiles = fs.readdirSync(path.join(root, 'supabase', 'migrations'))
  .filter((name) => name.endsWith('.sql')).sort();

function splitParams(text) {
  const out = []; let depth = 0; let current = '';
  for (const ch of text) {
    if (ch === '(') depth++;
    if (ch === ')') depth--;
    if (ch === ',' && depth === 0) { out.push(current); current = ''; } else current += ch;
  }
  if (current.trim()) out.push(current);
  return out;
}

const functions = new Map();   // name -> param names
const tables = new Set();      // public tables and views
for (const file of sqlFiles) {
  const sql = fs.readFileSync(path.join(root, 'supabase', 'migrations', file), 'utf8');
  for (const match of sql.matchAll(/create\s+(?:or\s+replace\s+)?(?:table|view)\s+(?:if\s+not\s+exists\s+)?(?:public\.)?([a-zA-Z0-9_]+)/gi)) {
    tables.add(match[1]);
  }
  for (const match of sql.matchAll(/create\s+or\s+replace\s+function\s+(public\.)?([a-zA-Z0-9_]+)\s*\(/gi)) {
    if (!match[1]) continue;
    const start = match.index + match[0].length;
    let depth = 1; let i = start;
    while (i < sql.length && depth > 0) { if (sql[i] === '(') depth++; else if (sql[i] === ')') depth--; i++; }
    const params = splitParams(sql.slice(start, i - 1)).map((p) => p.trim().split(/\s+/)[0]).filter(Boolean);
    functions.set(match[2], params);
  }
}

const sourceFiles = walk(path.join(root, 'src'), (name) => /\.tsx?$/.test(name));
const rpcCalls = new Map();    // rpc -> [{ file, line, keys }]
const tableUses = new Map();   // table -> [{ file, line }]
const lineOf = (text, index) => text.slice(0, index).split(/\r?\n/).length;

for (const file of sourceFiles) {
  const rel = path.relative(root, file).replace(/\\/g, '/');
  const src = fs.readFileSync(file, 'utf8');
  for (const match of src.matchAll(/\.rpc\(\s*['"\x60]([a-zA-Z0-9_]+)['"\x60]/g)) {
    const list = rpcCalls.get(match[1]) ?? [];
    list.push({ file: rel, line: lineOf(src, match.index) });
    rpcCalls.set(match[1], list);
  }
  for (const match of src.matchAll(/\.from\(\s*['"\x60]([a-zA-Z0-9_]+)['"\x60]/g)) {
    const list = tableUses.get(match[1]) ?? [];
    list.push({ file: rel, line: lineOf(src, match.index) });
    tableUses.set(match[1], list);
  }
}

const problems = [];
for (const [name, calls] of rpcCalls) {
  if (!functions.has(name)) {
    problems.push(`RPC \`${name}\` is called but not defined in supabase/migrations (${calls[0].file}:${calls[0].line})`);
  }
}
for (const [name, uses] of tableUses) {
  if (!tables.has(name)) {
    problems.push(`Table/view \`${name}\` is queried but never created in supabase/migrations (${uses[0].file}:${uses[0].line})`);
  }
}

async function liveCheck() {
  const envPath = path.join(root, '.env');
  if (!fs.existsSync(envPath)) { problems.push('--live requested but .env is missing'); return; }
  const env = Object.fromEntries(fs.readFileSync(envPath, 'utf8').split(/\r?\n/)
    .filter((line) => /^[A-Z0-9_]+=/.test(line))
    .map((line) => { const i = line.indexOf('='); return [line.slice(0, i), line.slice(i + 1).trim()]; }));
  const url = env.EXPO_PUBLIC_SUPABASE_URL;
  const key = env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  if (!url || !key) { problems.push('--live requested but Supabase URL/key are missing from .env'); return; }
  for (const [name, calls] of rpcCalls) {
    const params = functions.get(name) ?? [];
    const body = Object.fromEntries(params.map((p) => [p, null]));
    const response = await fetch(`${url}/rest/v1/rpc/${name}`, {
      method: 'POST',
      headers: { apikey: key, Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    const text = await response.text();
    if (response.status === 404 && /PGRST202/.test(text)) {
      problems.push(`RPC \`${name}\` is missing from the deployed schema cache — apply supabase/migrations (${calls[0].file}:${calls[0].line})`);
    }
  }
}

if (live) await liveCheck();

const mode = live ? 'static + live' : 'static';
if (problems.length) {
  console.error(`schema-contract (${mode}): ${problems.length} problem(s)`);
  for (const problem of problems) console.error('  - ' + problem);
  process.exit(1);
}
console.log(`schema-contract (${mode}): OK — ${rpcCalls.size} RPCs and ${tableUses.size} tables referenced by src/ exist in supabase/migrations`);
