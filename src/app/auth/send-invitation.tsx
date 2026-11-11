import React, { useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  KeyboardAvoidingView,
  Platform,
  Alert,
} from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useThemeColors } from '@/theme/theme-context';
import { Button, Screen, Input, RateLimitFeedback } from '@/components/ui';
import { useRouter } from 'expo-router';
import { useAuth } from '@/lib/auth';
import { useRateLimit } from '@/hooks/use-rate-limit';

export default function SendInvitationScreen() {
  const tc = useThemeColors();
  const router = useRouter();
  const { sendInvitationCode, isLoading, error } = useAuth();
  
  const [recipientPhone, setRecipientPhone] = useState('');
  const [recipientName, setRecipientName] = useState('');
  const rateLimit = useRateLimit({ actionKey: 'send_invitation', defaultCooldownSeconds: 60 });

  const handleSendInvitation = async () => {
    if (rateLimit.isRateLimited) {
      Alert.alert('Please Wait', `Please wait ${rateLimit.formatRemainingTime()} before sending another invite.`);
      return;
    }
    if (!recipientPhone || !recipientName) {
      Alert.alert('Error', 'Please enter recipient name and phone number');
      return;
    }

    const result = await sendInvitationCode(recipientPhone, recipientName);
    
    if (result.success) {
      Alert.alert(
        'Invitation Sent!',
        `Invitation code sent to ${recipientName} at ${recipientPhone}`,
        [
          {
            text: 'OK',
            onPress: () => router.back(),
          },
        ]
      );
    } else {
      rateLimit.checkAndHandleError(result.error);
      Alert.alert('Error', result.error || 'Failed to send invitation');
    }
  };

  return (
    <Screen header={<View style={styles.header}><Text style={{ color: tc.cardText }}>Send Invitation</Text></View>}>
      <KeyboardAvoidingView 
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
        style={{ flex: 1 }}
      >
        <View style={[styles.container, { backgroundColor: tc.background }]}>
          <View style={styles.content}>
            {/* Header */}
            <View style={styles.headerContainer}>
              <Ionicons name="mail-outline" size={64} color={tc.primary} />
              <Text style={[styles.title, { color: tc.cardText }]}>Invite a Friend</Text>
              <Text style={[styles.subtitle, { color: tc.mutedText }]}>
                Send an invitation code to your friend&apos;s WhatsApp number
              </Text>
            </View>

            {/* Form */}
            <View style={styles.form}>
              <Input
                label="Friend's Name"
                value={recipientName}
                onChangeText={setRecipientName}
                placeholder="John Doe"
                autoCapitalize="words"
                leftIcon="person-outline"
              />
              
              <Input
                label="WhatsApp Number"
                value={recipientPhone}
                onChangeText={setRecipientPhone}
                placeholder="+977 98XXXXXXXX"
                keyboardType="phone-pad"
                leftIcon="call-outline"
              />

              {error && (
                <View style={[styles.errorContainer, { backgroundColor: tc.dangerSoft }]}>
                  <Ionicons name="alert-circle-outline" size={16} color={tc.danger} />
                  <Text style={[styles.errorText, { color: tc.danger }]}>{error}</Text>
                </View>
              )}

              <RateLimitFeedback
                isRateLimited={rateLimit.isRateLimited}
                remainingSeconds={rateLimit.remainingSeconds}
              />

              <Button 
                label={rateLimit.isRateLimited ? `Try Again in ${rateLimit.formatRemainingTime()}` : "Send Invitation"} 
                variant="primary" 
                size="lg" 
                onPress={handleSendInvitation}
                loading={isLoading}
                disabled={isLoading || rateLimit.isRateLimited}
              />
            </View>

            {/* Info Box */}
            <View style={[styles.infoBox, { backgroundColor: tc.glassSubtle, borderColor: tc.border }]}>
              <Ionicons name="information-circle-outline" size={24} color={tc.primary} />
              <Text style={[styles.infoText, { color: tc.mutedText }]}>
                Your friend will receive a WhatsApp message with an invitation code. They can use this code to sign up for Nepal Sport League.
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