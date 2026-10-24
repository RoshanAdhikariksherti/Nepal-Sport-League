import { diagnosticLogLocation, writeDiagnosticLog } from './diagnostics';

export async function writeSignupFailureLog(stage: string, error: unknown) {
  await writeDiagnosticLog(`signup.${stage}`, error);
  return diagnosticLogLocation();
}
