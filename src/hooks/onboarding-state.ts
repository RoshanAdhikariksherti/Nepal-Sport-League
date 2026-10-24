import AsyncStorage from '@react-native-async-storage/async-storage';
import { writeDiagnosticLog } from '@/lib/diagnostics';

const ONBOARDING_COMPLETE_KEY = 'nepal-sport-league:onboarding-complete';

export async function hasCompletedOnboarding() {
  try {
    return (await AsyncStorage.getItem(ONBOARDING_COMPLETE_KEY)) === 'true';
  } catch (error) {
    void writeDiagnosticLog('onboarding.read', error);
    return false;
  }
}

export async function markOnboardingComplete() {
  try {
    await AsyncStorage.setItem(ONBOARDING_COMPLETE_KEY, 'true');
  } catch (error) {
    void writeDiagnosticLog('onboarding.write', error);
    // Keep onboarding usable if storage is unavailable; it will be shown again next launch.
  }
}
