import { Platform } from 'react-native';
import { sanitizeDiagnosticText, sanitizeDiagnosticValue, writeDiagnosticLog } from './diagnostics';

export type SeverityLevel = 'fatal' | 'error' | 'warning' | 'info' | 'debug';

export interface Breadcrumb {
  message: string;
  category?: string;
  level?: SeverityLevel;
  timestamp?: number;
  data?: Record<string, unknown>;
}

export interface UserContext {
  id?: string;
  email?: string;
  role?: string;
  [key: string]: unknown;
}

export interface ErrorReportContext {
  tags?: Record<string, string>;
  extra?: Record<string, unknown>;
  level?: SeverityLevel;
  fingerprint?: string[];
  user?: UserContext;
}

function diagnosticUser(user?: UserContext | null): UserContext | null {
  const id = user?.id?.trim();
  return typeof id === 'string' && /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(id)
    ? { id } : null;
}

function diagnosticError(error: unknown): Error {
  const safe = sanitizeDiagnosticValue(error);
  const fields = safe && typeof safe === 'object' ? safe as Record<string, unknown> : {};
  const err = new Error(typeof fields.message === 'string'
    ? fields.message : typeof safe === 'string' ? safe : JSON.stringify(safe) ?? 'Unknown error');
  err.name = typeof fields.name === 'string' ? fields.name : 'Error';
  err.stack = typeof fields.stack === 'string' ? fields.stack : sanitizeDiagnosticText(err.stack ?? '');
  // Keep useful backend diagnostics, but never copy arbitrary error properties.
  for (const key of ['code', 'status', 'details', 'hint']) {
    if (key in fields) Object.assign(err, { [key]: fields[key] });
  }
  return err;
}

class ReportingService {
  private dsn: string | null = null;
  private environment: string = process.env.NODE_ENV || 'production';
  private release: string = '1.0.0';
  private userContext: UserContext | null = null;
  private breadcrumbs: Breadcrumb[] = [];
  private maxBreadcrumbs = 30;
  private isInitialized = false;

  constructor() {
    this.dsn = process.env.EXPO_PUBLIC_SENTRY_DSN?.trim() || null;
  }

  /**
   * Initializes global error listeners and telemetry.
   */
  public init(options?: { dsn?: string; release?: string; environment?: string }) {
    if (this.isInitialized) return;
    this.isInitialized = true;

    if (options?.dsn) this.dsn = options.dsn;
    if (options?.release) this.release = options.release;
    if (options?.environment) this.environment = options.environment;

    this.setupGlobalHandlers();
    this.addBreadcrumb({
      message: 'Reporting service initialized',
      category: 'lifecycle',
      level: 'info',
    });
  }

  public setUserContext(user: UserContext | null) {
    this.userContext = diagnosticUser(user);
  }

  private diagnosticContext(context?: ErrorReportContext): ErrorReportContext {
    return sanitizeDiagnosticValue({
      ...context,
      user: context?.user !== undefined ? diagnosticUser(context.user) : this.userContext,
    }) as ErrorReportContext;
  }

  public addBreadcrumb(crumb: Breadcrumb) {
    const entry = sanitizeDiagnosticValue({
      timestamp: Date.now(),
      level: 'info',
      ...crumb,
    }) as Breadcrumb;
    this.breadcrumbs.push(entry);
    if (this.breadcrumbs.length > this.maxBreadcrumbs) {
      this.breadcrumbs.shift();
    }
  }

  public getBreadcrumbs(): Breadcrumb[] {
    // Callers must not be able to mutate the sanitized buffer through a snapshot.
    return this.breadcrumbs.map((crumb) => sanitizeDiagnosticValue(crumb) as Breadcrumb);
  }

  /**
   * Captures an exception and delivers it to Sentry (if DSN configured)
   * and the local diagnostics buffer.
   */
  public captureException(error: unknown, context?: ErrorReportContext) {
    const err = diagnosticError(error);
    const safeContext = this.diagnosticContext(context);
    const level: SeverityLevel = safeContext.level ?? 'error';

    // 1. Write to local diagnostic file / localStorage
    void writeDiagnosticLog('reporting.captureException', err, {
      level,
      tags: safeContext.tags ?? {},
      extra: safeContext.extra ?? {},
      fingerprint: safeContext.fingerprint,
      user: safeContext.user?.id ?? 'anonymous',
    });

    // 2. Add breadcrumb
    this.addBreadcrumb({
      message: `Exception: ${err.message}`,
      category: 'error',
      level,
      data: { name: err.name, stack: err.stack?.slice(0, 300) },
    });

    // 3. Dispatch to remote Sentry service if configured
    if (this.dsn) {
      void this.sendToSentry(err, level, safeContext);
    }

    if (__DEV__ && process.env.NODE_ENV !== 'test') {
      // Keep visible in local development console
      console.error('[ReportingService Caught Exception]:', err, safeContext);
    }
  }

  public captureMessage(message: string, level: SeverityLevel = 'info', context?: ErrorReportContext) {
    const safeMessage = sanitizeDiagnosticText(message);
    const safeContext = this.diagnosticContext(context);
    void writeDiagnosticLog('reporting.captureMessage', diagnosticError(new Error(safeMessage)), {
      level: sanitizeDiagnosticText(level),
      context: safeContext,
    });

    this.addBreadcrumb({
      message: safeMessage,
      category: 'log',
      level,
    });
  }

  private setupGlobalHandlers() {
    if (Platform.OS === 'web' && typeof window !== 'undefined') {
      window.addEventListener('error', (event) => {
        this.captureException(event.error ?? new Error(event.message), {
          tags: { source: 'window.onerror' },
          extra: { filename: event.filename, lineno: event.lineno, colno: event.colno },
        });
      });

      window.addEventListener('unhandledrejection', (event) => {
        this.captureException(event.reason, {
          tags: { source: 'window.unhandledrejection' },
        });
      });
    }

    // React Native global handler
    const globalRef = globalThis as unknown as { ErrorUtils?: { setGlobalHandler: (handler: (error: unknown, isFatal?: boolean) => void) => void; getGlobalHandler?: () => (error: unknown, isFatal?: boolean) => void } };
    if (globalRef.ErrorUtils?.setGlobalHandler) {
      const defaultHandler = globalRef.ErrorUtils.getGlobalHandler?.();
      globalRef.ErrorUtils.setGlobalHandler((error: unknown, isFatal?: boolean) => {
        this.captureException(error, {
          level: isFatal ? 'fatal' : 'error',
          tags: { fatal: String(Boolean(isFatal)), source: 'ErrorUtils' },
        });
        if (defaultHandler) {
          defaultHandler(error, isFatal);
        }
      });
    }
  }

  private async sendToSentry(error: Error, level: SeverityLevel, context?: ErrorReportContext) {
    try {
      if (!this.dsn) return;
      const dsnUrl = new URL(this.dsn);
      const projectId = dsnUrl.pathname.replace(/^\//, '');
      const publicKey = dsnUrl.username;
      if (!projectId || !publicKey) return;

      const endpoint = `${dsnUrl.protocol}//${dsnUrl.host}/api/${projectId}/store/`;

      const eventBytes = new Uint8Array(16);
      if (typeof globalThis.crypto?.getRandomValues === 'function') {
        globalThis.crypto.getRandomValues(eventBytes);
      } else {
        for (let i = 0; i < 16; i++) eventBytes[i] = Math.floor(Math.random() * 256);
      }
      const eventId = Array.from(eventBytes, (b) => b.toString(16).padStart(2, '0')).join('');

      const payload = sanitizeDiagnosticValue({
        event_id: eventId,
        timestamp: new Date().toISOString(),
        platform: Platform.OS,
        level,
        logger: 'nepal-sport-league-client',
        release: this.release,
        environment: this.environment,
        exception: {
          values: [
            {
              type: error.name || 'Error',
              value: error.message || 'Unknown error',
              stacktrace: {
                frames: (error.stack || '')
                  .split('\n')
                  .slice(0, 15)
                  .map((line) => ({ filename: line.trim() })),
              },
            },
          ],
        },
        breadcrumbs: this.getBreadcrumbs().slice(-20),
        user: context?.user ?? undefined,
        fingerprint: context?.fingerprint,
        tags: {
          os: Platform.OS,
          ...context?.tags,
        },
        extra: {
          ...context?.extra,
        },
      });

      const response = await fetch(endpoint, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Sentry-Auth': `Sentry sentry_version=7, sentry_client=nepal-sport-league/1.0.0, sentry_key=${publicKey}`,
        },
        body: JSON.stringify(payload),
      });

      if (!response.ok) {
        void writeDiagnosticLog('reporting.sentry_http_error', new Error(`Sentry returned ${response.status}`), {
          status: response.status,
        });
      }
    } catch (e) {
      // Reporting service must never throw or disrupt user flow
      void writeDiagnosticLog('reporting.sentry_dispatch_failed', e);
    }
  }
}

export const reporting = new ReportingService();

export function reportError(error: unknown, context?: ErrorReportContext) {
  reporting.captureException(error, context);
}

export function reportMessage(message: string, level?: SeverityLevel, context?: ErrorReportContext) {
  reporting.captureMessage(message, level, context);
}
