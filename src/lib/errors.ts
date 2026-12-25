import { writeDiagnosticLog } from './diagnostics';
import { getActiveLanguage } from './i18n';
import { reportError } from './reporting';

export type Lang = 'en' | 'ne';
const loggedErrors = new WeakSet<object>();

const SERVER_MESSAGES: Record<string, { en: string; ne: string }> = {
  verify_account: { en: 'Please verify your account before continuing.', ne: 'अगाडि बढ्नुअघि आफ्नो खाता प्रमाणित गर्नुहोस्।' },
  verify_phone: { en: 'Verify your phone number before inviting friends.', ne: 'साथीलाई निमन्त्रणा गर्नुअघि फोन नम्बर प्रमाणित गर्नुहोस्।' },
  unauthenticated: { en: 'Your session has expired. Please sign in again.', ne: 'तपाईंको सत्र सकिएको छ। फेरि साइन इन गर्नुहोस्।' },
  forbidden: { en: 'You do not have permission to do that.', ne: 'तपाईंलाई यो गर्न अनुमति छैन।' },
  not_found: { en: 'We could not find that. It may have changed or been removed.', ne: 'त्यो भेटिएन। यो परिवर्तन वा हटाइएको हुन सक्छ।' },
  validation: { en: 'Please check the information and try again.', ne: 'कृपया जानकारी जाँचेर फेरि प्रयास गर्नुहोस्।' },
  rate_limited: { en: 'Too many attempts. Please wait a moment and try again.', ne: 'धेरै प्रयास भयो। केही समयपछि फेरि प्रयास गर्नुहोस्।' },
  name_taken: { en: 'That team name is already in use.', ne: 'यो टोलीको नाम पहिले नै प्रयोगमा छ।' },
  team_full: { en: 'This team is full.', ne: 'यो टोली भरिएको छ।' },
  already_member: { en: 'You are already a member.', ne: 'तपाईं पहिले नै सदस्य हुनुहुन्छ।' },
  already_requested: { en: 'You have already sent this request.', ne: 'तपाईंले यो अनुरोध पहिले नै पठाउनुभएको छ।' },
  already_booked: { en: 'This time slot was just booked by another player. Please select another slot.', ne: 'यो समय स्लट अर्को खेलाडीले भर्खरै बुक गरिसकेको छ। कृपया अर्को स्लट छान्नुहोस्।' },
  time_conflict: { en: 'That time conflicts with another match.', ne: 'त्यो समय अर्को खेलसँग जुध्छ।' },
  invalid_state: { en: 'This action is no longer available. Refresh and try again.', ne: 'यो कार्य अब उपलब्ध छैन। ताजा गरेर फेरि प्रयास गर्नुहोस्।' },
  has_active_matches: { en: 'Finish or cancel active matches first.', ne: 'पहिले चलिरहेका खेल पूरा वा रद्द गर्नुहोस्।' },
  transfer_captain_first: { en: 'Transfer team captaincy before leaving.', ne: 'टोली छोड्नुअघि कप्तानको जिम्मेवारी हस्तान्तरण गर्नुहोस्।' },
  rating_closed: { en: 'The rating period for this match has ended.', ne: 'यो खेलको मूल्याङ्कन अवधि सकिएको छ।' },
  already_rated: { en: 'You have already rated this player.', ne: 'तपाईंले यो खेलाडीलाई पहिले नै मूल्याङ्कन गर्नुभएको छ।' },
  limit_reached: { en: 'You have reached the limit. Try again later.', ne: 'सीमा पुग्नुभयो। पछि फेरि प्रयास गर्नुहोस्।' },
  picture_locked: { en: 'You can change this picture again 90 days after the last change.', ne: 'पछिल्लो परिवर्तनको ९० दिनपछि मात्र फोटो फेर्न सकिन्छ।' },
  paid_booking_disabled: { en: 'Paid ground bookings are not enabled yet. Free/public ground bookings remain available.', ne: 'सशुल्क मैदान बुकिङ अहिले उपलब्ध छैन। निःशुल्क/सार्वजनिक मैदान बुकिङ उपलब्ध छ।' },
};

const messageOf = (error: unknown): string => {
  if (!error) return '';
  if (typeof error === 'string') return error;
  if (typeof error === 'object') {
    const err = error as Record<string, unknown>;
    if (typeof err.message === 'string' && err.message) return err.message;
    if (typeof err.error_description === 'string' && err.error_description) return err.error_description;
    if (typeof err.details === 'string' && err.details) return err.details;
    if (typeof err.hint === 'string' && err.hint) return err.hint;
    if (typeof err.error === 'string' && err.error) return err.error;
    if (typeof err.statusText === 'string' && err.statusText) return err.statusText;
  }
  return String(error);
};

const isAbortError = (error: unknown): boolean => {
  if (!error || typeof error !== 'object') return false;
  const err = error as { name?: unknown; message?: unknown };
  if (err.name === 'AbortError') return true;
  return typeof err.message === 'string' && /aborterror|signal is aborted/i.test(err.message);
};

export function friendlyError(error: unknown, lang?: Lang): string {
  const currentLang = lang ?? getActiveLanguage();
  if (error && typeof error === 'object' && !loggedErrors.has(error) && !isAbortError(error)) {
    loggedErrors.add(error);
    void writeDiagnosticLog('handled_error', error);
    reportError(error, { level: 'warning', tags: { context: 'friendlyError' } });
  }
  const raw = messageOf(error).trim();
  const code = raw.split(/[\s:]/, 1)[0].toLowerCase();
  if (SERVER_MESSAGES[code]) return SERVER_MESSAGES[code][currentLang];

  const normalized = raw.toLowerCase();
  let en: string | undefined;
  let ne: string | undefined;

  // Internal CLI / Metro dev errors should be suppressed from user view
  if (/cannot connect to expo cli|expo cli|hot reload/.test(normalized)) {
    return currentLang === 'ne'
      ? 'सर्भरमा जडान हुन सकेन। कृपया फेरि प्रयास गर्नुहोस्।'
      : 'Could not connect to the server. Please check your connection and try again.';
  }

  // Network & Connection Exceptions
  if (
    isAbortError(error) ||
    /connectexception|failed to connect|econnrefused|etimedout|enotfound|network request failed|fetch failed|failed to fetch|connection|timeout|aborterror|sockettimeout/.test(
      normalized
    )
  ) {
    en = 'We could not reach the server. Check your internet connection and try again.';
    ne = 'सर्भरमा जडान हुन सकेन। इन्टरनेट जाँचेर फेरि प्रयास गर्नुहोस्।';
  }
  // Authentication Errors
  else if (/invalid login credentials|invalid_credentials/.test(normalized)) {
    en = 'Email or password is incorrect. Check your details and try again.';
    ne = 'इमेल वा पासवर्ड मिलेन। विवरण जाँचेर फेरि प्रयास गर्नुहोस्।';
  } else if (/user already registered|already been registered|already exists and is confirmed|email_exists|duplicate key.*email/.test(normalized)) {
    en = 'An account already uses this email. Sign in or reset your password.';
    ne = 'यो इमेलमा खाता छ। साइन इन गर्नुहोस् वा पासवर्ड रिसेट गर्नुहोस्।';
  } else if (/user not found|no user found|invalid user/.test(normalized)) {
    en = 'Account not found. Please check your details or sign up.';
    ne = 'खाता भेटिएन। विवरण जाँच्नुहोस् वा नयाँ खाता बनाउनुहोस्।';
  } else if (/phone_exists|user_verified_phones|phone.*already.*(use|register|account)|duplicate.*phone/.test(normalized)) {
    en = 'This phone number is already linked to another account.';
    ne = 'यो फोन नम्बर अर्को खातामा पहिले नै जोडिएको छ।';
  } else if (/email not confirmed|email_not_confirmed/.test(normalized)) {
    en = 'Please verify your email, then sign in again.';
    ne = 'इमेल प्रमाणित गरेर फेरि साइन इन गर्नुहोस्।';
  } else if (/otp.*(expired|invalid)|token.*(expired|invalid)|invalid.*otp/.test(normalized)) {
    en = 'That verification code is invalid or expired. Request a new one.';
    ne = 'प्रमाणीकरण कोड गलत वा म्याद सकिएको छ। नयाँ कोड माग्नुहोस्।';
  } else if (/jwt expired|invalid jwt|session_expired|token is expired/.test(normalized)) {
    en = 'Your session has expired. Please sign in again.';
    ne = 'तपाईंको सत्र सकिएको छ। फेरि साइन इन गर्नुहोस्।';
  } else if (/link is (incomplete|invalid)|link.*expired|expired.*link|flow state|code verifier|pkce/.test(normalized)) {
    en = 'This sign-in link is incomplete or has expired. Request a new link and try again.';
    ne = 'यो साइन-इन लिङ्क अपूर्ण वा म्याद सकिएको छ। नयाँ लिङ्क मागेर फेरि प्रयास गर्नुहोस्।';
  } else if (/password.*(weak|short)|weak_password/.test(normalized)) {
    en = 'Choose a stronger password and try again.';
    ne = 'अझ बलियो पासवर्ड राखेर फेरि प्रयास गर्नुहोस्।';
  } else if (/invalid,?\s*(or\s+)?expired(,\s*or\s*already\s*used)?\s*invitation\s*code/.test(normalized)) {
    en = 'That invitation code is invalid, expired, or has already been used.';
    ne = 'यो निमन्त्रणा कोड अमान्य, म्याद सकिएको वा प्रयोग भइसकेको छ।';
  } else if (/whatsapp invitation delivery failed|whatsapp delivery failed|whatsapp delivery is not configured|enter valid phone numbers/.test(normalized)) {
    en = raw;
    ne = 'WhatsApp निमन्त्रणा पठाउन सकिएन। नम्बर जाँचेर फेरि प्रयास गर्नुहोस्।';
  } else if (/rate.?limit|too many requests|over_email_send_rate_limit/.test(normalized)) {
    en = 'Too many attempts. Please wait a moment and try again.';
    ne = 'धेरै प्रयास भयो। केही समयपछि फेरि प्रयास गर्नुहोस्।';
  }
  // Database / Postgres / PostgREST developer errors
  else if (/pgrst116|contains 0 rows|not found/.test(normalized)) {
    en = 'The requested item was not found.';
    ne = 'अनुरोध गरिएको वस्तु भेटिएन।';
  } else if (/pgrst202|could not find the function|schema cache|function.*does not exist/.test(normalized)) {
    en = 'This feature is being updated on the server. Please try again soon.';
    ne = 'यो कार्य अहिले सर्भरमा उपलब्ध छैन — कृपया केही समयपछि प्रयास गर्नुहोस्।';
  } else if (/pgrst203|could not choose the best candidate function|ambiguous/.test(normalized)) {
    en = 'This feature is being updated on the server. Please try again soon.';
    ne = 'यो कार्य अहिले सर्भरमा उपलब्ध छैन — कृपया केही समयपछि प्रयास गर्नुहोस्।';
  } else if (/pgrst205|could not find the table|relation.*does not exist/.test(normalized)) {
    en = 'This feature is not available yet. Please check back soon.';
    ne = 'यो सुविधा अहिले उपलब्ध छैन। कृपया पछि फेरि प्रयास गर्नुहोस्।';
  } else if (/row-level security|permission denied|42501|rls policy/.test(normalized)) {
    en = 'You do not have permission to perform this action.';
    ne = 'तपाईंलाई यो कार्य गर्न अनुमति छैन।';
  } else if (/23505|unique constraint|duplicate key/.test(normalized)) {
    en = 'An item with these details already exists.';
    ne = 'यो विवरण भएको प्रविष्टि पहिले नै अवस्थित छ।';
  } else if (/23503|foreign key constraint|violates foreign key/.test(normalized)) {
    en = 'The referenced item does not exist or has been removed.';
    ne = 'सन्दर्भ गरिएको वस्तु उपलब्ध छैन वा हटाइएको छ।';
  } else if (/23502|not-null constraint/.test(normalized)) {
    en = 'Please fill in all required fields.';
    ne = 'कृपया सबै आवश्यक विवरण भर्नुहोस्।';
  }
  // File Upload & Media
  else if (/payload too large|file too large|exceeded maximum size|413/.test(normalized)) {
    en = 'The selected file is too large. Please choose a smaller one.';
    ne = 'फाइल धेरै ठूलो भयो। सानो फाइल छान्नुहोस्।';
  } else if (/invalid email|email.*invalid/.test(normalized)) {
    en = 'Enter a valid email address and try again.';
    ne = 'मान्य इमेल ठेगाना राखेर फेरि प्रयास गर्नुहोस्।';
  }
  // Developer stack traces / uncaught raw exceptions
  else if (/typeerror|referenceerror|syntaxerror|uncaught|evaluating|at\s+\w+/.test(normalized)) {
    en = 'An unexpected error occurred. Please try again.';
    ne = 'अप्रत्याशित समस्या भयो। कृपया फेरि प्रयास गर्नुहोस्।';
  }

  if (en) return currentLang === 'ne' ? ne! : en;
  return currentLang === 'ne' ? 'केही समस्या भयो। कृपया फेरि प्रयास गर्नुहोस्।' : 'Something went wrong. Please try again.';
}
