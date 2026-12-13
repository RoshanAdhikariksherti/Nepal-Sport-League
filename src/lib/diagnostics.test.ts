import * as FileSystem from 'expo-file-system/legacy';
import { Platform } from 'react-native';
import {
  diagnosticFetch,
  diagnosticLogLocation,
  sanitizeDiagnosticText,
  sanitizeDiagnosticValue,
  writeDiagnosticLog,
} from './diagnostics';
import type { reporting } from './reporting';

const UUID = '12345678-1234-4123-8123-123456789012';
const JWT = 'eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiJwcml2YXRlIn0.signatureSecret';
const SECRET_FIELDS = {
  otp: '654321',
  devOtp: 765432,
  temp_password: 'temporaryCredential',
  SUPABASE_SERVICE_ROLE_KEY: 'serviceCredential',
  password_hash: 'hashedCredential',
  hash: 'rawHashCredential',
  'x-otp-proxy-secret': 'proxyCredential',
  proxyApiKey: 'proxyKeyCredential',
  access_token: JWT,
  refreshToken: 'refreshCredential',
  Authorization: 'Bearer bearerCredential',
  api_key: 'apiCredential',
  cookie: 'sessionCredential',
};

function expectNoSecrets(value: unknown) {
  const text = typeof value === 'string' ? value : JSON.stringify(value);
  for (const secret of Object.values(SECRET_FIELDS)) {
    expect(text).not.toContain(String(secret));
  }
  expect(text).not.toContain('bearerCredential');
}

function freshReporting() {
  let service!: typeof reporting;
  let flush!: typeof writeDiagnosticLog;
  jest.isolateModules(() => {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    service = (require('./reporting') as typeof import('./reporting')).reporting;
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    flush = (require('./diagnostics') as typeof import('./diagnostics')).writeDiagnosticLog;
  });
  return { service, flush: () => flush('test.flush', new Error('Flush')) };
}

let stored: Map<string, string>;
const originalStorage = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
const originalFetch = globalThis.fetch;
const originalDsn = process.env.EXPO_PUBLIC_SENTRY_DSN;
const originalEnvironment = process.env.NODE_ENV;

function localEntries(): Record<string, any>[] {
  return (stored.get(diagnosticLogLocation()) ?? '').trim().split('\n').filter(Boolean).map((line) => JSON.parse(line));
}

beforeEach(() => {
  stored = new Map();
  Object.defineProperty(globalThis, 'localStorage', {
    configurable: true,
    value: {
      getItem: jest.fn((key: string) => stored.get(key) ?? null),
      setItem: jest.fn((key: string, value: string) => stored.set(key, value)),
    },
  });
  // Every transport is mocked: no diagnostic test can contact Sentry/Supabase.
  globalThis.fetch = jest.fn().mockResolvedValue({ ok: true, status: 200 });
  delete process.env.EXPO_PUBLIC_SENTRY_DSN;
  jest.clearAllMocks();
});

afterEach(() => {
  jest.restoreAllMocks();
  if (originalStorage) Object.defineProperty(globalThis, 'localStorage', originalStorage);
  else Reflect.deleteProperty(globalThis, 'localStorage');
  globalThis.fetch = originalFetch;
  if (originalDsn === undefined) delete process.env.EXPO_PUBLIC_SENTRY_DSN;
  else process.env.EXPO_PUBLIC_SENTRY_DSN = originalDsn;
  process.env.NODE_ENV = originalEnvironment;
});

describe('diagnostic sanitizers', () => {
  it.each(Object.entries(SECRET_FIELDS))('scrubs %s in JSON, query and header text', (key, value) => {
    const text = `${JSON.stringify({ [key]: value })} ${key}=${value}&safe=yes ${key}: '${value}'`;
    const result = sanitizeDiagnosticText(text);
    expect(result).not.toContain(String(value));
    expect(result).toContain('[redacted]');
    expect(result).toContain('safe=yes');
  });

  it('scrubs unlabeled OTPs, bearer/JWT secrets, hashes, email and phone numbers', () => {
    const text = `OTP 654321 Bearer bearerCredential ${JWT} sb_secret_privateKey ${'a'.repeat(64)} player@example.com +977 9801234567`;
    const safe = sanitizeDiagnosticText(text);
    expectNoSecrets(safe);
    expect(safe).not.toContain('sb_secret_privateKey');
    expect(safe).not.toContain('a'.repeat(64));
    expect(safe).not.toContain('player@example.com');
    expect(safe).not.toContain('9801234567');
    expect(sanitizeDiagnosticText('Bearer%20encodedCredential')).toBe('Bearer%20[redacted]');
  });

  it('preserves UUIDs, endpoints and legitimate diagnostic codes, not credential codes', () => {
    for (const code of ['PGRST116', '23505', '42501', 'ECONNRESET', 'AUTH_INVALID_TOKEN', 'otp_expired', 23505]) {
      expect(sanitizeDiagnosticValue({ code })).toEqual({ code });
      expect(sanitizeDiagnosticText(`code="${code}"`)).toBe(`code="${code}"`);
    }
    expect(sanitizeDiagnosticValue({ code: '654321', nested: { code: 'invitationCredential' } })).toEqual({
      code: '[redacted]', nested: { code: '[redacted]' },
    });
    expect(sanitizeDiagnosticText('code=654321&code=invitationCredential')).toBe('code=[redacted]&code=[redacted]');
    expect(sanitizeDiagnosticText(UUID)).toBe(UUID);
    expect(sanitizeDiagnosticText('projectreference.supabase.co/rest/v1/players')).toBe('projectreference.supabase.co/rest/v1/players');
  });

  it('recursively redacts keys and string/number values without mutating inputs', () => {
    const input = { nested: [{ ...SECRET_FIELDS, code: 'PGRST116', status: 401, message: 'OTP 654321' }], count: 3 };
    const safe = sanitizeDiagnosticValue(input) as typeof input;
    expectNoSecrets(safe);
    for (const key of Object.keys(SECRET_FIELDS)) expect(safe.nested[0][key as keyof typeof SECRET_FIELDS]).toBe('[redacted]');
    expect(safe.nested[0]).toMatchObject({ code: 'PGRST116', status: 401, message: 'OTP [redacted]' });
    expect(safe.count).toBe(3);
    expect(input.nested[0].temp_password).toBe('temporaryCredential');
    expect(sanitizeDiagnosticValue([654321, '654321', true, null])).toEqual(['[redacted]', '[redacted]', true, null]);
  });

  it('bounds depth, handles cycles/shared references and never invokes toJSON', () => {
    const cycle: Record<string, unknown> = { safe: 'visible' };
    cycle.self = cycle;
    const shared = { password: 'sharedCredential', code: '23505' };
    const toJSON = jest.fn(() => ({ password: 'serializationCredential' }));
    let deep: unknown = { temp_password: 'deepCredential' };
    for (let index = 0; index < 20; index++) deep = { next: deep };
    const safe = sanitizeDiagnosticValue({ cycle, shared, again: shared, deep, toJSON });
    const text = JSON.stringify(safe);
    expect(text).toContain('[circular]');
    expect(text).toContain('[max-depth]');
    expect(text).not.toContain('Credential');
    expect(toJSON).not.toHaveBeenCalled();
    expect(safe).toMatchObject({ shared: { code: '23505' }, again: { code: '23505' } });
    expect(sanitizeDiagnosticText(`otp=654321 ${'x'.repeat(2000)}`).length).toBeLessThanOrEqual(1200);
  });

  it('sanitizes non-enumerable Error message and stack while retaining its name', () => {
    const error = Object.assign(new TypeError('temp_password=temporaryCredential'), SECRET_FIELDS, { code: 'PGRST116' });
    error.stack = `TypeError: ${error.message}\n at login (${JWT})`;
    const safe = sanitizeDiagnosticValue(error);
    expectNoSecrets(safe);
    expect(safe).toMatchObject({ name: 'TypeError', code: 'PGRST116' });
  });
});

describe('actual diagnostic log outputs', () => {
  it('writes sanitized structured context and error details into localStorage', async () => {
    await writeDiagnosticLog('auth.otp=654321', {
      name: 'AuthError', code: 'PGRST116', status: 401,
      message: JSON.stringify(SECRET_FIELDS), details: { nested: SECRET_FIELDS }, hint: 'Bearer bearerCredential',
    }, { ...SECRET_FIELDS, request: { fields: SECRET_FIELDS, code: '23505' }, retry: 2 });
    const [entry] = localEntries();
    expectNoSecrets(stored.get(diagnosticLogLocation()));
    expect(entry).toMatchObject({ name: 'AuthError', code: 'PGRST116', status: 401, retry: 2 });
    expect(entry.request).toMatchObject({ fields: { temp_password: '[redacted]' }, code: '23505' });
    expect(entry.details).toMatchObject({ nested: { hash: '[redacted]' } });
    expect(entry.request).not.toBe('[object Object]');
    expect(entry.scope).not.toContain('654321');
  });

  it('writes only sanitized data to the native filesystem', async () => {
    jest.replaceProperty(Platform, 'OS', 'android');
    const descriptor = Object.getOwnPropertyDescriptor(FileSystem, 'documentDirectory')!;
    Object.defineProperty(FileSystem, 'documentDirectory', { configurable: true, value: 'file:///diagnostic-tests/' });
    try {
      await writeDiagnosticLog('native', new Error('devOtp=654321'), { nested: SECRET_FIELDS });
      expect(FileSystem.writeAsStringAsync).toHaveBeenCalled();
      const [, line] = (FileSystem.writeAsStringAsync as jest.Mock).mock.calls[0];
      expectNoSecrets(line);
      expect(JSON.parse(line).nested.temp_password).toBe('[redacted]');
    } finally {
      Object.defineProperty(FileSystem, 'documentDirectory', descriptor);
    }
  });

  it('keeps the HTTP error scrub integration and omits request credentials', async () => {
    const response = {
      ok: false, status: 401,
      clone: () => ({ text: async () => JSON.stringify({ code: 'PGRST116', message: JSON.stringify(SECRET_FIELDS) }) }),
    };
    (globalThis.fetch as jest.Mock).mockResolvedValue(response);
    await diagnosticFetch(`https://user:requestCredential@projectreference.supabase.co/rest/v1/players?otp=654321`, {
      headers: { Authorization: `Bearer ${JWT}` },
    });
    await writeDiagnosticLog('test.flush', new Error('Flush'));
    const entry = localEntries().find((item) => item.scope === 'supabase.http');
    expect(entry).toMatchObject({ code: 'PGRST116', status: 401, endpoint: 'projectreference.supabase.co/rest/v1/players' });
    expectNoSecrets(stored.get(diagnosticLogLocation()));
    expect(stored.get(diagnosticLogLocation())).not.toContain('requestCredential');
  });
});

describe('reporting boundaries', () => {
  it('sanitizes every breadcrumb field on insertion and isolates snapshots', () => {
    const { service } = freshReporting();
    const crumb = { message: 'devOtp=654321', category: 'proxy_secret=proxyCredential', data: { nested: { ...SECRET_FIELDS }, code: 'PGRST116' } };
    service.addBreadcrumb(crumb);
    crumb.data.nested.temp_password = 'mutatedCredential';
    const first = service.getBreadcrumbs()[0];
    expectNoSecrets(first);
    expect(first.category).toBe('proxy_secret=[redacted]');
    expect(first.data).toMatchObject({ nested: { temp_password: '[redacted]' }, code: 'PGRST116' });
    (first.data!.nested as Record<string, unknown>).temp_password = 'snapshotCredential';
    expect(JSON.stringify(service.getBreadcrumbs())).not.toContain('Credential');
    for (let index = 0; index < 40; index++) service.addBreadcrumb({ message: `event ${index}` });
    expect(service.getBreadcrumbs()).toHaveLength(30);
  });

  it('sanitizes the actual development console error, stack and context', async () => {
    process.env.NODE_ENV = 'development';
    const consoleError = jest.spyOn(console, 'error').mockImplementation(() => undefined);
    const { service, flush } = freshReporting();
    service.setUserContext({ id: UUID, email: 'player@example.com', role: 'admin', temp_password: 'temporaryCredential' });
    const error = new TypeError('OTP 654321 temp_password=temporaryCredential');
    error.stack = `TypeError: ${error.message}\n at auth (${JWT})`;
    service.captureException(error, { tags: { otp: '654321' }, extra: { nested: SECRET_FIELDS }, fingerprint: ['Bearer bearerCredential'] });
    await flush();
    expect(consoleError).toHaveBeenCalledTimes(1);
    const [, safeError, context] = consoleError.mock.calls[0];
    expect(safeError).not.toBe(error);
    expect(safeError.name).toBe('TypeError');
    expectNoSecrets(`${safeError.message}\n${safeError.stack}\n${JSON.stringify(context)}`);
    expect(context.user).toEqual({ id: UUID });
    expect(error.message).toContain('temporaryCredential');
    expectNoSecrets(stored.get(diagnosticLogLocation()));
    expect(globalThis.fetch).not.toHaveBeenCalled();
  });

  it('sends only sanitized remote exceptions, breadcrumbs and context with a UUID-only user', async () => {
    const { service, flush } = freshReporting();
    service.init({ dsn: 'https://testPublicKey@sentry.invalid/42', release: 'test-release', environment: 'test' });
    service.setUserContext({ id: UUID, email: 'player@example.com', role: 'admin', ...SECRET_FIELDS });
    service.addBreadcrumb({ message: `request ${JWT}`, category: 'otp=654321', data: { nested: SECRET_FIELDS } });
    const error = Object.assign(new TypeError('devOtp=654321'), { code: 'PGRST116' });
    error.stack = `TypeError: ${error.message}\n at login (temp_password=temporaryCredential)\n at safe.ts:12:3`;
    service.captureException(error, {
      tags: { screen: 'login', service_role: 'serviceCredential' },
      extra: { nested: SECRET_FIELDS, code: '23505' },
      fingerprint: [`Bearer bearerCredential`],
    });
    await flush();
    expect(globalThis.fetch).toHaveBeenCalledTimes(1);
    const [endpoint, init] = (globalThis.fetch as jest.Mock).mock.calls[0];
    expect(endpoint).toBe('https://sentry.invalid/api/42/store/');
    expectNoSecrets(init.body);
    const payload = JSON.parse(init.body);
    expect(payload.user).toEqual({ id: UUID });
    expect(payload.exception.values[0]).toMatchObject({ type: 'TypeError', value: 'devOtp=[redacted]' });
    expect(payload.exception.values[0].stacktrace.frames).toContainEqual({ filename: 'at safe.ts:12:3' });
    expect(payload.tags).toMatchObject({ screen: 'login', service_role: '[redacted]' });
    expect(payload.extra).toMatchObject({ code: '23505', nested: { hash: '[redacted]' } });
    expect(payload.fingerprint).toEqual(['Bearer [redacted]']);
    expect(payload.breadcrumbs).toHaveLength(3);
    expect(localEntries().find((item) => item.scope === 'reporting.captureException')).toMatchObject({ code: 'PGRST116', user: UUID });
  });

  it.each(['player@example.com', '9801234567', 'user-123'])('does not retain a non-UUID user ID (%s)', async (id) => {
    const { service, flush } = freshReporting();
    service.init({ dsn: 'https://testPublicKey@sentry.invalid/42' });
    service.setUserContext({ id, email: 'player@example.com' });
    service.captureException(new Error('Failure'), { user: { id, role: 'admin', ...SECRET_FIELDS } });
    await flush();
    const payload = JSON.parse((globalThis.fetch as jest.Mock).mock.calls[0][1].body);
    expect(payload.user).toBeUndefined();
    expect(JSON.stringify(payload)).not.toContain(id);
    expect(localEntries().find((entry) => entry.scope === 'reporting.captureException')!.user).toBe('anonymous');
  });

  it('sanitizes message context and object exceptions without String(object)', async () => {
    const { service, flush } = freshReporting();
    service.captureMessage('otp=654321', 'info', { extra: { nested: SECRET_FIELDS }, user: { id: UUID, email: 'player@example.com' } });
    service.captureException({ name: 'AuthError', message: 'temp_password=temporaryCredential', code: '23505', details: SECRET_FIELDS });
    await flush();
    expectNoSecrets(stored.get(diagnosticLogLocation()));
    const message = localEntries().find((entry) => entry.scope === 'reporting.captureMessage')!;
    expect(message.context.extra).toMatchObject({ nested: { hash: '[redacted]' } });
    expect(message.context.user).toEqual({ id: UUID });
    expect(localEntries().find((entry) => entry.scope === 'reporting.captureException')).toMatchObject({ name: 'AuthError', code: '23505' });
    expectNoSecrets(service.getBreadcrumbs());
    expect(globalThis.fetch).not.toHaveBeenCalled();
  });
});
