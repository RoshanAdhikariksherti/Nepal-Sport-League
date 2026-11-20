import type { Action } from 'expo-image-manipulator';
import { Image, Platform } from 'react-native';
import { supabase, isSupabaseConfigured } from './supabase';
import { registerSessionCacheReset } from './session-caches';

export type ImageBucket = 'avatars' | 'team-logos' | 'post-images';
export type ImageType = 'image/jpeg' | 'image/png' | 'image/webp';

const EXTENSION: Record<ImageType, string> = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
};

// Compress JPEG/WebP, resize according to image bucket purpose.
// On 2G networks, smaller dimension limits and high-efficiency compression prevent upload timeouts.
const BUCKET_MAX_DIMENSION: Record<ImageBucket, number> = {
  avatars: 400,
  'team-logos': 400,
  'post-images': 1080,
};
const COMPRESS_QUALITY = 0.68;
const COMPRESS_THRESHOLD_BYTES = 120 * 1024; // Compress anything over 120 KB
const BYTE_FORMAT = new Intl.NumberFormat('en-US', { maximumFractionDigits: 1 });

function formatBytes(bytes: number): string {
  return `${BYTE_FORMAT.format(bytes / 1024)} KB`;
}

/** Reads pixel dimensions without rendering the image into the UI. */
function readImageSize(uri: string): Promise<{ width: number; height: number } | null> {
  if (Platform.OS === 'web') {
    return new Promise((resolve) => {
      const img = new (globalThis as any).Image();
      img.onload = () => resolve({ width: img.naturalWidth, height: img.naturalHeight });
      img.onerror = () => resolve(null);
      img.src = uri;
    });
  }
  return new Promise((resolve) => {
    Image.getSize(uri, (width, height) => resolve({ width, height }), () => resolve(null));
  });
}

/**
 * Re-encodes the local image smaller (resize + quality) and returns the
 * compressed bytes. Falls back to the original bytes when compression fails
 * or would not make the file smaller.
 */
async function compressImage(
  localUri: string,
  contentType: ImageType,
  originalBytes: number,
  bucket: ImageBucket = 'avatars',
): Promise<{ bytes: ArrayBuffer; contentType: ImageType } | null> {
  const maxDim = BUCKET_MAX_DIMENSION[bucket] ?? 800;
  const size = await readImageSize(localUri);
  const longestSide = size ? Math.max(size.width, size.height) : 0;
  const needsResize = longestSide > maxDim;
  if (!needsResize && originalBytes <= COMPRESS_THRESHOLD_BYTES) return null;

  try {
    const actions: Action[] = needsResize && size
      ? [size.width >= size.height
          ? { resize: { width: maxDim } }
          : { resize: { height: maxDim } }]
      : [];
    const { manipulateAsync, SaveFormat } = await import('expo-image-manipulator');
    const result = await manipulateAsync(localUri, actions, {
      compress: contentType === 'image/png' ? 1 : COMPRESS_QUALITY,
      format: contentType === 'image/png'
        ? SaveFormat.PNG
        : contentType === 'image/webp'
          ? SaveFormat.WEBP
          : SaveFormat.JPEG,
    });
    const response = await fetch(result.uri);
    if (!response.ok) return null;
    const buffer = await response.arrayBuffer();
    if (buffer.byteLength > 0 && buffer.byteLength < originalBytes) {
      return { bytes: buffer, contentType };
    }
  } catch (error) {
    console.warn('[storage] Image compression failed, uploading original:', error);
  }
  return null;
}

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
  const original = await response.arrayBuffer();
  const originalBytes = original.byteLength;

  let image: ArrayBuffer = original;
  let finalType: ImageType = contentType;
  const compressed = await compressImage(localUri, contentType, originalBytes, bucket);
  if (compressed) {
    image = compressed.bytes;
    finalType = compressed.contentType;
  }

  // The user asked for a size log before every upload: original vs uploaded.
  console.log(
    `[storage] ${bucket} upload: original=${formatBytes(originalBytes)} ` +
    `reduced=${formatBytes(image.byteLength)} ` +
    `(${Math.round((image.byteLength / originalBytes) * 100)}% of original)`,
  );

  const maxBytes = bucket === 'post-images' ? 3 * 1024 * 1024 : 2 * 1024 * 1024;
  if (image.byteLength > maxBytes) throw new Error(`Choose an image smaller than ${bucket === 'post-images' ? '3' : '2'} MB.`);

  const suffix = Math.random().toString(36).slice(2, 8);
  const path = `${ownerId}/${Date.now()}-${suffix}.${EXTENSION[finalType]}`;
  const { error } = await supabase.storage.from(bucket).upload(path, image, {
    contentType: finalType,
    upsert: true,
  });
  if (error) throw error;
  return path;
}

/** Private buckets require a short-lived URL; RLS still controls who can request it. */
const signedUrlCache = new Map<string, { url: string; expiresAt: number }>();
// Signed URLs are bearer-style capabilities for private buckets: never keep them
// readable after the user signs out.
registerSessionCacheReset(() => { signedUrlCache.clear(); });

export async function getImageUrl(bucket: ImageBucket, path: string, expiresIn = 3600): Promise<string | null> {
  if (!isSupabaseConfigured || !path) return null;
  const lifetime = Math.min(Math.max(Math.trunc(expiresIn), 60), 3600);
  const cacheKey = `${bucket}:${path}`;
  const cached = signedUrlCache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now() + 60_000) return cached.url;
  const { data, error } = await supabase.storage.from(bucket).createSignedUrl(path, lifetime);
  if (error) throw error;
  // Keep the same URL for almost the full lifetime so the platform image
  // cache hits instead of re-downloading on every screen visit.
  signedUrlCache.set(cacheKey, { url: data.signedUrl, expiresAt: Date.now() + lifetime * 1000 - 120_000 });
  return data.signedUrl;
}
