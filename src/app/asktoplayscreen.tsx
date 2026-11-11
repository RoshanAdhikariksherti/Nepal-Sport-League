import { friendlyError } from '@/lib/errors';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useCallback, useState, useMemo } from 'react';
import { useFocusEffect, useLocalSearchParams } from 'expo-router';
import { Alert, ScrollView, StyleSheet, Text, TextInput, TouchableOpacity, View, ActivityIndicator, KeyboardAvoidingView, Platform } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useAppNavigation } from '@/hooks/use-app-navigation';
import { useToast } from '@/components/ui';
import { formColumn } from '@/lib/responsive';
import { isSupabaseConfigured, supabase } from '@/lib/supabase';
import { loadSports, sportName } from '@/lib/sports';
import { commonStyles } from '@/theme/styles';
import { useThemeColors } from '@/theme/theme-context';

type Spot = { 
  spot_post_id: string; 
  team_name: string; 
  sport_id: number; 
  sport_name?: string; 
  spots: number; 
  positions: string[]; 
  min_skill: string; 
  starts_at: string; 
  ground_name: string; 
  note: string | null 
};

export default function AskToPlayScreen() {
  const colors = useThemeColors();
  const styles = useMemo(() => StyleSheet.create({ 
    flex: { flex: 1 },
    container: commonStyles.screenContainer, 
    header: commonStyles.header, 
    headerTitle: commonStyles.headerTitle, 
    content: { padding: 16 }, 
    matchSummary: { backgroundColor: colors.surface, borderRadius: 10, padding: 14, marginBottom: 16 }, 
    matchTitle: { color: colors.text, fontWeight: 'bold', fontSize: 16 }, 
    matchSub: { color: colors.textSecondary, fontSize: 12, marginTop: 4 }, 
    matchNeeds: { color: colors.accent, fontSize: 12, marginTop: 6, fontWeight: '600' }, 
    label: { color: colors.textSecondary, fontSize: 13, marginTop: 12, marginBottom: 8 }, 
    chipGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 12 }, 
    chip: { backgroundColor: colors.surface, paddingHorizontal: 14, paddingVertical: 8, borderRadius: 16 }, 
    activeChip: { backgroundColor: colors.accent }, 
    chipText: { color: colors.textSecondary, fontSize: 12 }, 
    activeChipText: commonStyles.primaryButtonText, 
    textArea: { backgroundColor: colors.surface, color: colors.text, padding: 12, borderRadius: 8, textAlignVertical: 'top', minHeight: 80 }, 
    noteBox: { backgroundColor: colors.surfaceAlt, padding: 12, borderRadius: 8, marginVertical: 16 }, 
    noteText: { color: colors.textMuted, fontSize: 11, lineHeight: 16 }, 
    submitBtn: { backgroundColor: colors.accent, paddingVertical: 14, borderRadius: 8, alignItems: 'center' }, 
    submitBtnText: { color: colors.background, fontWeight: 'bold', fontSize: 15 }, 
    disabled: { opacity: 0.6 },
    loadingState: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 40 },
    loadingText: { color: colors.textMuted, fontSize: 14, marginTop: 12 },
    errorState: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 40, gap: 12 },
    errorText: { color: colors.danger, fontSize: 14, textAlign: 'center' },
    retryBtn: { backgroundColor: colors.accent, paddingHorizontal: 20, paddingVertical: 10, borderRadius: 8, marginTop: 8 },
    retryBtnText: { color: colors.background, fontWeight: 'bold', fontSize: 14 },
    emptyState: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 40, gap: 12 },
    emptyText: { color: colors.textMuted, fontSize: 14, textAlign: 'center' },
  }), [colors]);

  const navigation = useAppNavigation();
  const toast = useToast();
  const { spotId } = useLocalSearchParams<{ spotId?: string }>();
  const [spot, setSpot] = useState<Spot | null>(null);
  const [position, setPosition] = useState('');
  const [message, setMessage] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [sending, setSending] = useState(false);

  const loadSpot = useCallback(async () => {
    if (!isSupabaseConfigured || !spotId) {
      setSpot(null);
      setLoading(false);
      setError('Invalid spot ID');
      return;
    }

    setLoading(true);
    setError(null);

    try {
      const [{ data, error: rpcError }, catalog] = await Promise.all([
        supabase.rpc('search_spots', { p_limit: 50, p_offset: 0 }),
        loadSports(),
      ]);

      if (rpcError) throw rpcError;

      const row = ((data ?? []) as Spot[]).find((item) => item.spot_post_id === spotId) ?? null;
      
      if (row) {
        setSpot({ ...row, sport_name: sportName(catalog, row.sport_id) });
        setPosition(row.positions[0] ?? '');
        setError(null);
      } else {
        setSpot(null);
        setError('This spot is no longer available');
      }
    } catch (err) {
      setError(friendlyError(err));
      setSpot(null);
    } finally {
      setLoading(false);
    }
  }, [spotId]);

  useFocusEffect(useCallback(() => {
    void loadSpot();
  }, [loadSpot]));

  const submit = async () => {
    if (!spotId || !spot) return;
    setSending(true);
    const { error: submitError } = await supabase.rpc('request_spot', { 
      p_post_id: spotId, 
      p_position: position || null, 
      p_message: message.trim() || null 
    });
    setSending(false);
    
    if (submitError) {
      const errMsg = friendlyError(submitError);
      toast.error(errMsg, 'Could not send request');
      Alert.alert('Could not send request', errMsg);
      return;
    }
    
    toast.success('Your request to play has been sent!', 'Request Sent');
    Alert.alert('Request sent', 'The team can review your request in its match requests.');
    navigation.goBack();
  };

  const renderContent = () => {
    if (loading) {
      return (
        <View style={styles.loadingState}>
          <ActivityIndicator size="large" color={colors.accent} />
          <Text style={styles.loadingText}>Loading spot details...</Text>
        </View>
      );
    }

    if (error) {
      return (
        <View style={styles.errorState}>
          <Ionicons name="alert-circle-outline" size={56} color={colors.danger} />
          <Text style={styles.errorText}>{error}</Text>
          <TouchableOpacity 
            style={styles.retryBtn} 
            onPress={() => void loadSpot()}
            accessibilityRole="button"
            accessibilityLabel="Retry loading"
          >
            <Text style={styles.retryBtnText}>Try Again</Text>
          </TouchableOpacity>
        </View>
      );
    }

    if (!spot) {
      return (
        <View style={styles.emptyState}>
          <Ionicons name="calendar-outline" size={56} color={colors.textMuted} />
          <Text style={styles.emptyText}>This open spot is no longer available.</Text>
        </View>
      );
    }

    return (
      <ScrollView 
        contentContainerStyle={[styles.content, formColumn]} 
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.matchSummary}>
          <Text style={styles.matchTitle}>{spot.team_name}</Text>
          <Text style={styles.matchSub}>
            {spot.sport_name} · {new Date(spot.starts_at).toLocaleString()} · {spot.ground_name}
          </Text>
          <Text style={styles.matchNeeds}>
            {spot.spots} open · {spot.positions.join(', ') || 'Any position'} · {spot.min_skill === 'any' ? 'All skill levels' : spot.min_skill}
          </Text>
        </View>

        <Text style={styles.label}>Position you can play</Text>
        <View style={styles.chipGrid}>
          {['Any', ...spot.positions].filter((value, index, all) => all.indexOf(value) === index).map((item) => (
            <TouchableOpacity 
              key={item} 
              accessibilityRole="button" 
              accessibilityState={{ selected: position === item }} 
              style={[styles.chip, position === item && styles.activeChip]} 
              onPress={() => setPosition(item === 'Any' ? '' : item)}
            >
              <Text style={[styles.chipText, position === item && styles.activeChipText]}>{item}</Text>
            </TouchableOpacity>
          ))}
        </View>

        <Text style={styles.label}>Message to the captain</Text>
        <TextInput 
          style={styles.textArea} 
          multiline 
          maxLength={200} 
          value={message} 
          onChangeText={setMessage} 
          placeholder="Introduce yourself (optional)" 
          placeholderTextColor={colors.textPlaceholder}
          accessibilityLabel="Message to team captain" 
        />

        <View style={styles.noteBox}>
          <Text style={styles.noteText}>
            If accepted, you are added to this match only and can join its chat. You do not become a team member.
          </Text>
        </View>

        <TouchableOpacity 
          style={[styles.submitBtn, sending && styles.disabled]} 
          disabled={sending} 
          onPress={() => void submit()}
          accessibilityRole="button"
          accessibilityLabel={sending ? 'Sending request' : 'Send request to play'}
          accessibilityState={{ disabled: sending }}
        >
          <Text style={styles.submitBtnText}>{sending ? 'Sending…' : 'Send request'}</Text>
        </TouchableOpacity>
      </ScrollView>
    );
  };

  return (
    <SafeAreaView style={styles.container}>
      <View style={[styles.header, formColumn]}>
        <TouchableOpacity 
          onPress={navigation.goBack}
          accessibilityRole="button"
          accessibilityLabel="Go back"
        >
          <Ionicons name="chevron-back" size={24} color={colors.accent} />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>Ask to play</Text>
        <View style={{ width: 24 }} />
      </View>
      <KeyboardAvoidingView 
        style={styles.flex} 
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
        keyboardVerticalOffset={Platform.OS === 'ios' ? 0 : 20}
      >
        {renderContent()}
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}
