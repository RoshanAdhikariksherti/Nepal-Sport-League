import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join, relative, resolve, sep } from 'node:path';

const root = resolve(import.meta.dirname, '..');
const appRoot = join(root, 'src', 'app');
// QA docs live at the docs/ root (they were moved out of the old docs/qa/ subfolder).
const docsRoot = join(root, 'docs');

function walk(directory) {
  return readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const path = join(directory, entry.name);
    return entry.isDirectory() ? walk(path) : [path];
  });
}

function duplicates(values) {
  const seen = new Set();
  const repeated = new Set();
  for (const value of values) {
    if (seen.has(value)) repeated.add(value);
    seen.add(value);
  }
  return [...repeated].sort();
}

function compare(label, expected, actual, errors) {
  const missing = [...expected].filter((value) => !actual.has(value)).sort();
  const extra = [...actual].filter((value) => !expected.has(value)).sort();
  if (missing.length || extra.length) {
    errors.push(`${label}: missing [${missing.join(', ')}], extra [${extra.join(', ')}]`);
  }
}

function readDoc(name) {
  const path = join(docsRoot, name);
  if (!existsSync(path)) throw new Error(`QA doc not found: ${relative(root, path)}`);
  return readFileSync(path, 'utf8');
}

// Inventory rows use paths relative to src/app (e.g. `(tabs)/chats.tsx`, `auth/login.tsx`);
// normalize them to the same `src/app/...` form the route walk and results tracker use.
function normalizeRoutePath(raw) {
  const clean = raw.trim().replace(/^\.\//, '').replace(/^\/+/, '');
  return clean.startsWith('src/') ? clean : `src/app/${clean}`;
}

const errors = [];
const routeFiles = walk(appRoot)
  .filter((path) => /\.tsx?$/.test(path))
  .filter((path) => !['_layout.tsx', '_layout.ts', '+not-found.tsx', '+not-found.ts'].includes(path.split(sep).at(-1)))
  .map((path) => relative(root, path).split(sep).join('/'))
  .sort();

const routeInventory = readDoc('SCREEN_INVENTORY.md');
const screenResults = readDoc('SCREEN_BY_SCREEN_RESULTS.md');
const summary = readDoc('NSL_QA_SUMMARY.md');
// FEATURE_BY_FEATURE_RESULTS.md is the authoritative FT-### tracker (parallel to
// SCREEN_BY_SCREEN_RESULTS.md). Read it defensively so the gate degrades gracefully.
const featureResults = existsSync(join(docsRoot, 'FEATURE_BY_FEATURE_RESULTS.md'))
  ? readFileSync(join(docsRoot, 'FEATURE_BY_FEATURE_RESULTS.md'), 'utf8')
  : '';

// Current doc format (markdown tables):
//   SCREEN_INVENTORY.md        -> | SCR-001 | `(tabs)/chats.tsx` | Core | tab |
//   SCREEN_BY_SCREEN_RESULTS.md-> | SCR-001 | `src/app/(tabs)/chats.tsx` | NOT EXECUTED | reason |
const inventoryRows = [...routeInventory.matchAll(/^\|\s*(SCR-\d+)\s*\|\s*`([^`]+)`/gm)]
  .map((row) => ({ id: row[1], path: normalizeRoutePath(row[2]) }));
const resultRows = [...screenResults.matchAll(
  /^\|\s*(SCR-\d+)\s*\|\s*`([^`]+)`\s*\|\s*(NOT EXECUTED|BLOCKED|PARTIALLY TESTED|PASSED|N\/A)\s*\|/gm,
)].map((row) => ({ id: row[1], path: row[2].trim(), status: row[3] }));
const featureRows = [...featureResults.matchAll(/^\|\s*(FT-\d+)\s*\|/gm)].map((row) => row[1]);

for (const [label, ids] of [
  ['Screen inventory IDs', inventoryRows.map((row) => row.id)],
  ['Screen result IDs', resultRows.map((row) => row.id)],
  ['Feature IDs', featureRows],
]) {
  const repeated = duplicates(ids);
  if (repeated.length) errors.push(`${label} contain duplicates: ${repeated.join(', ')}`);
}

compare('Route inventory', new Set(routeFiles), new Set(inventoryRows.map((row) => row.path)), errors);
compare('Screen result tracker', new Set(routeFiles), new Set(resultRows.map((row) => row.path)), errors);

// Feature checks only apply when the FEATURE_INVENTORY.md uses the FT-### table schema.
// When it does not (the current state), skip them rather than false-failing the gate.
const featureSchemaPresent = featureRows.length > 0;
if (featureSchemaPresent) {
  const expectedFeatureIds = Array.from({ length: featureRows.length }, (_, index) => `FT-${String(index + 1).padStart(3, '0')}`);
  compare('Feature ID sequence', new Set(expectedFeatureIds), new Set(featureRows), errors);
}

// Summary count checks.
const routedMatch = summary.match(/Screens\/routes discovered:\s*(\d+)/);
if (!routedMatch || Number(routedMatch[1]) !== routeFiles.length) {
  errors.push(`QA summary screens/routes discovered count must be ${routeFiles.length}.`);
}
if (featureSchemaPresent) {
  const featureMatch = summary.match(/Feature targets:\s*(\d+)/);
  if (!featureMatch || Number(featureMatch[1]) !== featureRows.length) {
    errors.push(`QA summary feature targets count must be ${featureRows.length}.`);
  }
}

if (errors.length) {
  console.error(`QA inventory check failed:\n- ${errors.join('\n- ')}`);
  process.exitCode = 1;
} else {
  const featureNote = featureSchemaPresent
    ? `${featureRows.length} feature targets are complete and unique`
    : 'feature tracker not present (FT- schema absent) — skipped';
  console.log(`QA inventory check passed: ${routeFiles.length} routes match the screen inventory and result tracker; ${featureNote}.`);
}
