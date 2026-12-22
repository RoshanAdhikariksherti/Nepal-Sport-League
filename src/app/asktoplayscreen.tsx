import { friendlyError } from '@/lib/errors';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useCallback, useState, useMemo } from 'react';
import { useFocusEffect, useLocalSearchParams } from 'expo-router';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useAppNavigation } from '@/hooks/use-app-navigation';
import { Button, Select, showToast, useToast } from '@/components/ui';
import { formColumn } from '@/lib/responsive';
import { isSupabaseConfigured, supabase } from '@/lib/supabase';
import { loadSports, sportName } from '@/lib/sports';
import { commonStyles } from '@/theme/styles';
import { useThemeColors } from '@/theme/theme-context';
import { useLiveUserLocation } from '@/lib/ground-location';
import { GroundLocationActions } from '@/components/ground/GroundLocationActions';
import { useLanguage } from '@/lib/i18n';

type Spot = {
  spot_post_id: string;
  team_id: string;
  team_name: string;
  sport_id: number;
  sport_name?: string;
  spots: number;
  positions: string[];
  min_skill: string;
  starts_at: string;
  ground_name: string;
  note: string | null;
  my_request_status?: string | null;
};

export default function AskToPlayScreen() {
  const colors = useThemeColors();
  const { language } = useLanguage();
  const tx = (english: string, nepali: string) => language === 'ne' ? nepali : english;
  const styles = useMemo(() => StyleSheet.create({
    flex: { flex: 1 },
    container: commonStyles.screenContainer,
    header: commonStyles.header,
    headerTitle: commonStyles.headerTitle,
    content: { padding: 16, paddingBottom: 32 },
    matchSummary: { backgroundColor: colors.surface, borderRadius: 10, padding: 14, marginBottom: 16, borderWidth: 1, borderColor: colors.border },
    matchTitle: { color: colors.text, fontWeight: 'bold', fontSize: 16 },
    matchSub: { color: colors.textSecondary, fontSize: 12, marginTop: 4 },
    matchNeeds: { color: colors.accent, fontSize: 12, marginTop: 6, fontWeight: '600' },
    dropdownRow: { gap: 12, paddingVertical: 2, paddingRight: 4, marginBottom: 10 },
    dropdownItem: { width: 160, marginBottom: 0 },
    label: { color: colors.textSecondary, fontSize: 13, marginTop: 12, marginBottom: 8 },
    positionSelect: { width: 160, marginBottom: 0 },
    textArea: { backgroundColor: colors.surface, color: colors.text, padding: 12, borderRadius: 8, textAlignVertical: 'top', minHeight: 80 },
    noteBox: { backgroundColor: colors.surfaceAlt, padding: 12, borderRadius: 8, marginVertical: 16 },
    noteText: { color: colors.textMuted, fontSize: 11, lineHeight: 16 },
    submitBtn: { backgroundColor: colors.accent, paddingVertical: 14, borderRadius: 8, alignItems: 'center' },
    submitBtnText: { color: colors.onPrimary, fontWeight: 'bold', fontSize: 15 },
    disabled: { opacity: 0.6 },
    loadingState: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 40 },
    loadingText: { color: colors.textMuted, fontSize: 14, marginTop: 12 },
    errorState: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 40, gap: 12 },
    errorText: { color: colors.danger, fontSize: 14, textAlign: 'center' },
    retryBtn: { backgroundColor: colors.accent, paddingHorizontal: 20, paddingVertical: 10, borderRadius: 8, marginTop: 8 },
    retryBtnText: { color: colors.onPrimary, fontWeight: 'bold', fontSize: 14 },
    emptyState: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 40, gap: 12 },
    emptyText: { color: colors.textMuted, fontSize: 14, textAlign: 'center' },
  }), [colors]);

  const navigation = useAppNavigation();
  const toast = useToast();
  const { location: userLocation } = useLiveUserLocation(true);
  const { spotId } = useLocalSearchParams<{ spotId?: string }>();
  const [selectedSpotId, setSelectedSpotId] = useState(spotId ?? '');
  const [availableSpots, setAvailableSpots] = useState<Spot[]>([]);
  const [spot, setSpot] = useState<Spot | null>(null);
  const [position, setPosition] = useState('');
  const [message, setMessage] = useState('');
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sending, setSending] = useState(false);

  const activeSpotId = spotId || selectedSpotId;

  const loadSpot = useCallback(async (isRefresh = false) => {
    if (!isSupabaseConfigured) {
      setSpot(null);
      setLoading(false);
      setRefreshing(false);
      setError(tx('Open spots are temporarily unavailable.', 'खुला स्थानहरू अस्थायी रूपमा अनुपलब्ध छन्।'));
      return;
    }

    if (isRefresh) setRefreshing(true);
    else setLoading(true);
    setError(null);

    try {
      const [{ data, error: rpcError }, catalog] = await Promise.all([
        supabase.rpc('search_spots', { p_limit: 50, p_offset: 0 }),
        loadSports(),
      ]);

      if (rpcError) throw rpcError;

      const list = ((data ?? []) as Spot[]).map((item) => ({
        ...item,
        sport_name: sportName(catalog, item.sport_id),
      }));
      setAvailableSpots(list);

      if (activeSpotId) {
        const row = list.find((item) => item.spot_post_id === activeSpotId) ?? null;
        if (row) {
          setSpot(row);
          setPosition((prev) => (prev && row.positions.includes(prev) ? prev : row.positions[0] ?? ''));
          setError(null);
        } else {
          setSpot(null);
          setError(tx('This spot is no longer available.', 'यो स्थान अब उपलब्ध छैन।'));
        }
      } else {
        setSpot(null);
      }
    } catch (err) {
      setError(friendlyError(err));
      setSpot(null);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [activeSpotId, language]);

  useFocusEffect(useCallback(() => {
    void loadSpot(false);
  }, [loadSpot]));

  const submit = async () => {
    if (!spot) return;
    setSending(true);
    const { error: submitError } = await supabase.rpc('request_spot', {
      p_post_id: spot.spot_post_id,
      p_position: position || null,
      p_message: message.trim() || null,
    });
    setSending(false);

    if (submitError) {
      const errMsg = friendlyError(submitError);
      toast.error(errMsg, tx('Could not send request', 'अनुरोध पठाउन सकिएन'));
      showToast.error(errMsg, tx('Could not send request', 'अनुरोध पठाउन सकिएन'));
      return;
    }

    toast.success(tx('Your request to play has been sent!', 'तपाईंको खेल्ने अनुरोध पठाइयो!'), tx('Request Sent', 'अनुरोध पठाइयो'));
    navigation.goBack();
  };

  const renderContent = () => {
    if (loading) {
      return (
        <View style={styles.loadingState}>
          <ActivityIndicator size="large" color={colors.accent} />
          <Text style={styles.loadingText}>{tx('Loading spot details...', 'स्थानको विवरण लोड हुँदैछ...')}</Text>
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
            onPress={() => void loadSpot(false)}
            accessibilityRole="button"
            accessibilityLabel={tx('Retry loading', 'फेरि लोड गर्नुहोस्')}
          >
            <Text style={styles.retryBtnText}>{tx('Try Again', 'फेरि प्रयास')}</Text>
          </TouchableOpacity>
        </View>
      );
    }

    if (!spot) {
      if (availableSpots.length === 0) {
        return (
          <View style={styles.emptyState}>
            <Ionicons name="calendar-outline" size={56} color={colors.textMuted} />
            <Text style={styles.emptyText}>{tx('No open player spots are available right now.', 'अहिले कुनै खुला खेलाडी स्थान उपलब्ध छैन।')}</Text>
            <Button label={tx('Browse Teams', 'टोलीहरू हेर्नुहोस्')} variant="outline" size="sm" onPress={() => navigation.navigate('TeamDirectory')} />
          </View>
        );
      }

      return (
        <ScrollView
          contentContainerStyle={[styles.content, formColumn]}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => void loadSpot(true)} tintColor={colors.accent} />}
        >
          <Text style={[styles.label, { marginTop: 0 }]}>{tx('Choose an open match spot to apply', 'आवेदन गर्न खुला खेल स्थान छान्नुहोस्')}</Text>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.dropdownRow}>
            <Select
              label={tx('Open spot', 'खुला स्थान')}
              style={styles.dropdownItem}
              value={selectedSpotId || null}
              options={availableSpots.map((item) => ({
                value: item.spot_post_id,
                label: `${item.team_name} · ${item.spots} ${tx('open', 'खुला')}`,
                sublabel: `${item.sport_name} · ${new Date(item.starts_at).toLocaleString()} · ${item.ground_name}`,
                icon: 'person-add-outline',
              }))}
              onChange={(value) => {
                const item = availableSpots.find((s) => s.spot_post_id === value);
                if (!item) return;
                setSelectedSpotId(item.spot_post_id);
                setSpot(item);
                setPosition(item.positions[0] ?? '');
              }}
              placeholder={tx('Select a spot', 'स्थान छान्नुहोस्')}
              searchable
            />
          </ScrollView>
        </ScrollView>
      );
    }

    const positionLabels = ['Any', ...spot.positions].filter((value, index, all) => all.indexOf(value) === index);

    return (
      <ScrollView
        contentContainerStyle={[styles.content, formColumn]}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => void loadSpot(true)} tintColor={colors.accent} />}
      >
        <View style={styles.matchSummary}>
          <TouchableOpacity onPress={() => navigation.navigate('TeamProfileDetail', { id: spot.team_id })}>
            <Text style={styles.matchTitle}>{spot.team_name} →</Text>
          </TouchableOpacity>
          <Text style={styles.matchSub}>
            {spot.sport_name} · {new Date(spot.starts_at).toLocaleString()} · {spot.ground_name}
          </Text>
          <Text style={styles.matchNeeds}>
            {spot.spots} {tx('open', 'खुला')} · {spot.positions.join(', ') || tx('Any position', 'कुनै पनि स्थान')} · {spot.min_skill === 'any' ? tx('All skill levels', 'सबै स्तर') : spot.min_skill}
          </Text>
          {spot.note ? <Text style={[styles.matchSub, { fontStyle: 'italic', marginTop: 6 }]}>{spot.note}</Text> : null}
          <GroundLocationActions groundName={spot.ground_name} userLocation={userLocation} compact />
        </View>

        {!spotId && availableSpots.length > 1 ? (
          <Button
            label={tx('Pick a different open spot', 'अर्को खुला स्थान छान्नुहोस्')}
            variant="outline"
            size="sm"
            onPress={() => { setSelectedSpotId(''); setSpot(null); }}
            style={{ marginBottom: 8 }}
          />
        ) : null}

        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.dropdownRow}>
          <Select
            label={tx('Position you can play', 'तपाईं खेल्न सक्ने स्थान')}
            placeholder={tx('Any', 'कुनै पनि')}
            style={styles.positionSelect}
            value={position || 'Any'}
            options={positionLabels.map((p) => ({ value: p, label: p === 'Any' ? tx('Any', 'कुनै पनि') : p }))}
            onChange={(v) => setPosition(v === 'Any' ? '' : v)}
          />
        </ScrollView>

        <Text style={styles.label}>{tx('Message to the captain', 'कप्तानलाई सन्देश')}</Text>
        <TextInput
          style={styles.textArea}
          multiline
          maxLength={200}
          value={message}
          onChangeText={setMessage}
          placeholder={tx('Introduce yourself (optional)', 'आफ्नो परिचय दिनुहोस् (वैकल्पिक)')}
          placeholderTextColor={colors.textPlaceholder}
          accessibilityLabel={tx('Message to team captain', 'टोली कप्तानलाई सन्देश')}
        />

        <View style={styles.noteBox}>
          <Text style={styles.noteText}>
            {tx('If accepted, you are added to this match only and can join its chat. You do not become a team member.', 'स्वीकार भएमा, तपाईं केवल यही खेलमा थपिनुहुन्छ र यसको कुराकानीमा सामेल हुन सक्नुहुन्छ। तपाईं टोलीका सदस्य बन्नुहुन्न।')}
          </Text>
        </View>

        <TouchableOpacity
          style={[styles.submitBtn, (sending || !!spot.my_request_status) && styles.disabled]}
          disabled={sending || !!spot.my_request_status}
          onPress={() => void submit()}
          accessibilityRole="button"
          accessibilityLabel={sending ? tx('Sending request', 'अनुरोध पठाउँदै') : tx('Send request to play', 'खेल्न अनुरोध पठाउनुहोस्')}
          accessibilityState={{ disabled: sending || !!spot.my_request_status }}
        >
          <Text style={styles.submitBtnText}>
            {sending ? tx('Sending…', 'पठाउँदै…') : spot.my_request_status ? `${tx('Request', 'अनुरोध')} ${spot.my_request_status}` : tx('Send request', 'अनुरोध पठाउनुहोस्')}
          </Text>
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
          accessibilityLabel={tx('Go back', 'पछाडि जानुहोस्')}
        >
          <Ionicons name="chevron-back" size={24} color={colors.accent} />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>{tx('Ask to play', 'खेल्न अनुरोध')}</Text>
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
