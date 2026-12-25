import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useThemeColors } from '@/theme/theme-context';
import { useLanguage } from '@/lib/i18n';

type Props = {
  password: string;
  confirmPassword?: string;
};

export function PasswordRequirements({ password, confirmPassword }: Props) {
  const tc = useThemeColors();
  const { t } = useLanguage();

  const rules = [
    { key: 'length', label: t('auth.password.ruleLength'), ok: password.length >= 10 },
    { key: 'upper', label: t('auth.password.ruleUpper'), ok: /[A-Z]/.test(password) },
    { key: 'lower', label: t('auth.password.ruleLower'), ok: /[a-z]/.test(password) },
    { key: 'number', label: t('auth.password.ruleNumber'), ok: /\d/.test(password) },
  ];

  if (confirmPassword !== undefined && confirmPassword.length > 0) {
    rules.push({
      key: 'match',
      label: t('auth.password.ruleMatch'),
      ok: password === confirmPassword && password.length > 0,
    });
  }

  return (
    <View style={[styles.container, { backgroundColor: tc.cardSubtle, borderColor: tc.border }]}>
      {rules.map((rule) => (
        <View key={rule.key} style={styles.row}>
          <Ionicons
            name={rule.ok ? 'checkmark-circle' : 'ellipse-outline'}
            size={14}
            color={rule.ok ? tc.success : tc.mutedText}
          />
          <Text style={[styles.label, { color: rule.ok ? tc.cardText : tc.mutedText }]}>
            {rule.label}
          </Text>
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    borderWidth: 1,
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
    gap: 6,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  label: {
    fontSize: 12,
    fontWeight: '500',
  },
});
