/**
 * Rewarded video ad configuration & timing for unlocking Premium Aether themes.
 *
 * When a native ad SDK (such as `react-native-google-mobile-ads`) is configured
 * for production Android/iOS builds, wire it into the modal's load/show lifecycle
 * using the same contract: fully load first -> complete video playback -> grant
 * reward for `THEME_UNLOCK_DAYS` days.
 */
import { THEME_UNLOCK_DAYS, THEME_UNLOCK_MS } from '@/theme/theme-catalog';

export { THEME_UNLOCK_DAYS, THEME_UNLOCK_MS };

/** Time spent preloading the rewarded ad before playback starts (ms). */
export const REWARDED_AD_LOAD_MS = 1200;

/** Full rewarded video duration in seconds required before unlocking the theme. */
export const REWARDED_AD_DURATION_SECONDS = 5;

export type RewardedAdPhase = 'loading' | 'playing' | 'completed';
