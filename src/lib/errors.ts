import { writeDiagnosticLog } from './diagnostics';
import { getActiveLanguage } from './i18n';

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
  time_conflict: { en: 'That time conflicts with another match.', ne: 'त्यो समय अर्को खेलसँग जुध्छ।' },
  invalid_state: { en: 'This action is no longer available. Refresh and try again.', ne: 'यो कार्य अब उपलब्ध छैन। ताजा गरेर फेरि प्रयास गर्नुहोस्।' },
  has_active_matches: { en: 'Finish or cancel active matches first.', ne: 'पहिले चलिरहेका खेल पूरा वा रद्द गर्नुहोस्।' },
  transfer_captain_first: { en: 'Transfer team captaincy before leaving.', ne: 'टोली छोड्नुअघि कप्तानको जिम्मेवारी हस्तान्तरण गर्नुहोस्।' },
  rating_closed: { en: 'The rating period for this match has ended.', ne: 'यो खेलको मूल्याङ्कन अवधि सकिएको छ।' },
  already_rated: { en: 'You have already rated this player.', ne: 'तपाईंले यो खेलाडीलाई पहिले नै मूल्याङ्कन गर्नुभएको छ।' },
  limit_reached: { en: 'You have reached the limit. Try again later.', ne: 'सीमा पुग्नुभयो। पछि फेरि प्रयास गर्नुहोस्।' },
};

const messageOf = (error: unknown) => {
  if (typeof error === 'string') return error;
  if (error && typeof error === 'object' && 'message' in error) return String(error.message ?? '');
  return '';
};

export function friendlyError(error: unknown, lang?: Lang): string {
  const currentLang = lang ?? getActiveLanguage();
  if (error && typeof error === 'object' && !loggedErrors.has(error)) {
    loggedErrors.add(error);
    void writeDiagnosticLog('handled_error', error);
  }
  const raw = messageOf(error).trim();
  const code = raw.split(/[\s:]/, 1)[0].toLowerCase();
  if (SERVER_MESSAGES[code]) return SERVER_MESSAGES[code][currentLang];

  const normalized = raw.toLowerCase();
  let en: string | undefined;
  let ne: string | undefined;
  if (/invalid login credentials|invalid_credentials/.test(normalized)) {
    en = 'Email or password is incorrect. Check your details and try again.';
    ne = 'इमेल वा पासवर्ड मिलेन। विवरण जाँचेर फेरि प्रयास गर्नुहोस्।';
  } else if (/user already registered|already been registered|email_exists|duplicate key.*email/.test(normalized)) {
    en = 'An account already uses this email. Sign in or reset your password.';
    ne = 'यो इमेलमा खाता छ। साइन इन गर्नुहोस् वा पासवर्ड रिसेट गर्नुहोस्।';
  } else if (/phone_exists|user_verified_phones|phone.*already.*(use|register|account)|duplicate.*phone/.test(normalized)) {
    en = 'This phone number is already linked to another account.';
    ne = 'यो फोन नम्बर अर्को खातामा पहिले नै जोडिएको छ।';
  } else if (/email not confirmed|email_not_confirmed/.test(normalized)) {
    en = 'Please verify your email, then sign in again.';
    ne = 'इमेल प्रमाणित गरेर फेरि साइन इन गर्नुहोस्।';
  } else if (/otp.*(expired|invalid)|token.*(expired|invalid)|invalid.*otp/.test(normalized)) {
    en = 'That verification code is invalid or expired. Request a new one.';
    ne = 'प्रमाणीकरण कोड गलत वा म्याद सकिएको छ। नयाँ कोड माग्नुहोस्।';
  } else if (/link is (incomplete|invalid)|link.*expired|expired.*link|flow state|code verifier|pkce/.test(normalized)) {
    en = 'This sign-in link is incomplete or has expired. Request a new link and try again.';
    ne = 'यो साइन-इन लिङ्क अपूर्ण वा म्याद सकिएको छ। नयाँ लिङ्क मागेर फेरि प्रयास गर्नुहोस्।';
  } else if (/password.*(weak|short)|weak_password/.test(normalized)) {
    en = 'Choose a stronger password and try again.';
    ne = 'अझ बलियो पासवर्ड राखेर फेरि प्रयास गर्नुहोस्।';
  } else if (/rate.?limit|too many requests|over_email_send_rate_limit/.test(normalized)) {
    en = 'Too many attempts. Please wait a moment and try again.';
    ne = 'धेरै प्रयास भयो। केही समयपछि फेरि प्रयास गर्नुहोस्।';
  } else if (/pgrst202|could not find the function|schema cache/.test(normalized)) {
    en = 'This action is not available on the server yet — a database update needs to be applied.';
    ne = 'यो कार्य अहिले सर्भरमा उपलब्ध छैन — डाटाबेस अद्यावधिक लागु गर्न पर्छ।';
  } else if (/row-level security/.test(normalized)) {
    en = 'Your account is not allowed to save that yet. Verify your account and try again.';
    ne = 'तपाईंको खाताले अहिले त्यो सुरक्षित गर्न मिल्दैन। खाता प्रमाणित गरेर फेरि प्रयास गर्नुहोस्।';
  } else if (/network|fetch failed|failed to fetch|connection|timeout|aborterror/.test(normalized)) {
    en = 'We could not reach the server. Check your internet connection and try again.';
    ne = 'सर्भरमा जडान हुन सकेन। इन्टरनेट जाँचेर फेरि प्रयास गर्नुहोस्।';
  } else if (/invalid email|email.*invalid/.test(normalized)) {
    en = 'Enter a valid email address and try again.';
    ne = 'मान्य इमेल ठेगाना राखेर फेरि प्रयास गर्नुहोस्।';
  }
  if (en) return currentLang === 'ne' ? ne! : en;
  return currentLang === 'ne' ? 'केही समस्या भयो। कृपया फेरि प्रयास गर्नुहोस्।' : 'Something went wrong. Please try again.';
}
