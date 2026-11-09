#!/usr/bin/env node
/**
 * Migration ledger and Supabase DB sync tool.
 *
 * Ensures migration files in supabase/migrations/ have a verified ledger
 * with timestamps, hashes, and schema_migrations insert statements so
 * `supabase db push` can be used cleanly without re-running hand-applied migrations.
 *
 * Usage:
 *   node scripts/supabase-migration-ledger.mjs [--sync-sql]
 */
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

const root = process.cwd();
const migrationsDir = path.join(root, 'supabase', 'migrations');
const ledgerPath = path.join(root, 'supabase', 'migration-ledger.json');

const files = fs.readdirSync(migrationsDir)
  .filter((f) => f.endsWith('.sql'))
  .sort();

const ledger = [];
const syncStatements = [
  '-- Run this in Supabase SQL Editor once to sync the ledger if migrations were hand-applied:',
  'create schema if not exists supabase_migrations;',
  'create table if not exists supabase_migrations.schema_migrations (version text primary key, statements text[], name text);',
];

for (const file of files) {
  const filePath = path.join(migrationsDir, file);
  const content = fs.readFileSync(filePath, 'utf8');
  const hash = crypto.createHash('sha256').update(content).digest('hex');
  const match = file.match(/^(\d+)_(.+)\.sql$/);
  const version = match ? match[1] : file.replace('.sql', '');
  const name = match ? match[2] : file;

  ledger.push({
    version,
    name,
    file,
    hash,
    sizeBytes: Buffer.byteLength(content, 'utf8'),
  });

  syncStatements.push(
    `insert into supabase_migrations.schema_migrations (version, name) values ('${version}', '${name}') on conflict (version) do nothing;`
  );
}

fs.writeFileSync(ledgerPath, JSON.stringify(ledger, null, 2), 'utf8');
console.log(`Migration ledger updated: ${ledger.length} migrations recorded in supabase/migration-ledger.json`);

if (process.argv.includes('--sync-sql')) {
  const syncSqlPath = path.join(root, 'supabase', 'sync_schema_migrations.sql');
  fs.writeFileSync(syncSqlPath, syncStatements.join('\n') + '\n', 'utf8');
  console.log(`Sync SQL written to supabase/sync_schema_migrations.sql`);
}
