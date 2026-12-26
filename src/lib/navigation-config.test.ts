/**
 * Config guards for Expo Router route-level code-splitting and native Maps keys.
 *
 * - Web enables `asyncRoutes.web: true` in `app.config.js` so initial web JS
 *   stays small on 2G/3G networks (instead of shipping a monolithic bundle).
 * - Native keeps eager routes (`default: false`).
 * - `app.json` omits duplicate `extra.router.asyncRoutes` so `app.config.js`
 *   is the single source of truth.
 * - `app.config.js` exposes boolean `hasAndroidMapsKey` / `hasIosMapsKey` flags
 *   so `LiveMap` can degrade gracefully when a build has no Maps API key.
 */
/* eslint-disable @typescript-eslint/no-require-imports -- app.config.js is CommonJS at the repo root */
import fs from 'node:fs';
import path from 'node:path';

const root = path.join(__dirname, '..', '..');

describe('Expo Router async routes & Maps key config', () => {
  it('app.json does not duplicate extra.router.asyncRoutes', () => {
    const appJson = JSON.parse(fs.readFileSync(path.join(root, 'app.json'), 'utf8'));
    expect(appJson.expo?.extra?.router?.asyncRoutes).toBeUndefined();
  });

  it('app.config.js enables asyncRoutes on web and keeps default eager', () => {
    // app.config.js is CJS at the repo root; require it from the test file's dir.
    const factory = require(path.join(root, 'app.config.js'));
    const result = factory({ config: {} });
    const routerPlugin = result.plugins.find(
      (plugin: unknown) =>
        Array.isArray(plugin) && (plugin as unknown[])[0] === 'expo-router',
    );
    expect(routerPlugin).toBeDefined();
    const options = (routerPlugin as [string, Record<string, any>])[1];
    expect(options.asyncRoutes.web).toBe(true);
    expect(options.asyncRoutes.default).toBe(false);
  });

  it('app.config.js exposes boolean Maps key flags in extra', () => {
    const factory = require(path.join(root, 'app.config.js'));
    const result = factory({ config: {} });
    expect(typeof result.extra?.hasAndroidMapsKey).toBe('boolean');
    expect(typeof result.extra?.hasIosMapsKey).toBe('boolean');
  });
});
