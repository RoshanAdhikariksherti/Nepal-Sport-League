import * as FileSystem from 'expo-file-system/legacy';
import { Platform } from 'react-native';

const WEB_LOG_KEY = 'nepal-sport-league.app-errors.log';
const MAX_WEB_LOG_CHARS = 120_000;
const MAX_NATIVE_LOG_CHARS = 120_000;
let writeQueue: Promise<void> = Promise.resolve();

function scrub(value: unknown): string | undefined {
  if (typeof value !== 'string' || !value) return undefined;
  return value
    .replace(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi, '[email]')
    .replace(/\+?[0-9][0-9\s().-]{7,}[0-9]/g, '[phone]')
    .replace(/("(?:access_token|refresh_token|token|apikey|api_key|password|code)"\s*:\s*")[^"]*(")/gi, '$1[redacted]$2')
    .replace(/(Bearer\s+)[A-Z0-9._~+\/-]+=*/gi, '$1[redacted]')
    .replace(/(access_token|refresh_token|token|apikey|api_key|password|code)=([^&\s]+)/gi, '$1=[redacted]')
    .slice(0, 1200);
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
  const entry = {
    timestamp: new Date().toISOString(),
    platform: Platform.OS,
    scope: scrub(scope),
    ...Object.fromEntries(Object.entries(context).map(([key, value]) => [key, scrub(String(value))])),
    name: scrub(field(error, 'name')),
    code: scrub(field(error, 'code')),
    status: numericField(field(error, 'status')) ?? numericField(context.status),
    message: scrub(field(error, 'message') ?? (error instanceof Error ? error.message : String(error))),
    details: scrub(field(error, 'details')),
    hint: scrub(field(error, 'hint')),
  };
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
