import Ionicons from '@expo/vector-icons/Ionicons';
import { useState } from 'react';
import { ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';

import RewardedThemeAdModal from '@/components/RewardedThemeAdModal';
import { showToast } from '@/components/ui/Toast';
import { useLanguage } from '@/lib/i18n';
import type { ThemeName } from '@/theme/colors';
import {
  PREMIUM_THEMES,
  STANDARD_THEMES,
  THEME_UNLOCK_DAYS,
  formatRemainingBadge,
  type ThemeCatalogItem,
} from '@/theme/theme-catalog';
import { useTheme } from '@/theme/theme-context';

export default function ThemeSelector() {
  const {
    colors,
    isDark,
    preference,
    setPreference,
    unlockTheme,
    isThemeUnlocked,
    getThemeUnlockExpiry,
  } = useTheme();
  const { language } = useLanguage();
  const tx = (en: string, ne: string) => (language === 'ne' ? ne : en);

  const [adTheme, setAdTheme] = useState<ThemeCatalogItem | null>(null);

  const panelBg = colors.surface;
  const panelBorder = colors.border;
  const tileBg = colors.surface2 ?? colors.cardBg;
  const tileBorder = colors.borderMuted ?? colors.border;
  const sectionLabelColor = colors.textSecondary;
  const headerColor = colors.textSecondary;

  const handleSelectTheme = (item: ThemeCatalogItem) => {
    if (!item.isPremium || isThemeUnlocked(item.id)) {
      setPreference(item.id);
      return;
    }
    setAdTheme(item);
  };

  const handleAdUnlocked = (item: ThemeCatalogItem) => {
    if (item.id === 'system') return;
    unlockTheme(item.id as ThemeName);
    setPreference(item.id);
    setAdTheme(null);
    showToast.success(
      tx(
        `${item.name} is unlocked for ${THEME_UNLOCK_DAYS} days.`,
        `${item.nameNe} ${THEME_UNLOCK_DAYS} दिनको लागि अनलक भयो।`,
      ),
      tx('Theme Unlocked', 'थिम अनलक भयो'),
    );
  };

  const renderTile = (item: ThemeCatalogItem) => {
    const selected = preference === item.id;
    const unlocked = !item.isPremium || isThemeUnlocked(item.id);
    const expiry = item.isPremium && item.id !== 'system' ? getThemeUnlockExpiry(item.id as ThemeName) : undefined;
    const badge = item.isPremium && unlocked ? formatRemainingBadge(expiry) : null;
    const label = tx(item.shortName, item.shortNameNe);

    return (
      <TouchableOpacity
        key={item.id}
        accessibilityRole="radio"
        accessibilityState={{ selected, disabled: false }}
        accessibilityLabel={
          item.isPremium && !unlocked
            ? `${label} — ${tx('Watch rewarded video ad to unlock for 7 days', '७ दिनको लागि अनलक गर्न भिडियो विज्ञापन हेर्नुहोस्')}`
            : label
        }
        onPress={() => handleSelectTheme(item)}
        activeOpacity={0.82}
        style={[
          styles.tile,
          {
            backgroundColor: selected
              ? (colors.surfaceActive ?? colors.surfaceAlt)
              : tileBg,
            borderColor: selected ? item.accentBorder : tileBorder,
            borderWidth: selected ? 2 : 1.25,
          },
        ]}
      >
        {/* Top-right status badge for Premium Aether themes */}
        {item.isPremium ? (
          <View
            style={[
              styles.statusBadge,
              {
                backgroundColor: unlocked
                  ? colors.successSoft
                  : (colors.surfaceMuted ?? colors.surfaceNeutral),
              },
            ]}
          >
            {unlocked && badge ? (
              <Text
                style={[
                  styles.statusBadgeText,
                  { color: colors.success },
                ]}
              >
                {badge}
              </Text>
            ) : (
              <Ionicons
                name="lock-closed"
                size={10}
                color={colors.textMuted}
              />
            )}
          </View>
        ) : null}

        <View
          style={[
            styles.iconBox,
            { backgroundColor: item.iconBg },
          ]}
        >
          <Ionicons name={item.icon as any} size={20} color={item.iconColor} />
        </View>

        <Text
          style={[
            styles.tileLabel,
            { color: isDark ? colors.text : colors.textSecondary },
          ]}
          numberOfLines={2}
        >
          {label}
        </Text>

        {/* Active indicator pill matching the MeroKitab Appearance picker */}
        {selected ? (
          <View
            style={[
              styles.activeBar,
              { backgroundColor: item.accentBorder },
            ]}
          />
        ) : null}
      </TouchableOpacity>
    );
  };

  return (
    <View style={styles.wrapper}>
      {/* Section Header */}
      <View style={styles.headerRow}>
        <Ionicons name="color-palette-outline" size={16} color={headerColor} />
        <Text style={[styles.headerText, { color: headerColor }]}>
          {tx('APPEARANCE', 'रूपरंग')}
        </Text>
      </View>

      {/* Main Card */}
      <View
        style={[
          styles.panel,
          {
            backgroundColor: panelBg,
            borderColor: panelBorder,
          },
        ]}
      >
        {/* Standard Themes */}
        <Text style={[styles.groupTitle, { color: sectionLabelColor }]}>
          {tx('Standard Themes', 'सामान्य थिमहरू')}
        </Text>
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.scrollRow}
        >
          {STANDARD_THEMES.map(renderTile)}
        </ScrollView>

        {/* Premium Aether Themes */}
        <View style={styles.premiumHeader}>
          <Text style={[styles.groupTitle, { color: sectionLabelColor, marginBottom: 0 }]}>
            {tx('Premium Aether Themes', 'प्रिमियम इथर थिमहरू')}
          </Text>
          <Text style={[styles.premiumHint, { color: colors.textMuted }]}>
            {tx('Watch ad • 7 days', 'भिडियो विज्ञापन • ७ दिन')}
          </Text>
        </View>
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.scrollRow}
        >
          {PREMIUM_THEMES.map(renderTile)}
        </ScrollView>
      </View>

      {/* Rewarded Video Ad Unlock Modal */}
      <RewardedThemeAdModal
        theme={adTheme}
        visible={adTheme !== null}
        onClose={() => setAdTheme(null)}
        onUnlocked={handleAdUnlocked}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  wrapper: {
    marginBottom: 18,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    marginBottom: 10,
    paddingHorizontal: 2,
  },
  headerText: {
    fontSize: 12.5,
    fontWeight: '800',
    letterSpacing: 1.1,
  },
  panel: {
    borderRadius: 22,
    borderWidth: 1,
    paddingVertical: 16,
  },
  groupTitle: {
    fontSize: 13.5,
    fontWeight: '700',
    paddingHorizontal: 16,
    marginBottom: 10,
  },
  premiumHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingRight: 16,
    marginTop: 18,
    marginBottom: 10,
  },
  premiumHint: {
    fontSize: 11,
    fontWeight: '600',
  },
  scrollRow: {
    paddingHorizontal: 16,
    gap: 10,
  },
  tile: {
    width: 86,
    minHeight: 100,
    borderRadius: 20,
    paddingHorizontal: 8,
    paddingTop: 14,
    paddingBottom: 12,
    alignItems: 'center',
    justifyContent: 'flex-start',
    position: 'relative',
  },
  statusBadge: {
    position: 'absolute',
    top: 6,
    right: 6,
    minWidth: 18,
    height: 18,
    borderRadius: 9,
    paddingHorizontal: 5,
    alignItems: 'center',
    justifyContent: 'center',
  },
  statusBadgeText: {
    fontSize: 9.5,
    fontWeight: '800',
  },
  iconBox: {
    width: 40,
    height: 40,
    borderRadius: 13,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 8,
  },
  tileLabel: {
    fontSize: 12,
    fontWeight: '700',
    textAlign: 'center',
    lineHeight: 15,
  },
  activeBar: {
    width: 22,
    height: 3.5,
    borderRadius: 2,
    marginTop: 7,
  },
});
