import type { User } from '@supabase/supabase-js';
import { supabase } from '@/lib/supabase';

function stringValue(value: unknown) {
  return typeof value === 'string' ? value : '';
}

export function displayNameFromAuthUser(user: User) {
  const metadata = user.user_metadata ?? {};
  const givenAndFamily = [metadata.given_name, metadata.family_name]
    .map(stringValue)
    .filter(Boolean)
    .join(' ');
  const candidates = [metadata.full_name, metadata.name, metadata.display_name, givenAndFamily];

  for (const value of candidates) {
    const name = stringValue(value)
      .replace(/[\u0000-\u001f\u007f-\u009f]/g, '')
      .trim()
      .replace(/\s+/g, ' ')
      .slice(0, 40)
      .trim();
    if (name.length >= 2) return name;
  }

  return null;
}

/**
 * Recover a provider name if an older database trigger created the generic
 * placeholder profile. Never overwrite a name the player has already chosen.
 */
export async function syncProviderDisplayName(user: User) {
  const name = displayNameFromAuthUser(user);
  if (!name) return;

  const { data: profile, error: profileError } = await supabase
    .from('profiles')
    .select('display_name')
    .eq('id', user.id)
    .maybeSingle();
  if (profileError) throw profileError;
  if (!profile || !/^Player \d{4}$/.test(profile.display_name)) return;

  const { error: updateError } = await supabase
    .from('profiles')
    .update({ display_name: name })
    .eq('id', user.id);
  if (updateError) throw updateError;
}
