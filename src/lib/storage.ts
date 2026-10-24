import { supabase, isSupabaseConfigured } from './supabase';

export type ImageBucket = 'avatars' | 'team-logos' | 'post-images';
export type ImageType = 'image/jpeg' | 'image/png' | 'image/webp';

const EXTENSION: Record<ImageType, string> = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
};

/** Uploads an image to the private bucket using its owner-scoped path. */
export async function uploadImage(
  bucket: ImageBucket,
  ownerId: string,
  localUri: string,
  contentType: ImageType,
): Promise<string> {
  if (!isSupabaseConfigured) throw new Error('Supabase is not configured.');
  if (!(contentType in EXTENSION)) throw new Error('Choose a JPEG, PNG, or WebP image.');
  if (!/^[0-9a-f-]{36}$/i.test(ownerId)) throw new Error('The image owner is invalid.');
  const { data: { user }, error: authError } = await supabase.auth.getUser();
  if (authError || !user) throw new Error('Sign in before uploading an image.');
  if (bucket === 'avatars' && ownerId !== user.id) throw new Error('You can only upload your own avatar.');

  const response = await fetch(localUri);
  if (!response.ok) throw new Error('Could not read the selected image.');
  // Supabase recommends ArrayBuffer uploads in React Native; Blob/File/FormData
  // uploads can behave inconsistently on native platforms.
  const image = await response.arrayBuffer();
  const maxBytes = bucket === 'post-images' ? 3 * 1024 * 1024 : 2 * 1024 * 1024;
  if (image.byteLength > maxBytes) throw new Error(`Choose an image smaller than ${bucket === 'post-images' ? '3' : '2'} MB.`);

  const suffix = Math.random().toString(36).slice(2, 8);
  const path = `${ownerId}/${Date.now()}-${suffix}.${EXTENSION[contentType]}`;
  const { error } = await supabase.storage.from(bucket).upload(path, image, {
    contentType,
    upsert: true,
  });
  if (error) throw error;
  return path;
}

/** Private buckets require a short-lived URL; RLS still controls who can request it. */
export async function getImageUrl(bucket: ImageBucket, path: string, expiresIn = 3600): Promise<string | null> {
  if (!isSupabaseConfigured || !path) return null;
  const lifetime = Math.min(Math.max(Math.trunc(expiresIn), 60), 3600);
  const { data, error } = await supabase.storage.from(bucket).createSignedUrl(path, lifetime);
  if (error) throw error;
  return data.signedUrl;
}
