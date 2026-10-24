import { supabase, isSupabaseConfigured } from './supabase';
import { authCallbackUrl, parseAuthUrlParams } from './auth-links';
import { unregisterDeviceTokensAsync } from './push-notifications';
import * as WebBrowser from 'expo-web-browser';
import { Platform } from 'react-native';
import { useState } from 'react';
import { useRouter } from 'expo-router';

// Types
export type AuthMethod = 'email' | 'google' | 'whatsapp' | 'phone';

export interface AuthState {
  user: any;
  session: any;
  isLoading: boolean;
  error: string | null;
}

const NOT_CONFIGURED_ERROR =
  'The backend is not configured yet. Add your Supabase publishable key to .env and restart the server.';

// Authentication hooks and utilities
export const useAuth = () => {
  const [authState, setAuthState] = useState<AuthState>({
    user: null,
    session: null,
    isLoading: false,
    error: null,
  });
  const router = useRouter();

  // Sign in with email/password
  const signInWithEmail = async (email: string, password: string) => {
    if (!isSupabaseConfigured) {
      setAuthState(prev => ({ ...prev, isLoading: false, error: NOT_CONFIGURED_ERROR }));
      return;
    }
    setAuthState(prev => ({ ...prev, isLoading: true, error: null }));
    try {
      const { data, error } = await supabase.auth.signInWithPassword({
        email,
        password,
      });
      
      if (error) throw error;
      
      setAuthState({
        user: data.user,
        session: data.session,
        isLoading: false,
        error: null,
      });
      // Navigation to home is owned by the RootNavigator redirect, which runs
      // only after Stack.Protected has registered the authenticated routes.
    } catch (err) {
      setAuthState(prev => ({ ...prev, isLoading: false, error: err instanceof Error ? err.message : 'Login failed' }));
    }
  };

  // Sign up with email/password
  const signUpWithEmail = async (email: string, password: string, name?: string, invitationCode?: string) => {
    if (!isSupabaseConfigured) {
      setAuthState(prev => ({ ...prev, isLoading: false, error: NOT_CONFIGURED_ERROR }));
      return;
    }
    setAuthState(prev => ({ ...prev, isLoading: true, error: null }));
    try {
      const { data, error } = await supabase.auth.signUp({
        email,
        password,
        options: {
          // Send the user back into the app when they confirm the email link.
          emailRedirectTo: authCallbackUrl('signup'),
          data: {
            display_name: name || email.split('@')[0],
            created_at: new Date().toISOString(),
            invitation_code: invitationCode,
          },
        },
      });
      
      if (error) throw error;
      
      // If email confirmation is required, show verification screen
      if (data.user && !data.session) {
        setAuthState({
          user: data.user,
          session: null,
          isLoading: false,
          error: null,
        });
        router.replace('/auth/verify-email');
      } else {
        setAuthState({
          user: data.user,
          session: data.session,
          isLoading: false,
          error: null,
        });
        // New accounts walk through sports → role → location onboarding.
        router.replace('/sportsselectscreen');
      }
    } catch (err) {
      setAuthState(prev => ({ ...prev, isLoading: false, error: err instanceof Error ? err.message : 'Sign up failed' }));
    }
  };

  // Sign in with Google. On web Supabase redirects the top-level window;
  // on native we open an auth session that deep-links back into a registered
  // expo-router route so callback.tsx can complete the PKCE exchange.
  const signInWithGoogle = async () => {
    if (!isSupabaseConfigured) {
      setAuthState(prev => ({ ...prev, isLoading: false, error: NOT_CONFIGURED_ERROR }));
      return;
    }
    setAuthState(prev => ({ ...prev, isLoading: true, error: null }));
    try {
      const redirectTo = authCallbackUrl();

      if (Platform.OS === 'web') {
        const { error } = await supabase.auth.signInWithOAuth({
          provider: 'google',
          options: { redirectTo },
        });

        if (error) throw error;
        // signInWithOAuth has already navigated the browser away.
        return;
      }

      const { data, error } = await supabase.auth.signInWithOAuth({
        provider: 'google',
        options: { redirectTo, skipBrowserRedirect: true },
      });

      if (error) throw error;
      if (!data.url) throw new Error('Google sign-in did not return an authorization URL.');

      const result = await WebBrowser.openAuthSessionAsync(data.url, redirectTo);
      if (result.type === 'cancel' || result.type === 'locked') {
        setAuthState(prev => ({ ...prev, isLoading: false }));
        return;
      }

      if (result.type === 'success' && result.url) {
        const parsed = parseAuthUrlParams(result.url);
        if (parsed.error || parsed.error_description) {
          throw new Error(parsed.error_description || parsed.error || 'Google sign-in was cancelled or failed.');
        }

        if (parsed.code) {
          const { data: exchangeData, error: exchangeError } = await supabase.auth.exchangeCodeForSession(parsed.code);
          if (exchangeError) throw exchangeError;
          setAuthState({
            user: exchangeData.user,
            session: exchangeData.session,
            isLoading: false,
            error: null,
          });
          return;
        }

        if (parsed.access_token && parsed.refresh_token) {
          const { data: sessionData, error: sessionError } = await supabase.auth.setSession({
            access_token: parsed.access_token,
            refresh_token: parsed.refresh_token,
          });
          if (sessionError) throw sessionError;
          setAuthState({
            user: sessionData.user,
            session: sessionData.session,
            isLoading: false,
            error: null,
          });
          return;
        }

        router.replace({ pathname: '/auth/callback', params: parsed } as any);
      }
    } catch (err) {
      setAuthState(prev => ({ ...prev, isLoading: false, error: err instanceof Error ? err.message : 'Google login failed' }));
    }
  };

  // Resend the signup confirmation code the user received by email.
  const resendSignupEmail = async (email: string) => {
    if (!isSupabaseConfigured) {
      setAuthState(prev => ({ ...prev, isLoading: false, error: NOT_CONFIGURED_ERROR }));
      return false;
    }
    setAuthState(prev => ({ ...prev, isLoading: true, error: null }));
    try {
      const { error } = await supabase.auth.resend({ type: 'signup', email });
      if (error) throw error;
      setAuthState(prev => ({ ...prev, isLoading: false, error: null }));
      return true;
    } catch (err) {
      setAuthState(prev => ({ ...prev, isLoading: false, error: err instanceof Error ? err.message : 'Failed to resend code' }));
      return false;
    }
  };

  // Send OTP via email
  const sendEmailOTP = async (email: string) => {
    if (!isSupabaseConfigured) {
      setAuthState(prev => ({ ...prev, isLoading: false, error: NOT_CONFIGURED_ERROR }));
      return false;
    }
    setAuthState(prev => ({ ...prev, isLoading: true, error: null }));
    try {
      const { error } = await supabase.auth.signInWithOtp({
        email,
        options: {
          shouldCreateUser: true,
        },
      });
      
      if (error) throw error;
      
      setAuthState(prev => ({ ...prev, isLoading: false, error: null }));
      return true;
    } catch (err) {
      setAuthState(prev => ({ ...prev, isLoading: false, error: err instanceof Error ? err.message : 'Failed to send OTP' }));
      return false;
    }
  };

  // Verify email OTP
  const verifyEmailOTP = async (email: string, otp: string) => {
    if (!isSupabaseConfigured) {
      setAuthState(prev => ({ ...prev, isLoading: false, error: NOT_CONFIGURED_ERROR }));
      return;
    }
    setAuthState(prev => ({ ...prev, isLoading: true, error: null }));
    try {
      const { data, error } = await supabase.auth.verifyOtp({
        email,
        token: otp,
        type: 'signup',
      });
      
      if (error) throw error;
      
      setAuthState({
        user: data.user,
        session: data.session,
        isLoading: false,
        error: null,
      });

      router.replace('/sportsselectscreen');
    } catch (err) {
      setAuthState(prev => ({ ...prev, isLoading: false, error: err instanceof Error ? err.message : 'Invalid OTP' }));
    }
  };

  // Send WhatsApp OTP (via Edge Function)
  const sendWhatsAppOTP = async (
    phoneNumber: string,
  ): Promise<{ ok: boolean; devOtp?: string; error?: string }> => {
    if (!isSupabaseConfigured) {
      setAuthState(prev => ({ ...prev, isLoading: false, error: NOT_CONFIGURED_ERROR }));
      return { ok: false, error: NOT_CONFIGURED_ERROR };
    }
    setAuthState(prev => ({ ...prev, isLoading: true, error: null }));
    try {
      const response = await fetch(`${process.env.EXPO_PUBLIC_SUPABASE_URL}/functions/v1/send-whatsapp-otp`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY}`,
        },
        body: JSON.stringify({ phone: phoneNumber }),
      });

      const result = await response.json();

      if (!response.ok) {
        const message = typeof result.error === 'string' ? result.error : 'Failed to send WhatsApp OTP';
        setAuthState(prev => ({ ...prev, isLoading: false, error: message }));
        return { ok: false, error: message };
      }

      setAuthState(prev => ({ ...prev, isLoading: false, error: null }));
      // devOtp is only present when the server runs with MOCK_WHATSAPP=true.
      return { ok: true, devOtp: typeof result.devOtp === 'string' ? result.devOtp : undefined };
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Failed to send WhatsApp OTP';
      setAuthState(prev => ({ ...prev, isLoading: false, error: message }));
      return { ok: false, error: message };
    }
  };

  // Verify WhatsApp OTP, then sign in with the credentials the edge function
  // provisioned for this phone number.
  const verifyWhatsAppOTP = async (phoneNumber: string, otp: string) => {
    if (!isSupabaseConfigured) {
      setAuthState(prev => ({ ...prev, isLoading: false, error: NOT_CONFIGURED_ERROR }));
      return;
    }
    setAuthState(prev => ({ ...prev, isLoading: true, error: null }));
    try {
      const response = await fetch(`${process.env.EXPO_PUBLIC_SUPABASE_URL}/functions/v1/verify-whatsapp-otp`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY}`,
        },
        body: JSON.stringify({ phone: phoneNumber, otp }),
      });

      const result = await response.json();

      if (!response.ok) throw new Error(typeof result.error === 'string' ? result.error : 'Invalid OTP');
      if (!result.email || !result.temp_password) throw new Error('Verification incomplete. Please try again.');

      const { data, error } = await supabase.auth.signInWithPassword({
        email: result.email,
        password: result.temp_password,
      });
      if (error) throw error;

      setAuthState({
        user: data.user,
        session: data.session,
        isLoading: false,
        error: null,
      });
      // RootNavigator moves authenticated users off /auth/* after the
      // protected tabs finish registering.
    } catch (err) {
      setAuthState(prev => ({ ...prev, isLoading: false, error: err instanceof Error ? err.message : 'Invalid OTP' }));
    }
  };

  // Password reset
  const resetPassword = async (email: string) => {
    if (!isSupabaseConfigured) {
      setAuthState(prev => ({ ...prev, isLoading: false, error: NOT_CONFIGURED_ERROR }));
      return false;
    }
    setAuthState(prev => ({ ...prev, isLoading: true, error: null }));
    try {
      // Recovery links must land on the registered /auth/callback route so
      // callback.tsx can exchange the code and hand off to the password form.
      // The redirectTo URL must be whitelisted in your Supabase project settings.
      const redirectTo = authCallbackUrl('recovery');
      const { error } = await supabase.auth.resetPasswordForEmail(email, {
        redirectTo,
      });
      
      if (error) throw error;
      
      setAuthState(prev => ({ ...prev, isLoading: false, error: null }));
      return true;
    } catch (err) {
      setAuthState(prev => ({ ...prev, isLoading: false, error: err instanceof Error ? err.message : 'Failed to reset password' }));
      return false;
    }
  };

  // Update password
  const updatePassword = async (newPassword: string) => {
    setAuthState(prev => ({ ...prev, isLoading: true, error: null }));
    try {
      const { error } = await supabase.auth.updateUser({
        password: newPassword,
      });
      
      if (error) throw error;
      
      setAuthState(prev => ({ ...prev, isLoading: false, error: null }));
      return true;
    } catch (err) {
      setAuthState(prev => ({ ...prev, isLoading: false, error: err instanceof Error ? err.message : 'Failed to update password' }));
      return false;
    }
  };

  // Send invitation code to another user via WhatsApp or Email
  const sendInvitationCode = async (recipientTarget: string, recipientName: string) => {
    if (!isSupabaseConfigured) {
      setAuthState(prev => ({ ...prev, isLoading: false, error: NOT_CONFIGURED_ERROR }));
      return { success: false, error: NOT_CONFIGURED_ERROR };
    }
    setAuthState(prev => ({ ...prev, isLoading: true, error: null }));
    try {
      // Get current user's session
      const { data: { session } } = await supabase.auth.getSession();
      
      const senderIdentifier =
        session?.user?.phone ||
        session?.user?.email?.slice(0, 20) ||
        session?.user?.id?.slice(0, 20) ||
        'sender';
      
      // Generate 6-digit invitation code
      const invitationCode = Math.floor(100000 + Math.random() * 900000).toString();
      
      // Store invitation code in Supabase
      const { error: insertError } = await supabase
        .from('invitation_codes')
        .insert({
          code: invitationCode,
          sender_phone: senderIdentifier,
          recipient_phone: recipientTarget.slice(0, 20),
          recipient_name: recipientName,
          expires_at: new Date(Date.now() + 86400000).toISOString(), // 24 hours
          used: false,
        });
      
      if (insertError) throw insertError;
      
      const isEmail = /^\S+@\S+\.\S+$/.test(recipientTarget.trim());

      // If phone, attempt edge function for WhatsApp
      if (!isEmail) {
        try {
          const response = await fetch(`${process.env.EXPO_PUBLIC_SUPABASE_URL}/functions/v1/send-invitation-code`, {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              'Authorization': `Bearer ${process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY}`,
            },
            body: JSON.stringify({
              senderPhone: senderIdentifier,
              recipientPhone: recipientTarget,
              invitationCode,
              senderName: session?.user?.user_metadata?.display_name || 'A friend',
            }),
          });
          if (!response.ok) {
            const errRes = await response.json().catch(() => ({}));
            console.warn('WhatsApp invite function failed:', errRes);
          }
        } catch (fetchErr) {
          console.warn('Could not contact WhatsApp edge function:', fetchErr);
        }
      }
      
      setAuthState(prev => ({ ...prev, isLoading: false, error: null }));
      return { success: true, invitationCode, isEmail };
    } catch (err) {
      setAuthState(prev => ({ ...prev, isLoading: false, error: err instanceof Error ? err.message : 'Failed to send invitation' }));
      return { success: false, error: err instanceof Error ? err.message : 'Failed to send invitation' };
    }
  };

  // Verify invitation code
  const verifyInvitationCode = async (invitationCode: string) => {
    if (!isSupabaseConfigured) {
      setAuthState(prev => ({ ...prev, isLoading: false, error: NOT_CONFIGURED_ERROR }));
      return { success: false, error: NOT_CONFIGURED_ERROR };
    }
    setAuthState(prev => ({ ...prev, isLoading: true, error: null }));
    try {
      // Check if invitation code exists and is valid
      const { data, error } = await supabase
        .from('invitation_codes')
        .select('*')
        .eq('code', invitationCode)
        .eq('used', false)
        .gt('expires_at', new Date().toISOString())
        .single();
      
      if (error || !data) {
        throw new Error('Invalid or expired invitation code');
      }
      
      setAuthState(prev => ({ ...prev, isLoading: false, error: null }));
      return { success: true, invitationData: data };
    } catch (err) {
      setAuthState(prev => ({ ...prev, isLoading: false, error: err instanceof Error ? err.message : 'Invalid invitation code' }));
      return { success: false, error: err instanceof Error ? err.message : 'Invalid invitation code' };
    }
  };

  // Sign out
  const signOut = async () => {
    setAuthState(prev => ({ ...prev, isLoading: true, error: null }));
    try {
      await unregisterDeviceTokensAsync().catch(() => {});
      const { error } = await supabase.auth.signOut();
      
      if (error) throw error;
      
      setAuthState({
        user: null,
        session: null,
        isLoading: false,
        error: null,
      });
      
      router.replace('/auth/login');
    } catch (err) {
      setAuthState(prev => ({ ...prev, isLoading: false, error: err instanceof Error ? err.message : 'Sign out failed' }));
    }
  };

  return {
    ...authState,
    signInWithEmail,
    signUpWithEmail,
    signInWithGoogle,
    resendSignupEmail,
    sendEmailOTP,
    verifyEmailOTP,
    sendWhatsAppOTP,
    verifyWhatsAppOTP,
    resetPassword,
    updatePassword,
    sendInvitationCode,
    verifyInvitationCode,
    signOut,
  };
};