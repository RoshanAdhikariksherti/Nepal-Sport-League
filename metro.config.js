const path = require('path');
const { getDefaultConfig } = require('expo/metro-config');

const config = getDefaultConfig(__dirname);

config.maxWorkers = 4;

// Watchman is deliberately left at Expo's default (auto-detect, and it is
// installed here). Forcing it off makes Metro fall back to the crawl watcher,
// which opens one file descriptor per watched file. With ~63k files under
// node_modules that exhausts the Windows descriptor limit and Metro reports
// `EMFILE: too many open files` tens of thousands of times per session; each
// failed fs check is then reported as `Unable to resolve "@/..."`, which
// surfaces as a full-screen bundling error on whichever route is open.

/**
 * Keep non-app trees out of the module graph.
 *
 * `.claude/worktrees/*` holds full copies of this project, including 894
 * duplicate `.ts`/`.tsx` route files, and `supabase/functions` is deployed by
 * the Supabase CLI and never imported by the app. Leaving them in the graph
 * duplicates haste module names and inflates the watched file set.
 */
const escapeRegExp = (value) => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

// Metro reports paths with either separator on Windows depending on the code
// path, so the project root is matched with a separator-agnostic pattern.
const rootPattern = path
  .resolve(__dirname)
  .split(/[\\/]+/)
  .filter(Boolean)
  .map(escapeRegExp)
  .join('[\\\\/]');

config.resolver.blockList.push(
  new RegExp(`^${rootPattern}[\\\\/](?:\\.claude|\\.metro-logs|supabase[\\\\/]functions)(?:[\\\\/]|$)`),
);

// Strip console.* in production release bundles
if (process.env.NODE_ENV === 'production') {
  config.transformer = {
    ...config.transformer,
    minifierConfig: {
      compress: {
        drop_console: true,
      },
    },
  };
}

module.exports = config;
