import React, { useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  KeyboardAvoidingView,
  Platform,
  Alert,
} from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useThemeColors } from '@/theme/theme-context';
import { Button, Screen, Input } from '@/components/ui';
import { useRouter } from 'expo-router';
import { useAuth } from '@/lib/auth';

export default function EnterInvitationCodeScreen() {
  const tc = useThemeColors();
  const router = useRouter();
  const { verifyInvitationCode, isLoading, error } = useAuth();
  
  const [invitationCode, setInvitationCode] = useState('');

  const handleVerifyCode = async () => {
    if (!invitationCode) {
      Alert.alert('Error', 'Please enter your invitation code');
      return;
    }

    const result = await verifyInvitationCode(invitationCode);
    
    if (result.success) {
      // Navigate to signup with the verified invitation code
      router.push({
        pathname: '/auth/signup',
        params: { invitationCode: invitationCode },
      });
    } else {
      Alert.alert('Error', result.error || 'Invalid invitation code');
    }
  };

  return (
    <Screen header={<View style={styles.header}><Text style={{ color: tc.cardText }}>Enter Invitation Code</Text></View>}>
      <KeyboardAvoidingView 
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
        style={{ flex: 1 }}
      >
        <View style={[styles.container, { backgroundColor: tc.background }]}>
          <View style={styles.content}>
            {/* Header */}
            <View style={styles.headerContainer}>
              <Ionicons name="ticket-outline" size={64} color={tc.primary} />
              <Text style={[styles.title, { color: tc.cardText }]}>Invitation Code</Text>
              <Text style={[styles.subtitle, { color: tc.mutedText }]}>
                Enter the invitation code you received on WhatsApp
              </Text>
            </View>

            {/* Form */}
            <View style={styles.form}>
              <Input
                label="Referral / Invitation Code"
                value={invitationCode}
                onChangeText={(text) => setInvitationCode(text.toUpperCase())}
                placeholder="NSL-8K7P-X92M"
                autoCapitalize="characters"
                autoCorrect={false}
                leftIcon="ticket-outline"
                maxLength={14}
              />

              {error && (
                <View style={[styles.errorContainer, { backgroundColor: tc.dangerSoft }]}>
                  <Ionicons name="alert-circle-outline" size={16} color={tc.danger} />
                  <Text style={[styles.errorText, { color: tc.danger }]}>{error}</Text>
                </View>
              )}

              <Button 
                label="Verify Code" 
                variant="primary" 
                size="lg" 
                onPress={handleVerifyCode}
                loading={isLoading}
                disabled={isLoading}
              />
            </View>

            {/* Skip Option */}
            <View style={styles.skipContainer}>
              <Text style={[styles.skipText, { color: tc.mutedText }]}>Don&apos;t have an invitation code? </Text>
              <TouchableOpacity onPress={() => router.replace('/auth/signup')}>
                <Text style={[styles.skipLink, { color: tc.primary }]}>Continue anyway</Text>
              </TouchableOpacity>
            </View>

            {/* Info Box */}
            <View style={[styles.infoBox, { backgroundColor: tc.glassSubtle, borderColor: tc.border }]}>
              <Ionicons name="information-circle-outline" size={24} color={tc.primary} />
              <Text style={[styles.infoText, { color: tc.mutedText }]}>
                Enter the referral code (e.g. NSL-XXXX-XXXX) or 6-digit invitation code you received via WhatsApp to continue.
              </Text>
            </View>
          </View>
        </View>
      </KeyboardAvoidingView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  header: {
    paddingHorizontal: 16,
    paddingVertical: 12,
  },
  container: {
    flex: 1,
    justifyContent: 'center',
    paddingHorizontal: 16,
  },
  content: {
    flex: 1,
    justifyContent: 'center',
  },
  headerContainer: {
    alignItems: 'center',
    marginBottom: 32,
  },
  title: {
    fontSize: 24,
    fontWeight: '800',
    marginTop: 12,
  },
  subtitle: {
    fontSize: 14,
    fontWeight: '400',
    marginTop: 8,
    textAlign: 'center',
    paddingHorizontal: 16,
  },
  form: {
    gap: 16,
  },
  errorContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    padding: 12,
    borderRadius: 8,
  },
  errorText: {
    fontSize: 12,
    fontWeight: '500',
  },
  skipContainer: {
    flexDirection: 'row',
    justifyContent: 'center',
    marginTop: 24,
    gap: 4,
  },
  skipText: {
    fontSize: 14,
    fontWeight: '500',
  },
  skipLink: {
    fontSize: 14,
    fontWeight: '600',
  },
  infoBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 16,
    borderRadius: 12,
    borderWidth: 1,
    marginTop: 24,
  },
  infoText: {
    flex: 1,
    fontSize: 13,
    fontWeight: '400',
    lineHeight: 18,
  },
});