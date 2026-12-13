import { readFileSync, readdirSync } from 'node:fs';
import { join, relative, resolve, sep } from 'node:path';

const root = resolve(import.meta.dirname, '..');
const appRoot = join(root, 'src', 'app');
const docsRoot = join(root, 'docs', 'qa');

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

const errors = [];
const routeFiles = walk(appRoot)
  .filter((path) => /\.tsx?$/.test(path))
  .filter((path) => !['_layout.tsx', '_layout.ts', '+not-found.tsx', '+not-found.ts'].includes(path.split(sep).at(-1)))
  .map((path) => relative(root, path).split(sep).join('/'))
  .sort();

const routeInventory = readFileSync(join(docsRoot, 'SCREEN_INVENTORY.md'), 'utf8');
const screenResults = readFileSync(join(docsRoot, 'SCREEN_BY_SCREEN_RESULTS.md'), 'utf8');
const featureInventory = readFileSync(join(docsRoot, 'FEATURE_INVENTORY.md'), 'utf8');
const summary = readFileSync(join(docsRoot, 'NSL_QA_SUMMARY.md'), 'utf8');

const inventoryRows = [...routeInventory.matchAll(/^- \*\*(SCR-\d+)\*\* `([^`]+)`/gm)];
const resultRows = [...screenResults.matchAll(/^\| (SCR-\d+) \| `([^`]+)` \| (NOT EXECUTED|BLOCKED|PARTIALLY TESTED|PASSED) \|/gm)];
const featureRows = [...featureInventory.matchAll(/^\| (FT-\d+) \|/gm)];

for (const [label, ids] of [
  ['Screen inventory IDs', inventoryRows.map((row) => row[1])],
  ['Screen result IDs', resultRows.map((row) => row[1])],
  ['Feature IDs', featureRows.map((row) => row[1])],
]) {
  const repeated = duplicates(ids);
  if (repeated.length) errors.push(`${label} contain duplicates: ${repeated.join(', ')}`);
}

compare('Route inventory', new Set(routeFiles), new Set(inventoryRows.map((row) => row[2])), errors);
compare('Screen result tracker', new Set(routeFiles), new Set(resultRows.map((row) => row[2])), errors);

const expectedFeatureIds = Array.from({ length: featureRows.length }, (_, index) => `FT-${String(index + 1).padStart(3, '0')}`);
compare('Feature ID sequence', new Set(expectedFeatureIds), new Set(featureRows.map((row) => row[1])), errors);

for (const [label, count] of [
  ['Routed screens', routeFiles.length],
  ['Feature targets', featureRows.length],
]) {
  const expression = label === 'Routed screens'
    ? /Screens\/routes discovered: (\d+)/
    : /Feature targets: (\d+)/;
  const match = summary.match(expression);
  if (!match || Number(match[1]) !== count) {
    errors.push(`QA summary ${label.toLowerCase()} count must be ${count}.`);
  }
}

if (errors.length) {
  console.error(`QA inventory check failed:\n- ${errors.join('\n- ')}`);
  process.exitCode = 1;
} else {
  console.log(`QA inventory check passed: ${routeFiles.length} routes and ${featureRows.length} feature targets are complete and unique.`);
}
