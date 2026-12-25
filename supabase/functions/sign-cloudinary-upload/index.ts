// Generates a short-lived Cloudinary upload signature for authenticated users.
// Enforces owner-scoped avatar uploads and team-role checks server-side so
// CLOUDINARY_API_SECRET never leaves Supabase Edge Function secrets.
import { createClient } from 'npm:@supabase/supabase-js@2';

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, apikey, content-type, x-client-info, x-csrf-token, x-requested-with',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

const VALID_BUCKETS = new Set(['avatars', 'profile-covers', 'team-logos', 'team-covers', 'post-images']);
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const PUBLIC_ID_RE = /^[0-9]{10,16}-[a-z0-9]{4,12}$/i;
const ALLOWED_FORMATS = 'jpg,jpeg,png,webp';

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...cors, 'Content-Type': 'application/json' },
  });
}

function canUploadTeamMedia(
  kind: 'team-logo' | 'team-cover' | 'team-post',
  access: { my_role?: string | null; is_platform_admin?: boolean } | null,
): boolean {
  if (!access) return false;
  if (access.is_platform_admin) return true;
  const role = access.my_role;
  if (kind === 'team-logo' || kind === 'team-cover') return role === 'captain' || role === 'admin';
  return role === 'captain' || role === 'vice_captain' || role === 'admin';
}

async function sha1Hex(input: string): Promise<string> {
  const bytes = new TextEncoder().encode(input);
  const digest = await crypto.subtle.digest('SHA-1', bytes);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

Deno.serve(async (request) => {
  if (request.method === 'OPTIONS') return new Response(null, { headers: cors });
  if (request.method !== 'POST') return json({ error: 'method_not_allowed' }, 405);

  const authorization = request.headers.get('Authorization');
  if (!authorization?.startsWith('Bearer ')) return json({ error: 'unauthenticated' }, 401);

  const supabaseUrl = Deno.env.get('SUPABASE_URL');
  const anonKey = Deno.env.get('SUPABASE_ANON_KEY');
  const cloudName = Deno.env.get('CLOUDINARY_CLOUD_NAME')?.trim();
  const apiKey = Deno.env.get('CLOUDINARY_API_KEY')?.trim();
  const apiSecret = Deno.env.get('CLOUDINARY_API_SECRET')?.trim();

  if (!supabaseUrl || !anonKey || !cloudName || !apiKey || !apiSecret) {
    return json({ error: 'cloudinary_signing_not_configured' }, 503);
  }

  let body: { bucket?: unknown; ownerId?: unknown; publicId?: unknown };
  try {
    body = await request.json();
  } catch {
    return json({ error: 'invalid_json' }, 400);
  }

  const bucket = typeof body.bucket === 'string' ? body.bucket.trim() : '';
  const ownerId = typeof body.ownerId === 'string' ? body.ownerId.trim() : '';
  const publicId = typeof body.publicId === 'string' ? body.publicId.trim() : '';

  if (!VALID_BUCKETS.has(bucket) || !UUID_RE.test(ownerId) || !PUBLIC_ID_RE.test(publicId)) {
    return json({ error: 'validation_failed' }, 400);
  }

  const userClient = createClient(supabaseUrl, anonKey, {
    global: { headers: { Authorization: authorization } },
    auth: { persistSession: false, autoRefreshToken: false },
  });

  const { data: userData, error: userError } = await userClient.auth.getUser();
  const user = userData.user;
  if (userError || !user) return json({ error: 'unauthenticated' }, 401);

  if (bucket === 'avatars' || bucket === 'profile-covers') {
    if (ownerId !== user.id) return json({ error: 'forbidden' }, 403);
  } else {
    const { data: teamAccess, error: teamAccessError } = await userClient.rpc('get_team_profile', {
      p_team_id: ownerId,
    });
    const kind = bucket === 'team-logos' ? 'team-logo' : bucket === 'team-covers' ? 'team-cover' : 'team-post';
    if (teamAccessError || !canUploadTeamMedia(kind, teamAccess as { my_role?: string | null; is_platform_admin?: boolean } | null)) {
      return json({ error: 'forbidden' }, 403);
    }
  }

  const timestamp = Math.floor(Date.now() / 1000);
  // Must match the client FOLDER_PREFIX (src/lib/storage.ts) so the delivery URL
  // reconstructed by getImageUrl points at the signed upload location. Env
  // CLOUDINARY_FOLDER_PREFIX defaults to `nsl` to isolate NSL on the shared account.
  const folderPrefix = (Deno.env.get('CLOUDINARY_FOLDER_PREFIX')?.trim() || 'nsl').replace(/^\/+|\/+$/g, '');
  const folder = `${folderPrefix}/${ownerId}`;

  // Cloudinary signature parameters must be sorted alphabetically.
  const paramsToSign = `allowed_formats=${ALLOWED_FORMATS}&folder=${folder}&public_id=${publicId}&timestamp=${timestamp}`;
  const signature = await sha1Hex(paramsToSign + apiSecret);

  return json({
    signature,
    timestamp,
    apiKey,
    cloudName,
    folder,
    publicId,
    allowedFormats: ALLOWED_FORMATS,
  });
});
