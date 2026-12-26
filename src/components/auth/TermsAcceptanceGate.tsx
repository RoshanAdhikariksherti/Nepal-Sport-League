import React, { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Modal,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useAuthSession } from '@/lib/auth-session';
import { useLanguage } from '@/lib/i18n';
import { isSupabaseConfigured, supabase } from '@/lib/supabase';
import { signOutAndRedirect } from '@/lib/sign-out';
import { acceptTermsRpc } from '@/lib/rpc';
import { friendlyError } from '@/lib/errors';
import { useThemeColors } from '@/theme/theme-context';

/**
 * Bump whenever the Terms of Service text changes; every user whose stored
 * `profiles.terms_version` differs is asked to accept again (max 20 chars,
 * enforced by the accept_terms RPC).
 */
export const TERMS_VERSION = '2026-12';
const TERMS_CACHE_KEY = 'nepal-sport-league:terms-accepted';
const SUPPORT_EMAIL = 'support@nepalsportleague.com';
const LEGAL_UPDATED = 'December 2026';

type GateStatus = 'checking' | 'required' | 'accepted' | 'error';

/**
 * Blocking, app-wide Terms & Conditions acceptance gate.
 *
 * Mounted at the root for every authenticated route. Reads the signed-in
 * user's `profiles.terms_accepted_at` / `terms_version` once per session and,
 * when they have not accepted the CURRENT terms version, shows a modal that
 * must be accepted (calls the `accept_terms` RPC) or declined (signs out).
 * Because it sits above every auth entry point, it covers email, Google and
 * WhatsApp sign-ins alike.
 */
export function TermsAcceptanceGate() {
  const tc = useThemeColors();
  const { session, isLoading } = useAuthSession();
  const { language } = useLanguage();
  const tx = useCallback(
    (english: string, nepali: string) => (language === 'ne' ? nepali : english),
    [language],
  );
  const [status, setStatus] = useState<GateStatus>('checking');
  const [accepting, setAccepting] = useState(false);
  const [errorText, setErrorText] = useState<string | null>(null);
  const userId = session?.user?.id ?? null;

  useEffect(() => {
    if (isLoading || !userId || !isSupabaseConfigured) {
      return;
    }
    let active = true;
    const check = async () => {
      // Check local acceptance cache first so offline cold starts don't lock out
      // users who already accepted the current TERMS_VERSION.
      let cachedAccepted = false;
      try {
        const raw = await AsyncStorage.getItem(TERMS_CACHE_KEY);
        if (raw) {
          const parsed = JSON.parse(raw) as { userId?: string; termsVersion?: string };
          if (parsed?.userId === userId && parsed?.termsVersion === TERMS_VERSION) {
            cachedAccepted = true;
            if (active) setStatus('accepted');
          }
        }
      } catch {
        // Ignore cache read errors and verify with server.
      }
      try {
        const { data, error } = await supabase
          .from('profiles')
          .select('terms_accepted_at, terms_version')
          .eq('id', userId)
          .single();
        if (!active) return;
        if (error) {
          if (cachedAccepted) return;
          // A read failure must not silently pass the gate; ask the user to
          // retry so the acceptance state is never guessed.
          setStatus('error');
          setErrorText(friendlyError(error));
          return;
        }
        const acceptedCurrent =
          Boolean(data?.terms_accepted_at) && data?.terms_version === TERMS_VERSION;
        if (acceptedCurrent) {
          void AsyncStorage.setItem(
            TERMS_CACHE_KEY,
            JSON.stringify({ userId, termsVersion: TERMS_VERSION }),
          ).catch(() => {});
        }
        setStatus(acceptedCurrent ? 'accepted' : 'required');
      } catch (error) {
        if (!active || cachedAccepted) return;
        setStatus('error');
        setErrorText(friendlyError(error));
      }
    };
    void check();
    return () => {
      active = false;
    };
  }, [isLoading, userId]);

  const handleAccept = async () => {
    setAccepting(true);
    setErrorText(null);
    try {
      const { error } = await acceptTermsRpc(TERMS_VERSION);
      if (error) {
        setErrorText(friendlyError(error));
        return;
      }
      if (userId) {
        void AsyncStorage.setItem(
          TERMS_CACHE_KEY,
          JSON.stringify({ userId, termsVersion: TERMS_VERSION }),
        ).catch(() => {});
      }
      setStatus('accepted');
    } catch (err) {
      setErrorText(friendlyError(err));
    } finally {
      setAccepting(false);
    }
  };

  if (isLoading || !session || !isSupabaseConfigured || status === 'checking' || status === 'accepted') return null;

  return (
    <Modal visible transparent animationType="fade" onRequestClose={() => undefined}>
      <View style={[styles.root, { backgroundColor: tc.background }]}>
        <ScrollView contentContainerStyle={styles.scroll} bounces={false}>
          <View style={[styles.card, { backgroundColor: tc.cardSubtle, borderColor: tc.border }]}>
            <View style={[styles.iconCircle, { backgroundColor: tc.primarySoft }]}>
              <Ionicons name="document-text-outline" size={30} color={tc.primary} />
            </View>
            <Text style={[styles.title, { color: tc.cardText }]}>
              {tx('Terms of Service', 'सेवाका सर्तहरू')}
            </Text>
            <Text style={[styles.meta, { color: tc.mutedText }]}>
              {tx(`Last updated: ${LEGAL_UPDATED}`, `अन्तिम अद्यावधिक: ${LEGAL_UPDATED}`)}
            </Text>
            <Text style={[styles.body, { color: tc.mutedText }]}>
              {tx(
                `Before you continue using Nepal Sport League (NSL), please review and accept the terms:\n\n• Provide accurate player, team, club, and tournament information.\n• Treat all athletes, coaches, referees, and organizers with respect.\n• Avoid spam invitations, fake match results, or impersonation of official sports clubs.\n• Violations may result in content removal or account suspension.\n• Questions: ${SUPPORT_EMAIL}`,
                `नेपाल स्पोर्ट्स लिग (NSL) प्रयोग जारी राख्नु अघि यी सर्तहरू पढेर स्वीकार गर्नुहोस्:\n\n• खेलाडी, टिम, क्लब र प्रतियोगिताको सही जानकारी राख्ने।\n• सबै खेलाडी, प्रशिक्षक, रेफ्री र आयोजकलाई सम्मान गर्ने।\n• नक्कली खेल नतिजा, स्प्याम निमन्त्रणा वा आधिकारिक क्लबको नक्कल नगर्ने।\n• नियम उल्लंघन गरेमा सामग्री हटाउन वा खाता निलम्बन गर्न सकिनेछ।\n• जिज्ञासा: ${SUPPORT_EMAIL}`,
              )}
            </Text>

            {status === 'error' ? (
              <View style={[styles.errorBox, { backgroundColor: tc.dangerSoft }]}>
                <Ionicons name="alert-circle-outline" size={16} color={tc.danger} />
                <Text style={[styles.errorText, { color: tc.danger }]}>
                  {errorText ??
                    tx(
                      'Could not load your terms status. Please try again.',
                      'सर्तको स्थिति लोड भएन। फेरि प्रयास गर्नुहोस्।',
                    )}
                </Text>
              </View>
            ) : null}

            <TouchableOpacity
              accessibilityRole="button"
              accessibilityLabel={tx('Accept & Continue', 'स्वीकार गरेर जारी राख्नुहोस्')}
              style={[styles.acceptBtn, { backgroundColor: tc.primary, opacity: accepting ? 0.7 : 1 }]}
              onPress={() => void handleAccept()}
              disabled={accepting}
            >
              {accepting ? (
                <ActivityIndicator size="small" color={tc.onPrimary} />
              ) : (
                <Text style={[styles.acceptText, { color: tc.onPrimary }]}>
                  {tx('Accept & Continue', 'स्वीकार गरेर जारी राख्नुहोस्')}
                </Text>
              )}
            </TouchableOpacity>

            <TouchableOpacity
              accessibilityRole="button"
              accessibilityLabel={tx('Decline & Log out', 'अस्वीकार गरेर लगआउट')}
              style={styles.declineBtn}
              onPress={() => void signOutAndRedirect()}
              disabled={accepting}
            >
              <Text style={[styles.declineText, { color: tc.mutedText }]}>
                {tx('Decline & Log out', 'अस्वीकार गरेर लगआउट')}
              </Text>
            </TouchableOpacity>
          </View>
        </ScrollView>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
  },
  scroll: {
    flexGrow: 1,
    justifyContent: 'center',
    padding: 20,
  },
  card: {
    borderRadius: 16,
    borderWidth: 1,
    padding: 20,
    maxWidth: 520,
    width: '100%',
    alignSelf: 'center',
    gap: 12,
  },
  iconCircle: {
    width: 56,
    height: 56,
    borderRadius: 28,
    alignItems: 'center',
    justifyContent: 'center',
    alignSelf: 'center',
  },
  title: {
    fontSize: 20,
    fontWeight: '800',
    textAlign: 'center',
  },
  meta: {
    fontSize: 12,
    textAlign: 'center',
  },
  body: {
    fontSize: 13,
    lineHeight: 20,
  },
  errorBox: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 8,
    padding: 12,
    borderRadius: 10,
  },
  errorText: {
    flex: 1,
    fontSize: 12,
    fontWeight: '500',
    lineHeight: 17,
  },
  acceptBtn: {
    borderRadius: 12,
    paddingVertical: 14,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 4,
  },
  acceptText: {
    fontSize: 15,
    fontWeight: '700',
  },
  declineBtn: {
    paddingVertical: 10,
    alignItems: 'center',
  },
  declineText: {
    fontSize: 13,
    fontWeight: '600',
  },
});
