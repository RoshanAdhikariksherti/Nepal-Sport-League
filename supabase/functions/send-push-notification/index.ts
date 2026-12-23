// Delivers push notifications via the Expo Push Notification service.
// Validates recipient device tokens, enforces user notification preferences
// from user_settings, and prunes unregistered tokens.
import { createClient } from 'npm:@supabase/supabase-js@2';

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, apikey, content-type, x-client-info, x-csrf-token, x-requested-with',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...cors, 'Content-Type': 'application/json' },
  });
}

interface PushRequest {
  user_id?: string;
  user_ids?: string[];
  title: string;
  body: string;
  data?: Record<string, unknown>;
  kind?: string;
}

Deno.serve(async (request) => {
  if (request.method === 'OPTIONS') return new Response(null, { headers: cors });
  if (request.method !== 'POST') return json({ error: 'method_not_allowed' }, 405);

  const supabaseUrl = Deno.env.get('SUPABASE_URL');
  const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  const anonKey = Deno.env.get('SUPABASE_ANON_KEY');
  if (!supabaseUrl || !serviceKey || !anonKey) {
    console.error('send-push-notification is missing service-role configuration.');
    return json({ error: 'service_unavailable' }, 503);
  }

  let body: PushRequest;
  try {
    body = await request.json();
  } catch {
    return json({ error: 'invalid_json' }, 400);
  }

  const userIds: string[] = [];
  if (body.user_id && typeof body.user_id === 'string') {
    userIds.push(body.user_id);
  }
  if (Array.isArray(body.user_ids)) {
    for (const id of body.user_ids) {
      if (typeof id === 'string' && !userIds.includes(id)) {
        userIds.push(id);
      }
    }
  }

  if (
    userIds.length === 0 ||
    userIds.length > 100 ||
    !body.title ||
    typeof body.title !== 'string' ||
    (body.body !== undefined && typeof body.body !== 'string')
  ) {
    return json({ error: 'invalid_notification_request' }, 400);
  }

  const authorization = request.headers.get('Authorization');
  if (!authorization?.startsWith('Bearer ')) return json({ error: 'unauthenticated' }, 401);
  if (authorization.slice('Bearer '.length).trim() === serviceKey) {
    return json({ error: 'user_access_token_required' }, 401);
  }

  const admin = createClient(supabaseUrl, serviceKey, { auth: { persistSession: false } });
  const callerClient = createClient(supabaseUrl, anonKey, {
    global: { headers: { Authorization: authorization } },
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data: callerData, error: callerError } = await callerClient.auth.getUser();
  if (callerError || !callerData.user) return json({ error: 'unauthenticated' }, 401);
  const callerId = callerData.user.id;

  if (userIds.some((userId) => userId !== callerId)) {
    const { data: isAdmin, error: adminError } = await callerClient.rpc('am_i_platform_admin');
    if (adminError || isAdmin !== true) return json({ error: 'forbidden' }, 403);
  }

  // Filter users by notification preferences
  const { data: settingsList, error: settingsError } = await admin
    .from('user_settings')
    .select('user_id, notify_push, notify_reminders, notify_team_requests, notify_chat')
    .in('user_id', userIds);

  if (settingsError) {
    console.error('Failed to load user notification preferences:', settingsError);
    return json({ error: 'failed_to_load_notification_preferences' }, 503);
  }

  const settingsMap = new Map((settingsList ?? []).map((s) => [s.user_id, s]));

  const kind = body.kind ?? 'general';
  const eligibleUserIds = userIds.filter((uid) => {
    const s = settingsMap.get(uid);
    if (!s) return true; // Default to true if no custom settings record
    if (s.notify_push === false) return false;

    if (['join_request', 'team_request', 'member_joined', 'spot_request', 'invite_accepted', 'invite_declined'].includes(kind)) {
      if (s.notify_team_requests === false) return false;
    }
    if (['match_reminder', 'reminder'].includes(kind)) {
      if (s.notify_reminders === false) return false;
    }
    if (['chat_message', 'direct_message', 'message'].includes(kind)) {
      if (s.notify_chat === false) return false;
    }
    return true;
  });

  if (eligibleUserIds.length === 0) {
    return json({ sent: false, reason: 'notifications_disabled_by_preferences' });
  }

  // Load active device tokens for eligible users
  const { data: tokens, error: tokensError } = await admin
    .from('device_tokens')
    .select('id, user_id, token, platform')
    .in('user_id', eligibleUserIds);

  if (tokensError) {
    console.error('Failed to fetch device tokens:', tokensError);
    return json({ error: 'failed_to_fetch_tokens' }, 500);
  }

  const tokenRows = tokens ?? [];
  if (tokenRows.length === 0) {
    return json({ sent: false, reason: 'no_registered_device_tokens' });
  }

  if (!body.title.trim() || body.title.length > 120 || (body.body?.length ?? 0) > 300) {
    return json({ error: 'invalid_notification_content' }, 400);
  }

  const notificationData = body.data ?? {};
  if (JSON.stringify(notificationData).length > 4096) {
    return json({ error: 'notification_data_too_large' }, 400);
  }

  // Prepare Expo push messages
  const messages = tokenRows
    .filter((row) => row.token && (row.token.startsWith('ExponentPushToken[') || row.token.startsWith('ExpoPushToken[')))
    .map((row) => ({
      to: row.token,
      sound: 'default',
      title: body.title,
      body: body.body ?? '',
      data: { ...notificationData, kind },
      priority: 'high',
      channelId: 'default',
    }));

  if (messages.length === 0) {
    return json({ sent: false, reason: 'no_valid_expo_push_tokens' });
  }

  // Send to Expo Push Service in batches of 100
  const invalidTokens: string[] = [];
  let sentCount = 0;

  for (let i = 0; i < messages.length; i += 100) {
    const batch = messages.slice(i, i + 100);
    try {
      const expoRes = await fetch('https://exp.host/--/api/v2/push/send', {
        method: 'POST',
        headers: {
          Accept: 'application/json',
          'Accept-encoding': 'gzip, deflate',
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(batch),
        signal: AbortSignal.timeout(15_000),
      });

      if (!expoRes.ok) {
        console.error('Expo push server responded with status:', expoRes.status);
        continue;
      }

      const expoData = await expoRes.json();
      const tickets = Array.isArray(expoData?.data) ? expoData.data : [];

      tickets.forEach((ticket: { status: string; details?: { error?: string } }, index: number) => {
        if (ticket.status === 'ok') {
          sentCount++;
        } else if (ticket.details?.error === 'DeviceNotRegistered') {
          invalidTokens.push(batch[index].to);
        }
      });
    } catch (err) {
      console.error('Error dispatching push batch to Expo:', err);
    }
  }

  // Clean up invalid/unregistered tokens
  if (invalidTokens.length > 0) {
    await admin.from('device_tokens').delete().in('token', invalidTokens);
  }

  // HTTP success from the function must mean Expo accepted at least one
  // notification ticket, not merely that a batch was attempted.
  if (sentCount === 0) return json({ error: 'push_delivery_failed' }, 502);

  return json({
    sent: true,
    sentCount,
    totalAttempted: messages.length,
    prunedInvalidTokens: invalidTokens.length,
  });
});
