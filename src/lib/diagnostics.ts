import * as FileSystem from 'expo-file-system/legacy';
import { Platform } from 'react-native';

const WEB_LOG_KEY = 'nepal-sport-league.app-errors.log';
const MAX_WEB_LOG_CHARS = 120_000;
const MAX_NATIVE_LOG_CHARS = 120_000;
let writeQueue: Promise<void> = Promise.resolve();

const MAX_DIAGNOSTIC_DEPTH = 8;
const UUID_PATTERN = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;

function sensitiveField(key: string, value: unknown): boolean {
  const normalized = key.replace(/[^a-z0-9]/gi, '').toLowerCase();
  if (normalized === 'code') {
    // SQLSTATE, PostgREST and symbolic error codes are useful diagnostics,
    // unlike OTPs and invitation/authorization codes.
    return value != null && !((typeof value === 'string' || typeof value === 'number')
      && /^(?:\d{5}|PGRST\d+|E[A-Z0-9_]+|[a-zA-Z][a-zA-Z0-9]*(?:_[a-zA-Z0-9]+)+)$/.test(String(value)));
  }
  return /password|passwd|passphrase|token|secret|apikey|authorization|cookie|otp|servicerole|hash|privatekey|credential|verificationcode|invitationcode|authcode|email|phone/.test(normalized)
    || normalized === 'pin';
}

export function sanitizeDiagnosticText(value: string): string {
  return value
    .replace(/(\bBearer(?:\s+|%20))[A-Z0-9._~+\/%-]+=*/gi, '$1[redacted]')
    .replace(/\b(?:eyJ[A-Z0-9_-]*|e30)\.[A-Z0-9_-]+\.[A-Z0-9_-]+\b/gi, '[redacted]')
    .replace(/\bsb_secret_[A-Z0-9_-]+\b/gi, '[redacted]')
    .replace(/\$2[aby]\$\d{2}\$[./A-Z0-9]{53}/gi, '[redacted]')
    .replace(/\b[a-f0-9]{64}\b/gi, '[redacted]')
    .replace(/((["']?)([A-Z0-9_.-]+)\2\s*=\s*)("(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|[^\s&,;}\][=]+)/gi,
      (match, prefix: string, _quote: string, key: string, raw: string) => {
        const text = /^['"]/.test(raw) ? raw.slice(1, -1) : raw;
        if (!sensitiveField(key, text)) return match;
        const quote = /^['"]/.test(raw) ? raw[0] : '';
        return `${prefix}${quote}[redacted]${quote}`;
      })
    .replace(/((["']?)([A-Z0-9_.-]+)\2\s*[:=]\s*)("(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|[^\s&,;}\][=]+)/gi,
      (match, prefix: string, _quote: string, key: string, raw: string) => {
        const text = /^["']/.test(raw) ? raw.slice(1, -1) : raw;
        if (!sensitiveField(key, text)) return match;
        const quote = /^["']/.test(raw) ? raw[0] : '';
        return `${prefix}${quote}[redacted]${quote}`;
      })
    .replace(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi, '[email]')
    .replace(/(?<![a-z0-9_-])\d{6}(?![a-z0-9_-])/gi, '[redacted]')
    .replace(/(?<![a-z0-9_-])\+?\d[\d \t().-]{7,}\d(?![a-z0-9_-])/gi,
      (match) => UUID_PATTERN.test(match) ? match : '[phone]')
    .slice(0, 1200);
}

export function sanitizeDiagnosticValue(value: unknown): unknown {
  const seen = new WeakSet<object>();
  const visit = (input: unknown, depth: number): unknown => {
    if (typeof input === 'string') return sanitizeDiagnosticText(input);
    if (typeof input === 'number') return /^\d{6}$/.test(String(input)) ? '[redacted]' : input;
    if (input == null || typeof input === 'boolean') return input;
    if (typeof input !== 'object') return '[redacted]';
    if (depth >= MAX_DIAGNOSTIC_DEPTH) return '[max-depth]';
    if (seen.has(input)) return '[circular]';
    seen.add(input);
    const fields = input instanceof Error
      ? { ...input, name: input.name, message: input.message, stack: input.stack }
      : input;
    const result = Array.isArray(fields)
      ? fields.map((item) => visit(item, depth + 1))
      : Object.fromEntries(Object.entries(fields).map(([key, item]) => [
        sanitizeDiagnosticText(key),
        sensitiveField(key, item) ? '[redacted]' : visit(item, depth + 1),
      ]));
    seen.delete(input);
    return result;
  };
  return visit(value, 0);
}

function scrub(value: unknown): string | undefined {
  return typeof value === 'string' && value ? sanitizeDiagnosticText(value) : undefined;
}

function field(error: unknown, name: string): unknown {
  return error && typeof error === 'object' && name in error
    ? (error as Record<string, unknown>)[name]
    : undefined;
}

function numericField(value: unknown): number | undefined {
  return typeof value === 'number' ? value : undefined;
}

function getLogPath() {
  return Platform.OS === 'web' ? WEB_LOG_KEY : `${FileSystem.documentDirectory ?? ''}app-errors.log`;
}

export function writeDiagnosticLog(scope: string, error: unknown, context: Record<string, unknown> = {}) {
  const entry = sanitizeDiagnosticValue({
    ...context,
    timestamp: new Date().toISOString(),
    platform: Platform.OS,
    scope: scrub(scope),
    name: scrub(field(error, 'name')),
    code: field(error, 'code'),
    status: numericField(field(error, 'status')) ?? numericField(context.status),
    message: scrub(field(error, 'message') ?? (typeof error === 'string'
      ? error : JSON.stringify(sanitizeDiagnosticValue(error)))),
    details: sanitizeDiagnosticValue(field(error, 'details')),
    hint: sanitizeDiagnosticValue(field(error, 'hint')),
  });
  const line = `${JSON.stringify(entry)}\n`;

  writeQueue = writeQueue.then(async () => {
    if (Platform.OS === 'web') {
      try {
        const storage = globalThis.localStorage;
        if (!storage) return;
        const previous = storage.getItem(WEB_LOG_KEY) ?? '';
        storage.setItem(WEB_LOG_KEY, `${previous}${line}`.slice(-MAX_WEB_LOG_CHARS));
      } catch {
        // Logging must never break an app request, including private browsing.
      }
      return;
    }

    const directory = FileSystem.documentDirectory;
    if (!directory) return;
    try {
      const path = `${directory}app-errors.log`;
      const info = await FileSystem.getInfoAsync(path);
      if (info.exists && (info.size ?? 0) > MAX_NATIVE_LOG_CHARS) {
        const previous = await FileSystem.readAsStringAsync(path, { encoding: FileSystem.EncodingType.UTF8 });
        await FileSystem.writeAsStringAsync(path, previous.slice(-MAX_NATIVE_LOG_CHARS), {
          encoding: FileSystem.EncodingType.UTF8,
        });
      }
      await FileSystem.writeAsStringAsync(path, line, {
        encoding: FileSystem.EncodingType.UTF8,
        append: true,
      });
    } catch {
      // A full or unavailable device filesystem must not block user actions.
    }
  });
  return writeQueue;
}

function safeEndpoint(input: RequestInfo | URL): string {
  try {
    const raw = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
    const url = new URL(raw);
    const path = url.pathname.split('/').slice(0, 6).map((segment) =>
      /^[0-9a-f]{8}-[0-9a-f-]{27,}$/i.test(segment) ? '[id]' : segment,
    ).join('/');
    // Keep the public hostname so a connection failure can be tied to the
    // configured Supabase project; omit query strings and credentials.
    return `${url.host}${path}`;
  } catch {
    return 'unknown';
  }
}

export async function diagnosticFetch(input: RequestInfo | URL, init?: RequestInit): Promise<Response> {
  const method = init?.method ?? (typeof Request !== 'undefined' && input instanceof Request ? input.method : 'GET');
  try {
    const response = await globalThis.fetch(input, init);
    if (!response.ok) {
      void response.clone().text().then((text) => {
        let payload: unknown;
        try { payload = JSON.parse(text); } catch { payload = { message: text }; }
        void writeDiagnosticLog('supabase.http', payload, {
          status: response.status,
          method: method.toUpperCase(),
          endpoint: safeEndpoint(input),
        });
      }).catch(() => {
        void writeDiagnosticLog('supabase.http', new Error('Could not read error response'), {
          status: response.status,
          method: method.toUpperCase(),
          endpoint: safeEndpoint(input),
        });
      });
    }
    return response;
  } catch (error) {
    void writeDiagnosticLog('supabase.network', error, {
      method: method.toUpperCase(),
      endpoint: safeEndpoint(input),
    });
    throw error;
  }
}

export function diagnosticLogLocation() {
  return getLogPath();
}

export function realtimeStatusLogger(channel: string) {
  return (status: string, error?: Error) => {
    if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') {
      void writeDiagnosticLog(`supabase.realtime.${channel}`, error ?? new Error(`Realtime channel ${status}`), { status });
    }
  };
}
