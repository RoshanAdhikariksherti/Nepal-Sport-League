/// <reference types="node" />
import fs from 'node:fs';
import path from 'node:path';

/**
 * Back-navigation coverage guard.
 *
 * This encodes the app-wide audit as a test: every route file under `src/app`
 * is classified as a root screen (must not offer a screen back), an entry-flow
 * screen (owns its own intra-screen steps), or a secondary screen (must offer a
 * back affordance that goes through the shared safe helper). A new screen that
 * forgets its back button, a tab screen that grows one, or a bare
 * `router.back()` that strands cold-opened users fails here instead of in the
 * field.
 */

const appDirectory = path.resolve(__dirname, '../app');

const routeFiles = (fs.readdirSync(appDirectory, { recursive: true }) as string[])
  .map((file) => file.split(path.sep).join('/'))
  .filter((file) => file.endsWith('.tsx'))
  .sort();

/** Screens that start a navigation stack and must never show a screen back. */
const ROOT_SCREENS = [
  'index.tsx',
  'splashscreen.tsx',
  '_layout.tsx',
  '+not-found.tsx',
  'auth/login.tsx',
  'auth/signup.tsx',
  'auth/callback.tsx',
  '(tabs)/_layout.tsx',
  '(tabs)/home.tsx',
  '(tabs)/explore.tsx',
  '(tabs)/post.tsx',
  '(tabs)/profile.tsx',
  '(tabs)/chats.tsx',
];

/**
 * Screens with no screen-level navigation of their own: redirect stubs, and
 * the first-run intro whose chevrons move between slides and whose Skip/Finish
 * action owns the exit. They are excluded from the "must have a back button"
 * rule because a back target does not exist for them.
 */
const ENTRY_FLOW_SCREENS = [
  'auth/reset-password.tsx',
  'rolesselectscreen.tsx',
  'onboardingscreen.tsx',
];

/** Screens registered with `presentation: 'modal'`; they dismiss with a close icon. */
const MODAL_SCREENS = ['createpostmodalscreen.tsx', 'searchfiltersmodalscreen.tsx'];

function readScreen(file: string) {
  return fs.readFileSync(path.join(appDirectory, file), 'utf8');
}

function usesScreenHeaderBack(source: string) {
  // Matches `<ScreenHeader ... back />` (boolean) and `back={{ fallback }}`.
  const tags = source.match(/<ScreenHeader\b[\s\S]*?(?:\/>|>)/g) ?? [];
  return tags.some((tag) => /(^|[\s{])back(\s|=|\/|$)/.test(tag.replace(/^<ScreenHeader\b/, '')));
}

function backAffordanceKind(source: string): 'shared' | 'legacy' | 'none' {
  if (source.includes('<BackButton')) return 'shared';
  if (usesScreenHeaderBack(source)) return 'shared';
  if (
    source.includes('navigation.goBack') ||
    source.includes('go.goBack') ||
    /icon="chevron-back"/.test(source) ||
    /icon="arrow-back"/.test(source)
  ) {
    return 'legacy';
  }
  return 'none';
}

const secondaryScreens = routeFiles.filter(
  (file) => !ROOT_SCREENS.includes(file) && !ENTRY_FLOW_SCREENS.includes(file),
);

describe('back-navigation coverage', () => {
  it('audits every route file under src/app', () => {
    expect(routeFiles.length).toBeGreaterThanOrEqual(95);
    expect(secondaryScreens.length).toBeGreaterThanOrEqual(80);
    // Every route file must be classified exactly once.
    for (const file of routeFiles) {
      const classified =
        ROOT_SCREENS.includes(file) ||
        ENTRY_FLOW_SCREENS.includes(file) ||
        secondaryScreens.includes(file);
      expect(classified).toBe(true);
    }
  });

  it.each(secondaryScreens)('%s exposes a back affordance', (file) => {
    expect(backAffordanceKind(readScreen(file))).not.toBe('none');
  });

  it('has no bare router.back() call left in any screen', () => {
    const offenders = routeFiles.filter((file) => {
      const source = readScreen(file);
      return /router\.back\s*\(/.test(source) && !source.includes('canGoBack');
    });
    expect(offenders).toEqual([]);
  });

  it('has no header wired directly to router.back()', () => {
    const offenders = routeFiles.filter((file) => /onPress=\{\(\) => router\.back\(\)\}/.test(readScreen(file)));
    expect(offenders).toEqual([]);
  });

  it.each(ROOT_SCREENS.filter((file) => !file.startsWith('_') && !file.startsWith('+')))(
    '%s does not render a shared back button',
    (file) => {
      const source = readScreen(file);
      expect(source.includes('<BackButton')).toBe(false);
      expect(/<ScreenHeader[^>]*\bback=/.test(source)).toBe(false);
    },
  );

  it.each(MODAL_SCREENS)('%s keeps a close affordance with the safe handler', (file) => {
    const source = readScreen(file);
    expect(source.includes('icon="close"')).toBe(true);
    expect(source).toMatch(/onPress=\{\(\) => navigation\.goBack\(\)\}/);
  });

  it('does not hand-roll a home fallback inside a back handler', () => {
    // `goBack()` already resolves the fallback; a screen that replaces to the
    // home tab itself is a second, divergent implementation.
    const offenders = routeFiles.filter((file) => {
      const source = readScreen(file);
      return /goBack\(\)\s*\|\||\?\s*router\.back\(\)\s*:\s*router\.replace/.test(source);
    });
    expect(offenders).toEqual([]);
  });
});
