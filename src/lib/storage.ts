import type { Action } from 'expo-image-manipulator';
import { Image, Platform } from 'react-native';
import { supabase, isSupabaseConfigured } from './supabase';
import { canUploadTeamMedia } from './storage-permissions';

export type ImageBucket = 'avatars' | 'profile-covers' | 'team-logos' | 'team-covers' | 'post-images';
export type ImageType = 'image/jpeg' | 'image/png' | 'image/webp';

const EXTENSION: Record<ImageType, string> = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
};

// Cloudinary configuration.
// SECURE BY DEFAULT: uploads are signed unless EXPO_PUBLIC_CLOUDINARY_SIGNED_UPLOAD
// is explicitly set to 'false'. Signed uploads route authorization through the
// `sign-cloudinary-upload` Edge Function so API secrets never ship to clients and a
// modified client cannot bypass the server-fixed folder/format/owner checks.
// To opt back into unsigned uploads (e.g. local dev without the Edge Function), set
// EXPO_PUBLIC_CLOUDINARY_SIGNED_UPLOAD=false AND provide EXPO_PUBLIC_CLOUDINARY_UPLOAD_PRESET.
const CLOUD_NAME = process.env.EXPO_PUBLIC_CLOUDINARY_CLOUD_NAME?.trim() ?? '';
const UPLOAD_PRESET = process.env.EXPO_PUBLIC_CLOUDINARY_UPLOAD_PRESET?.trim() ?? '';
const USE_SIGNED_UPLOAD = process.env.EXPO_PUBLIC_CLOUDINARY_SIGNED_UPLOAD !== 'false';

// Namespace prefix so NSL assets stay isolated on the Cloudinary account that is
// shared with Postgram and Merokitab. The database stores paths as `<uuid>/<file>`
// (enforced by the avatar_path / logo_path / image_path CHECK constraints), so this
// prefix is applied only to the Cloudinary *folder* and the *delivery URL* — never to
// the value persisted in Supabase. The `sign-cloudinary-upload` Edge Function must use
// the same prefix (env CLOUDINARY_FOLDER_PREFIX, default `nsl`) or signed uploads will
// land outside the path getImageUrl reconstructs.
const FOLDER_PREFIX = (process.env.EXPO_PUBLIC_CLOUDINARY_FOLDER_PREFIX?.trim() || 'nsl').replace(/^\/+|\/+$/g, '');

export const isCloudinaryConfigured =
  Boolean(CLOUD_NAME && (USE_SIGNED_UPLOAD || UPLOAD_PRESET)) &&
  !/your[_ -]?(cloud|upload)|placeholder/i.test(`${CLOUD_NAME} ${USE_SIGNED_UPLOAD ? '' : UPLOAD_PRESET}`);

// Compress JPEG/WebP, resize according to image bucket purpose.
// On 2G networks, smaller dimension limits and high-efficiency compression prevent upload timeouts.
const BUCKET_MAX_DIMENSION: Record<ImageBucket, number> = {
  avatars: 400,
  'profile-covers': 1080,
  'team-logos': 400,
  'team-covers': 1080,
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
 * Re-encodes the local image smaller (resize + quality). Returns the compressed
 * file URI, byte count and content type, or null when compression would not
 * make the file smaller (in which case the original is uploaded as-is).
 */
async function compressImage(
  localUri: string,
  contentType: ImageType,
  originalBytes: number,
  bucket: ImageBucket = 'avatars',
): Promise<{ uri: string; bytes: ArrayBuffer; contentType: ImageType } | null> {
  // expo-image-manipulator has no native module on web.
  if (Platform.OS === 'web') return null;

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
      return { uri: result.uri, bytes: buffer, contentType };
    }
  } catch (error) {
    console.warn('[storage] Image compression failed, uploading original:', error);
  }
  return null;
}

type SignedUploadParams = {
  signature: string;
  timestamp: number;
  apiKey: string;
  cloudName: string;
  folder: string;
  publicId: string;
  allowedFormats: string;
  overwrite?: boolean;
};

/** Builds a multipart body for a Cloudinary upload (signed or unsigned), cross-platform. */
async function buildCloudinaryForm(
  sourceUri: string,
  filename: string,
  finalType: ImageType,
  folder: string,
  publicId: string,
  signed?: SignedUploadParams,
): Promise<FormData> {
  const form = new FormData();
  if (Platform.OS === 'web') {
    const blob = await (await fetch(sourceUri)).blob();
    form.append('file', blob, filename);
  } else {
    // React Native streams the file from disk by URI — no base64 memory blowup.
    form.append('file', { uri: sourceUri, name: filename, type: finalType } as any);
  }
  if (signed) {
    form.append('api_key', signed.apiKey);
    form.append('timestamp', String(signed.timestamp));
    form.append('signature', signed.signature);
    form.append('allowed_formats', signed.allowedFormats);
    form.append('folder', signed.folder);
    form.append('public_id', signed.publicId);
    // Must match the `overwrite=false` parameter signed by sign-cloudinary-upload.
    form.append('overwrite', String(signed.overwrite ?? false));
  } else {
    form.append('upload_preset', UPLOAD_PRESET);
    form.append('folder', folder);
    form.append('public_id', publicId);
  }
  return form;
}

/**
 * Uploads an image to Cloudinary and returns the owner-scoped path
 * (`<ownerId>/<timestamp>-<suffix>.<ext>`). The path format deliberately matches
 * the existing database CHECK constraints (Supabase-style `<uuid>/<file>`), so
 * `profiles.avatar_path`, `teams.logo_path` and `team_posts.image_path` keep
 * accepting it with no schema migration.
 */
export async function uploadImage(
  bucket: ImageBucket,
  ownerId: string,
  localUri: string,
  contentType: ImageType,
): Promise<string> {
  if (!isSupabaseConfigured) throw new Error('Supabase is not configured.');
  if (!isCloudinaryConfigured) throw new Error('Cloudinary is not configured.');
  if (!(contentType in EXTENSION)) throw new Error('Choose a JPEG, PNG, or WebP image.');
  if (!/^[0-9a-f-]{36}$/i.test(ownerId)) throw new Error('The image owner is invalid.');
  const { data: { user }, error: authError } = await supabase.auth.getUser();
  if (authError || !user) throw new Error('Sign in before uploading an image.');
  if (bucket === 'avatars' || bucket === 'profile-covers') {
    if (ownerId !== user.id) {
  throw new Error(
    bucket === 'avatars'
      ? 'You can only upload your own avatar.'
      : 'You can only upload images to your own profile.',
  );
}
  } else {
    const { data: teamAccess, error: teamAccessError } = await supabase.rpc('get_team_profile', { p_team_id: ownerId });
    if (teamAccessError || !canUploadTeamMedia(
      bucket === 'team-logos' ? 'team-logo' : bucket === 'team-covers' ? 'team-cover' : 'team-post',
      teamAccess,
    )) {
      throw new Error('You do not have permission to upload images for this team.');
    }
  }

  const response = await fetch(localUri);
  if (!response.ok) throw new Error('Could not read the selected image.');
  const original = await response.arrayBuffer();
  const originalBytes = original.byteLength;

  const compressed = await compressImage(localUri, contentType, originalBytes, bucket);
  const sourceUri = compressed ? compressed.uri : localUri;
  const finalType = compressed ? compressed.contentType : contentType;
  const uploadedBytes = compressed ? compressed.bytes.byteLength : originalBytes;

  const pct = originalBytes > 0 ? Math.round((uploadedBytes / originalBytes) * 100) : 100;
  if (__DEV__) {
    console.log(
      `[storage] ${bucket} upload: original=${formatBytes(originalBytes)} ` +
      `reduced=${formatBytes(uploadedBytes)} ` +
      `(${pct}% of original)`,
    );
  }

  const maxBytes = bucket === 'post-images' ? 3 * 1024 * 1024 : 2 * 1024 * 1024;
  if (uploadedBytes > maxBytes) throw new Error(`Choose an image smaller than ${bucket === 'post-images' ? '3' : '2'} MB.`);

  const suffix = Math.random().toString(36).slice(2, 8);
  const publicId = `${Date.now()}-${suffix}`;
  const filename = `${publicId}.${EXTENSION[finalType]}`;

  let signed: SignedUploadParams | undefined;
  let uploadCloudName = CLOUD_NAME;
  if (USE_SIGNED_UPLOAD) {
    const { data: signData, error: signError } = await supabase.functions.invoke<SignedUploadParams>(
      'sign-cloudinary-upload',
      { body: { bucket, ownerId, publicId } },
    );
    if (signError || !signData?.signature) {
      throw new Error('Could not authorize image upload. Please try again.');
    }
    signed = signData;
    uploadCloudName = signData.cloudName || CLOUD_NAME;
  }

  const form = await buildCloudinaryForm(sourceUri, filename, finalType, `${FOLDER_PREFIX}/${ownerId}`, publicId, signed);
  const uploadResponse = await fetch(
    `https://api.cloudinary.com/v1_1/${uploadCloudName}/image/upload`,
    { method: 'POST', body: form },
  );
  const payload = await uploadResponse.json().catch(() => null);
  if (!uploadResponse.ok || !payload || payload.error) {
    const detail = payload?.error?.message ?? `Cloudinary returned ${uploadResponse.status}`;
    throw new Error(`Image upload failed: ${detail}`);
  }

  // Return the owner-scoped path that the DB constraints already accept.
  return `${ownerId}/${filename}`;
}

/**
 * Cloudinary assets are public and addressable, so the delivery URL is stable.
 * Kept async (call sites chain `.catch()` and `await`) so no call site changes.
 */
export async function getImageUrl(bucket: ImageBucket, path: string): Promise<string | null> {
  if (!isCloudinaryConfigured || !path) return null;
  // f_auto serves WebP/AVIF to supporting clients and q_auto auto-compresses —
  // the biggest bandwidth/decode win on the app's 2G target, with no call-site change.
  return `https://res.cloudinary.com/${CLOUD_NAME}/image/upload/f_auto,q_auto/${FOLDER_PREFIX}/${path}`;
}
