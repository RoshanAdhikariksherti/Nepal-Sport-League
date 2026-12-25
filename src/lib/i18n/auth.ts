import type { StringDict } from './strings';

export const authStrings: StringDict = {
  // Shared auth UI & language switcher
  'auth.lang.switchToNe': { en: 'नेपाली', ne: 'नेपाली' },
  'auth.lang.switchToEn': { en: 'English', ne: 'English' },
  'auth.lang.toggleA11y': {
    en: 'Switch app language between English and Nepali',
    ne: 'एपको भाषा अङ्ग्रेजी र नेपाली बीच बदल्नुहोस्',
  },
  'auth.config.defaultFeature': { en: 'Authentication', ne: 'प्रमाणीकरण' },
  'auth.config.notice': {
    en: '{feature} requires backend environment variables (EXPO_PUBLIC_SUPABASE_URL and EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY).',
    ne: '{feature} को लागि ब्याकएन्ड वातावरण भेरिएबलहरू (EXPO_PUBLIC_SUPABASE_URL र EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY) आवश्यक पर्छ।',
  },
  'auth.rateLimit.title': { en: 'Action Temporarily Limited', ne: 'कार्य अस्थायी रूपमा सीमित छ' },
  'auth.rateLimit.body': {
    en: 'Too many attempts. You can try again in ',
    ne: 'धेरै प्रयास भयो। तपाईं फेरि प्रयास गर्न सक्नुहुन्छ ',
  },
  'auth.rateLimit.bodyAfter': {
    en: '.',
    ne: ' पछि।',
  },
  'auth.rateLimit.minutesSeconds': { en: '{mins}m {secs}s', ne: '{mins} मि {secs} से' },
  'auth.rateLimit.seconds': { en: '{secs}s', ne: '{secs} से' },

  // Shared password requirements & visibility
  'auth.password.ruleLength': { en: 'At least 10 characters', ne: 'कम्तीमा १० अक्षर' },
  'auth.password.ruleUpper': { en: 'Uppercase letter (A-Z)', ne: 'ठूलो अक्षर (A-Z)' },
  'auth.password.ruleLower': { en: 'Lowercase letter (a-z)', ne: 'सानो अक्षर (a-z)' },
  'auth.password.ruleNumber': { en: 'Number (0-9)', ne: 'अङ्क (0-9)' },
  'auth.password.ruleMatch': { en: 'Passwords match', ne: 'पासवर्डहरू मिलेका छन्' },
  'auth.password.show': { en: 'Show password', ne: 'पासवर्ड देखाउनुहोस्' },
  'auth.password.hide': { en: 'Hide password', ne: 'पासवर्ड लुकाउनुहोस्' },
  'auth.password.showConfirm': {
    en: 'Show confirmation password',
    ne: 'पुष्टि पासवर्ड देखाउनुहोस्',
  },
  'auth.password.hideConfirm': {
    en: 'Hide confirmation password',
    ne: 'पुष्टि पासवर्ड लुकाउनुहोस्',
  },

  // Shared auth validation & errors
  'auth.validation.emailPasswordRequired': {
    en: 'Enter your email and password to sign in.',
    ne: 'साइन इन गर्न आफ्नो इमेल र पासवर्ड लेख्नुहोस्।',
  },
  'auth.validation.validEmail': {
    en: 'Enter a valid email address.',
    ne: 'मान्य इमेल ठेगाना लेख्नुहोस्।',
  },
  'auth.validation.fullNameMin': {
    en: 'Enter your full name (at least 2 characters).',
    ne: 'आफ्नो पूरा नाम लेख्नुहोस् (कम्तीमा २ अक्षर)।',
  },
  'auth.validation.passwordStrong': {
    en: 'Choose a password with at least 10 characters, upper/lower case letters, and a number.',
    ne: 'कम्तीमा १० अक्षर, ठूलो/सानो अक्षर र एउटा अङ्क भएको पासवर्ड छान्नुहोस्।',
  },
  'auth.validation.passwordUseStronger': {
    en: 'Use a stronger password.',
    ne: 'अझ बलियो पासवर्ड प्रयोग गर्नुहोस्।',
  },
  'auth.validation.passwordChooseValid': {
    en: 'Choose a valid password.',
    ne: 'मान्य पासवर्ड छान्नुहोस्।',
  },
  'auth.validation.passwordsMismatch': {
    en: 'Passwords do not match.',
    ne: 'पासवर्डहरू मिलेनन्।',
  },
  'auth.validation.referralFormat': {
    en: 'Referral codes use format NSL-XXXX-XXXX or 6 alphanumeric characters.',
    ne: 'रेफरल कोड NSL-XXXX-XXXX वा ६ अक्षर/अङ्कको ढाँचामा हुनुपर्छ।',
  },
  'auth.validation.referralRequired': {
    en: 'Enter a referral or invitation code to check.',
    ne: 'जाँच गर्न रेफरल वा निमन्त्रणा कोड लेख्नुहोस्।',
  },
  'auth.validation.invitationRequired': {
    en: 'Please enter your invitation code.',
    ne: 'कृपया आफ्नो निमन्त्रणा कोड लेख्नुहोस्।',
  },
  'auth.validation.invitationInvalid': {
    en: 'Invalid or expired invitation code.',
    ne: 'अमान्य वा म्याद सकिएको निमन्त्रणा कोड।',
  },
  'auth.validation.signupEmailRequired': {
    en: 'Enter the email address you signed up with.',
    ne: 'तपाईंले खाता खोल्दा प्रयोग गरेको इमेल ठेगाना लेख्नुहोस्।',
  },
  'auth.validation.emailOtp6Digits': {
    en: 'Enter the 6-digit code from the email.',
    ne: 'इमेलमा आएको ६ अङ्कको कोड लेख्नुहोस्।',
  },
  'auth.validation.emailOtpSent6Digits': {
    en: 'Enter the 6-digit code sent to your email.',
    ne: 'तपाईंको इमेलमा पठाइएको ६ अङ्कको कोड लेख्नुहोस्।',
  },
  'auth.validation.enterEmailThenResend': {
    en: 'Enter your email address first, then resend.',
    ne: 'पहिले आफ्नो इमेल ठेगाना लेख्नुहोस्, अनि पुनः पठाउनुहोस्।',
  },
  'auth.validation.enterEmailThenCode': {
    en: 'Enter your email first, then enter your 6-digit code.',
    ne: 'पहिले आफ्नो इमेल लेख्नुहोस्, त्यसपछि ६ अङ्कको कोड लेख्नुहोस्।',
  },
  'auth.validation.validNepalPhone': {
    en: 'Enter a valid Nepali mobile number (for example 98XXXXXXXX).',
    ne: 'मान्य नेपाली मोबाइल नम्बर लेख्नुहोस् (उदाहरण: 98XXXXXXXX)।',
  },
  'auth.validation.validNepalWhatsapp': {
    en: 'Please enter a valid Nepali WhatsApp number (e.g. 98XXXXXXXX).',
    ne: 'कृपया मान्य नेपाली WhatsApp नम्बर लेख्नुहोस् (जस्तै: 98XXXXXXXX)।',
  },
  'auth.validation.phoneChangedAfterSend': {
    en: 'The phone number changed. Request a new code for this number.',
    ne: 'फोन नम्बर परिवर्तन भयो। यो नम्बरको लागि नयाँ कोड माग्नुहोस्।',
  },
  'auth.validation.whatsappOtp6Digits': {
    en: 'Enter the 6-digit verification code sent to your WhatsApp.',
    ne: 'तपाईंको WhatsApp मा पठाइएको ६ अङ्कको प्रमाणीकरण कोड लेख्नुहोस्।',
  },

  // Shared auth service errors
  'auth.error.notConfigured': {
    en: 'The backend is not configured yet. Add your Supabase publishable key to .env and restart the server.',
    ne: 'ब्याकएन्ड अझै कन्फिगर गरिएको छैन। .env मा Supabase publishable key थपेर सर्भर पुनः सुरु गर्नुहोस्।',
  },
  'auth.error.emailAlreadyConfirmed': {
    en: 'An account with this email already exists and is confirmed. Please sign in instead.',
    ne: 'यो इमेलमा पहिले नै प्रमाणित खाता अवस्थित छ। कृपया साइन इन गर्नुहोस्।',
  },
  'auth.error.googleNoAuthUrl': {
    en: 'Google sign-in did not return an authorization URL.',
    ne: 'Google साइन-इनले प्रमाणीकरण लिङ्क फिर्ता गरेन।',
  },
  'auth.error.googleCancelled': {
    en: 'Google sign-in was cancelled or failed.',
    ne: 'Google साइन-इन रद्द भयो वा असफल भयो।',
  },
  'auth.error.googleFailed': {
    en: 'Google login failed. Please try again.',
    ne: 'Google लगइन असफल भयो। कृपया फेरि प्रयास गर्नुहोस्।',
  },
  'auth.error.validNepalMobileShort': {
    en: 'Enter a valid Nepali mobile number.',
    ne: 'मान्य नेपाली मोबाइल नम्बर लेख्नुहोस्।',
  },
  'auth.error.whatsappSendFailed': {
    en: 'Failed to send WhatsApp OTP.',
    ne: 'WhatsApp OTP पठाउन असफल भयो।',
  },
  'auth.error.whatsappDeliveryUnconfirmed': {
    en: 'WhatsApp delivery was not confirmed.',
    ne: 'WhatsApp सन्देश पुगेको पुष्टि हुन सकेन।',
  },
  'auth.error.signOutBeforeWhatsapp': {
    en: 'Sign out before using WhatsApp sign-in.',
    ne: 'WhatsApp साइन-इन प्रयोग गर्नुअघि लगआउट गर्नुहोस्।',
  },
  'auth.error.validPhoneAndCode': {
    en: 'Enter a valid phone number and 6-digit code.',
    ne: 'मान्य फोन नम्बर र ६ अङ्कको कोड लेख्नुहोस्।',
  },
  'auth.error.invalidOtp': {
    en: 'Invalid OTP.',
    ne: 'अमान्य OTP कोड।',
  },
  'auth.error.sessionUnconfirmed': {
    en: 'Authentication session could not be confirmed. Request a fresh code.',
    ne: 'प्रमाणीकरण सत्र पुष्टि हुन सकेन। नयाँ कोड माग्नुहोस्।',
  },
  'auth.error.recoveryNoSession': {
    en: 'The verification code did not create a recovery session.',
    ne: 'प्रमाणीकरण कोडले पासवर्ड रिसेट सत्र सिर्जना गरेन।',
  },
  'auth.error.signInBeforeInvite': {
    en: 'Sign in before sending an invitation.',
    ne: 'निमन्त्रणा पठाउनुअघि साइन इन गर्नुहोस्।',
  },
  'auth.error.inviteGenerateFailed': {
    en: 'An invitation code could not be generated. Please try again.',
    ne: 'निमन्त्रणा कोड सिर्जना गर्न सकिएन। कृपया फेरि प्रयास गर्नुहोस्।',
  },
  'auth.error.whatsappInviteFailed': {
    en: 'WhatsApp invitation delivery failed. Please try again.',
    ne: 'WhatsApp निमन्त्रणा पठाउन सकिएन। कृपया फेरि प्रयास गर्नुहोस्।',
  },
  'auth.error.duplicatePhone': {
    en: 'This phone number is already verified on another account. Use a different number.',
    ne: 'यो फोन नम्बर अर्को खातामा पहिले नै प्रमाणित भइसकेको छ। कृपया फरक नम्बर प्रयोग गर्नुहोस्।',
  },

  // Shared auth labels & social buttons
  'auth.common.email': { en: 'Email', ne: 'इमेल' },
  'auth.common.emailAddress': { en: 'Email Address', ne: 'इमेल ठेगाना' },
  'auth.common.emailPlaceholder': { en: 'your@email.com', ne: 'your@email.com' },
  'auth.common.password': { en: 'Password', ne: 'पासवर्ड' },
  'auth.common.confirmPassword': { en: 'Confirm Password', ne: 'पासवर्ड पुष्टि गर्नुहोस्' },
  'auth.common.verificationCode': { en: 'Verification Code', ne: 'प्रमाणीकरण कोड' },
  'auth.common.orContinueWith': { en: 'or continue with', ne: 'वा यसबाट जारी राख्नुहोस्' },
  'auth.common.continueGoogle': { en: 'Continue with Google', ne: 'Google बाट जारी राख्नुहोस्' },
  'auth.common.connecting': { en: 'Connecting…', ne: 'जडान हुँदैछ…' },
  'auth.common.continueWhatsapp': {
    en: 'Continue with WhatsApp',
    ne: 'WhatsApp बाट जारी राख्नुहोस्',
  },
  'auth.common.haveInviteCode': {
    en: 'Have an invitation code?',
    ne: 'निमन्त्रणा कोड छ?',
  },
  'auth.common.backToSignIn': { en: 'Back to Sign In', ne: 'साइन इनमा फर्कनुहोस्' },
  'auth.common.backToSignInArrow': { en: '← Back to Sign In', ne: '← साइन इनमा फर्कनुहोस्' },
  'auth.common.signIn': { en: 'Sign In', ne: 'साइन इन' },
  'auth.common.signInLower': { en: 'Sign in', ne: 'साइन इन गर्नुहोस्' },
  'auth.common.signUp': { en: 'Sign up', ne: 'खाता खोल्नुहोस्' },

  // Login screen
  'auth.login.title': { en: 'Sign In', ne: 'साइन इन' },
  'auth.login.caption': { en: 'Welcome back', ne: 'पुनः स्वागत छ' },
  'auth.login.feature': { en: 'Sign in', ne: 'साइन इन' },
  'auth.login.signingIn': { en: 'Signing you in…', ne: 'साइन इन हुँदैछ…' },
  'auth.login.forgotPassword': { en: 'Forgot password?', ne: 'पासवर्ड बिर्सनुभयो?' },
  'auth.login.enterVerificationCode': {
    en: 'Enter verification code →',
    ne: 'प्रमाणीकरण कोड लेख्नुहोस् →',
  },
  'auth.login.noAccount': { en: "Don't have an account? ", ne: 'खाता छैन? ' },

  // Signup screen
  'auth.signup.title': { en: 'Create Account', ne: 'खाता बनाउनुहोस्' },
  'auth.signup.caption': { en: 'Create your account', ne: 'आफ्नो खाता बनाउनुहोस्' },
  'auth.signup.feature': { en: 'Account signup', ne: 'खाता दर्ता' },
  'auth.signup.fullName': { en: 'Full Name', ne: 'पूरा नाम' },
  'auth.signup.fullNamePlaceholder': { en: 'Suman Gurung', ne: 'सुमन गुरुङ' },
  'auth.signup.passwordPlaceholder': {
    en: '10+ chars, upper/lower & number',
    ne: '१०+ अक्षर, ठूलो/सानो अक्षर र अङ्क',
  },
  'auth.signup.confirmPlaceholder': {
    en: 'Re-enter your password',
    ne: 'पासवर्ड फेरि लेख्नुहोस्',
  },
  'auth.signup.referralLabel': {
    en: 'Referral / Invitation Code (Optional)',
    ne: 'रेफरल / निमन्त्रणा कोड (ऐच्छिक)',
  },
  'auth.signup.check': { en: 'Check', ne: 'जाँच्नुहोस्' },
  'auth.signup.checkA11y': {
    en: 'Verify invitation code',
    ne: 'निमन्त्रणा कोड प्रमाणित गर्नुहोस्',
  },
  'auth.signup.verifiedInviterFallback': {
    en: 'Verified inviter',
    ne: 'प्रमाणित निमन्त्रक',
  },
  'auth.signup.codeVerified': {
    en: 'Code verified — invited by {inviter}. +50 bonus points after setup!',
    ne: 'कोड प्रमाणित भयो — {inviter} ले निमन्त्रणा गर्नुभएको। सेटअपपछि +५० बोनस अंक पाउनुहुनेछ!',
  },
  'auth.signup.alreadyHaveAccount': {
    en: 'Already have an account? ',
    ne: 'पहिले नै खाता छ? ',
  },

  // Auth callback screen
  'auth.callback.feature': { en: 'Callback verification', ne: 'लिङ्क प्रमाणीकरण' },
  'auth.callback.notConfigured': {
    en: 'The backend is not configured yet. Add EXPO_PUBLIC_SUPABASE_URL and EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY to continue.',
    ne: 'ब्याकएन्ड अझै कन्फिगर गरिएको छैन। जारी राख्न EXPO_PUBLIC_SUPABASE_URL र EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY थप्नुहोस्।',
  },
  'auth.callback.statusRecovery': {
    en: 'Verifying your password reset link…',
    ne: 'तपाईंको पासवर्ड रिसेट लिङ्क प्रमाणित हुँदैछ…',
  },
  'auth.callback.statusSignup': {
    en: 'Confirming your email address…',
    ne: 'तपाईंको इमेल ठेगाना पुष्टि हुँदैछ…',
  },
  'auth.callback.statusInvite': {
    en: 'Verifying your invitation link…',
    ne: 'तपाईंको निमन्त्रणा लिङ्क प्रमाणित हुँदैछ…',
  },
  'auth.callback.statusEmailChange': {
    en: 'Confirming your updated email address…',
    ne: 'तपाईंको नयाँ इमेल ठेगाना पुष्टि हुँदैछ…',
  },
  'auth.callback.statusDefault': {
    en: 'Completing secure sign-in…',
    ne: 'सुरक्षित साइन-इन पूरा हुँदैछ…',
  },
  'auth.callback.unsuccessful': {
    en: 'Authentication was unsuccessful.',
    ne: 'प्रमाणीकरण सफल हुन सकेन।',
  },
  'auth.callback.linkExpired': {
    en: 'This link is incomplete or has expired. Please request a new link and try again.',
    ne: 'यो लिङ्क अपूर्ण छ वा म्याद सकिएको छ। कृपया नयाँ लिङ्क मागेर फेरि प्रयास गर्नुहोस्।',
  },
  'auth.callback.errorIconA11y': { en: 'Authentication error', ne: 'प्रमाणीकरण त्रुटि' },
  'auth.callback.progressA11y': {
    en: 'Completing authentication',
    ne: 'प्रमाणीकरण पूरा हुँदैछ',
  },
  'auth.callback.requestResetCode': {
    en: 'Request New Reset Code',
    ne: 'नयाँ रिसेट कोड माग्नुहोस्',
  },
  'auth.callback.needAccount': {
    en: 'Need an account? Sign up',
    ne: 'नयाँ खाता चाहिन्छ? खाता खोल्नुहोस्',
  },

  // Verify email screen
  'auth.verifyEmail.title': { en: 'Verify Email', ne: 'इमेल प्रमाणित गर्नुहोस्' },
  'auth.verifyEmail.feature': { en: 'Email verification', ne: 'इमेल प्रमाणीकरण' },
  'auth.verifyEmail.captionVerified': { en: 'Email Verified', ne: 'इमेल प्रमाणित भयो' },
  'auth.verifyEmail.captionPending': {
    en: 'Verify Your Email',
    ne: 'आफ्नो इमेल प्रमाणित गर्नुहोस्',
  },
  'auth.verifyEmail.successTitle': { en: 'Email Verified!', ne: 'इमेल प्रमाणित भयो!' },
  'auth.verifyEmail.successBody': {
    en: 'Setting up your account and taking you to sport selection…',
    ne: 'तपाईंको खाता तयार हुँदैछ र खेल छनोटमा लैजाँदैछ…',
  },
  'auth.verifyEmail.instruction': {
    en: "We've sent a 6-digit code to your email address. Enter it below to verify your account and continue.",
    ne: 'हामीले तपाईंको इमेल ठेगानामा ६ अङ्कको कोड पठाएका छौं। खाता प्रमाणित गरेर अघि बढ्न तल कोड लेख्नुहोस्।',
  },
  'auth.verifyEmail.resentBanner': {
    en: 'A new verification code is on its way.',
    ne: 'नयाँ प्रमाणीकरण कोड पठाइएको छ।',
  },
  'auth.verifyEmail.sentBannerWithEmail': {
    en: 'Verification email sent to {email}.',
    ne: '{email} मा प्रमाणीकरण इमेल पठाइयो।',
  },
  'auth.verifyEmail.sentBannerNoEmail': {
    en: 'Verification email sent.',
    ne: 'प्रमाणीकरण इमेल पठाइयो।',
  },
  'auth.verifyEmail.verifyAndContinue': {
    en: 'Verify & Continue',
    ne: 'प्रमाणित गरी जारी राख्नुहोस्',
  },
  'auth.verifyEmail.resendA11y': {
    en: 'Resend verification code',
    ne: 'प्रमाणीकरण कोड पुनः पठाउनुहोस्',
  },
  'auth.verifyEmail.sendingCode': { en: 'Sending code…', ne: 'कोड पठाउँदैछ…' },
  'auth.verifyEmail.resendIn': {
    en: 'Resend in {seconds}s',
    ne: '{seconds} सेकेन्डपछि पुनः पठाउनुहोस्',
  },
  'auth.verifyEmail.resendCode': { en: 'Resend code', ne: 'कोड पुनः पठाउनुहोस्' },
  'auth.verifyEmail.changeDetailsPrompt': {
    en: 'Need to change details? ',
    ne: 'विवरण बदल्नु छ? ',
  },
  'auth.verifyEmail.backToSignup': {
    en: 'Back to Sign up',
    ne: 'खाता दर्तामा फर्कनुहोस्',
  },
  'auth.verifyEmail.alreadyVerifiedPrompt': {
    en: 'Already verified? ',
    ne: 'पहिले नै प्रमाणित भइसक्यो? ',
  },

  // Verify WhatsApp screen
  'auth.verifyWhatsapp.title': { en: 'Verify Phone', ne: 'फोन प्रमाणित गर्नुहोस्' },
  'auth.verifyWhatsapp.feature': {
    en: 'WhatsApp OTP sign-in',
    ne: 'WhatsApp OTP साइन-इन',
  },
  'auth.verifyWhatsapp.captionVerified': { en: 'Verified', ne: 'प्रमाणित भयो' },
  'auth.verifyWhatsapp.captionPending': {
    en: 'Verify Your Phone',
    ne: 'आफ्नो फोन प्रमाणित गर्नुहोस्',
  },
  'auth.verifyWhatsapp.successTitle': { en: 'Phone Verified!', ne: 'फोन प्रमाणित भयो!' },
  'auth.verifyWhatsapp.successBody': {
    en: 'Signing you in and opening Nepal Sport League…',
    ne: 'साइन इन हुँदैछ र नेपाल स्पोर्ट्स लिग खुल्दैछ…',
  },
  'auth.verifyWhatsapp.instructionSent': {
    en: 'We sent a 6-digit code to {phone} via WhatsApp. Enter it below to verify and sign in.',
    ne: 'हामीले WhatsApp मार्फत {phone} मा ६ अङ्कको कोड पठाएका छौं। प्रमाणित गरी साइन इन गर्न तल लेख्नुहोस्।',
  },
  'auth.verifyWhatsapp.instructionInitial': {
    en: 'Enter your Nepal WhatsApp number (+977) and we will send you a 6-digit verification code.',
    ne: 'आफ्नो नेपाली WhatsApp नम्बर (+977) लेख्नुहोस्, हामी तपाईंलाई ६ अङ्कको प्रमाणीकरण कोड पठाउनेछौं।',
  },
  'auth.verifyWhatsapp.sentBanner': {
    en: 'Code sent to {phone} on WhatsApp.',
    ne: 'WhatsApp मा {phone} नम्बरमा कोड पठाइयो।',
  },
  'auth.verifyWhatsapp.phoneChangedBanner': {
    en: 'Phone number changed after sending. Request a new code for this number.',
    ne: 'कोड पठाएपछि फोन नम्बर परिवर्तन भयो। यो नम्बरको लागि नयाँ कोड माग्नुहोस्।',
  },
  'auth.verifyWhatsapp.phoneLabel': {
    en: 'Phone Number (+977)',
    ne: 'फोन नम्बर (+977)',
  },
  'auth.verifyWhatsapp.phoneHint': {
    en: 'Enter a 10-digit Nepali mobile number (98/97/96...)',
    ne: '१० अङ्कको नेपाली मोबाइल नम्बर लेख्नुहोस् (98/97/96...)',
  },
  'auth.verifyWhatsapp.devModeOtp': {
    en: 'Dev mode — your code is {otp}',
    ne: 'डेभ मोड — तपाईंको कोड {otp} हो',
  },
  'auth.verifyWhatsapp.resendIn': {
    en: 'Resend Code ({seconds}s)',
    ne: 'कोड पुनः पठाउनुहोस् ({seconds} से)',
  },
  'auth.verifyWhatsapp.resend': { en: 'Resend Code', ne: 'कोड पुनः पठाउनुहोस्' },
  'auth.verifyWhatsapp.sendOtp': { en: 'Send OTP', ne: 'OTP पठाउनुहोस्' },
  'auth.verifyWhatsapp.resendA11y': {
    en: 'Resend Code in {seconds} seconds',
    ne: '{seconds} सेकेन्डपछि कोड पुनः पठाउनुहोस्',
  },
  'auth.verifyWhatsapp.sendOtpA11y': {
    en: 'Send OTP code via WhatsApp',
    ne: 'WhatsApp मार्फत OTP कोड पठाउनुहोस्',
  },
  'auth.verifyWhatsapp.verifyAndSignIn': {
    en: 'Verify & Sign In',
    ne: 'प्रमाणित गरी साइन इन गर्नुहोस्',
  },
  'auth.verifyWhatsapp.verifyA11y': {
    en: 'Verify WhatsApp OTP code',
    ne: 'WhatsApp OTP कोड प्रमाणित गर्नुहोस्',
  },
  'auth.verifyWhatsapp.backA11y': {
    en: 'Back to sign in screen',
    ne: 'साइन इन स्क्रिनमा फर्कनुहोस्',
  },

  // Forgot password screen
  'auth.forgot.title': { en: 'Forgot Password', ne: 'पासवर्ड बिर्सनुभयो?' },
  'auth.forgot.feature': { en: 'Password recovery', ne: 'पासवर्ड पुन:प्राप्ति' },
  'auth.forgot.captionCompleted': { en: 'Password updated', ne: 'पासवर्ड अद्यावधिक भयो' },
  'auth.forgot.captionPending': { en: 'Forgot Password', ne: 'पासवर्ड बिर्सनुभयो?' },
  'auth.forgot.instructionCompleted': {
    en: 'Your password has been updated securely. Sign in with your new password.',
    ne: 'तपाईंको पासवर्ड सुरक्षित रूपमा अद्यावधिक भएको छ। नयाँ पासवर्ड प्रयोग गरी साइन इन गर्नुहोस्।',
  },
  'auth.forgot.instructionCodeSent': {
    en: 'Enter the 6-digit code sent to {email}, then choose a new password.',
    ne: '{email} मा पठाइएको ६ अङ्कको कोड लेख्नुहोस्, र नयाँ पासवर्ड छान्नुहोस्।',
  },
  'auth.forgot.yourEmailFallback': { en: 'your email', ne: 'तपाईंको इमेल' },
  'auth.forgot.instructionInitial': {
    en: 'Enter your account email and we’ll send you a 6-digit recovery code.',
    ne: 'आफ्नो खाताको इमेल लेख्नुहोस्, हामी तपाईंलाई ६ अङ्कको पुन:प्राप्ति कोड पठाउनेछौं।',
  },
  'auth.forgot.successTitle': { en: 'Password Changed', ne: 'पासवर्ड परिवर्तन भयो' },
  'auth.forgot.successBody': {
    en: 'Use your updated password the next time you sign in.',
    ne: 'अर्को पटक साइन इन गर्दा आफ्नो नयाँ पासवर्ड प्रयोग गर्नुहोस्।',
  },
  'auth.forgot.goToSignIn': { en: 'Go to Sign In', ne: 'साइन इनमा जानुहोस्' },
  'auth.forgot.useDifferentEmail': {
    en: 'Use a different email',
    ne: 'फरक इमेल प्रयोग गर्नुहोस्',
  },
  'auth.forgot.emailCodeLabel': {
    en: 'Email verification code',
    ne: 'इमेल प्रमाणीकरण कोड',
  },
  'auth.forgot.newPasswordLabel': { en: 'New password', ne: 'नयाँ पासवर्ड' },
  'auth.forgot.newPasswordPlaceholder': {
    en: 'At least 10 characters',
    ne: 'कम्तीमा १० अक्षर',
  },
  'auth.forgot.confirmNewPasswordLabel': {
    en: 'Confirm new password',
    ne: 'नयाँ पासवर्ड पुष्टि गर्नुहोस्',
  },
  'auth.forgot.confirmNewPasswordPlaceholder': {
    en: 'Re-enter your new password',
    ne: 'नयाँ पासवर्ड फेरि लेख्नुहोस्',
  },
  'auth.forgot.resentBanner': {
    en: 'A new recovery code has been sent to your email.',
    ne: 'तपाईंको इमेलमा नयाँ पुन:प्राप्ति कोड पठाइएको छ।',
  },
  'auth.forgot.verifyAndUpdate': {
    en: 'Verify code & update password',
    ne: 'कोड प्रमाणित गरी पासवर्ड अद्यावधिक गर्नुहोस्',
  },
  'auth.forgot.sendRecoveryCode': {
    en: 'Send recovery code',
    ne: 'पुन:प्राप्ति कोड पठाउनुहोस्',
  },
  'auth.forgot.resendIn': {
    en: 'Resend code in {seconds}s',
    ne: '{seconds} सेकेन्डपछि कोड पुनः पठाउनुहोस्',
  },
  'auth.forgot.resend': { en: 'Resend code', ne: 'कोड पुनः पठाउनुहोस्' },
  'auth.forgot.alreadyHaveCode': {
    en: 'Already have a 6-digit code?',
    ne: 'पहिले नै ६ अङ्कको कोड छ?',
  },

  // Reset password helper screen
  'auth.resetHelper.title': { en: 'Reset Password', ne: 'पासवर्ड रिसेट गर्नुहोस्' },
  'auth.resetHelper.captionChecking': {
    en: 'Verifying link…',
    ne: 'लिङ्क प्रमाणित हुँदैछ…',
  },
  'auth.resetHelper.captionReady': { en: 'Password Reset', ne: 'पासवर्ड रिसेट' },
  'auth.resetHelper.checkingMessage': {
    en: 'Checking your password reset link and preserving your verification details…',
    ne: 'तपाईंको पासवर्ड रिसेट लिङ्क जाँचिँदैछ र प्रमाणीकरण विवरण सुरक्षित गरिँदैछ…',
  },
  'auth.resetHelper.missingMessage': {
    en: 'This reset link is missing or has expired. Request a new 6-digit recovery code to reset your password.',
    ne: 'यो रिसेट लिङ्क हराएको छ वा म्याद सकिएको छ। पासवर्ड रिसेट गर्न नयाँ ६ अङ्कको पुन:प्राप्ति कोड माग्नुहोस्।',
  },
  'auth.resetHelper.verifiedSessionBtn': {
    en: 'I Have a Verified Session',
    ne: 'मसँग प्रमाणित सत्र छ',
  },

  // Set new password screen
  'auth.setNewPassword.feature': { en: 'Password reset', ne: 'पासवर्ड रिसेट' },
  'auth.setNewPassword.titleReady': {
    en: 'Set a new password',
    ne: 'नयाँ पासवर्ड राख्नुहोस्',
  },
  'auth.setNewPassword.titleUnavailable': {
    en: 'Reset session unavailable',
    ne: 'रिसेट सत्र उपलब्ध छैन',
  },
  'auth.setNewPassword.checkingSession': {
    en: 'Checking your verification session…',
    ne: 'तपाईंको प्रमाणीकरण सत्र जाँचिँदैछ…',
  },
  'auth.setNewPassword.sessionExpired': {
    en: 'Your password reset verification is missing or expired. Request a new 6-digit email code to continue.',
    ne: 'तपाईंको पासवर्ड रिसेट प्रमाणीकरण उपलब्ध छैन वा म्याद सकिएको छ। जारी राख्न नयाँ ६ अङ्कको इमेल कोड माग्नुहोस्।',
  },
  'auth.setNewPassword.requirementsHint': {
    en: 'Use at least 10 characters with uppercase, lowercase, and a number.',
    ne: 'ठूलो अक्षर, सानो अक्षर र अङ्कसहित कम्तीमा १० अक्षर प्रयोग गर्नुहोस्।',
  },
  'auth.setNewPassword.confirmPlaceholder': {
    en: 'Re-enter password',
    ne: 'पासवर्ड फेरि लेख्नुहोस्',
  },
  'auth.setNewPassword.submitBtn': {
    en: 'Reset password',
    ne: 'पासवर्ड रिसेट गर्नुहोस्',
  },
  'auth.setNewPassword.getCodeBtn': {
    en: 'Get 6-digit reset code',
    ne: '६ अङ्कको रिसेट कोड पाउनुहोस्',
  },
  'auth.setNewPassword.toastTitle': {
    en: 'Password updated',
    ne: 'पासवर्ड अद्यावधिक भयो',
  },
  'auth.setNewPassword.toastBody': {
    en: 'Log in with your new password.',
    ne: 'आफ्नो नयाँ पासवर्ड प्रयोग गरी लग इन गर्नुहोस्।',
  },

  // Enter invitation code screen
  'auth.enterInvite.headerTitle': {
    en: 'Enter Invitation Code',
    ne: 'निमन्त्रणा कोड लेख्नुहोस्',
  },
  'auth.enterInvite.title': { en: 'Invitation Code', ne: 'निमन्त्रणा कोड' },
  'auth.enterInvite.subtitle': {
    en: 'Enter the referral or invitation code you received on WhatsApp',
    ne: 'WhatsApp मा पाउनुभएको रेफरल वा निमन्त्रणा कोड लेख्नुहोस्',
  },
  'auth.enterInvite.feature': {
    en: 'Invitation verification',
    ne: 'निमन्त्रणा प्रमाणीकरण',
  },
  'auth.enterInvite.inputLabel': {
    en: 'Referral / Invitation Code',
    ne: 'रेफरल / निमन्त्रणा कोड',
  },
  'auth.enterInvite.pasteFromClipboard': {
    en: 'Paste code from clipboard',
    ne: 'क्लिपबोर्डबाट कोड पेस्ट गर्नुहोस्',
  },
  'auth.enterInvite.clipboardEmpty': {
    en: 'Your clipboard is empty.',
    ne: 'तपाईंको क्लिपबोर्ड खाली छ।',
  },
  'auth.enterInvite.clipboardUnavailable': {
    en: 'Unable to access clipboard. Please paste or type the code manually.',
    ne: 'क्लिपबोर्ड पहुँच गर्न सकिएन। कृपया कोड आफैं पेस्ट वा टाइप गर्नुहोस्।',
  },
  'auth.enterInvite.verifiedTitle': { en: 'Code Verified!', ne: 'कोड प्रमाणित भयो!' },
  'auth.enterInvite.invitedByPrefix': {
    en: 'Invited by {inviter}. ',
    ne: '{inviter} द्वारा निमन्त्रित। ',
  },
  'auth.enterInvite.validCodePrefix': {
    en: 'Valid invitation code. ',
    ne: 'मान्य निमन्त्रणा कोड। ',
  },
  'auth.enterInvite.rewardHighlight': {
    en: "You'll earn +50 bonus points (Rs 50) after completing signup & verification!",
    ne: 'साइन अप र प्रमाणीकरण पूरा गरेपछि तपाईंले +५० बोनस अंक (रु ५०) पाउनुहुनेछ!',
  },
  'auth.enterInvite.validUntil': {
    en: 'Valid until {date}',
    ne: '{date} सम्म मान्य',
  },
  'auth.enterInvite.continueToSignup': {
    en: 'Continue to Sign Up',
    ne: 'साइन अपमा जारी राख्नुहोस्',
  },
  'auth.enterInvite.verifyCode': { en: 'Verify Code', ne: 'कोड प्रमाणित गर्नुहोस्' },
  'auth.enterInvite.noCodePrompt': {
    en: "Don't have an invitation code? ",
    ne: 'निमन्त्रणा कोड छैन? ',
  },
  'auth.enterInvite.continueAnyway': {
    en: 'Continue anyway',
    ne: 'कोड बिना नै जारी राख्नुहोस्',
  },
  'auth.enterInvite.infoText': {
    en: 'Enter the referral code (e.g. NSL-XXXX-XXXX) or 6-character invitation code received via WhatsApp. Both you and your inviter receive 50 points (1 point = Rs 1) once you verify and finish setup.',
    ne: 'WhatsApp बाट प्राप्त रेफरल कोड (जस्तै: NSL-XXXX-XXXX) वा ६ अक्षरको निमन्त्रणा कोड लेख्नुहोस्। प्रमाणीकरण र सेटअप पूरा गरेपछि तपाईं र निमन्त्रणा गर्ने दुवैले ५० अंक (१ अंक = रु १) पाउनुहुनेछ।',
  },

  // Send invitation screen (Referral dashboard — 50 points = NPR 50 preserved)
  'auth.sendInvite.headerTitle': {
    en: 'Invite & Earn Rewards',
    ne: 'निमन्त्रणा गरी पुरस्कार कमाउनुहोस्',
  },
  'auth.sendInvite.headerSubtitle': {
    en: 'Earn 50 points (Rs 50) per verified friend',
    ne: 'प्रत्येक प्रमाणित साथीबाट ५० अंक (रु ५०) कमाउनुहोस्',
  },
  'auth.sendInvite.shareA11y': {
    en: 'Share invitation',
    ne: 'निमन्त्रणा सेयर गर्नुहोस्',
  },
  'auth.sendInvite.shareTitle': {
    en: 'Join Nepal Sport League',
    ne: 'नेपाल स्पोर्ट्स लिगमा जोडिनुहोस्',
  },
  'auth.sendInvite.feature': {
    en: 'Referral invitations',
    ne: 'रेफरल निमन्त्रणा',
  },
  'auth.sendInvite.defaultPlayerName': { en: 'NSL Player', ne: 'NSL खेलाडी' },
  'auth.sendInvite.playerFallback': { en: 'Player', ne: 'खेलाडी' },
  'auth.sendInvite.youPlayerFallback': { en: 'You (NSL Player)', ne: 'तपाईं (NSL खेलाडी)' },
  'auth.sendInvite.messagePending': {
    en: 'Your invitation message will appear when connected.',
    ne: 'जडान भएपछि तपाईंको निमन्त्रणा सन्देश देखिनेछ।',
  },
  'auth.sendInvite.greetingWithName': {
    en: 'Namaste {name}!',
    ne: 'नमस्ते {name}!',
  },
  'auth.sendInvite.greetingPlain': { en: 'Namaste!', ne: 'नमस्ते!' },
  'auth.sendInvite.inviteMessageBody': {
    en: '{greeting} {inviter} has invited you to Nepal Sport League.\nUse referral coupon code: {code}\nSign up here: {link}\nComplete setup to earn 50 bonus points (Rs 50)!',
    ne: '{greeting} {inviter} ले तपाईंलाई नेपाल स्पोर्ट्स लिग (NSL) मा निमन्त्रणा गर्नुभएको छ।\nरेफरल कुपन कोड प्रयोग गर्नुहोस्: {code}\nयहाँ साइन अप गर्नुहोस्: {link}\nसेटअप पूरा गरेर ५० बोनस अंक (रु ५०) कमाउनुहोस्!',
  },
  'auth.sendInvite.clipboardUnavailable': {
    en: 'Clipboard access unavailable. Long-press the text to copy.',
    ne: 'क्लिपबोर्ड पहुँच उपलब्ध छैन। कपी गर्न टेक्स्टमा लामो समय थिच्नुहोस्।',
  },
  'auth.sendInvite.whatsappFallbackCopied': {
    en: 'WhatsApp could not be opened directly. Message copied to clipboard.',
    ne: 'WhatsApp सिधै खुल्न सकेन। सन्देश क्लिपबोर्डमा कपी गरिएको छ।',
  },
  'auth.sendInvite.whatsappFallbackFailed': {
    en: 'WhatsApp could not be opened directly on this device.',
    ne: 'यो डिभाइसमा WhatsApp सिधै खुल्न सकेन।',
  },
  'auth.sendInvite.backendRequired': {
    en: 'Backend environment variables are required to send invitations.',
    ne: 'निमन्त्रणा पठाउन ब्याकएन्ड वातावरण भेरिएबलहरू आवश्यक पर्छ।',
  },
  'auth.sendInvite.waitRateLimit': {
    en: 'Please wait {time} before sending another invite.',
    ne: 'अर्को निमन्त्रणा पठाउनुअघि कृपया {time} प्रतीक्षा गर्नुहोस्।',
  },
  'auth.sendInvite.selfInviteForbidden': {
    en: 'You cannot invite your own phone number.',
    ne: 'तपाईं आफ्नो फोन नम्बरमा निमन्त्रणा पठाउन सक्नुहुन्न।',
  },
  'auth.sendInvite.codeGenFailed': {
    en: 'A referral coupon code could not be generated. Please try again.',
    ne: 'रेफरल कुपन कोड सिर्जना गर्न सकिएन। कृपया फेरि प्रयास गर्नुहोस्।',
  },
  'auth.sendInvite.sendFailed': {
    en: 'Failed to send invitation. Please try again.',
    ne: 'निमन्त्रणा पठाउन असफल भयो। कृपया फेरि प्रयास गर्नुहोस्।',
  },
  'auth.sendInvite.bannerTag': { en: 'REFERRAL PROGRAM', ne: 'रेफरल कार्यक्रम' },
  'auth.sendInvite.bannerTitle': {
    en: 'Earn 50 Points (Rs 50) Per Friend',
    ne: 'प्रति साथी ५० अंक (रु ५०) कमाउनुहोस्',
  },
  'auth.sendInvite.bannerBody': {
    en: 'Invite friends through WhatsApp. When they sign up with your unique referral code and verify their phone, 50 points (Rs 50) are credited to you AND your friend gets a 50-point welcome bonus. 1 point = Rs 1.',
    ne: 'WhatsApp मार्फत साथीहरूलाई निमन्त्रणा गर्नुहोस्। उनीहरूले तपाईंको रेफरल कोड प्रयोग गरी साइन अप गरेर फोन प्रमाणित गरेपछि तपाईंलाई ५० अंक (रु ५०) प्राप्त हुन्छ र तपाईंको साथीले पनि ५० अंकको स्वागत बोनस पाउँछन्। १ अंक = रु १।',
  },
  'auth.sendInvite.statInvited': { en: 'Friends Invited', ne: 'निमन्त्रित साथीहरू' },
  'auth.sendInvite.statVerified': { en: 'Verified Referrals', ne: 'प्रमाणित रेफरल' },
  'auth.sendInvite.statPending': { en: 'Pending Invites', ne: 'बाँकी निमन्त्रणा' },
  'auth.sendInvite.statEarned': { en: 'Total Earned', ne: 'जम्मा कमाइ' },
  'auth.sendInvite.ptsUnit': { en: 'pts', ne: 'अंक' },
  'auth.sendInvite.tabInvite': { en: 'Send Invite', ne: 'निमन्त्रणा' },
  'auth.sendInvite.tabHistory': {
    en: 'Invitations ({count})',
    ne: 'सूची ({count})',
  },
  'auth.sendInvite.tabRewards': { en: 'Ledger', ne: 'खाता' },
  'auth.sendInvite.tabBadges': { en: 'Badges', ne: 'ब्याज' },
  'auth.sendInvite.dashboardError': {
    en: 'Could not load your referral dashboard.',
    ne: 'तपाईंको रेफरल ड्यासबोर्ड लोड हुन सकेन।',
  },
  'auth.sendInvite.retry': { en: 'Retry', ne: 'फेरि प्रयास' },
  'auth.sendInvite.yourCodeTitle': {
    en: 'Your Unique Referral Code',
    ne: 'तपाईंको आफ्नै रेफरल कोड',
  },
  'auth.sendInvite.autoGenerated': { en: 'Auto-Generated', ne: 'स्वतः सिर्जित' },
  'auth.sendInvite.codeGenerating': { en: 'GENERATING...', ne: 'सिर्जना हुँदैछ...' },
  'auth.sendInvite.codeUnavailable': { en: 'UNAVAILABLE', ne: 'उपलब्ध छैन' },
  'auth.sendInvite.copyCodeA11y': {
    en: 'Copy coupon code',
    ne: 'कुपन कोड कपी गर्नुहोस्',
  },
  'auth.sendInvite.copied': { en: 'Copied', ne: 'कपी भयो' },
  'auth.sendInvite.copy': { en: 'Copy', ne: 'कपी' },
  'auth.sendInvite.codeLinkedHelp': {
    en: 'Your unique referral code is linked to your account.',
    ne: 'तपाईंको यो रेफरल कोड तपाईंको खातासँग जोडिएको छ।',
  },
  'auth.sendInvite.codeRetryHelp': {
    en: 'Referral codes are temporarily unavailable. Tap Retry above.',
    ne: 'रेफरल कोड अस्थायी रूपमा उपलब्ध छैन। माथि फेरि प्रयास थिच्नुहोस्।',
  },
  'auth.sendInvite.codeConnectHelp': {
    en: 'Connect to the backend to generate your referral code.',
    ne: 'आफ्नो रेफरल कोड सिर्जना गर्न ब्याकएन्डमा जडान गर्नुहोस्।',
  },
  'auth.sendInvite.confirmSentTitle': {
    en: 'Invitation Sent!',
    ne: 'निमन्त्रणा पठाइयो!',
  },
  'auth.sendInvite.confirmCreatedTitle': {
    en: 'Invitation Created!',
    ne: 'निमन्त्रणा तयार भयो!',
  },
  'auth.sendInvite.confirmDeliveredBody': {
    en: 'Referral code {code} was delivered to {phone} via WhatsApp.',
    ne: 'रेफरल कोड {code} WhatsApp मार्फत {phone} मा पठाइयो।',
  },
  'auth.sendInvite.confirmRateLimitedBody': {
    en: 'Referral code {code} is ready, but automated WhatsApp delivery is cooling down. Share it directly below.',
    ne: 'रेफरल कोड {code} तयार छ, तर स्वचालित WhatsApp पठाउने सेवा केही समय रोकेको छ। तलबाट सिधै सेयर गर्नुहोस्।',
  },
  'auth.sendInvite.confirmSavedBody': {
    en: 'Referral code {code} is saved for {phone}. Tap Open WhatsApp or Copy Message to share it directly.',
    ne: '{phone} का लागि रेफरल कोड {code} सुरक्षित गरियो। सिधै सेयर गर्न WhatsApp खोल्नुहोस् वा सन्देश कपी गर्नुहोस्।',
  },
  'auth.sendInvite.openWhatsapp': {
    en: 'Open WhatsApp',
    ne: 'WhatsApp खोल्नुहोस्',
  },
  'auth.sendInvite.copyMessage': {
    en: 'Copy Message',
    ne: 'सन्देश कपी गर्नुहोस्',
  },
  'auth.sendInvite.inviteAnother': {
    en: 'Invite Another Friend',
    ne: 'अर्को साथीलाई निमन्त्रणा गर्नुहोस्',
  },
  'auth.sendInvite.formTitle': {
    en: 'Send WhatsApp Invitation',
    ne: 'WhatsApp निमन्त्रणा पठाउनुहोस्',
  },
  'auth.sendInvite.invitedByLabel': {
    en: 'Invited By (Auto Set)',
    ne: 'निमन्त्रणा गर्ने (स्वतः सेट)',
  },
  'auth.sendInvite.friendNameLabel': {
    en: "Friend's Name (Optional)",
    ne: 'साथीको नाम (ऐच्छिक)',
  },
  'auth.sendInvite.friendNamePlaceholder': { en: 'e.g. Aarav', ne: 'जस्तै: आरव' },
  'auth.sendInvite.friendWhatsappLabel': {
    en: "Friend's WhatsApp Number *",
    ne: 'साथीको WhatsApp नम्बर *',
  },
  'auth.sendInvite.friendPhoneHint': {
    en: 'Enter 10-digit Nepali mobile number',
    ne: '१० अङ्कको नेपाली मोबाइल नम्बर लेख्नुहोस्',
  },
  'auth.sendInvite.defaultMessageLabel': {
    en: 'Default Message (Auto Set)',
    ne: 'पूर्वनिर्धारित सन्देश (स्वतः सेट)',
  },
  'auth.sendInvite.messageCopied': { en: 'Message Copied!', ne: 'सन्देश कपी भयो!' },
  'auth.sendInvite.copyText': { en: 'Copy Text', ne: 'टेक्स्ट कपी गर्नुहोस्' },
  'auth.sendInvite.waitButton': { en: 'Wait {time}', ne: '{time} पर्खनुहोस्' },
  'auth.sendInvite.sendViaWhatsapp': {
    en: 'Send via WhatsApp',
    ne: 'WhatsApp मार्फत पठाउनुहोस्',
  },
  'auth.sendInvite.shareDirectWhatsapp': {
    en: 'Share Directly in WhatsApp',
    ne: 'WhatsApp मा सिधै सेयर गर्नुहोस्',
  },
  'auth.sendInvite.howItWorksTitle': { en: 'How It Works', ne: 'यो कसरी काम गर्छ' },
  'auth.sendInvite.howItWorksBody': {
    en: '1. Send the invitation with your unique coupon code to a friend.\n2. Friend signs up for Nepal Sport League using your code or link.\n3. Once they verify their phone via WhatsApp OTP and finish setup, you get 50 points and they get 50 bonus points (1 point = Rs 1)!',
    ne: '१. आफ्नो रेफरल कुपन कोडसहित साथीलाई निमन्त्रणा पठाउनुहोस्।\n२. साथीले तपाईंको कोड वा लिङ्क प्रयोग गरी नेपाल स्पोर्ट्स लिगमा साइन अप गर्छन्।\n३. उनीहरूले WhatsApp OTP बाट फोन प्रमाणित गरी सेटअप पूरा गरेपछि तपाईंलाई ५० अंक र उनीहरूलाई ५० बोनस अंक (१ अंक = रु १) प्राप्त हुन्छ!',
  },
  'auth.sendInvite.historyTitle': {
    en: 'Invitations History',
    ne: 'निमन्त्रणा इतिहास',
  },
  'auth.sendInvite.historyEmptyTitle': {
    en: 'No invitations yet',
    ne: 'अहिलेसम्म कुनै निमन्त्रणा छैन',
  },
  'auth.sendInvite.historyEmptySub': {
    en: 'Invite friends to earn 50 points (Rs 50) per verified registration.',
    ne: 'प्रत्येक प्रमाणित दर्ताबाट ५० अंक (रु ५०) कमाउन साथीहरूलाई निमन्त्रणा गर्नुहोस्।',
  },
  'auth.sendInvite.whatsappFriendFallback': {
    en: 'WhatsApp Friend',
    ne: 'WhatsApp साथी',
  },
  'auth.sendInvite.statusRewarded': {
    en: '✓ Rewarded (50 pts)',
    ne: '✓ पुरस्कृत (५० अंक)',
  },
  'auth.sendInvite.statusRedeemed': {
    en: 'Signed up (Pending OTP)',
    ne: 'साइन अप भयो (OTP बाँकी)',
  },
  'auth.sendInvite.statusPending': { en: 'Pending', ne: 'बाँकी' },
  'auth.sendInvite.statusExpired': { en: 'Expired', ne: 'म्याद सकियो' },
  'auth.sendInvite.ledgerTitle': { en: 'Reward Ledger', ne: 'पुरस्कार खाता' },
  'auth.sendInvite.balance': {
    en: 'Balance: {amount} pts',
    ne: 'ब्यालेन्स: {amount} अंक',
  },
  'auth.sendInvite.ledgerEmptyTitle': {
    en: 'No reward transactions yet',
    ne: 'अहिलेसम्म कुनै पुरस्कार कारोबार छैन',
  },
  'auth.sendInvite.ledgerEmptySub': {
    en: 'Rewards will appear here as soon as your invited friends verify their phone numbers.',
    ne: 'तपाईंले निमन्त्रणा गरेका साथीहरूले फोन नम्बर प्रमाणित गर्नेबित्तिकै पुरस्कार यहाँ देखिनेछ।',
  },
  'auth.sendInvite.referralBonusRow': {
    en: 'Referral Bonus ({name})',
    ne: 'रेफरल बोनस ({name})',
  },
  'auth.sendInvite.codePrefix': { en: 'Code: {code}', ne: 'कोड: {code}' },
  'auth.sendInvite.badgesTitle': { en: 'Badge Milestones', ne: 'ब्याज माइलस्टोन' },
  'auth.sendInvite.badgesSubtitle': {
    en: 'Unlock badges as your invites join and play. 1 point = Rs 1.',
    ne: 'तपाईंका साथीहरू जोडिएर खेल्दै जाँदा ब्याज अनलक गर्नुहोस्। १ अंक = रु १।',
  },
  'auth.sendInvite.badgeUnlocked': { en: '✓ Unlocked', ne: '✓ अनलक भयो' },
  'auth.sendInvite.badgeConnectorTitle': { en: 'Connector', ne: 'कनेक्टर' },
  'auth.sendInvite.badgeConnectorDesc': {
    en: 'Invite 3 friends who join — unlocks a profile badge',
    ne: '३ जना साथीलाई जोड्न निमन्त्रणा गर्नुहोस् — प्रोफाइल ब्याज अनलक हुन्छ',
  },
  'auth.sendInvite.badgeCommunityStarTitle': {
    en: 'Community Star',
    ne: 'कम्युनिटी स्टार',
  },
  'auth.sendInvite.badgeCommunityStarDesc': {
    en: 'Invite 5 friends — your profile becomes featured-profile eligible',
    ne: '५ जना साथीलाई निमन्त्रणा गर्नुहोस् — तपाईंको प्रोफाइल फिचर प्रोफाइलका लागि योग्य हुन्छ',
  },
  'auth.sendInvite.badgeTeamBuilderTitle': { en: 'Team Builder', ne: 'टिम बिल्डर' },
  'auth.sendInvite.badgeTeamBuilderDesc': {
    en: 'Invite a whole team (3+ players from one team) — team achievement badge',
    ne: 'पूरै टोली (एउटै टोलीका ३+ खेलाडी) लाई निमन्त्रणा गर्नुहोस् — टोली उपलब्धि ब्याज',
  },
  'auth.sendInvite.badgeVerifiedCaptainTitle': {
    en: 'Verified Captain',
    ne: 'प्रमाणित कप्तान',
  },
  'auth.sendInvite.badgeVerifiedCaptainDesc': {
    en: 'Lead a registered team with 5+ players and a played match — special recognition',
    ne: '५+ खेलाडी र खेलिसकेको म्याच भएको दर्ता टोलीको नेतृत्व गर्नुहोस् — विशेष सम्मान',
  },
};
