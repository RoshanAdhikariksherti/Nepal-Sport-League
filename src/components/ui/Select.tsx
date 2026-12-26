import React, { useState, useMemo } from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  Modal,
  FlatList,
  TextInput,
  StyleSheet,
  Platform,
  ActionSheetIOS,
  Pressable,
} from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useTheme } from '@/theme/theme-context';

export type SelectOption = {
  value: string;
  label: string;
  sublabel?: string;
  icon?: string;
};

export type SelectProps = {
  value: string | null;
  options: SelectOption[];
  onChange: (value: string) => void;
  placeholder?: string;
  label?: string;
  error?: string;
  searchable?: boolean;
  disabled?: boolean;
  style?: object;
};

export function Select({
  value,
  options,
  onChange,
  placeholder = 'Select an option',
  label,
  error,
  searchable = false,
  disabled = false,
  style,
}: SelectProps) {
  const { colors } = useTheme();
  const [isOpen, setIsOpen] = useState(false);
  const [searchText, setSearchText] = useState('');

  const selectedOption = useMemo(
    () => options.find(opt => opt.value === value),
    [options, value]
  );

  const filteredOptions = useMemo(() => {
    if (!searchText) return options;
    const search = searchText.toLowerCase();
    return options.filter(
      opt =>
        opt.label.toLowerCase().includes(search) ||
        opt.sublabel?.toLowerCase().includes(search)
    );
  }, [options, searchText]);

  const handleSelect = (optionValue: string) => {
    onChange(optionValue);
    setIsOpen(false);
    setSearchText('');
  };

  // iOS: Use ActionSheet for native feel
  if (Platform.OS === 'ios') {
    return (
      <View style={[styles.field, style]}>
        {label && (
          <Text style={[styles.label, { color: colors.textSecondary }]}>
            {label}
          </Text>
        )}
        <TouchableOpacity
          accessibilityRole="button"
          accessibilityLabel={`${label ? label + ', ' : ''}${selectedOption?.label || placeholder}`}
          style={[
            styles.selectButton,
            { 
              backgroundColor: colors.surface,
              borderColor: error ? colors.danger : colors.border,
            },
            disabled && styles.disabled,
          ]}
          onPress={() => {
            if (disabled) return;
            const optionsWithCancel = [
              ...options.map(opt => opt.label),
              'Cancel',
            ];
            ActionSheetIOS.showActionSheetWithOptions(
              {
                options: optionsWithCancel,
                cancelButtonIndex: optionsWithCancel.length - 1,
                title: label,
              },
              (buttonIndex) => {
                if (buttonIndex < options.length) {
                  onChange(options[buttonIndex].value);
                }
              }
            );
          }}
          disabled={disabled}
        >
          <Text
            style={[
              styles.selectText,
              { color: selectedOption ? colors.text : colors.textMuted },
            ]}
            numberOfLines={1}
          >
            {selectedOption?.label || placeholder}
          </Text>
          <Ionicons name="chevron-down" size={18} color={colors.textMuted} />
        </TouchableOpacity>
        {error && <Text style={[styles.errorText, { color: colors.danger }]}>{error}</Text>}
      </View>
    );
  }

  // Android/Other: Use Modal-based picker
  return (
    <View style={[styles.field, style]}>
      {label && (
        <Text style={[styles.label, { color: colors.textSecondary }]}>{label}</Text>
      )}
      <TouchableOpacity
        accessibilityRole="button"
        accessibilityLabel={`${label ? label + ', ' : ''}${selectedOption?.label || placeholder}`}
        style={[
          styles.selectButton,
          { 
            backgroundColor: colors.surface,
            borderColor: error ? colors.danger : colors.border,
          },
          disabled && styles.disabled,
        ]}
        onPress={() => !disabled && setIsOpen(true)}
        disabled={disabled}
      >
        <Text
          style={[
            styles.selectText,
            { color: selectedOption ? colors.text : colors.textMuted },
          ]}
          numberOfLines={1}
        >
          {selectedOption?.label || placeholder}
        </Text>
        <Ionicons name="chevron-down" size={18} color={colors.textMuted} />
      </TouchableOpacity>
      {error && <Text style={[styles.errorText, { color: colors.danger }]}>{error}</Text>}

      <Modal
        visible={isOpen}
        transparent
        animationType="slide"
        onRequestClose={() => { setIsOpen(false); setSearchText(''); }}
      >
        <Pressable style={styles.modalOverlay} onPress={() => { setIsOpen(false); setSearchText(''); }}>
          <Pressable 
            style={[styles.modalContent, { backgroundColor: colors.background }]} 
            onPress={(e) => e.stopPropagation()}
          >
            <View style={[styles.modalHeader, { borderBottomColor: colors.border }]}>
              <Text style={[styles.modalTitle, { color: colors.text }]}>{label || 'Select'}</Text>
              <TouchableOpacity
                accessibilityRole="button"
                accessibilityLabel="Close"
                onPress={() => { setIsOpen(false); setSearchText(''); }}
              >
                <Ionicons name="close" size={24} color={colors.text} />
              </TouchableOpacity>
            </View>

            {searchable && options.length > 10 && (
              <View style={[styles.searchContainer, { backgroundColor: colors.surface }]}>
                <Ionicons name="search" size={18} color={colors.textMuted} />
                <TextInput
                  style={[styles.searchInput, { color: colors.text }]}
                  placeholder="Search..."
                  placeholderTextColor={colors.textMuted}
                  value={searchText}
                  onChangeText={setSearchText}
                  autoCapitalize="none"
                />
              </View>
            )}

            <FlatList
              data={filteredOptions}
              keyExtractor={item => item.value}
              renderItem={({ item }) => (
                <TouchableOpacity
                  style={[
                    styles.optionItem,
                    item.value === value && { backgroundColor: colors.primary + '20' },
                  ]}
                  onPress={() => handleSelect(item.value)}
                >
                  {item.icon && (
                    <Ionicons
                      name={item.icon as any}
                      size={20}
                      color={colors.accent}
                      style={styles.optionIcon}
                    />
                  )}
                  <View style={styles.optionContent}>
                    <Text style={[styles.optionLabel, { color: colors.text }]}>
                      {item.label}
                    </Text>
                    {item.sublabel && (
                      <Text style={[styles.optionSublabel, { color: colors.textMuted }]}>
                        {item.sublabel}
                      </Text>
                    )}
                  </View>
                  {item.value === value && (
                    <Ionicons name="checkmark" size={20} color={colors.primary} />
                  )}
                </TouchableOpacity>
              )}
              ListEmptyComponent={
                <Text style={[styles.emptyText, { color: colors.textMuted }]}>
                  No options found
                </Text>
              }
            />
          </Pressable>
        </Pressable>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  field: { marginBottom: 16 },
  label: { fontSize: 10.5, fontWeight: '800', letterSpacing: 0.6, textTransform: 'uppercase', marginBottom: 6 },
  selectButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: 12,
    borderRadius: 8,
    borderWidth: 1,
    minHeight: 44,
  },
  selectText: { fontSize: 14, flex: 1, marginRight: 8 },
  errorText: { fontSize: 11, marginTop: 4 },
  disabled: { opacity: 0.5 },
  modalOverlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.5)', justifyContent: 'flex-end' },
  modalContent: { borderTopLeftRadius: 20, borderTopRightRadius: 20, maxHeight: '70%' },
  modalHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', padding: 16, borderBottomWidth: 1 },
  modalTitle: { fontSize: 18, fontWeight: 'bold' },
  searchContainer: { flexDirection: 'row', alignItems: 'center', margin: 12, paddingHorizontal: 12, borderRadius: 8 },
  searchInput: { flex: 1, paddingVertical: 10, marginLeft: 8, fontSize: 14 },
  optionItem: { flexDirection: 'row', alignItems: 'center', padding: 14, borderBottomWidth: StyleSheet.hairlineWidth },
  optionIcon: { marginRight: 12 },
  optionContent: { flex: 1 },
  optionLabel: { fontSize: 14 },
  optionSublabel: { fontSize: 12, marginTop: 2 },
  emptyText: { textAlign: 'center', padding: 20 },
});
