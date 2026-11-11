import { Platform } from 'react-native';
import { writeDiagnosticLog } from './diagnostics';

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
    this.userContext = user ? { ...user } : null;
  }

  public addBreadcrumb(crumb: Breadcrumb) {
    const entry: Breadcrumb = {
      timestamp: Date.now(),
      level: 'info',
      ...crumb,
    };
    this.breadcrumbs.push(entry);
    if (this.breadcrumbs.length > this.maxBreadcrumbs) {
      this.breadcrumbs.shift();
    }
  }

  public getBreadcrumbs(): Breadcrumb[] {
    return [...this.breadcrumbs];
  }

  /**
   * Captures an exception and delivers it to Sentry (if DSN configured)
   * and the local diagnostics buffer.
   */
  public captureException(error: unknown, context?: ErrorReportContext) {
    const err = error instanceof Error ? error : new Error(String(error));
    const level: SeverityLevel = context?.level ?? 'error';

    // 1. Write to local diagnostic file / localStorage
    void writeDiagnosticLog('reporting.captureException', err, {
      level,
      tags: JSON.stringify(context?.tags ?? {}),
      extra: JSON.stringify(context?.extra ?? {}),
      user: this.userContext?.id ?? 'anonymous',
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
      void this.sendToSentry(err, level, context);
    }

    if (__DEV__ && process.env.NODE_ENV !== 'test') {
      // Keep visible in local development console
      console.error('[ReportingService Caught Exception]:', err, context);
    }
  }

  public captureMessage(message: string, level: SeverityLevel = 'info', context?: ErrorReportContext) {
    void writeDiagnosticLog('reporting.captureMessage', new Error(message), {
      level,
      context: JSON.stringify(context ?? {}),
    });

    this.addBreadcrumb({
      message,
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
        const reason = event.reason;
        this.captureException(reason instanceof Error ? reason : new Error(String(reason)), {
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

      const payload = {
        event_id: Math.random().toString(36).substring(2) + Date.now().toString(36),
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
        breadcrumbs: this.breadcrumbs.slice(-20),
        user: this.userContext ? { id: this.userContext.id } : undefined,
        tags: {
          os: Platform.OS,
          ...context?.tags,
        },
        extra: {
          ...context?.extra,
        },
      };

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
