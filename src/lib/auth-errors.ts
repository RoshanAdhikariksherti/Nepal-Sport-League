import { getActiveLanguage, translate } from './i18n';

type AuthErrorLike = { code?: string; message?: string };

export function isDuplicateEmailError(error: unknown) {
  const authError = error as AuthErrorLike;
  return authError.code === 'user_already_exists' || authError.code === 'email_exists' ||
    /already registered|email.*already.*exist/i.test(authError.message ?? '');
}

export function isDuplicatePhoneError(error: unknown) {
  const authError = error as AuthErrorLike;
  return authError.code === 'phone_exists' || authError.code === 'phone_already_exists' ||
    /phone_exists|phone.*already.*(use|exist|account)/i.test(authError.message ?? '');
}

export function duplicatePhoneMessage() {
  return translate('auth.error.duplicatePhone', getActiveLanguage());
}
