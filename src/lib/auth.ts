import * as Crypto from "expo-crypto";
import * as Linking from "expo-linking";
import { useRouter } from "expo-router";
import * as WebBrowser from "expo-web-browser";
import { useState } from "react";
import { Platform } from "react-native";
import { authCallbackUrl, parseAuthUrlParams } from "./auth-links";
import { writeDiagnosticLog } from "./diagnostics";
import { friendlyError } from "./errors";
import { signOutAndRedirect } from "./sign-out";
import { isSupabaseConfigured, supabase } from "./supabase";
import { useAuthSession } from "./auth-session";
import { normalizeNepalMobile } from "./phone";
import { localDevelopmentOtp, whatsappCredentials, whatsappFunctionUrl } from "./whatsapp-auth-client";

// Types
export type AuthMethod = "email" | "google" | "whatsapp" | "phone";

export interface AuthState {
  user: any;
  session: any;
  isLoading: boolean;
  error: string | null;
}

const NOT_CONFIGURED_ERROR =
  "The backend is not configured yet. Add your Supabase publishable key to .env and restart the server.";

// Authentication hooks and utilities
export const useAuth = () => {
  const authSession = useAuthSession();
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
      setAuthState((prev) => ({
        ...prev,
        isLoading: false,
        error: NOT_CONFIGURED_ERROR,
      }));
      return { success: false, error: NOT_CONFIGURED_ERROR };
    }
    setAuthState((prev) => ({ ...prev, isLoading: true, error: null }));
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
      return { success: true, session: data.session, user: data.user };
    } catch (err) {
      const message = friendlyError(err);
      setAuthState((prev) => ({ ...prev, isLoading: false, error: message }));
      return { success: false, error: message };
    }
  };

  // Sign up with email/password
  const signUpWithEmail = async (
    email: string,
    password: string,
    name?: string,
    invitationCode?: string,
  ) => {
    if (!isSupabaseConfigured) {
      setAuthState((prev) => ({
        ...prev,
        isLoading: false,
        error: NOT_CONFIGURED_ERROR,
      }));
      return;
    }
    setAuthState((prev) => ({ ...prev, isLoading: true, error: null }));
    try {
      const { data, error } = await supabase.auth.signUp({
        email,
        password,
        options: {
          // Send the user back into the app when they confirm the email link.
          emailRedirectTo: authCallbackUrl("signup"),
          data: {
            display_name: name || email.split("@")[0],
            created_at: new Date().toISOString(),
            invitation_code: invitationCode,
          },
        },
      });

      if (error) throw error;

      // When the user already exists and is confirmed, Supabase returns empty identities array
      if (data.user && Array.isArray(data.user.identities) && data.user.identities.length === 0) {
        throw new Error("An account with this email already exists and is confirmed. Please sign in instead.");
      }

      // If Supabase returned a session right away (auto-confirmation enabled on server),
      // sign out so user cannot access the app without verifying the email OTP confirmation code.
      if (data.session) {
        await supabase.auth.signOut();
      }

      // Do not create active session yet: require entering and verifying OTP code first
      setAuthState({
        user: data.user,
        session: null,
        isLoading: false,
        error: null,
      });

      // Always redirect to OTP confirmation screen upon signing up
      router.replace({ pathname: "/auth/verify-email", params: { email } });
    } catch (err) {
      setAuthState((prev) => ({
        ...prev,
        isLoading: false,
        error: friendlyError(err),
      }));
    }
  };

  // Sign in with Google. On web Supabase redirects the top-level window;
  // on native we open an auth session that deep-links back into a registered
  // expo-router route so callback.tsx can complete the PKCE exchange.
  const signInWithGoogle = async () => {
    if (!isSupabaseConfigured) {
      setAuthState((prev) => ({
        ...prev,
        isLoading: false,
        error: NOT_CONFIGURED_ERROR,
      }));
      return;
    }
    setAuthState((prev) => ({ ...prev, isLoading: true, error: null }));
    try {
      const redirectTo = authCallbackUrl();

      if (Platform.OS === "web") {
        const { error } = await supabase.auth.signInWithOAuth({
          provider: "google",
          options: {
            redirectTo,
            // Always show the account chooser so the user picks which Google
            // account to use instead of Google silently reusing the last one.
            queryParams: { prompt: "select_account" },
          },
        });

        if (error) throw error;
        // signInWithOAuth has already navigated the browser away.
        return;
      }

      const { data, error } = await supabase.auth.signInWithOAuth({
        provider: "google",
        options: {
          redirectTo,
          skipBrowserRedirect: true,
          queryParams: { prompt: "select_account" },
        },
      });

      if (error) throw error;
      if (!data.url)
        throw new Error("Google sign-in did not return an authorization URL.");

      const result = await WebBrowser.openAuthSessionAsync(
        data.url,
        redirectTo,
      );

      if (result.type === "success" && result.url) {
        const parsed = parseAuthUrlParams(result.url);
        if (parsed.error || parsed.error_description) {
          throw new Error(
            parsed.error_description ||
              parsed.error ||
              "Google sign-in was cancelled or failed.",
          );
        }

        if (parsed.code) {
          const { data: exchangeData, error: exchangeError } =
            await supabase.auth.exchangeCodeForSession(parsed.code);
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
          const { data: sessionData, error: sessionError } =
            await supabase.auth.setSession({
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

        router.replace({ pathname: "/auth/callback", params: parsed } as any);
        return;
      }

      // On Android the auth tab resolves `dismiss` (or `cancel`) when Google
      // hands the redirect back to the app itself, so the code arrives through
      // Linking instead of the tab result. Clear the loading state (otherwise
      // the buttons stay stuck on the spinner) and route the incoming deep
      // link to the callback screen, which completes the PKCE exchange.
      setAuthState((prev) => ({ ...prev, isLoading: false }));
      const completeViaLinking = (url: string) => {
        const parsed = parseAuthUrlParams(url);
        if (!url.includes("/auth/callback") && !parsed.code) return;
        router.replace({ pathname: "/auth/callback", params: parsed } as any);
      };
      const subscription = Linking.addEventListener("url", (event) => {
        completeViaLinking(event.url);
      });
      const linkTimer = setTimeout(() => subscription.remove(), 5000);
      void Linking.getInitialURL()
        .then((url) => {
          if (!url) return;
          subscription.remove();
          clearTimeout(linkTimer);
          completeViaLinking(url);
        })
        .catch(() => {
          // The sign-in can still complete through the tab result above.
        });
    } catch (err) {
      setAuthState((prev) => ({
        ...prev,
        isLoading: false,
        error: err instanceof Error ? err.message : "Google login failed",
      }));
    }
  };

  // Resend the signup confirmation code the user received by email.
  const resendSignupEmail = async (email: string) => {
    if (!isSupabaseConfigured) {
      setAuthState((prev) => ({
        ...prev,
        isLoading: false,
        error: NOT_CONFIGURED_ERROR,
      }));
      return false;
    }
    setAuthState((prev) => ({ ...prev, isLoading: true, error: null }));
    try {
      const { error } = await supabase.auth.resend({
        type: "signup",
        email,
        options: { emailRedirectTo: authCallbackUrl("signup") },
      });
      if (error) throw error;
      setAuthState((prev) => ({ ...prev, isLoading: false, error: null }));
      return true;
    } catch (err) {
      setAuthState((prev) => ({
        ...prev,
        isLoading: false,
        error: friendlyError(err),
      }));
      return false;
    }
  };

  // Send OTP via email
  const sendEmailOTP = async (email: string) => {
    if (!isSupabaseConfigured) {
      setAuthState((prev) => ({
        ...prev,
        isLoading: false,
        error: NOT_CONFIGURED_ERROR,
      }));
      return false;
    }
    setAuthState((prev) => ({ ...prev, isLoading: true, error: null }));
    try {
      const { error } = await supabase.auth.signInWithOtp({
        email,
        options: {
          shouldCreateUser: true,
        },
      });

      if (error) throw error;

      setAuthState((prev) => ({ ...prev, isLoading: false, error: null }));
      return true;
    } catch (err) {
      setAuthState((prev) => ({
        ...prev,
        isLoading: false,
        error: friendlyError(err),
      }));
      return false;
    }
  };

  // Verify email OTP
  const verifyEmailOTP = async (email: string, otp: string) => {
    if (!isSupabaseConfigured) {
      setAuthState((prev) => ({
        ...prev,
        isLoading: false,
        error: NOT_CONFIGURED_ERROR,
      }));
      return;
    }
    setAuthState((prev) => ({ ...prev, isLoading: true, error: null }));
    try {
      let { data, error } = await supabase.auth.verifyOtp({
        email,
        token: otp,
        type: "signup",
      });

      if (error) {
        // Fallback to type 'email' in case the Supabase instance configured OTP as 'email'
        const retry = await supabase.auth.verifyOtp({
          email,
          token: otp,
          type: "email",
        });
        if (!retry.error) {
          data = retry.data;
          error = null;
        }
      }

      if (error) throw error;

      setAuthState({
        user: data.user,
        session: data.session,
        isLoading: false,
        error: null,
      });

      // Verified signup enters onboarding: sport selection -> location -> home.
      router.replace("/sportsselectscreen");
    } catch (err) {
      setAuthState((prev) => ({
        ...prev,
        isLoading: false,
        error: friendlyError(err),
      }));
    }
  };

  // Send WhatsApp OTP (via Edge Function)
  const sendWhatsAppOTP = async (
    phoneNumber: string,
  ): Promise<{ ok: boolean; devOtp?: string; error?: string }> => {
    if (!isSupabaseConfigured) {
      setAuthState((prev) => ({
        ...prev,
        isLoading: false,
        error: NOT_CONFIGURED_ERROR,
      }));
      return { ok: false, error: NOT_CONFIGURED_ERROR };
    }
    setAuthState((prev) => ({ ...prev, isLoading: true, error: null }));
    try {
      const phone = normalizeNepalMobile(phoneNumber);
      if (!phone) throw new Error('Enter a valid Nepali mobile number.');
      const response = await fetch(
        whatsappFunctionUrl('send-whatsapp-otp'),
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            apikey: process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY!,
            Authorization: `Bearer ${process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY}`,
          },
          body: JSON.stringify({ phone }),
          signal: AbortSignal.timeout(30_000),
        },
      );

      const result = await response.json();

      if (!response.ok) {
        const message =
          typeof result?.error === "string"
            ? result.error
            : "Failed to send WhatsApp OTP";
        setAuthState((prev) => ({ ...prev, isLoading: false, error: message }));
        return { ok: false, error: message };
      }

      setAuthState((prev) => ({ ...prev, isLoading: false, error: null }));
      if (result?.sent !== true) throw new Error('WhatsApp delivery was not confirmed.');
      return { ok: true, devOtp: localDevelopmentOtp(result) };
    } catch (err) {
      const message = friendlyError(err);
      setAuthState((prev) => ({ ...prev, isLoading: false, error: message }));
      return { ok: false, error: message };
    }
  };

  // Verify WhatsApp OTP, then sign in with the credentials the edge function
  // provisioned for this phone number.
  const verifyWhatsAppOTP = async (phoneNumber: string, otp: string) => {
    if (!isSupabaseConfigured) {
      setAuthState((prev) => ({
        ...prev,
        isLoading: false,
        error: NOT_CONFIGURED_ERROR,
      }));
      return;
    }
    setAuthState((prev) => ({ ...prev, isLoading: true, error: null }));
    try {
      if (authSession.session) throw new Error('Sign out before using WhatsApp sign-in.');
      const phone = normalizeNepalMobile(phoneNumber);
      if (!phone || !/^\d{6}$/.test(otp)) throw new Error('Enter a valid phone number and 6-digit code.');
      const response = await fetch(
        whatsappFunctionUrl('verify-whatsapp-otp'),
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            apikey: process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY!,
            Authorization: `Bearer ${process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY}`,
          },
          body: JSON.stringify({ phone, otp }),
          signal: AbortSignal.timeout(30_000),
        },
      );

      const result = await response.json();

      if (!response.ok)
        throw new Error(
          typeof result?.error === "string" ? result.error : "Invalid OTP",
        );
      const credentials = whatsappCredentials(result, phone);
      const { data, error } = await supabase.auth.signInWithPassword({
        email: credentials.email,
        password: credentials.password,
      });
      if (error) throw error;
      if (!data.session || data.user?.id !== credentials.userId || data.session.user.id !== credentials.userId) {
        await supabase.auth.signOut({ scope: 'local' });
        throw new Error('Authentication session could not be confirmed. Request a fresh code.');
      }

      setAuthState({
        user: data.user,
        session: data.session,
        isLoading: false,
        error: null,
      });
    } catch (err) {
      setAuthState((prev) => ({
        ...prev,
        isLoading: false,
        error: friendlyError(err),
      }));
    }
  };

  const sendRecoveryOTP = async (email: string) => {
    if (!isSupabaseConfigured) {
      setAuthState((prev) => ({ ...prev, isLoading: false, error: NOT_CONFIGURED_ERROR }));
      return false;
    }
    setAuthState((prev) => ({ ...prev, isLoading: true, error: null }));
    try {
      const { error } = await supabase.auth.resetPasswordForEmail(email);
      if (error) throw error;
      setAuthState((prev) => ({ ...prev, isLoading: false, error: null }));
      return true;
    } catch (err) {
      setAuthState((prev) => ({ ...prev, isLoading: false, error: friendlyError(err) }));
      return false;
    }
  };

  const completePasswordRecovery = async (email: string, otp: string, newPassword: string) => {
    if (!isSupabaseConfigured) {
      setAuthState((prev) => ({ ...prev, isLoading: false, error: NOT_CONFIGURED_ERROR }));
      return false;
    }
    setAuthState((prev) => ({ ...prev, isLoading: true, error: null }));
    try {
      const { data, error } = await supabase.auth.verifyOtp({ email, token: otp, type: 'recovery' });
      if (error) throw error;
      if (!data.session) throw new Error('The verification code did not create a recovery session.');
      const { error: updateError } = await supabase.auth.updateUser({ password: newPassword });
      if (updateError) throw updateError;
      const { error: signOutError } = await supabase.auth.signOut({ scope: 'local' });
      if (signOutError) throw signOutError;
      setAuthState({ user: null, session: null, isLoading: false, error: null });
      return true;
    } catch (err) {
      setAuthState((prev) => ({ ...prev, isLoading: false, error: friendlyError(err) }));
      return false;
    }
  };

  // Update password
  const updatePassword = async (newPassword: string) => {
    setAuthState((prev) => ({ ...prev, isLoading: true, error: null }));
    try {
      const { error } = await supabase.auth.updateUser({
        password: newPassword,
      });

      if (error) throw error;

      setAuthState((prev) => ({ ...prev, isLoading: false, error: null }));
      return true;
    } catch (err) {
      setAuthState((prev) => ({
        ...prev,
        isLoading: false,
        error: friendlyError(err),
      }));
      return false;
    }
  };

  // Send invitation code to another user via WhatsApp or Email
  const sendInvitationCode = async (
    recipientTarget: string,
    recipientName: string,
  ) => {
    if (!isSupabaseConfigured) {
      setAuthState((prev) => ({
        ...prev,
        isLoading: false,
        error: NOT_CONFIGURED_ERROR,
      }));
      return { success: false, error: NOT_CONFIGURED_ERROR };
    }
    setAuthState((prev) => ({ ...prev, isLoading: true, error: null }));
    try {
      // Get current user's session
      const {
        data: { session },
      } = await supabase.auth.getSession();
      if (!session?.user)
        throw new Error("Sign in before sending an invitation.");

      const senderIdentifier =
        session.user.phone ||
        session.user.email?.slice(0, 20) ||
        session.user.id.slice(0, 20);

      // Generate a 6-digit invitation code and an NSL-XXXX-XXXX referral code from the platform CSPRNG.
      const bytes = Crypto.getRandomBytes(12);
      const value =
        ((bytes[0] << 24) | (bytes[1] << 16) | (bytes[2] << 8) | bytes[3]) >>>
        0;
      const invitationCode = (100000 + (value % 900000)).toString();

      const charset = '23456789ABCDEFGHJKMNPQRSTUVWXYZ';
      let part1 = '';
      let part2 = '';
      for (let i = 4; i < 8; i++) part1 += charset[bytes[i] % charset.length];
      for (let i = 8; i < 12; i++) part2 += charset[bytes[i] % charset.length];
      const referralCode = `NSL-${part1}-${part2}`;

      const expiresAt = new Date(Date.now() + 7 * 86400000).toISOString(); // 7 days

      // Store invitation code in Supabase. created_by lets the delivery
      // function prove the caller owns this invitation.
      const invitationRow = {
        code: invitationCode,
        referral_code: referralCode,
        sender_phone: senderIdentifier,
        recipient_phone: recipientTarget.slice(0, 20),
        recipient_name: recipientName,
        expires_at: expiresAt,
        used: false,
      };
      let { error: insertError } = await supabase
        .from("invitation_codes")
        .insert({ ...invitationRow, created_by: session.user.id });

      // Rollout safety: if the referral_code/ownership column is not deployed yet the insert
      // is retried without it, so invitations keep working until the migration
      // is applied instead of failing with a schema-cache error.
      if (insertError && /referral_code|created_by/i.test(insertError.message ?? "")) {
        const legacyRow = {
          code: invitationCode,
          sender_phone: senderIdentifier,
          recipient_phone: recipientTarget.slice(0, 20),
          recipient_name: recipientName,
          expires_at: expiresAt,
          used: false,
        };
        ({ error: insertError } = await supabase
          .from("invitation_codes")
          .insert(legacyRow));
      }

      if (insertError) throw insertError;

      const response = await fetch(
        `${process.env.EXPO_PUBLIC_SUPABASE_URL}/functions/v1/send-invitation-code`,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${session.access_token}`,
            apikey: process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY ?? "",
          },
          body: JSON.stringify({
            senderPhone: senderIdentifier,
            recipientPhone: recipientTarget,
            invitationCode: referralCode || invitationCode,
            senderName: session.user.user_metadata?.display_name || "A friend",
          }),
        },
      );

      const body = (await response.json().catch(() => null)) as {
        error?: unknown;
        sent?: unknown;
      } | null;
      if (!response.ok || body?.sent !== true) {
        const message =
          typeof body?.error === "string"
            ? body.error
            : "WhatsApp invitation delivery failed. Please try again.";
        void writeDiagnosticLog("invite.whatsapp", new Error(message), {
          status: response.status,
        });
        throw new Error(message);
      }

      setAuthState((prev) => ({ ...prev, isLoading: false, error: null }));
      return { success: true, invitationCode };
    } catch (err) {
      const message = friendlyError(err);
      setAuthState((prev) => ({ ...prev, isLoading: false, error: message }));
      return { success: false, error: message };
    }
  };

  // Verify invitation code
  const verifyInvitationCode = async (invitationCode: string) => {
    if (!isSupabaseConfigured) {
      setAuthState((prev) => ({
        ...prev,
        isLoading: false,
        error: NOT_CONFIGURED_ERROR,
      }));
      return { success: false, error: NOT_CONFIGURED_ERROR };
    }
    setAuthState((prev) => ({ ...prev, isLoading: true, error: null }));
    try {
      // Ask the server instead of reading the table. The invitation_codes read
      // policy only exposes rows addressed to the signed-in user, so a new user
      // (not signed in yet) could never read the code they were sent — this flow
      // failed 100% of the time after the RLS hardening. The RPC is the
      // supported verification path and returns only the fields this screen
      // needs, never the recipient's phone number.
      const cleanCode = invitationCode.trim().toUpperCase();
      let { data, error } = await supabase.rpc("verify_referral_code", {
        p_code: cleanCode,
      });
      if (error || !data || (Array.isArray(data) && data.length === 0)) {
        ({ data, error } = await supabase.rpc("verify_invitation_code", {
          p_code: cleanCode,
        }));
      }
      if (error) throw error;
      const invitation = (Array.isArray(data) ? data[0] : data) as
        | {
            id: string;
            code?: string;
            referral_code?: string;
            recipient_name: string | null;
            expires_at: string;
            is_valid: boolean;
          }
        | null
        | undefined;

      if (!invitation || !invitation.is_valid) {
        throw new Error("Invalid or expired invitation code");
      }

      setAuthState((prev) => ({ ...prev, isLoading: false, error: null }));
      return { success: true, invitationData: invitation };
    } catch (err) {
      const message = friendlyError(err);
      setAuthState((prev) => ({ ...prev, isLoading: false, error: message }));
      return { success: false, error: message };
    }
  };

  // Sign out
  const signOut = async () => {
    setAuthState((prev) => ({ ...prev, isLoading: true, error: null }));
    await signOutAndRedirect();
    setAuthState({
      user: null,
      session: null,
      isLoading: false,
      error: null,
    });
  };

  return {
    ...authState,
    user: authSession.session?.user ?? null,
    session: authSession.session,
    signInWithEmail,
    signUpWithEmail,
    signInWithGoogle,
    resendSignupEmail,
    sendEmailOTP,
    verifyEmailOTP,
    sendWhatsAppOTP,
    verifyWhatsAppOTP,
    sendRecoveryOTP,
    completePasswordRecovery,
    updatePassword,
    sendInvitationCode,
    verifyInvitationCode,
    signOut,
  };
};
