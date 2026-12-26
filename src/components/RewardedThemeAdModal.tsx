import Ionicons from '@expo/vector-icons/Ionicons';
import { LinearGradient } from 'expo-linear-gradient';
import { useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Animated,
  Easing,
  Modal,
  Platform,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';

import { useLanguage } from '@/lib/i18n';
import {
  REWARDED_AD_DURATION_SECONDS,
  REWARDED_AD_LOAD_MS,
  THEME_UNLOCK_DAYS,
  type RewardedAdPhase,
} from '@/lib/rewarded-ad';
import { themeColors } from '@/theme/colors';
import type { ThemeCatalogItem } from '@/theme/theme-catalog';
import { useTheme } from '@/theme/theme-context';

type Props = {
  theme: ThemeCatalogItem | null;
  visible: boolean;
  onClose: () => void;
  onUnlocked: (theme: ThemeCatalogItem) => void;
};

export default function RewardedThemeAdModal({ theme, visible, onClose, onUnlocked }: Props) {
  const { colors } = useTheme();
  const { language } = useLanguage();
  const tx = (en: string, ne: string) => (language === 'ne' ? ne : en);

  const [phase, setPhase] = useState<RewardedAdPhase>('loading');
  const [secondsLeft, setSecondsLeft] = useState(REWARDED_AD_DURATION_SECONDS);
  const [showExitHint, setShowExitHint] = useState(false);

  const [progressAnim] = useState(() => new Animated.Value(0));
  const loadTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const countdownRef = useRef<ReturnType<typeof setInterval> | null>(null);

  const clearTimers = () => {
    if (loadTimerRef.current) {
      clearTimeout(loadTimerRef.current);
      loadTimerRef.current = null;
    }
    if (countdownRef.current) {
      clearInterval(countdownRef.current);
      countdownRef.current = null;
    }
    progressAnim.stopAnimation();
  };

  useEffect(() => {
    if (!visible || !theme) {
      clearTimers();
      progressAnim.setValue(0);
      return;
    }

    clearTimers();
    progressAnim.setValue(0);

    // Phase 1: Prepare the theme preview unlock (no external ad SDK yet).
    loadTimerRef.current = setTimeout(() => {
      setPhase('playing');
      Animated.timing(progressAnim, {
        toValue: 1,
        duration: REWARDED_AD_DURATION_SECONDS * 1000,
        easing: Easing.linear,
        useNativeDriver: false,
      }).start();

      let remaining = REWARDED_AD_DURATION_SECONDS;
      countdownRef.current = setInterval(() => {
        remaining -= 1;
        setSecondsLeft(Math.max(0, remaining));
        if (remaining <= 0) {
          clearTimers();
          setPhase('completed');
        }
      }, 1000);
    }, REWARDED_AD_LOAD_MS);

    return () => {
      clearTimers();
      setPhase('loading');
      setSecondsLeft(REWARDED_AD_DURATION_SECONDS);
      setShowExitHint(false);
    };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible, theme, progressAnim]);

  if (!theme) return null;

  const themeLabel = tx(theme.name, theme.nameNe);
  const themeTagline = tx(theme.tagline, theme.taglineNe);

  const handleClosePress = () => {
    if (phase === 'completed') {
      onClose();
      return;
    }
    if (!showExitHint) {
      setShowExitHint(true);
      return;
    }
    clearTimers();
    onClose();
  };

  const handleClaimAndApply = () => {
    onUnlocked(theme);
  };

  const progressWidth = progressAnim.interpolate({
    inputRange: [0, 1],
    outputRange: ['0%', '100%'],
  });

  const targetPalette = theme.id !== 'system' ? themeColors[theme.id] : undefined;
  const modalCardBg = colors.surface;
  const modalBorder = colors.border;
  const subtleText = colors.textMuted;
  const primaryText = colors.text;
  // Stage text and gradient follow the target theme palette so the preview accurately showcases it.
  const stagePrimaryText = targetPalette?.text ?? colors.text;
  const stageSubtleText = targetPalette?.textMuted ?? colors.textMuted;
  const stageGradient: [string, string, string] = targetPalette
    ? [targetPalette.gradientStart, targetPalette.gradientMid, targetPalette.gradientEnd]
    : [colors.gradientStart, colors.gradientMid, colors.gradientEnd];
  const ctaTextColor = targetPalette?.onPrimary ?? colors.onPrimary;

  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      onRequestClose={handleClosePress}
      statusBarTranslucent
    >
      <View style={[styles.backdrop, { backgroundColor: colors.scrim }]}>
        <View
          style={[
            styles.card,
            {
              backgroundColor: modalCardBg,
              borderColor: modalBorder,
            },
          ]}
        >
          {/* Top header */}
          <View style={styles.topRow}>
            <View style={[styles.badgePill, { backgroundColor: `${theme.iconBg}22` }]}>
              <Ionicons
                name={phase === 'completed' ? 'checkmark-circle' : 'color-palette'}
                size={14}
                color={theme.accentBorder}
              />
              <Text style={[styles.badgeText, { color: primaryText }]}>
                {phase === 'loading'
                  ? tx('Preparing Preview', 'पूर्वावलोकन तयार हुँदैछ')
                  : phase === 'playing'
                    ? tx(`Unlocking in ${secondsLeft}s`, `${secondsLeft} सेकेन्डमा अनलक`)
                    : tx('Preview Unlocked', 'पूर्वावलोकन अनलक भयो')}
              </Text>
            </View>
            <TouchableOpacity
              accessibilityRole="button"
              accessibilityLabel={tx('Close theme preview modal', 'बन्द गर्नुहोस्')}
              onPress={handleClosePress}
              hitSlop={10}
              style={[styles.closeBtn, { backgroundColor: colors.surfaceMuted }]}
            >
              <Ionicons name="close" size={18} color={primaryText} />
            </TouchableOpacity>
          </View>

          {/* Theme Preview Unlock stage */}
          <View style={[styles.stage, { borderColor: targetPalette?.border ?? modalBorder }]}>
            <LinearGradient
              colors={stageGradient}
              start={{ x: 0, y: 0 }}
              end={{ x: 1, y: 1 }}
              style={StyleSheet.absoluteFill}
            />

            {phase === 'loading' ? (
              <View style={styles.stageCenter}>
                <ActivityIndicator size="large" color={theme.accentBorder} />
                <Text style={[styles.stageTitle, { color: stagePrimaryText, marginTop: 14 }]}>
                  {tx('Preparing theme preview...', 'थिम पूर्वावलोकन तयार हुँदैछ...')}
                </Text>
                <Text style={[styles.stageSub, { color: stageSubtleText }]}>
                  {tx('Loading your preview unlock experience.', 'तपाईंको पूर्वावलोकन अनलक लोड हुँदैछ।')}
                </Text>
              </View>
            ) : null}

            {phase === 'playing' ? (
              <View style={styles.stageCenter}>
                <View style={[styles.themePreviewTile, { backgroundColor: theme.iconBg }]}>
                  <Ionicons name={theme.icon as any} size={34} color={theme.iconColor} />
                </View>
                <Text style={[styles.stageTitle, { color: stagePrimaryText, marginTop: 14 }]}>
                  {themeLabel}
                </Text>
                <Text style={[styles.stageSub, { color: stageSubtleText }]}>
                  {themeTagline}
                </Text>

                <View style={styles.playingMeta}>
                  <Ionicons name="time-outline" size={16} color={theme.accentBorder} />
                  <Text style={[styles.playingMetaText, { color: stagePrimaryText }]}>
                    {tx(
                      `Preview unlock active • ${secondsLeft}s remaining`,
                      `पूर्वावलोकन अनलक हुँदैछ • ${secondsLeft} सेकेन्ड बाँकी`,
                    )}
                  </Text>
                </View>

                <View style={styles.progressTrack}>
                  <Animated.View
                    style={[
                      styles.progressFill,
                      { width: progressWidth, backgroundColor: theme.accentBorder },
                    ]}
                  />
                </View>
              </View>
            ) : null}

            {phase === 'completed' ? (
              <View style={styles.stageCenter}>
                <View style={[styles.unlockedCircle, { backgroundColor: `${theme.accentBorder}26`, borderColor: theme.accentBorder }]}>
                  <Ionicons name="checkmark" size={34} color={theme.accentBorder} />
                </View>
                <Text style={[styles.stageTitle, { color: stagePrimaryText, marginTop: 14 }]}>
                  {tx(`${themeLabel} Unlocked!`, `${themeLabel} अनलक भयो!`)}
                </Text>
                <Text style={[styles.stageSub, { color: stageSubtleText }]}>
                  {tx(
                    `Enjoy this theme preview for ${THEME_UNLOCK_DAYS} days. Unlock again anytime after it expires.`,
                    `यो थिम पूर्वावलोकन ${THEME_UNLOCK_DAYS} दिनसम्म प्रयोग गर्नुहोस्। म्याद सकिएपछि फेरि अनलक गर्न सकिन्छ।`,
                  )}
                </Text>
              </View>
            ) : null}
          </View>

          {showExitHint && phase !== 'completed' ? (
            <View style={[styles.exitWarning, { backgroundColor: colors.warningSoft, borderColor: colors.warning }]}>
              <Ionicons name="warning-outline" size={16} color={colors.warning} />
              <Text style={[styles.exitWarningText, { color: primaryText }]}>
                {tx(
                  'Close again to cancel. Closing early will not unlock the theme preview.',
                  'रद्द गर्न फेरि बन्द थिच्नुहोस्। बीचमा बन्द गर्दा थिम अनलक हुँदैन।',
                )}
              </Text>
            </View>
          ) : null}

          {/* Footer CTA */}
          {phase === 'completed' ? (
            <TouchableOpacity
              accessibilityRole="button"
              onPress={handleClaimAndApply}
              activeOpacity={0.85}
              style={[styles.primaryBtn, { backgroundColor: theme.accentBorder }]}
            >
              <Ionicons name="color-palette" size={18} color={ctaTextColor} />
              <Text style={[styles.primaryBtnText, { color: ctaTextColor }]}>
                {tx(`Apply ${themeLabel}`, `${themeLabel} लागू गर्नुहोस्`)}
              </Text>
            </TouchableOpacity>
          ) : (
            <View style={styles.footerInfoRow}>
              <Ionicons name="lock-open-outline" size={15} color={colors.textMuted} />
              <Text style={[styles.footerInfoText, { color: subtleText }]}>
                {tx(
                  `Wait for the preview countdown to unlock ${themeLabel} for ${THEME_UNLOCK_DAYS} days`,
                  `${THEME_UNLOCK_DAYS} दिनको लागि ${themeLabel} अनलक गर्न काउन्टडाउन सकिनुहोस्`,
                )}
              </Text>
            </View>
          )}
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(2, 6, 23, 0.72)',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 20,
  },
  card: {
    width: '100%',
    maxWidth: 400,
    borderRadius: 24,
    borderWidth: 1,
    padding: 18,
    gap: 14,
    ...Platform.select({
      ios: {
        shadowColor: '#000',
        shadowOffset: { width: 0, height: 14 },
        shadowOpacity: 0.35,
        shadowRadius: 28,
      },
      android: { elevation: 14 },
      default: {},
    }),
  },
  topRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
  },
  badgePill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 11,
    paddingVertical: 6,
    borderRadius: 999,
  },
  badgeText: {
    fontSize: 12,
    fontWeight: '700',
  },
  closeBtn: {
    width: 32,
    height: 32,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stage: {
    minHeight: 224,
    borderRadius: 18,
    borderWidth: 1,
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 20,
  },
  stageCenter: {
    width: '100%',
    alignItems: 'center',
    justifyContent: 'center',
  },
  themePreviewTile: {
    width: 68,
    height: 68,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
  },
  unlockedCircle: {
    width: 68,
    height: 68,
    borderRadius: 34,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stageTitle: {
    fontSize: 18,
    fontWeight: '800',
    textAlign: 'center',
  },
  stageSub: {
    fontSize: 13,
    lineHeight: 19,
    textAlign: 'center',
    marginTop: 6,
    maxWidth: 290,
  },
  playingMeta: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginTop: 18,
  },
  playingMetaText: {
    fontSize: 12.5,
    fontWeight: '600',
  },
  progressTrack: {
    width: '100%',
    height: 6,
    borderRadius: 3,
    backgroundColor: 'rgba(148, 163, 184, 0.28)',
    overflow: 'hidden',
    marginTop: 10,
  },
  progressFill: {
    height: '100%',
    borderRadius: 3,
  },
  exitWarning: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 9,
  },
  exitWarningText: {
    flex: 1,
    fontSize: 12,
    lineHeight: 17,
    fontWeight: '500',
  },
  primaryBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    height: 48,
    borderRadius: 14,
  },
  primaryBtnText: {
    fontSize: 15,
    fontWeight: '700',
  },
  footerInfoRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 6,
  },
  footerInfoText: {
    fontSize: 12,
    textAlign: 'center',
    fontWeight: '500',
  },
});
