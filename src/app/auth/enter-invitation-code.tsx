import React, { useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  Keyboard,
} from 'react-native';
import * as Clipboard from 'expo-clipboard';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useThemeColors } from '@/theme/theme-context';
import { BackButton, Button, Screen, Input } from '@/components/ui';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useAuth } from '@/lib/auth';
import { useLanguage } from '@/lib/i18n';
import { ConfigNotice } from '@/components/auth/ConfigNotice';

const INVITE_6_RE = /^[A-Z0-9]{6}$/;
const INVITE_REFERRAL_RE = /^NSL-[A-Z0-9]{4}-[A-Z0-9]{4}$/;

function firstParam(value?: string | string[]): string {
  return Array.isArray(value) ? (value[0] ?? '') : (value ?? '');
}

type VerifiedInvite = {
  code: string;
  inviterName?: string | null;
  expiresAt?: string | null;
};

export default function EnterInvitationCodeScreen() {
  const tc = useThemeColors();
  const router = useRouter();
  const { language, t } = useLanguage();
  const params = useLocalSearchParams<{
    code?: string | string[];
    invitationCode?: string | string[];
  }>();
  const { verifyInvitationCode, isLoading, error, clearError } = useAuth();

  const paramCode = (firstParam(params.code) || firstParam(params.invitationCode))
    .trim()
    .toUpperCase();

  const [invitationCodeOverride, setInvitationCodeOverride] = useState<string | null>(null);
  const invitationCode = invitationCodeOverride ?? paramCode;
  const setInvitationCode = (next: string) => setInvitationCodeOverride(next);
  const [localError, setLocalError] = useState<{ key?: string; raw?: string } | null>(null);
  const [pasteNoticeKey, setPasteNoticeKey] = useState<string | null>(null);
  const [verified, setVerified] = useState<VerifiedInvite | null>(null);

  const resetErrors = () => {
    if (localError) setLocalError(null);
    if (pasteNoticeKey) setPasteNoticeKey(null);
    if (error) clearError();
  };

  const handlePaste = async () => {
    resetErrors();
    try {
      const text = await Clipboard.getStringAsync();
      const cleaned = (text ?? '').trim().toUpperCase().slice(0, 14);
      if (!cleaned) {
        setPasteNoticeKey('auth.enterInvite.clipboardEmpty');
        return;
      }
      setInvitationCode(cleaned);
      setVerified(null);
    } catch {
      setPasteNoticeKey('auth.enterInvite.clipboardUnavailable');
    }
  };

  const handleVerifyCode = async () => {
    Keyboard.dismiss();
    const clean = invitationCode.trim().toUpperCase();
    if (!clean) {
      setLocalError({ key: 'auth.validation.invitationRequired' });
      return;
    }
    if (!INVITE_6_RE.test(clean) && !INVITE_REFERRAL_RE.test(clean)) {
      setLocalError({ key: 'auth.validation.referralFormat' });
      return;
    }
    resetErrors();
    setVerified(null);

    const result = await verifyInvitationCode(clean);

    if (result.success) {
      const inv = result.invitationData as
        | {
            referral_code?: string;
            code?: string;
            inviter_name?: string | null;
            expires_at?: string | null;
          }
        | undefined;
      setVerified({
        code: (inv?.referral_code || inv?.code || clean).toUpperCase(),
        inviterName: inv?.inviter_name ?? null,
        expiresAt: inv?.expires_at ?? null,
      });
    } else {
      setLocalError(
        result.error ? { raw: result.error } : { key: 'auth.validation.invitationInvalid' },
      );
    }
  };

  const handleContinueToSignup = () => {
    if (!verified) return;
    router.push({
      pathname: '/auth/signup',
      params: { invitationCode: verified.code },
    });
  };

  const resolvedLocalError = localError?.key ? t(localError.key) : localError?.raw ?? null;
  const displayError = resolvedLocalError ?? error;

  const formattedExpiry = verified?.expiresAt
    ? new Date(verified.expiresAt).toLocaleDateString(language === 'ne' ? 'ne-NP' : 'en-NP', {
        month: 'short',
        day: 'numeric',
        year: 'numeric',
      })
    : null;

  return (
    <Screen
      header={
        <View style={styles.header}>
          <BackButton fallback="/auth/login" />
          <Text style={[styles.headerTitle, { color: tc.cardText }]}>
            {t('auth.enterInvite.headerTitle')}
          </Text>
          <View style={styles.headerSpacer} />
        </View>
      }
    >
      <View style={[styles.container, { backgroundColor: tc.background }]}>
        <View style={styles.content}>
          <View style={styles.headerContainer}>
            <View style={[styles.iconCircle, { backgroundColor: tc.primarySoft }]}>
              <Ionicons name="ticket-outline" size={40} color={tc.primary} />
            </View>
            <Text style={[styles.title, { color: tc.cardText }]}>
              {t('auth.enterInvite.title')}
            </Text>
            <Text style={[styles.subtitle, { color: tc.mutedText }]}>
              {t('auth.enterInvite.subtitle')}
            </Text>
          </View>

          <View style={styles.form}>
            <ConfigNotice feature={t('auth.enterInvite.feature')} />

            <Input
              label={t('auth.enterInvite.inputLabel')}
              value={invitationCode}
              onChangeText={(text) => {
                setInvitationCode(text.toUpperCase());
                setVerified(null);
                resetErrors();
              }}
              placeholder="NSL-8K7P-X92M"
              autoCapitalize="characters"
              autoCorrect={false}
              returnKeyType="done"
              onSubmitEditing={() => void handleVerifyCode()}
              leftIcon="ticket-outline"
              rightIcon="clipboard-outline"
              onRightIconPress={() => void handlePaste()}
              maxLength={14}
            />

            <TouchableOpacity
              style={styles.pasteHint}
              onPress={() => void handlePaste()}
              accessibilityRole="button"
              accessibilityLabel={t('auth.enterInvite.pasteFromClipboard')}
            >
              <Ionicons name="clipboard-outline" size={14} color={tc.primary} />
              <Text style={[styles.pasteHintText, { color: tc.primary }]}>
                {t('auth.enterInvite.pasteFromClipboard')}
              </Text>
            </TouchableOpacity>

            {pasteNoticeKey && (
              <Text style={[styles.noteText, { color: tc.mutedText }]}>{t(pasteNoticeKey)}</Text>
            )}

            {displayError ? (
              <View style={[styles.errorContainer, { backgroundColor: tc.dangerSoft }]}>
                <Ionicons name="alert-circle-outline" size={16} color={tc.danger} />
                <Text style={[styles.errorText, { color: tc.danger }]}>{displayError}</Text>
              </View>
            ) : null}

            {verified ? (
              <View
                style={[
                  styles.verifiedCard,
                  { backgroundColor: tc.successSoft, borderColor: tc.success },
                ]}
              >
                <View style={styles.verifiedHeader}>
                  <Ionicons name="checkmark-circle" size={22} color={tc.success} />
                  <Text style={[styles.verifiedTitle, { color: tc.cardText }]}>
                    {t('auth.enterInvite.verifiedTitle')}
                  </Text>
                </View>
                <Text style={[styles.verifiedCode, { color: tc.primary }]}>{verified.code}</Text>
                <Text style={[styles.verifiedMeta, { color: tc.mutedText }]}>
                  {verified.inviterName
                    ? t('auth.enterInvite.invitedByPrefix', { inviter: verified.inviterName })
                    : t('auth.enterInvite.validCodePrefix')}
                  {t('auth.enterInvite.rewardHighlight')}
                </Text>
                {formattedExpiry && (
                  <Text style={[styles.verifiedExpiry, { color: tc.mutedText }]}>
                    {t('auth.enterInvite.validUntil', { date: formattedExpiry })}
                  </Text>
                )}
                <View style={styles.fullWidth}>
                  <Button
                    label={t('auth.enterInvite.continueToSignup')}
                    variant="primary"
                    size="lg"
                    onPress={handleContinueToSignup}
                  />
                </View>
              </View>
            ) : (
              <Button
                label={t('auth.enterInvite.verifyCode')}
                variant="primary"
                size="lg"
                onPress={() => void handleVerifyCode()}
                loading={isLoading}
                disabled={isLoading || !invitationCode.trim()}
              />
            )}
          </View>

          <View style={styles.skipContainer}>
            <Text style={[styles.skipText, { color: tc.mutedText }]}>
              {t('auth.enterInvite.noCodePrompt')}
            </Text>
            <TouchableOpacity onPress={() => router.replace('/auth/signup')} accessibilityRole="button">
              <Text style={[styles.skipLink, { color: tc.primary }]}>
                {t('auth.enterInvite.continueAnyway')}
              </Text>
            </TouchableOpacity>
          </View>

          <View style={[styles.infoBox, { backgroundColor: tc.cardSubtle, borderColor: tc.border }]}>
            <Ionicons name="information-circle-outline" size={22} color={tc.primary} />
            <Text style={[styles.infoText, { color: tc.mutedText }]}>
              {t('auth.enterInvite.infoText')}
            </Text>
          </View>
        </View>
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 12,
  },
  backBtn: {
    width: 32,
    height: 32,
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerTitle: {
    fontSize: 16,
    fontWeight: '700',
  },
  headerSpacer: {
    width: 32,
  },
  container: {
    flex: 1,
    justifyContent: 'center',
    paddingHorizontal: 16,
  },
  content: {
    flex: 1,
    justifyContent: 'center',
    paddingVertical: 16,
  },
  headerContainer: {
    alignItems: 'center',
    marginBottom: 28,
  },
  iconCircle: {
    width: 76,
    height: 76,
    borderRadius: 38,
    alignItems: 'center',
    justifyContent: 'center',
  },
  title: {
    fontSize: 24,
    fontWeight: '800',
    marginTop: 14,
  },
  subtitle: {
    fontSize: 14,
    fontWeight: '400',
    marginTop: 8,
    textAlign: 'center',
    paddingHorizontal: 16,
    lineHeight: 20,
  },
  form: {
    gap: 14,
  },
  pasteHint: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-end',
    gap: 5,
    marginTop: -6,
  },
  pasteHintText: {
    fontSize: 12,
    fontWeight: '600',
  },
  noteText: {
    fontSize: 12,
    textAlign: 'right',
    marginTop: -6,
  },
  errorContainer: {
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
  verifiedCard: {
    borderWidth: 1,
    borderRadius: 14,
    padding: 16,
    gap: 8,
    alignItems: 'center',
  },
  verifiedHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  verifiedTitle: {
    fontSize: 16,
    fontWeight: '700',
  },
  verifiedCode: {
    fontSize: 18,
    fontWeight: '800',
    letterSpacing: 1.5,
  },
  verifiedMeta: {
    fontSize: 12.5,
    textAlign: 'center',
    lineHeight: 18,
  },
  verifiedExpiry: {
    fontSize: 11,
  },
  fullWidth: {
    width: '100%',
    marginTop: 6,
  },
  skipContainer: {
    flexDirection: 'row',
    justifyContent: 'center',
    marginTop: 22,
    gap: 4,
  },
  skipText: {
    fontSize: 14,
    fontWeight: '500',
  },
  skipLink: {
    fontSize: 14,
    fontWeight: '700',
  },
  infoBox: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 12,
    padding: 14,
    borderRadius: 12,
    borderWidth: 1,
    marginTop: 22,
  },
  infoText: {
    flex: 1,
    fontSize: 12.5,
    fontWeight: '400',
    lineHeight: 18,
  },
});