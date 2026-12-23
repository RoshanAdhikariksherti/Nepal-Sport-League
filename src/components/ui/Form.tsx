import { forwardRef, useState } from 'react';
import {
  Pressable,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';

import { useTheme } from '@/theme/theme-context';
import { control } from '@/theme/colors';

type FieldProps = {
  label?: string;
  required?: boolean;
  error?: string | null;
  hint?: string;
  children: React.ReactNode;
  style?: StyleProp<ViewStyle>;
};

/**
 * Form field wrapper matching the demo's `.field`. Pass error/hint text and
 * wrap an input component.
 */
export function Field({ label, required, error, hint, children, style }: FieldProps) {
  const { colors } = useTheme();

  return (
    <View style={[styles.field, style]}>
      {label ? (
        <Text style={[styles.label, { color: colors.textSecondary }]}>
          {label}
          {required ? <Text style={{ color: colors.danger }}> *</Text> : null}
        </Text>
      ) : null}
      {children}
      {error ? (
        <Text
          style={[styles.error, { color: colors.dangerText }]}
          accessibilityRole="alert"
          accessibilityLiveRegion="polite"
        >
          ⚠ {error}
        </Text>
      ) : null}
      {hint && !error ? (
        <Text style={[styles.hint, { color: colors.textMuted }]}>{hint}</Text>
      ) : null}
    </View>
  );
}

type InputProps = {
  value: string;
  onChangeText: (text: string) => void;
  placeholder?: string;
  label?: string;
  error?: string | null;
  required?: boolean;
  hint?: string;
  multiline?: boolean;
  secureTextEntry?: boolean;
  keyboardType?: React.ComponentProps<typeof TextInput>['keyboardType'];
  autoCapitalize?: React.ComponentProps<typeof TextInput>['autoCapitalize'];
  autoComplete?: React.ComponentProps<typeof TextInput>['autoComplete'];
  autoCorrect?: boolean;
  maxLength?: number;
  editable?: boolean;
  leftIcon?: keyof typeof Ionicons.glyphMap;
  rightIcon?: keyof typeof Ionicons.glyphMap;
  onRightIconPress?: () => void;
  /**
   * Screen-reader label for the right-icon button. Defaults to the password
   * show/hide wording when `secureTextEntry` is used; pass an explicit label
   * (e.g. "Clear search") for any non-password affordance.
   */
  rightIconAccessibilityLabel?: string;
  onSubmitEditing?: () => void;
  returnKeyType?: React.ComponentProps<typeof TextInput>['returnKeyType'];
  style?: StyleProp<ViewStyle>;
};

/**
 * TextInput wrapper with Field semantics matching the demo's `.input`.
 */
export const Input = forwardRef<TextInput, InputProps>(function Input(
  {
    value,
    onChangeText,
    placeholder,
    label,
    error,
    required,
    hint,
    multiline,
    secureTextEntry,
    keyboardType,
    autoCapitalize,
    autoComplete,
    autoCorrect,
    maxLength,
    editable,
    leftIcon,
    rightIcon,
    onRightIconPress,
    rightIconAccessibilityLabel,
    onSubmitEditing,
    returnKeyType,
    style,
  },
  ref,
) {
  const { colors, radii } = useTheme();
  const [isFocused, setIsFocused] = useState(false);
  const hasIcon = Boolean(leftIcon || rightIcon);
  const borderColor = error ? colors.danger : isFocused ? colors.primary : colors.border;

  return (
    <Field label={label} required={required} error={error} hint={hint}>
      {hasIcon ? (
        <View
          style={[
            styles.inputRow,
            { backgroundColor: colors.surface, borderColor, borderRadius: radii.sm },
            style,
          ]}
        >
          {leftIcon ? (
            <Ionicons name={leftIcon} size={16} color={colors.textMuted} style={styles.inputIcon} />
          ) : null}
          <TextInput
            ref={ref}
            value={value}
            onChangeText={onChangeText}
            placeholder={placeholder}
            placeholderTextColor={colors.textPlaceholder}
            multiline={multiline}
            secureTextEntry={secureTextEntry}
            keyboardType={keyboardType}
            autoCapitalize={autoCapitalize}
            autoComplete={autoComplete}
            autoCorrect={autoCorrect}
            maxLength={maxLength}
            editable={editable ?? true}
            onSubmitEditing={onSubmitEditing}
            returnKeyType={returnKeyType}
            onFocus={() => setIsFocused(true)}
            onBlur={() => setIsFocused(false)}
            style={[styles.inputTransparent, { color: colors.text }, multiline && styles.multiline] as any}
          />
          {rightIcon ? (
            <Pressable
              onPress={onRightIconPress}
              accessibilityRole="button"
              accessibilityLabel={rightIconAccessibilityLabel ?? (secureTextEntry ? 'Show password' : 'Hide password')}
              hitSlop={8}
              style={styles.inputAction}
            >
              <Ionicons name={rightIcon} size={16} color={colors.textMuted} style={styles.inputIcon} />
            </Pressable>
          ) : null}
        </View>
      ) : (
        <TextInput
          ref={ref}
          value={value}
          onChangeText={onChangeText}
          placeholder={placeholder}
          placeholderTextColor={colors.textPlaceholder}
          multiline={multiline}
          secureTextEntry={secureTextEntry}
          keyboardType={keyboardType}
          autoCapitalize={autoCapitalize}
          autoComplete={autoComplete}
          autoCorrect={autoCorrect}
          maxLength={maxLength}
          editable={editable ?? true}
          onSubmitEditing={onSubmitEditing}
          returnKeyType={returnKeyType}
          onFocus={() => setIsFocused(true)}
          onBlur={() => setIsFocused(false)}
          style={[
            styles.input,
            {
              backgroundColor: colors.surface,
              borderColor,
              borderRadius: radii.sm,
              color: colors.text,
            },
            multiline && styles.multiline,
            style as any,
          ]}
        />
      )}
    </Field>
  );
});

type TextAreaProps = Omit<InputProps, 'multiline'>;

/** Multi-line text area matching the demo's `.textarea`. */
export function TextArea(props: TextAreaProps) {
  return <Input {...props} multiline />;
}

type SwitchRowProps = {
  label: string;
  sublabel?: string;
  value: boolean;
  onValueChange: (value: boolean) => void;
  disabled?: boolean;
  style?: StyleProp<ViewStyle>;
};

/**
 * Switch with label/sublabel matching the demo's `.check` pattern.
 */
export function SwitchRow({ label, sublabel, value, onValueChange, disabled, style }: SwitchRowProps) {
  const { colors } = useTheme();

  return (
    <View
      style={[
        styles.switchRow,
        { backgroundColor: colors.surface, borderColor: colors.border },
        style,
      ]}
    >
      <View style={styles.switchCopy}>
        <Text style={{ color: colors.text, fontSize: 13, fontWeight: '700' }}>{label}</Text>
        {sublabel ? (
          <Text style={{ color: colors.textMuted, fontSize: 11, marginTop: 3 }}>{sublabel}</Text>
        ) : null}
      </View>
      <Switch
        value={value}
        onValueChange={onValueChange}
        disabled={disabled}
        trackColor={{ false: colors.surfaceAlt, true: colors.primary }}
        thumbColor={value ? colors.onPrimary : colors.textMuted}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  field: { gap: 6 },
  label: { fontSize: 10.5, fontWeight: '800', letterSpacing: 0.6, textTransform: 'uppercase' },
  error: { fontSize: 11, fontWeight: '700', marginTop: 4 },
  hint: { fontSize: 10.5, marginTop: 4 },
  input: {
    borderWidth: 1,
    padding: 11,
    fontSize: 13,
    minHeight: 44,
  },
  inputTransparent: {
    flex: 1,
    padding: 11,
    fontSize: 13,
    minHeight: 44,
  },
  inputRow: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    minHeight: 44,
  },
  inputIcon: {
    marginHorizontal: 10,
  },
  inputAction: {
    minWidth: control.touchTargetMin,
    minHeight: control.touchTargetMin,
    alignItems: 'center',
    justifyContent: 'center',
  },
  multiline: { minHeight: 96, textAlignVertical: 'top' },
  switchRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    padding: 12,
    borderRadius: 8,
    borderWidth: 1,
  },
  switchCopy: { flex: 1 },
});
