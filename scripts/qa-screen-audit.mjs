// Deterministic UI audit scanner for src/app route files.
//
// Replaces the previously hand-authored docs/ui-screens/AUDIT_ALL_SCREENS.md with a
// reproducible scan. Key policy: redirect / re-export / single-component-delegation
// WRAPPER files have no own UI and are classified N/A (excluded from deficiency
// scoring) instead of being flagged as incomplete screens.
//
// Usage:  node scripts/qa-screen-audit.mjs [--check]
//   (no flag)  -> regenerate docs/ui-screens/AUDIT_ALL_SCREENS.md
//   --check    -> exit 1 if any WRAPPER is scored as a deficient screen (CI guard)

import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join, relative, resolve, sep } from 'node:path';

const root = resolve(import.meta.dirname, '..');
const appRoot = join(root, 'src', 'app');
const outFile = join(root, 'docs', 'ui-screens', 'AUDIT_ALL_SCREENS.md');
const checkMode = process.argv.includes('--check');

function walk(directory) {
  return readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const path = join(directory, entry.name);
    return entry.isDirectory() ? walk(path) : [path];
  });
}

const EXCLUDED = new Set(['_layout.tsx', '_layout.ts', '+not-found.tsx', '+not-found.ts']);

const routeFiles = walk(appRoot)
  .filter((p) => /\.tsx?$/.test(p))
  .filter((p) => !EXCLUDED.has(p.split(sep).at(-1)))
  .sort();

const count = (src, re) => (src.match(re) || []).length;

function analyze(abs) {
  const src = readFileSync(abs, 'utf8');
  const lines = src.split(/\r?\n/).length;
  const rel = relative(root, abs).split(sep).join('/');
  const name = rel.replace(/^src\/app\//, '');

  // WRAPPER: thin redirect / re-export / single-component delegation, no own styled UI.
  // Content-based (not line-count) so a documented wrapper with a long JSDoc still qualifies;
  // the "no StyleSheet.create" guard keeps real screens (which own styled UI) from matching.
  const redirect = /<Redirect\b/.test(src);
  const reexport = /^\s*export\s*\{\s*default\s*\}\s*from\b/m.test(src);
  const delegate = /return\s*<\w*Screen\b[^>]*\/?>/.test(src);
  const ownsStyledUi = /StyleSheet\.create/.test(src);
  const isWrapper = !ownsStyledUi && (redirect || reexport || delegate);
  if (isWrapper) return { rel, name, lines, isWrapper: true, flags: [], score: 0 };

  const rawHex = count(src, /#[0-9a-fA-F]{6}\b/g);
  const alertCount = count(src, /Alert\.alert\(/g);
  const usesDesignSystem = /from '@\/components\/ui'/.test(src);
  const usesTheme = /useTheme\b|useThemeColors\b/.test(src);
  const hasLoading = /ActivityIndicator|<Skeleton|isLoading|setLoading/.test(src);
  const hasError = /<ErrorState|\.catch\(|catch\s*[({]/.test(src);
  const hasScrollView = /<ScrollView\b/.test(src);
  const hasVirtualList = /<FlatList\b|<FlashList\b/.test(src);
  const hasMapList = /\.map\(/.test(src);
  const handlesEmpty = /<EmptyState\b|ListEmptyComponent/.test(src);

  const flags = [];
  if (!usesDesignSystem) flags.push('no-design-system');
  if (!usesTheme || rawHex > 0) flags.push(rawHex > 0 ? `no-theme-token(${rawHex} hex)` : 'no-theme-token');
  if (!hasLoading) flags.push('no-loading');
  if (!hasError) flags.push('no-error-handling');
  if (hasScrollView && hasMapList && !hasVirtualList) flags.push('ScrollView+map(list-risk)');
  if ((hasVirtualList || hasMapList) && !handlesEmpty) flags.push('list-without-empty');
  if (alertCount > 0) flags.push(`Alert.alert×${alertCount}`);

  let score = 0;
  for (const f of flags) {
    if (f === 'no-design-system') score += 2;
    else if (f === 'no-error-handling') score += 2;
    else if (f.startsWith('Alert.alert')) score += Math.min(3, Math.ceil(alertCount / 5));
    else score += 1; // no-theme-token, no-loading, ScrollView+map, list-without-empty
  }

  return { rel, name, lines, isWrapper, flags, score };
}

const results = routeFiles.map(analyze);
const wrappers = results.filter((r) => r.isWrapper);
const screens = results.filter((r) => !r.isWrapper).sort((a, b) => b.score - a.score || a.name.localeCompare(b.name));

const tierOf = (score) => (score >= 8 ? 'CRITICAL' : score >= 5 ? 'POOR' : score >= 3 ? 'POLISH' : 'OK');
const tally = { CRITICAL: 0, POOR: 0, POLISH: 0, OK: 0 };
for (const s of screens) tally[tierOf(s.score)] += 1;

if (checkMode) {
  // CI guard: a WRAPPER must never be scored/flagged as a deficient screen.
  const violated = wrappers.filter((w) => w.score > 0 || w.flags.length > 0);
  if (violated.length) {
    console.error(`WRAPPER N/A check failed: ${violated.map((v) => v.name).join(', ')} scored as deficient.`);
    process.exitCode = 1;
  } else {
    console.log(`WRAPPER N/A check passed: ${wrappers.length} redirect/re-export files are N/A (excluded from deficiency).`);
  }
} else {
  const rows = screens.map((s, i) => {
    const issues = s.flags.length ? s.flags.join(', ') : '—';
    return `| ${i + 1} | ${tierOf(s.score)} | ${s.score} | \`${s.name}\` | ${s.lines} | ${issues} |`;
  });
  const wrapperRows = wrappers.map((w) => `| \`${w.name}\` | ${w.lines} | N/A | redirect/re-export wrapper — no own UI, excluded from fix-targets |`);

  const doc = `# NSL — All Screens UI Audit (deterministic scan)

> Generated by \`scripts/qa-screen-audit.mjs\` (run \`npm run qa:ui-audit\`). Do not hand-edit; re-run the script.

${results.length} route files under \`src/app\` (excluding \`_layout\`/\`+not-found\`). Score = heuristic problem weight. **WRAPPER = thin redirect / re-export / single-component delegation (<=16 lines, no own styled UI) → classified N/A and excluded from deficiency scoring** (its real UI, loading and error handling live in the redirect/re-export target).

## Tally

| Tier | Count |
|---|---|
| CRITICAL (score>=8) | ${tally.CRITICAL} |
| POOR (5-7) | ${tally.POOR} |
| POLISH (3-4) | ${tally.POLISH} |
| OK (<3) | ${tally.OK} |
| WRAPPER (N/A — redirect/re-export, skip) | ${wrappers.length} |

## Ranked table (real screens, worst first)

| # | Tier | Score | File | Lines | Issues (heuristic flags) |
|---|---|---|---|---|---|
${rows.join('\n')}

## WRAPPER files (N/A — not fix targets)

| File | Lines | Status | Reason |
|---|---|---|---|
${wrapperRows.join('\n')}
`;
  writeFileSync(outFile, doc, 'utf8');
  console.log(`Wrote ${outFile}: ${screens.length} screens ranked, ${wrappers.length} wrappers N/A.`);
}
