import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useThemeColors } from '@/theme/theme-context';

type Props = {
  password: string;
  confirmPassword?: string;
};

export function PasswordRequirements({ password, confirmPassword }: Props) {
  const tc = useThemeColors();

  const rules = [
    { label: 'At least 10 characters', ok: password.length >= 10 },
    { label: 'Uppercase letter (A-Z)', ok: /[A-Z]/.test(password) },
    { label: 'Lowercase letter (a-z)', ok: /[a-z]/.test(password) },
    { label: 'Number (0-9)', ok: /\d/.test(password) },
  ];

  if (confirmPassword !== undefined && confirmPassword.length > 0) {
    rules.push({ label: 'Passwords match', ok: password === confirmPassword && password.length > 0 });
  }

  return (
    <View style={[styles.container, { backgroundColor: tc.glassSubtle, borderColor: tc.border }]}>
      {rules.map((rule) => (
        <View key={rule.label} style={styles.row}>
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
