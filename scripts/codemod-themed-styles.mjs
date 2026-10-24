/**
 * Codemod: move module-scope `const styles = StyleSheet.create({ ... })` that
 * reference `colors.*` into the component as a useMemo keyed on useThemeColors().
 *
 * Run: node scripts/codemod-themed-styles.mjs
 */
import fs from 'node:fs';
import path from 'node:path';

const ROOTS = ['src/app', 'src/components'];

function walk(dir, out = []) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(full, out);
    else if (/\.(tsx|ts)$/.test(entry.name)) out.push(full);
  }
  return out;
}

/** Extract the balanced block starting at `start` (index of '{'), up to and including its matching '}'. */
function extractBalanced(src, start) {
  let depth = 0;
  for (let i = start; i < src.length; i++) {
    if (src[i] === '{') depth++;
    else if (src[i] === '}') {
      depth--;
      if (depth === 0) {
        return { text: src.slice(start, i + 1), closeIdx: i };
      }
    }
  }
  return null;
}

/** Find `const styles = StyleSheet.create(` and return its full statement. */
function findStylesStatement(src) {
  const re = /const\s+styles\s*=\s*StyleSheet\.create\s*\(/g;
  let m;
  while ((m = re.exec(src))) {
    const braceIdx = src.indexOf('{', m.index + m[0].length - 1);
    if (braceIdx === -1) continue;
    const extracted = extractBalanced(src, braceIdx);
    if (!extracted) continue;
    // Statement extends past the closing '}' through optional ')' and ';'
    let end = extracted.closeIdx + 1;
    while (end < src.length && /\s/.test(src[end])) end++;
    if (src[end] === ')') end++;
    if (src[end] === ';') end++;
    return {
      start: m.index,
      end,
      statement: src.slice(m.index, end),
      body: extracted.text, // '{ ... }' only
    };
  }
  return null;
}

function ensureNamedImport(src, module, name) {
  const re = new RegExp(`import\\s*\\{([^}]*)\\}\\s*from\\s*'${module.replace('/', '\\/')}';?`);
  const m = src.match(re);
  if (m) {
    if (new RegExp(`\\b${name}\\b`).test(m[1])) return src;
    const parts = m[1].split(',').map((s) => s.trim()).filter(Boolean);
    parts.push(name);
    return src.replace(m[0], `import { ${parts.join(', ')} } from '${module}';`);
  }
  // Insert a new import after the last existing import
  const lines = src.split('\n');
  let lastImport = -1;
  for (let i = 0; i < lines.length; i++) {
    if (/^import\s/.test(lines[i])) lastImport = i;
  }
  lines.splice(lastImport + 1, 0, `import { ${name} } from '${module}';`);
  return lines.join('\n');
}

function removeColorsFromTokensImport(src) {
  // If colors is still referenced (other than the import itself), keep it.
  const importRe = /import\s*\{([^}]*)\}\s*from\s*'@\/theme\/tokens';?/;
  const m = src.match(importRe);
  if (!m) return src;
  if (!/\bcolors\b/.test(m[1])) return src;

  // Ignore the injected `const colors = useThemeColors();` declarations.
  const withoutImport = src
    .replace(m[0], '')
    .replace(/^\s*const colors = useThemeColors\(\);\s*$/gm, '');
  const refRe = /(?<![\w$])colors(?![\w$])/g;
  const refs = withoutImport.match(refRe);
  if (refs && refs.length > 0) return src; // still needed elsewhere

  const parts = m[1]
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean)
    .filter((p) => {
      const base = p.replace(/^type\s+/, '').split(/\s+as\s+/)[0].trim();
      return base !== 'colors';
    });
  if (parts.length === 0) return withoutImport.replace(/\n{2,}/g, '\n');
  return src.replace(m[0], `import { ${parts.join(', ')} } from '@/theme/tokens';`);
}

function findComponentBodyStart(src) {
  const patterns = [
    /export\s+default\s+function\s+[A-Za-z0-9_]+\s*(?:<[^>]*>)?\s*\([^)]*\)\s*(?::\s*[^{]+)?\s*\{/,
    /export\s+default\s+function\s+[A-Za-z0-9_]+\s*\(\)\s*\{/,
    /export\s+function\s+[A-Za-z0-9_]+\s*(?:<[^>]*>)?\s*\([^)]*\)\s*(?::\s*[^{]+)?\s*\{/,
    /function\s+[A-Za-z0-9_]+\s*(?:<[^>]*>)?\s*\([^)]*\)\s*(?::\s*[^{]+)?\s*\{/,
  ];
  for (const re of patterns) {
    const m = src.match(re);
    if (m) return { index: m.index + m[0].length, header: m[0] };
  }
  return null;
}

let changed = 0;
let skipped = [];
// `node scripts/codemod-themed-styles.mjs <file...>` limits the run to given files.
const cliFiles = process.argv.slice(2).filter((a) => !a.startsWith('-'));
const files = cliFiles.length
  ? cliFiles.filter((f) => fs.existsSync(f))
  : ROOTS.flatMap((r) => (fs.existsSync(r) ? walk(r) : []));

for (const file of files) {
  const original = fs.readFileSync(file, 'utf8');
  let src = original;

  if (/const styles = useMemo\(/.test(src)) continue; // already converted
  if (!/from\s*'@\/theme\/tokens'/.test(src)) continue;
  const stylesInfo = findStylesStatement(src);
  if (!stylesInfo) continue;
  if (!/colors\./.test(stylesInfo.body)) continue;

  // Remove the module-scope styles statement FIRST so insert indexes stay valid.
  src = src.slice(0, stylesInfo.start) + src.slice(stylesInfo.end);
  src = src.replace(/\n{3,}/g, '\n\n');

  // Locate the component AFTER removal.
  const comp = findComponentBodyStart(src);
  if (!comp) {
    skipped.push(`${file} (no component)`);
    continue;
  }

  // Build the in-component snippet from the original body.
  const createCall = `StyleSheet.create(${stylesInfo.body})`;
  const injected =
    `\n  const colors = useThemeColors();` +
    `\n  const styles = useMemo(() => ${createCall}, [colors]);\n`;

  // Inject into the component body
  src = src.slice(0, comp.index) + injected + src.slice(comp.index);

  // Ensure imports
  src = ensureNamedImport(src, 'react', 'useMemo');
  src = ensureNamedImport(src, '@/theme/theme-context', 'useThemeColors');
  src = removeColorsFromTokensImport(src);

  if (src === original) continue;
  fs.writeFileSync(file, src, 'utf8');
  changed++;
  console.log(`OK   ${file}`);
}

console.log(`\nDone. Changed: ${changed}`);
if (skipped.length) {
  console.log('Skipped:');
  skipped.forEach((s) => console.log(`  - ${s}`));
}
