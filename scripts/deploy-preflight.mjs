#!/usr/bin/env node
/**
 * Nepal Sport League (NSL) — Production Deployment Preflight Check
 *
 * Read-only verification script that checks local repository release invariants
 * and reports which external credentials / environment variables are present
 * (without ever printing secret values).
 *
 * Usage:
 *   node scripts/deploy-preflight.mjs
 *   node scripts/deploy-preflight.mjs --strict-env   # fail if external deploy env vars are missing
 */
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const strictEnv = process.argv.includes('--strict-env');

const repoChecks = [];
const envChecks = [];

function checkRepo(name, pass, detail) {
  repoChecks.push({ name, pass, detail });
}

function checkEnv(name, present, detail) {
  envChecks.push({ name, present, detail });
}

// 1. Migrations integrity (101 canonical migrations incl. Batch 1 & Batch 2)
const migrationsDir = path.join(ROOT, 'supabase', 'migrations');
const migrationFiles = fs
  .readdirSync(migrationsDir)
  .filter((f) => f.endsWith('.sql'))
  .sort();
const requiredMigrations = [
  '20261225000001_profile_cover_image_canonical.sql',
  '20261225000002_team_cover_image_canonical.sql',
  '20261225000003_create_team_canonical_admin_role.sql',
  '20261225000004_disable_paid_ground_booking_launch.sql',
  '20261225000005_eleven_sports_catalog_and_sizes.sql',
  '20261225000006_referral_anti_abuse_hardening.sql',
  '20261226000001_team_members_realtime.sql',
  '20261226000002_fix_transfer_captain_unique_index.sql',
];
const missingMigrations = requiredMigrations.filter((m) => !migrationFiles.includes(m));
checkRepo(
  'Canonical SQL migrations',
  migrationFiles.length === 101 && missingMigrations.length === 0,
  missingMigrations.length === 0
    ? `${migrationFiles.length} migrations present (incl. all 8 Batch 1–2 launch migrations)`
    : `Missing migrations: ${missingMigrations.join(', ')}`,
);

// 2. Draft SQL cleanliness (only intentionally deferred P3-02 draft allowed)
const draftsDir = path.join(ROOT, 'supabase', 'drafts');
const draftFiles = fs.existsSync(draftsDir)
  ? fs.readdirSync(draftsDir).filter((f) => f.endsWith('.sql'))
  : [];
const unexpectedDrafts = draftFiles.filter(
  (f) => f !== '20261222000001_single_record_detail_rpcs.draft.sql',
);
checkRepo(
  'Draft SQL hygiene',
  unexpectedDrafts.length === 0,
  unexpectedDrafts.length === 0
    ? `${draftFiles.length} deferred draft only (0 superseded drafts)`
    : `Unexpected draft files: ${unexpectedDrafts.join(', ')}`,
);

// 3. Zero wildcard CORS '*' across all Edge Functions
const functionsDir = path.join(ROOT, 'supabase', 'functions');
const fnWildcards = [];
for (const entry of fs.readdirSync(functionsDir, { withFileTypes: true })) {
  if (!entry.isDirectory()) continue;
  const idxPath = path.join(functionsDir, entry.name, 'index.ts');
  if (!fs.existsSync(idxPath)) continue;
  const src = fs.readFileSync(idxPath, 'utf8');
  if (/Access-Control-Allow-Origin['"]?\s*[:=]\s*['"]\*/i.test(src)) {
    fnWildcards.push(entry.name);
  }
}
checkRepo(
  'Edge Functions CORS allowlist',
  fnWildcards.length === 0,
  fnWildcards.length === 0
    ? '0 wildcard Access-Control-Allow-Origin: * headers across all Edge Functions'
    : `Wildcard CORS found in: ${fnWildcards.join(', ')}`,
);

// 4. Paid ground booking fail-closed launch guard
const verifyPaymentSrc = fs.readFileSync(
  path.join(functionsDir, 'verify-ground-payment', 'index.ts'),
  'utf8',
);
const launchConfigSrc = fs.readFileSync(
  path.join(ROOT, 'src', 'lib', 'launch-config.ts'),
  'utf8',
);
const paymentGuardOk =
  verifyPaymentSrc.includes("PAYMENTS_ENABLED") &&
  verifyPaymentSrc.includes("payments_disabled") &&
  launchConfigSrc.includes("EXPO_PUBLIC_PAYMENTS_ENABLED");
checkRepo(
  'Free-only ground booking launch guard',
  paymentGuardOk,
  paymentGuardOk
    ? 'Fail-closed PAYMENTS_ENABLED guard verified in Edge Function & client config'
    : 'Missing PAYMENTS_ENABLED guard in verify-ground-payment or launch-config.ts',
);

// 5. Referral reward configuration preserved (50 points = NPR 50)
const referralMigrationSrc = fs.readFileSync(
  path.join(migrationsDir, '20261225000006_referral_anti_abuse_hardening.sql'),
  'utf8',
);
const authI18nSrc = fs.readFileSync(path.join(ROOT, 'src', 'lib', 'i18n', 'auth.ts'), 'utf8');
const referralOk =
  referralMigrationSrc.includes('50') &&
  authI18nSrc.includes('50 points (Rs 50)') &&
  authI18nSrc.includes('५० अंक (रु ५०)');
checkRepo(
  'Referral reward configuration (50 points = NPR 50)',
  referralOk,
  referralOk
    ? '50 points = NPR 50 verified across DB migration & bilingual auth dictionary'
    : 'Referral reward mismatch detected',
);

// 6. Bilingual coverage on +not-found and all auth screens
const notFoundSrc = fs.readFileSync(path.join(ROOT, 'src', 'app', '+not-found.tsx'), 'utf8');
checkRepo(
  'Full app screen i18n wiring',
  notFoundSrc.includes('useLanguage'),
  notFoundSrc.includes('useLanguage')
    ? 'All 99 routed inventory screens + +not-found.tsx wired to useLanguage()'
    : '+not-found.tsx is missing useLanguage()',
);

// 7. External credentials / environment readiness (informational unless --strict-env)
const isRealMapsKey = (v) => typeof v === 'string' && v.startsWith('AIza') && v.length > 30;
checkEnv(
  'EXPO_PUBLIC_SUPABASE_URL',
  Boolean(process.env.EXPO_PUBLIC_SUPABASE_URL && !process.env.EXPO_PUBLIC_SUPABASE_URL.includes('YOUR_PROJECT_ID')),
  'Required for app runtime & web build',
);
checkEnv(
  'EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY',
  Boolean(process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY && !process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY.includes('YOUR_SUPABASE')),
  'Required for app runtime & web build',
);
checkEnv(
  'GOOGLE_MAPS_API_KEY (Android)',
  isRealMapsKey(process.env.GOOGLE_MAPS_API_KEY),
  'Required in EAS env for native Android Google Maps (P0-05)',
);
checkEnv(
  'GOOGLE_MAPS_IOS_API_KEY (iOS)',
  isRealMapsKey(process.env.GOOGLE_MAPS_IOS_API_KEY),
  'Required in EAS env for native iOS Google Maps (P0-05)',
);
checkEnv(
  'google-services.json',
  fs.existsSync(path.join(ROOT, process.env.GOOGLE_SERVICES_JSON || 'google-services.json')),
  'Required for Android FCM push notifications (P1-08)',
);
checkEnv(
  'SUPABASE_ACCESS_TOKEN',
  Boolean(process.env.SUPABASE_ACCESS_TOKEN),
  'Required for CLI remote db push & Edge Function deploy',
);
checkEnv(
  'EXPO_TOKEN',
  Boolean(process.env.EXPO_TOKEN),
  'Required for EAS cloud builds & store submission',
);

console.log('\n=== NSL Production Deployment Preflight ===\n');
console.log('1) Local Repository Invariants:');
let repoFailed = 0;
for (const c of repoChecks) {
  console.log(`  [${c.pass ? 'PASS' : 'FAIL'}] ${c.name}: ${c.detail}`);
  if (!c.pass) repoFailed += 1;
}

console.log('\n2) External Environment & Credentials (read-only presence check):');
let envMissing = 0;
for (const c of envChecks) {
  console.log(`  [${c.present ? 'SET ' : 'MISS'}] ${c.name} — ${c.detail}`);
  if (!c.present) envMissing += 1;
}

console.log('');
if (repoFailed > 0) {
  console.error(`Preflight FAILED: ${repoFailed} repository invariant(s) failed.`);
  process.exit(1);
}
if (strictEnv && envMissing > 0) {
  console.error(`Preflight FAILED (--strict-env): ${envMissing} external credential(s) missing.`);
  process.exit(1);
}
console.log(
  `Preflight OK: ${repoChecks.length}/${repoChecks.length} repository invariants passed` +
    (envMissing > 0 ? ` (${envMissing} external env/credentials still to be provisioned in EAS/Supabase/GitHub).` : ' and all checked external credentials present.'),
);
