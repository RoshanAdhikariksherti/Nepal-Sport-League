/**
 * Post-codemod cleanup:
 *  1. Merge duplicate `react` imports into a single statement.
 *  2. Drop unused `colors` specifiers from '@/theme/tokens' imports.
 *
 * Driven by `npx eslint src --format json` so it only touches files ESLint
 * actually flagged.
 *
 * Run: node scripts/fixup-theme-imports.mjs
 */
import { execSync } from 'node:child_process';
import fs from 'node:fs';

let lint;
try {
  lint = JSON.parse(execSync('npx eslint src --format json', { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 }));
} catch (err) {
  // eslint exits non-zero when warnings exist; stdout still holds the JSON
  lint = JSON.parse(err.stdout);
}

const files = lint.filter((r) => r.messages.length > 0);

function mergeReactImports(src) {
  const importRe = /^import\s+(.+?)\s+from\s*'react';?$/gm;
  const matches = [...src.matchAll(importRe)];
  if (matches.length <= 1) return src;

  let hasDefault = false;
  const named = new Set();
  for (const m of matches) {
    const clause = m[1].trim();
    const braceIdx = clause.indexOf('{');
    if (braceIdx === -1) {
      // default or namespace import: `React` or `* as React`
      if (/^\*/.test(clause) || /^\w/.test(clause)) hasDefault = true;
      continue;
    }
    const before = clause.slice(0, braceIdx).trim();
    if (before === 'React') hasDefault = true;
    else if (before !== '') hasDefault = true;
    const inner = clause.slice(braceIdx + 1, clause.lastIndexOf('}'));
    for (const part of inner.split(',')) {
      const name = part.trim();
      if (name) named.add(name);
    }
  }

  const sorted = [...named].sort();
  const merged = `import ${hasDefault ? 'React, ' : ''}{ ${sorted.join(', ')} } from 'react';`;

  // Remove all existing react imports, insert merged at the position of the first
  let firstIdx = matches[0].index;
  let removed = 0;
  let out = src;
  for (const m of matches) {
    const start = m.index - removed;
    const end = start + m[0].length;
    const hadNewline = out[end] === '\n';
    out = out.slice(0, start) + out.slice(end + (hadNewline ? 1 : 0));
    removed += m[0].length + (hadNewline ? 1 : 0);
  }
  // Recompute insertion point: first react import was at firstIdx originally;
  // after deletions before it (none — first is earliest) index unchanged.
  out = out.slice(0, firstIdx) + merged + '\n' + out.slice(firstIdx);
  return out;
}

function removeUnusedColorsImport(src, lineNumbers) {
  // lineNumbers are 1-based lines flagged as unused 'colors'
  const importRe = /import\s*\{([^}]*)\}\s*from\s*'@\/theme\/tokens';?/g;
  let out = src;
  let m;
  const toRemove = [];
  while ((m = importRe.exec(src))) {
    // Determine line of this import
    const before = src.slice(0, m.index);
    const line = before.split('\n').length;
    const specLines = lineNumbers.map((l) => l);
    // any flagged line within this import's span?
    const endLine = line + (m[0].split('\n').length - 1);
    const hits = specLines.filter((l) => l >= line && l <= endLine);
    if (hits.length === 0) continue;
    if (!/\bcolors\b/.test(m[1])) continue;
    toRemove.push({ match: m[0], clause: m[1] });
  }
  for (const { match, clause } of toRemove) {
    const parts = clause.split(',').map((s) => s.trim()).filter(Boolean);
    const kept = parts.filter((p) => {
      const base = p.replace(/^type\s+/, '').split(/\s+as\s+/)[0].trim();
      return base !== 'colors';
    });
    if (kept.length === 0) {
      out = out.replace(match + '\n', '');
      out = out.replace(match, '');
    } else {
      out = out.replace(match, `import { ${kept.join(', ')} } from '@/theme/tokens';`);
    }
  }
  return out;
}

let fixedReact = 0;
let fixedColors = 0;

for (const file of files) {
  const filePath = file.filePath;
  if (!/\.(ts|tsx)$/.test(filePath)) continue;
  let src = fs.readFileSync(filePath, 'utf8');
  const orig = src;

  const reactDup = file.messages.some((msg) =>
    /imported multiple times/i.test(msg.message) && /react/i.test(msg.message),
  );
  const unusedColorLines = file.messages
    .filter((msg) => /'colors' is defined but never used/.test(msg.message))
    .map((msg) => msg.line);

  if (reactDup) {
    src = mergeReactImports(src);
    fixedReact++;
  }
  if (unusedColorLines.length) {
    src = removeUnusedColorsImport(src, unusedColorLines);
    fixedColors++;
  }

  if (src !== orig) {
    fs.writeFileSync(filePath, src, 'utf8');
    console.log(`FIX  ${filePath}`);
  }
}

console.log(`\nReact merges: ${fixedReact}, colors-import cleanups: ${fixedColors}`);
