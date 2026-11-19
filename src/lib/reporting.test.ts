import { reporting, reportError, reportMessage } from './reporting';
import { writeDiagnosticLog } from './diagnostics';

jest.mock('./diagnostics', () => ({
  ...jest.requireActual('./diagnostics'),
  writeDiagnosticLog: jest.fn().mockResolvedValue(undefined),
}));

describe('Reporting Service', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('initializes and adds breadcrumbs', () => {
    reporting.init({ environment: 'test', release: '1.0.0-test' });
    reporting.addBreadcrumb({ message: 'User navigated to home', category: 'navigation' });
    const breadcrumbs = reporting.getBreadcrumbs();
    expect(breadcrumbs.some((b) => b.message === 'User navigated to home')).toBe(true);
  });

  it('captures exceptions and logs diagnostics', () => {
    const testError = new Error('Test caught error');
    reportError(testError, { tags: { screen: 'home' } });

    expect(writeDiagnosticLog).toHaveBeenCalledWith(
      'reporting.captureException',
      testError,
      expect.objectContaining({
        level: 'error',
      }),
    );
  });

  it('captures info messages', () => {
    reportMessage('Informational notice', 'info');

    expect(writeDiagnosticLog).toHaveBeenCalledWith(
      'reporting.captureMessage',
      expect.any(Error),
      expect.objectContaining({
        level: 'info',
      }),
    );
  });

  it('sets user context', () => {
    reporting.setUserContext({ id: '12345678-1234-4123-8123-123456789012' });
    reportError(new Error('User action error'));
    expect(writeDiagnosticLog).toHaveBeenCalledWith(
      'reporting.captureException',
      expect.any(Error),
      expect.objectContaining({
        user: '12345678-1234-4123-8123-123456789012',
      }),
    );
  });
});
