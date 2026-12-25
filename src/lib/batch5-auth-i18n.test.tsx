import fs from 'fs';
import path from 'path';
import React from 'react';
import TestRenderer from 'react-test-renderer';
import AsyncStorage from '@react-native-async-storage/async-storage';

import {
  LanguageProvider,
  getActiveLanguage,
  setActiveLanguage,
  translate,
  useLanguage,
} from '@/lib/i18n';
import { authStrings } from '@/lib/i18n/auth';
import { duplicatePhoneMessage } from '@/lib/auth-errors';
import { friendlyError } from '@/lib/errors';
import { supabase } from '@/lib/supabase';

const ROOT = path.resolve(__dirname, '..', '..');

const AUTH_SCREENS = [
  'src/app/auth/login.tsx',
  'src/app/auth/signup.tsx',
  'src/app/auth/callback.tsx',
  'src/app/auth/verify-email.tsx',
  'src/app/auth/verify-whatsapp.tsx',
  'src/app/auth/forgot-password.tsx',
  'src/app/auth/reset-password.tsx',
  'src/app/auth/enter-invitation-code.tsx',
  'src/app/auth/send-invitation.tsx',
  'src/app/setnewpasswordscreen.tsx',
] as const;

const SHARED_AUTH_COMPONENTS = [
  'src/components/auth/ConfigNotice.tsx',
  'src/components/auth/PasswordRequirements.tsx',
  'src/components/ui/RateLimitFeedback.tsx',
] as const;

function extractPlaceholders(template: string): string[] {
  const found = new Set<string>();
  const re = /\{(\w+)\}/g;
  let match: RegExpExecArray | null;
  while ((match = re.exec(template)) !== null) {
    found.add(match[1]);
  }
  return [...found].sort();
}

describe('Phase 3 Batch 5 (P2-05): Auth & Password Reset Nepali i18n', () => {
  afterEach(() => {
    setActiveLanguage('en');
    jest.restoreAllMocks();
  });

  it('every auth.* dictionary entry has non-empty EN/NE text and matching placeholders', () => {
    const keys = Object.keys(authStrings);
    expect(keys.length).toBeGreaterThan(100);

    for (const key of keys) {
      const entry = authStrings[key];
      expect(entry.en.trim().length).toBeGreaterThan(0);
      expect(entry.ne.trim().length).toBeGreaterThan(0);
      expect(extractPlaceholders(entry.ne)).toEqual(extractPlaceholders(entry.en));
    }
  });

  it('every auth.* key referenced by auth screens & shared components exists in authStrings', () => {
    const files = [...AUTH_SCREENS, ...SHARED_AUTH_COMPONENTS];
    const keyRe = /\bt\(\s*['"](auth\.[^'"]+)['"]/g;
    const missing: string[] = [];

    for (const rel of files) {
      const source = fs.readFileSync(path.join(ROOT, rel), 'utf8');
      expect(source).toContain('useLanguage');
      let match: RegExpExecArray | null;
      while ((match = keyRe.exec(source)) !== null) {
        const key = match[1];
        if (!authStrings[key]) {
          missing.push(`${rel}: ${key}`);
        }
      }
    }

    expect(missing).toEqual([]);
  });

  it('covers all 9 files in src/app/auth plus src/app/setnewpasswordscreen.tsx', () => {
    const authDirFiles = fs
      .readdirSync(path.join(ROOT, 'src', 'app', 'auth'))
      .filter((f) => f.endsWith('.tsx'))
      .map((f) => `src/app/auth/${f}`)
      .sort();

    expect(authDirFiles).toEqual(
      AUTH_SCREENS.filter((f) => f.startsWith('src/app/auth/')).sort(),
    );
  });

  it('localizes src/app/+not-found.tsx with SafeAreaView so 100% of src/app screens are bilingual', () => {
    const notFoundSrc = fs.readFileSync(path.join(ROOT, 'src/app/+not-found.tsx'), 'utf8');
    expect(notFoundSrc).toContain('useLanguage');
    expect(notFoundSrc).toContain('SafeAreaView');
    expect(translate('common.notFoundTitle', 'ne')).toContain('स्क्रिन');
    expect(translate('common.goHome', 'ne')).toContain('गृह');
  });

  it('preserves active 50 points = NPR 50 referral reward copy in both English and Nepali', () => {
    expect(translate('auth.sendInvite.headerSubtitle', 'en')).toContain('50 points (Rs 50)');
    expect(translate('auth.sendInvite.headerSubtitle', 'ne')).toContain('५० अंक (रु ५०)');
    expect(translate('auth.sendInvite.bannerBody', 'en')).toContain('1 point = Rs 1');
    expect(translate('auth.sendInvite.bannerBody', 'ne')).toContain('१ अंक = रु १');
    expect(translate('auth.enterInvite.infoText', 'en')).toContain('50 points (1 point = Rs 1)');
    expect(translate('auth.enterInvite.infoText', 'ne')).toContain('५० अंक (१ अंक = रु १)');
  });

  it('keeps technical constants and env var names untranslated', () => {
    expect(translate('auth.config.notice', 'ne', { feature: 'साइन इन' })).toContain(
      'EXPO_PUBLIC_SUPABASE_URL',
    );
    expect(translate('auth.config.notice', 'ne', { feature: 'साइन इन' })).toContain(
      'EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY',
    );
    expect(translate('auth.validation.referralFormat', 'ne')).toContain('NSL-XXXX-XXXX');
  });

  it('does not add t or language to the PKCE/OTP callback effect dependency array', () => {
    const callbackSource = fs.readFileSync(
      path.join(ROOT, 'src/app/auth/callback.tsx'),
      'utf8',
    );
    // The auth exchange effect must depend only on callback params and router so switching
    // languages never re-triggers exchangeCodeForSession / verifyOtp.
    const depMatch = callbackSource.match(
      /void finishAuthentication\(\);\s*return \(\) => \{[\s\S]*?\};\s*\}, \[([^\]]*)\]\);/,
    );
    expect(depMatch).not.toBeNull();
    const deps = depMatch?.[1] ?? '';
    expect(deps).not.toMatch(/\bt\b/);
    expect(deps).not.toMatch(/\blanguage\b/);
  });

  it('localizes auth error helpers immediately when active language switches', () => {
    setActiveLanguage('en');
    expect(duplicatePhoneMessage()).toContain('already verified on another account');
    expect(friendlyError('An account with this email already exists and is confirmed.')).toContain(
      'An account already uses this email',
    );
    expect(friendlyError('Invalid or expired invitation code')).toContain('invitation code');

    setActiveLanguage('ne');
    expect(duplicatePhoneMessage()).toContain('पहिले नै प्रमाणित');
    expect(friendlyError('An account with this email already exists and is confirmed.')).toContain(
      'यो इमेलमा खाता छ',
    );
    expect(friendlyError('Invalid or expired invitation code')).toContain('निमन्त्रणा कोड');
  });

  it('LanguageProvider switches between English and Nepali immediately while signed out without rollback', async () => {
    const getItemMock = AsyncStorage.getItem as jest.Mock;
    const setItemMock = AsyncStorage.setItem as jest.Mock;
    getItemMock.mockResolvedValueOnce(null);
    setItemMock.mockResolvedValue(undefined);

    jest.spyOn(supabase.auth, 'getUser').mockResolvedValue({
      data: { user: null },
      error: null,
    } as unknown as Awaited<ReturnType<typeof supabase.auth.getUser>>);

    jest.spyOn(supabase.auth, 'getSession').mockResolvedValue({
      data: { session: null },
      error: null,
    } as unknown as Awaited<ReturnType<typeof supabase.auth.getSession>>);

    const rpcSpy = jest.spyOn(supabase, 'rpc');

    let latestCtx!: ReturnType<typeof useLanguage>;
    function Probe() {
      const ctx = useLanguage();
      latestCtx = ctx;
      return React.createElement(
        'text',
        null,
        `${ctx.language}|${ctx.t('auth.login.title')}|${ctx.t('auth.setNewPassword.titleReady')}|${ctx.tx('Fallback EN', '')}`,
      );
    }

    let renderer!: TestRenderer.ReactTestRenderer;
    await TestRenderer.act(async () => {
      renderer = TestRenderer.create(
        React.createElement(LanguageProvider, null, React.createElement(Probe)),
      );
      await Promise.resolve();
      await Promise.resolve();
    });

    expect(renderer.toJSON()).toEqual({
      type: 'text',
      props: {},
      children: ['en|Sign In|Set a new password|Fallback EN'],
    });
    expect(getActiveLanguage()).toBe('en');

    // Switch to Nepali while signed out — must update immediately and persist locally without RPC
    await TestRenderer.act(async () => {
      await latestCtx.setLanguage('ne');
    });

    expect(getActiveLanguage()).toBe('ne');
    expect(renderer.toJSON()).toEqual({
      type: 'text',
      props: {},
      children: ['ne|साइन इन|नयाँ पासवर्ड राख्नुहोस्|Fallback EN'],
    });
    expect(setItemMock).toHaveBeenCalledWith('nsl:language:v1', 'ne');
    expect(rpcSpy).not.toHaveBeenCalled();

    // Switch back to English immediately without restart
    await TestRenderer.act(async () => {
      await latestCtx.setLanguage('en');
    });

    expect(getActiveLanguage()).toBe('en');
    expect(renderer.toJSON()).toEqual({
      type: 'text',
      props: {},
      children: ['en|Sign In|Set a new password|Fallback EN'],
    });

    TestRenderer.act(() => renderer.unmount());
  });
});
