import fs from 'fs';
import path from 'path';

const ROOT = path.resolve(__dirname, '..', '..');

function walkTsx(dir: string): string[] {
  const out: string[] = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      out.push(...walkTsx(full));
    } else if (entry.name.endsWith('.tsx')) {
      out.push(full);
    }
  }
  return out.sort();
}

type JsxTag = {
  name: string;
  closing: boolean;
  selfClose: boolean;
  raw: string;
  line: number;
};

function findScrollContainerTags(source: string): JsxTag[] {
  const tags: JsxTag[] = [];
  const re = /<(\/?)(Screen|Modal|FlatList|SectionList|VirtualizedList|ScrollView)\b/g;
  let match: RegExpExecArray | null;

  while ((match = re.exec(source)) !== null) {
    const start = match.index;
    const closing = Boolean(match[1]);
    const name = match[2];
    let i = re.lastIndex;
    let braceDepth = 0;
    let inString: string | null = null;

    while (i < source.length) {
      const ch = source[i];
      if (inString) {
        if (ch === '\\' && inString !== '`') {
          i += 2;
          continue;
        }
        if (ch === inString) inString = null;
      } else {
        if (ch === '"' || ch === "'" || ch === '`') {
          inString = ch;
        } else if (ch === '{') {
          braceDepth += 1;
        } else if (ch === '}') {
          braceDepth -= 1;
        } else if (ch === '>' && braceDepth === 0) {
          break;
        }
      }
      i += 1;
    }

    const raw = source.slice(start, i + 1);
    const selfClose = !closing && raw.endsWith('/>');
    const line = source.slice(0, start).split('\n').length;
    tags.push({ name, closing, selfClose, raw, line });
  }

  return tags;
}

describe('Phase 3 Batch 3 fixes (P1-06, P2-01, P2-03, P2-08)', () => {
  test('P1-06: no screen or component nests a vertical FlatList/VirtualizedList/ScrollView inside a scrolling Screen or ScrollView', () => {
    const files = [
      ...walkTsx(path.join(ROOT, 'src', 'app')),
      ...walkTsx(path.join(ROOT, 'src', 'components')),
    ];
    const violations: string[] = [];

    for (const file of files) {
      const source = fs.readFileSync(file, 'utf8');
      const tags = findScrollContainerTags(source);
      const stack: { name: string; line: number; scroll: boolean; vert: boolean }[] = [];

      for (const tag of tags) {
        if (tag.closing) {
          for (let i = stack.length - 1; i >= 0; i -= 1) {
            if (stack[i].name === tag.name) {
              stack.splice(i, 1);
              break;
            }
          }
          continue;
        }

        const inModal = stack.some((item) => item.name === 'Modal');
        const openVertScroll = [...stack]
          .reverse()
          .find((item) => (item.name === 'Screen' && item.scroll) || (item.name === 'ScrollView' && item.vert));
        const isHorizontal =
          /\bhorizontal\b/.test(tag.raw) && !/horizontal\s*=\s*\{\s*false\s*\}/.test(tag.raw);

        if (
          !inModal &&
          !isHorizontal &&
          openVertScroll &&
          (tag.name === 'FlatList' ||
            tag.name === 'SectionList' ||
            tag.name === 'VirtualizedList' ||
            tag.name === 'ScrollView')
        ) {
          const rel = path.relative(ROOT, file);
          violations.push(`${rel}: ${tag.name}@L${tag.line} inside ${openVertScroll.name}@L${openVertScroll.line}`);
        }

        if (!tag.selfClose) {
          const scroll = tag.name === 'Screen' ? !/\bscroll\s*=\s*\{\s*false\s*\}/.test(tag.raw) : false;
          const vert = tag.name === 'ScrollView' ? !isHorizontal : false;
          stack.push({ name: tag.name, line: tag.line, scroll, vert });
        }
      }
    }

    expect(violations).toEqual([]);
  });

  test('P2-01: RootLayout mounts ThemeProvider before invoking useTheme() for navigationTheme and StatusBar', () => {
    const layoutSource = fs.readFileSync(path.join(ROOT, 'src', 'app', '_layout.tsx'), 'utf8');

    const rootFnMatch = layoutSource.match(/function RootLayoutContent\(\)\s*\{[\s\S]*?\n\}/);
    expect(rootFnMatch).not.toBeNull();
    const rootFnBody = rootFnMatch![0];

    expect(rootFnBody).not.toMatch(/useTheme\s*\(/);
    expect(rootFnBody).toMatch(/<ThemeProvider>\s*<ThemedAppShell\s*\/>\s*<\/ThemeProvider>/);

    const shellFnMatch = layoutSource.match(/function ThemedAppShell\(\)\s*\{[\s\S]*?\n\}/);
    expect(shellFnMatch).not.toBeNull();
    const shellFnBody = shellFnMatch![0];
    expect(shellFnBody).toMatch(/const\s*\{\s*colors,\s*isDark\s*\}\s*=\s*useTheme\s*\(\)/);
    expect(shellFnBody).toMatch(/dark:\s*isDark/);
    expect(shellFnBody).toMatch(/<StatusBar\s+style=\{isDark\s*\?\s*'light'\s*:\s*'dark'\}\s*\/>/);
  });

  test('P2-03: zero Alert.alert calls remain in any routed screen under src/app/', () => {
    const screenFiles = walkTsx(path.join(ROOT, 'src', 'app'));
    const offenders: string[] = [];

    for (const file of screenFiles) {
      const source = fs.readFileSync(file, 'utf8');
      if (/Alert\.alert\s*\(/.test(source)) {
        offenders.push(path.relative(ROOT, file));
      }
    }

    expect(offenders).toEqual([]);

    const resetScreen = fs.readFileSync(path.join(ROOT, 'src', 'app', 'setnewpasswordscreen.tsx'), 'utf8');
    expect(resetScreen).toMatch(/showToast\.success\(/);
    expect(resetScreen).not.toMatch(/\bAlert\b/);
  });

  test('P2-08: setupprofilescreen has accessibility attributes and auth/callback uses SafeAreaView', () => {
    const setupProfile = fs.readFileSync(path.join(ROOT, 'src', 'app', 'setupprofilescreen.tsx'), 'utf8');
    expect(setupProfile).toMatch(/accessibilityRole="progressbar"/);
    expect(setupProfile).toMatch(/accessibilityLabel=/);
    expect(setupProfile).toMatch(/accessibilityLiveRegion="polite"/);

    const authCallback = fs.readFileSync(path.join(ROOT, 'src', 'app', 'auth', 'callback.tsx'), 'utf8');
    expect(authCallback).toMatch(/import\s+\{\s*SafeAreaView\s*\}\s+from\s+'react-native-safe-area-context'/);
    expect(authCallback).toMatch(/<SafeAreaView\s+edges=\{\['top',\s*'bottom'\]\}\s+style=\{styles\.container\}>/);
    expect(authCallback).toMatch(/accessibilityLiveRegion="polite"/);
    expect(authCallback).toMatch(/accessibilityLabel=\{t\('auth\.callback\.needAccount'\)\}/);
  });

  test('Batch 1 & Batch 2 local migrations remain intact (>=101 migrations, no unplanned deletions)', () => {
    const migrationFiles = fs
      .readdirSync(path.join(ROOT, 'supabase', 'migrations'))
      .filter((name) => name.endsWith('.sql'));
    expect(migrationFiles.length).toBeGreaterThanOrEqual(101);
    expect(migrationFiles).toContain('20261226000001_team_members_realtime.sql');
    expect(migrationFiles).toContain('20261226000002_fix_transfer_captain_unique_index.sql');
  });
});
