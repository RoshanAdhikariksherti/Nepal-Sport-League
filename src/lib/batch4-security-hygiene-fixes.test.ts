import fs from 'node:fs';
import path from 'node:path';

const ROOT = path.resolve(__dirname, '../..');

function readRepoFile(relPath: string): string {
  return fs.readFileSync(path.join(ROOT, relPath), 'utf8');
}

function listFilesRecursive(dirPath: string, exts: string[]): string[] {
  if (!fs.existsSync(dirPath)) return [];
  const results: string[] = [];
  for (const entry of fs.readdirSync(dirPath, { withFileTypes: true })) {
    const full = path.join(dirPath, entry.name);
    if (entry.isDirectory()) {
      results.push(...listFilesRecursive(full, exts));
    } else if (exts.some((ext) => entry.name.endsWith(ext))) {
      results.push(full);
    }
  }
  return results;
}

describe('Phase 3 Batch 4 regression checks (P1-07, P2-02, P2-04, P2-06, P2-07)', () => {
  describe('P1-07: Edge Function CORS allowlist & step-up re-authentication', () => {
    const HARDENED_FUNCTIONS = [
      'delete-account',
      'export-account-data',
      'send-push-notification',
      'sign-cloudinary-upload',
      'welcome-email',
    ];

    test('zero wildcard Access-Control-Allow-Origin headers remain across supabase/functions', () => {
      const fnFiles = listFilesRecursive(path.join(ROOT, 'supabase/functions'), ['.ts']);
      expect(fnFiles.length).toBeGreaterThanOrEqual(HARDENED_FUNCTIONS.length);

      const wildcardViolations: string[] = [];
      for (const file of fnFiles) {
        const src = fs.readFileSync(file, 'utf8');
        if (/Access-Control-Allow-Origin['"]?\s*:\s*['"]\*['"]/.test(src)) {
          wildcardViolations.push(path.relative(ROOT, file));
        }
      }
      expect(wildcardViolations).toEqual([]);
    });

    test.each(HARDENED_FUNCTIONS)(
      '%s enforces requestCors allowlist and rejects disallowed origins with 403',
      (fnName) => {
        const src = readRepoFile(`supabase/functions/${fnName}/index.ts`);
        expect(src).toContain("../_shared/security.ts");
        expect(src).toContain('requestCors(');
        expect(src).toContain("'origin_not_allowed'");
      },
    );

    test('delete-account and export-account-data enforce server-side verifyStepUpAuth before sensitive RPCs', () => {
      const delSrc = readRepoFile('supabase/functions/delete-account/index.ts');
      const expSrc = readRepoFile('supabase/functions/export-account-data/index.ts');

      expect(delSrc).toContain('verifyStepUpAuth(');
      expect(delSrc.indexOf('verifyStepUpAuth(')).toBeLessThan(delSrc.indexOf("rpc('delete_account_for_user'"));

      expect(expSrc).toContain('verifyStepUpAuth(');
      expect(expSrc.indexOf('verifyStepUpAuth(')).toBeLessThan(expSrc.indexOf("rpc('export_account_data_for_user'"));
    });

    test('sign-cloudinary-upload preserves Batch 2 coach team-post permission alongside CORS hardening', () => {
      const src = readRepoFile('supabase/functions/sign-cloudinary-upload/index.ts');
      expect(src).toMatch(/team-post[\s\S]*'coach'/);
      expect(src).toContain('requestCors(');
    });

    test('.env.example documents ALLOWED_ORIGINS and STEP_UP_AUTH_MAX_AGE_SECONDS', () => {
      const envExample = readRepoFile('.env.example');
      expect(envExample).toContain('ALLOWED_ORIGINS=');
      expect(envExample).toContain('STEP_UP_AUTH_MAX_AGE_SECONDS=');
    });

    test('AppSettingsScreen handles step-up reauthentication_required without bypassing 401/403 via direct RPC', () => {
      const src = readRepoFile('src/app/appsettingsscreen.tsx');
      expect(src).toContain("'export-reauth'");
      expect(src).toContain("code === 'reauthentication_required'");
      expect(src).toContain("code === 'invalid_reauthentication'");
      expect(src).toContain('allowRpcFallback');
      expect(src).toContain('status === 401 || status === 403');
    });
  });

  describe('P2-02: 90-day Asia/Kathmandu ground booking date picker', () => {
    test('BookGroundScreen exposes the full 90-day booking window [today, today + 90]', () => {
      const src = readRepoFile('src/app/bookgroundscreen.tsx');
      expect(src).toContain('for (let i = 0; i <= 90; i++)');
      expect(src).toContain('addNepalCalendarDays(todayNepal, i)');
      expect(src).toContain('Browse all 90 days');
      expect(src).not.toContain('for (let i = 0; i < 14; i++)');
    });
  });

  describe('P2-04: Expo SDK 57 aligned patch versions', () => {
    test('package.json pins the 8 Expo SDK 57 patch versions expected by expo-doctor', () => {
      const pkg = JSON.parse(readRepoFile('package.json')) as { dependencies: Record<string, string> };
      expect(pkg.dependencies.expo).toBe('~57.0.34');
      expect(pkg.dependencies['expo-constants']).toBe('~57.0.25');
      expect(pkg.dependencies['expo-image-manipulator']).toBe('~57.0.23');
      expect(pkg.dependencies['expo-image-picker']).toBe('~57.0.22');
      expect(pkg.dependencies['expo-linking']).toBe('~57.0.14');
      expect(pkg.dependencies['expo-notifications']).toBe('~57.0.26');
      expect(pkg.dependencies['expo-router']).toBe('~57.0.32');
      expect(pkg.dependencies['expo-splash-screen']).toBe('~57.0.12');
    });
  });

  describe('P2-06: Explicit query projections, dev-guarded logs, and memoized tx', () => {
    test('zero wildcard .select("*") queries remain under src/app/', () => {
      const screenFiles = listFilesRecursive(path.join(ROOT, 'src/app'), ['.ts', '.tsx']);
      const violations: string[] = [];
      for (const file of screenFiles) {
        const src = fs.readFileSync(file, 'utf8');
        if (/\.select\(\s*['"]\*['"]\s*\)/.test(src)) {
          violations.push(path.relative(ROOT, file));
        }
      }
      expect(violations).toEqual([]);
    });

    test('useLanguage exposes a memoized tx helper and storage.ts keeps console.log guarded by __DEV__', () => {
      const i18nSrc = readRepoFile('src/lib/i18n.tsx');
      expect(i18nSrc).toContain('tx: (english: string, nepali: string) => string;');
      expect(i18nSrc).toContain('const tx = useCallback(');

      const storageSrc = readRepoFile('src/lib/storage.ts');
      const lines = storageSrc.split('\n');
      lines.forEach((line, idx) => {
        if (line.includes('console.log(')) {
          const context = lines.slice(Math.max(0, idx - 3), idx + 1).join('\n');
          expect(context).toContain('__DEV__');
        }
      });
    });
  });

  describe('P2-07: Repository hygiene (superseded drafts, stray root files, stale audit copy)', () => {
    test('only the intentionally deferred P3-02 draft remains in supabase/drafts/', () => {
      const drafts = fs.readdirSync(path.join(ROOT, 'supabase/drafts')).sort();
      expect(drafts).toEqual(['20261222000001_single_record_detail_rpcs.draft.sql']);
    });

    test('stray 0-byte root files ({ and { are removed', () => {
      expect(fs.existsSync(path.join(ROOT, '({'))).toBe(false);
      expect(fs.existsSync(path.join(ROOT, '{'))).toBe(false);
    });

    test('AdminAuditLogScreen fallback copy points to supabase/migrations instead of supabase/drafts', () => {
      const src = readRepoFile('src/app/adminauditlogscreen.tsx');
      expect(src).not.toContain('supabase/drafts');
      expect(src).toContain('supabase/migrations');
    });
  });
});
