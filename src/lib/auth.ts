import { useRouter } from "expo-router";
import * as WebBrowser from "expo-web-browser";
import { useState } from "react";
import { Platform } from "react-native";
import { authCallbackUrl, parseAuthUrlParams } from "./auth-links";
import { consumeAuthCallbackUrl } from "./oauth-callback";
import { writeDiagnosticLog } from "./diagnostics";
import { friendlyError } from "./errors";
import { getActiveLanguage, translate } from "./i18n";
import { signOutAndRedirect } from "./sign-out";
import { isSupabaseConfigured, supabase } from "./supabase";
import { useAuthSession } from "./auth-session";
import { fetchWithTimeout } from "./fetch-with-timeout";
import { normalizeNepalMobile } from "./phone";
import { createReferralInvitationRpc } from "./rpc";
import { localDevelopmentOtp, whatsappCredentials, whatsappFunctionUrl } from "./whatsapp-auth-client";

// Types
export type AuthMethod = "email" | "google" | "whatsapp" | "phone";

export interface AuthState {
  user: any;
  session: any;
  isLoading: boolean;
  error: string | null;
}

class LocalizedAuthError extends Error {
  readonly translationKey: string;
  constructor(translationKey: string) {
    super(translate(translationKey, getActiveLanguage()));
    this.name = "LocalizedAuthError";
    this.translationKey = translationKey;
  }
}

const getNotConfiguredError = () =>
  translate("auth.error.notConfigured", getActiveLanguage());

const resolveAuthError = (err: unknown): string =>
  err instanceof LocalizedAuthError
    ? translate(err.translationKey, getActiveLanguage())
    : friendlyError(err);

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

  const clearError = () => {
    setAuthState((prev) => (prev.error ? { ...prev, error: null } : prev));
  };

  // Sign in with email/password
  const signInWithEmail = async (email: string, password: string) => {
    if (!isSupabaseConfigured) {
      const errorMessage = getNotConfiguredError();
      setAuthState((prev) => ({
        ...prev,
        isLoading: false,
        error: errorMessage,
      }));
      return { success: false, error: errorMessage };
    }
    const cleanEmail = email.trim().toLowerCase();
    setAuthState((prev) => ({ ...prev, isLoading: true, error: null }));
    try {
      const { data, error } = await supabase.auth.signInWithPassword({
        email: cleanEmail,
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
  ): Promise<{ success: boolean; error?: string }> => {
    if (!isSupabaseConfigured) {
      const errorMessage = getNotConfiguredError();
      setAuthState((prev) => ({
        ...prev,
        isLoading: false,
        error: errorMessage,
      }));
      return { success: false, error: errorMessage };
    }
    const cleanEmail = email.trim().toLowerCase();
    setAuthState((prev) => ({ ...prev, isLoading: true, error: null }));
    try {
      const { data, error } = await supabase.auth.signUp({
        email: cleanEmail,
        password,
        options: {
          // Send the user back into the app when they confirm the email link.
          emailRedirectTo: authCallbackUrl("signup"),
          data: {
            display_name: name?.trim() || cleanEmail.split("@")[0],
            created_at: new Date().toISOString(),
            invitation_code: invitationCode?.trim().toUpperCase() || undefined,
          },
        },
      });

      if (error) throw error;

      // When the user already exists and is confirmed, Supabase returns empty identities array
      if (data.user && Array.isArray(data.user.identities) && data.user.identities.length === 0) {
        throw new LocalizedAuthError("auth.error.emailAlreadyConfirmed");
      }

      // If Supabase returned a session right away (auto-confirmation enabled on server),
      // sign out so user cannot access the app without verifying the email OTP confirmation code.
      if (data.session) {
        await supabase.auth.signOut({ scope: "local" });
      }

      // Do not create active session yet: require entering and verifying OTP code first
      setAuthState({
        user: data.user,
        session: null,
        isLoading: false,
        error: null,
      });

      // Always redirect to OTP confirmation screen upon signing up
      router.replace({ pathname: "/auth/verify-email", params: { email: cleanEmail, sent: "1" } });
      return { success: true };
    } catch (err) {
      const message = resolveAuthError(err);
      setAuthState((prev) => ({
        ...prev,
        isLoading: false,
        error: message,
      }));
      return { success: false, error: message };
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
        error: getNotConfiguredError(),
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
      if (!data.url) throw new LocalizedAuthError("auth.error.googleNoAuthUrl");

      const result = await WebBrowser.openAuthSessionAsync(
        data.url,
        redirectTo,
      );

      if (result.type === "success" && result.url) {
        const parsed = parseAuthUrlParams(result.url);
        if (parsed.error || parsed.error_description) {
          if (parsed.error === "access_denied" || (!parsed.error_description && !parsed.error)) {
            throw new LocalizedAuthError("auth.error.googleCancelled");
          }
          throw new Error(parsed.error_description || parsed.error);
        }

        // The callback screen is the single owner of the PKCE exchange (and
        // of token/session callbacks). Never exchange the code here: a
        // parallel deep link can open the same callback, and exchanging the
        // same code twice fails with "flow state not found".
        setAuthState((prev) => ({ ...prev, isLoading: false }));
        const params = consumeAuthCallbackUrl(result.url) ?? parsed;
        router.replace({ pathname: "/auth/callback", params } as any);
        return;
      }

      // On Android the auth tab resolves `dismiss` (or `cancel`) when Google
      // hands the redirect back to the app itself, so the code arrives through
      // a deep link instead of the tab result. The root DeepLinkHandler in
      // _layout.tsx owns deep-link routing (its listener is registered for the
      // whole app lifetime, so no event can arrive before a listener exists).
      // Just terminate the loading state here.
      setAuthState((prev) => ({ ...prev, isLoading: false }));
    } catch (err) {
      const fallback = translate("auth.error.googleFailed", getActiveLanguage());
      setAuthState((prev) => ({
        ...prev,
        isLoading: false,
        error: err instanceof LocalizedAuthError ? resolveAuthError(err) : friendlyError(err) || fallback,
      }));
    }
  };

  // Resend the signup confirmation code the user received by email.
  const resendSignupEmail = async (email: string) => {
    if (!isSupabaseConfigured) {
      setAuthState((prev) => ({
        ...prev,
        isLoading: false,
        error: getNotConfiguredError(),
      }));
      return false;
    }
    const cleanEmail = email.trim().toLowerCase();
    setAuthState((prev) => ({ ...prev, isLoading: true, error: null }));
    try {
      const { error } = await supabase.auth.resend({
        type: "signup",
        email: cleanEmail,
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
        error: getNotConfiguredError(),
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
  const verifyEmailOTP = async (
    email: string,
    otp: string,
  ): Promise<{ success: boolean; error?: string }> => {
    if (!isSupabaseConfigured) {
      const errorMessage = getNotConfiguredError();
      setAuthState((prev) => ({
        ...prev,
        isLoading: false,
        error: errorMessage,
      }));
      return { success: false, error: errorMessage };
    }
    const cleanEmail = email.trim().toLowerCase();
    const cleanOtp = otp.trim();
    setAuthState((prev) => ({ ...prev, isLoading: true, error: null }));
    try {
      let { data, error } = await supabase.auth.verifyOtp({
        email: cleanEmail,
        token: cleanOtp,
        type: "signup",
      });

      if (error) {
        // Fallback to type 'email' in case the Supabase instance configured OTP as 'email'
        const retry = await supabase.auth.verifyOtp({
          email: cleanEmail,
          token: cleanOtp,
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

      return { success: true };
    } catch (err) {
      const message = friendlyError(err);
      setAuthState((prev) => ({
        ...prev,
        isLoading: false,
        error: message,
      }));
      return { success: false, error: message };
    }
  };

  // Send WhatsApp OTP (via Edge Function)
  const sendWhatsAppOTP = async (
    phoneNumber: string,
  ): Promise<{ ok: boolean; devOtp?: string; error?: string }> => {
    if (!isSupabaseConfigured) {
      const errorMessage = getNotConfiguredError();
      setAuthState((prev) => ({
        ...prev,
        isLoading: false,
        error: errorMessage,
      }));
      return { ok: false, error: errorMessage };
    }
    setAuthState((prev) => ({ ...prev, isLoading: true, error: null }));
    try {
      const phone = normalizeNepalMobile(phoneNumber);
      if (!phone) throw new LocalizedAuthError("auth.error.validNepalMobileShort");
      const response = await fetchWithTimeout(
        whatsappFunctionUrl('send-whatsapp-otp'),
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            apikey: process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY!,
            Authorization: `Bearer ${process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY}`,
          },
          body: JSON.stringify({ phone }),
        },
        30_000,
      );

      const result = await response.json();

      if (!response.ok) {
        const message =
          typeof result?.error === "string"
            ? friendlyError(result.error)
            : translate("auth.error.whatsappSendFailed", getActiveLanguage());
        setAuthState((prev) => ({ ...prev, isLoading: false, error: message }));
        return { ok: false, error: message };
      }

      setAuthState((prev) => ({ ...prev, isLoading: false, error: null }));
      if (result?.sent !== true) throw new LocalizedAuthError("auth.error.whatsappDeliveryUnconfirmed");
      return { ok: true, devOtp: localDevelopmentOtp(result) };
    } catch (err) {
      const message = resolveAuthError(err);
      setAuthState((prev) => ({ ...prev, isLoading: false, error: message }));
      return { ok: false, error: message };
    }
  };

  // Verify WhatsApp OTP, then sign in with the credentials the edge function
  // provisioned for this phone number.
  const verifyWhatsAppOTP = async (
    phoneNumber: string,
    otp: string,
  ): Promise<{ success: boolean; error?: string }> => {
    if (!isSupabaseConfigured) {
      const errorMessage = getNotConfiguredError();
      setAuthState((prev) => ({
        ...prev,
        isLoading: false,
        error: errorMessage,
      }));
      return { success: false, error: errorMessage };
    }
    setAuthState((prev) => ({ ...prev, isLoading: true, error: null }));
    try {
      if (authSession.session) throw new LocalizedAuthError("auth.error.signOutBeforeWhatsapp");
      const phone = normalizeNepalMobile(phoneNumber);
      if (!phone || !/^\d{6}$/.test(otp)) throw new LocalizedAuthError("auth.error.validPhoneAndCode");
      const response = await fetchWithTimeout(
        whatsappFunctionUrl('verify-whatsapp-otp'),
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            apikey: process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY!,
            Authorization: `Bearer ${process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY}`,
          },
          body: JSON.stringify({ phone, otp }),
        },
        30_000,
      );

      const result = await response.json();

      if (!response.ok) {
        if (typeof result?.error === "string") {
          throw new Error(result.error);
        }
        throw new LocalizedAuthError("auth.error.invalidOtp");
      }
      const credentials = whatsappCredentials(result, phone);
      const { data, error } = await supabase.auth.signInWithPassword({
        email: credentials.email,
        password: credentials.password,
      });
      if (error) throw error;
      if (!data.session || data.user?.id !== credentials.userId || data.session.user.id !== credentials.userId) {
        await supabase.auth.signOut({ scope: 'local' });
        throw new LocalizedAuthError("auth.error.sessionUnconfirmed");
      }

      setAuthState({
        user: data.user,
        session: data.session,
        isLoading: false,
        error: null,
      });
      return { success: true };
    } catch (err) {
      const message = resolveAuthError(err);
      setAuthState((prev) => ({
        ...prev,
        isLoading: false,
        error: message,
      }));
      return { success: false, error: message };
    }
  };

  const sendRecoveryOTP = async (email: string) => {
    if (!isSupabaseConfigured) {
      setAuthState((prev) => ({ ...prev, isLoading: false, error: getNotConfiguredError() }));
      return false;
    }
    const cleanEmail = email.trim().toLowerCase();
    setAuthState((prev) => ({ ...prev, isLoading: true, error: null }));
    try {
      let redirectTo: string | undefined;
      try {
        redirectTo = authCallbackUrl('recovery');
      } catch {
        redirectTo = undefined;
      }
      const { error } = await supabase.auth.resetPasswordForEmail(
        cleanEmail,
        redirectTo ? { redirectTo } : undefined,
      );
      if (error) throw error;
      setAuthState((prev) => ({ ...prev, isLoading: false, error: null }));
      return true;
    } catch (err) {
      setAuthState((prev) => ({ ...prev, isLoading: false, error: resolveAuthError(err) }));
      return false;
    }
  };

  const completePasswordRecovery = async (email: string, otp: string, newPassword: string) => {
    if (!isSupabaseConfigured) {
      setAuthState((prev) => ({ ...prev, isLoading: false, error: getNotConfiguredError() }));
      return false;
    }
    const cleanEmail = email.trim().toLowerCase();
    setAuthState((prev) => ({ ...prev, isLoading: true, error: null }));
    try {
      const { data, error } = await supabase.auth.verifyOtp({ email: cleanEmail, token: otp.trim(), type: 'recovery' });
      if (error) throw error;
      if (!data.session) throw new LocalizedAuthError("auth.error.recoveryNoSession");
      const { error: updateError } = await supabase.auth.updateUser({ password: newPassword });
      if (updateError) throw updateError;
      const { error: signOutError } = await supabase.auth.signOut({ scope: 'local' });
      if (signOutError) throw signOutError;
      setAuthState({ user: null, session: null, isLoading: false, error: null });
      return true;
    } catch (err) {
      setAuthState((prev) => ({ ...prev, isLoading: false, error: resolveAuthError(err) }));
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
      const errorMessage = getNotConfiguredError();
      setAuthState((prev) => ({
        ...prev,
        isLoading: false,
        error: errorMessage,
      }));
      return { success: false, error: errorMessage };
    }
    setAuthState((prev) => ({ ...prev, isLoading: true, error: null }));
    try {
      // Get current user's session
      const {
        data: { session },
      } = await supabase.auth.getSession();
      if (!session?.user)
        throw new LocalizedAuthError("auth.error.signInBeforeInvite");

      const senderIdentifier =
        session.user.phone ||
        session.user.email?.slice(0, 20) ||
        session.user.id.slice(0, 20);

      // Create the invitation through the SECURITY DEFINER RPC; direct table
      // inserts are intentionally revoked for authenticated clients.
      const { data: invitation, error: invitationError } =
        await createReferralInvitationRpc({
          p_recipient_phone: recipientTarget,
          p_recipient_name: recipientName,
        });
      if (invitationError) throw invitationError;
      if (!invitation?.code || !invitation.referral_code) {
        throw new LocalizedAuthError("auth.error.inviteGenerateFailed");
      }
      const invitationCode = invitation.code;
      const referralCode = invitation.referral_code;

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
            invitationCode: referralCode,
            senderName: session.user.user_metadata?.display_name || "A friend",
          }),
        },
      );

      const body = (await response.json().catch(() => null)) as {
        error?: unknown;
        sent?: unknown;
      } | null;
      if (!response.ok || body?.sent !== true) {
        const rawMessage =
          typeof body?.error === "string"
            ? body.error
            : "WhatsApp invitation delivery failed. Please try again.";
        void writeDiagnosticLog("invite.whatsapp", new Error(rawMessage), {
          status: response.status,
        });
        if (typeof body?.error === "string") {
          throw new Error(body.error);
        }
        throw new LocalizedAuthError("auth.error.whatsappInviteFailed");
      }

      setAuthState((prev) => ({ ...prev, isLoading: false, error: null }));
      return { success: true, invitationCode };
    } catch (err) {
      const message = resolveAuthError(err);
      setAuthState((prev) => ({ ...prev, isLoading: false, error: message }));
      return { success: false, error: message };
    }
  };

  // Verify invitation code
  const verifyInvitationCode = async (invitationCode: string) => {
    if (!isSupabaseConfigured) {
      const errorMessage = getNotConfiguredError();
      setAuthState((prev) => ({
        ...prev,
        isLoading: false,
        error: errorMessage,
      }));
      return { success: false, error: errorMessage };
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
        throw new LocalizedAuthError("auth.validation.invitationInvalid");
      }

      setAuthState((prev) => ({ ...prev, isLoading: false, error: null }));
      return { success: true, invitationData: invitation };
    } catch (err) {
      const message = resolveAuthError(err);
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
    clearError,
    signOut,
  };
};
