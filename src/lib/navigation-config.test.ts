/**
 * Regression tests for the "Deep Purple blank screen" incident.
 *
 * Root cause: with `asyncRoutes.web` enabled, expo-router splits every route
 * into a lazily-fetched JS chunk on web. While a chunk downloads/parses, the
 * route renders its Suspense fallback (nothing in prod, a toast in dev), which
 * exposed the bare deep-purple gradient as a full blank screen on launch and
 * on first visit to each tab.
 *
 * Guards:
 *  - app.json keeps extra.router.asyncRoutes off for web and native
 *  - app.config.js (which wins at config resolution) keeps the expo-router
 *    plugin option asyncRoutes off for web and native
 */
/* eslint-disable @typescript-eslint/no-require-imports -- app.config.js is CommonJS at the repo root */
import fs from 'node:fs';
import path from 'node:path';

const root = path.join(__dirname, '..', '..');

describe('Expo Router async routes config (purple-flash regression)', () => {
  it('app.json disables asyncRoutes for web and default', () => {
    const appJson = JSON.parse(fs.readFileSync(path.join(root, 'app.json'), 'utf8'));
    const asyncRoutes = appJson.expo?.extra?.router?.asyncRoutes;
    expect(asyncRoutes).toBeDefined();
    expect(asyncRoutes.web).toBe(false);
    expect(asyncRoutes.default).toBe(false);
  });

  it('app.config.js passes asyncRoutes:false through the expo-router plugin', () => {
    // app.config.js is CJS at the repo root; require it from the test file's dir.
    const factory = require(path.join(root, 'app.config.js'));
    const result = factory({ config: {} });
    const routerPlugin = result.plugins.find(
      (plugin: unknown) =>
        Array.isArray(plugin) && (plugin as unknown[])[0] === 'expo-router',
    );
    expect(routerPlugin).toBeDefined();
    const options = (routerPlugin as [string, Record<string, any>])[1];
    expect(options.asyncRoutes.web).toBe(false);
    expect(options.asyncRoutes.default).toBe(false);
  });

  it('app.config.js preserves the app.json extra.router.asyncRoutes setting', () => {
    const factory = require(path.join(root, 'app.config.js'));
    const result = factory({ config: {} });
    expect(result.extra?.router?.asyncRoutes).toEqual({ web: false, default: false });
  });
});
