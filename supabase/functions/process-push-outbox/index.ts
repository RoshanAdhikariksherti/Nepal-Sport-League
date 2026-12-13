// Claims and drains pending rows from public.notification_outbox, then delivers
// them through Expo Push API. A database lease prevents overlapping invocations
// from sending the same row concurrently; schedule this function with a secret.
import { createClient } from 'npm:@supabase/supabase-js@2';

type OutboxRow = {
  id: string;
  user_id: string;
  kind: string;
  title: string;
  body: string;
  data: Record<string, unknown> | null;
  attempts: number | null;
  claim_token: string;
};

type DeviceToken = { user_id: string; token: string };
type UserSettings = {
  user_id: string;
  notify_push: boolean | null;
  notify_reminders: boolean | null;
  notify_team_requests: boolean | null;
  notify_chat: boolean | null;
};
type ExpoTicket = { status?: string; details?: { error?: string } };

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

function constantTimeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i += 1) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

Deno.serve(async (request) => {
  if (request.method !== 'POST') return json({ error: 'method_not_allowed' }, 405);

  const supabaseUrl = Deno.env.get('SUPABASE_URL');
  const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  const cronSecret = Deno.env.get('PUSH_OUTBOX_CRON_SECRET');
  if (!supabaseUrl || !serviceKey) {
    return json({ error: 'service_unavailable' }, 503);
  }

  const authHeader = request.headers.get('Authorization') ?? '';
  const bearer = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
  const authorized =
    (Boolean(cronSecret) && Boolean(bearer) && constantTimeEqual(bearer, cronSecret!)) ||
    constantTimeEqual(bearer, serviceKey);
  if (!authorized) return json({ error: 'unauthorized' }, 401);

  const admin = createClient(supabaseUrl, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  // Claim in a single SKIP LOCKED transaction. The migration makes this RPC
  // executable only by service_role and reclaims abandoned leases after 5 min.
  const { data: claimed, error: claimError } = await admin.rpc('claim_notification_outbox', {
    p_limit: 10,
  });
  if (claimError) return json({ error: 'outbox_claim_failed' }, 503);

  const claimTokens = new Map<string, string>(
    (claimed ?? []).map((row: { id: string; claim_token: string }) => [row.id, row.claim_token]),
  );
  const claimedIds = [...claimTokens.keys()];
  if (claimedIds.length === 0) {
    return json({ processed: 0, sent: 0, skipped: 0, failed: 0 });
  }

  const { data: rows, error: fetchError } = await admin
    .from('notification_outbox')
    .select('id, user_id, kind, title, body, data, attempts, claim_token')
    .in('id', claimedIds);
  if (fetchError || !rows) return json({ error: 'outbox_read_failed' }, 503);
  const ownedRows = (rows as OutboxRow[]).filter((row) => claimTokens.get(row.id) === row.claim_token);
  if (ownedRows.length === 0) {
    return json({ processed: 0, sent: 0, skipped: 0, failed: 0 });
  }

  const userIds = [...new Set(ownedRows.map((row) => row.user_id))];
  const [tokenResult, settingsResult] = await Promise.all([
    admin.from('device_tokens').select('user_id, token').in('user_id', userIds),
    admin
      .from('user_settings')
      .select('user_id, notify_push, notify_reminders, notify_team_requests, notify_chat')
      .in('user_id', userIds),
  ]);
  if (tokenResult.error || settingsResult.error || !tokenResult.data || !settingsResult.data) {
    // Leave claimed rows leased; they become eligible again when the lease expires.
    return json({ error: 'notification_configuration_read_failed' }, 503);
  }

  const tokenMap = new Map<string, string[]>();
  for (const tokenRow of tokenResult.data as DeviceToken[]) {
    const list = tokenMap.get(tokenRow.user_id) ?? [];
    list.push(tokenRow.token);
    tokenMap.set(tokenRow.user_id, list);
  }

  const settingsMap = new Map<string, UserSettings>();
  for (const settings of settingsResult.data as UserSettings[]) {
    settingsMap.set(settings.user_id, settings);
  }

  const persistStatus = async (
    row: OutboxRow,
    status: 'sent' | 'skipped' | 'failed' | 'pending',
    values: Record<string, unknown> = {},
  ): Promise<boolean> => {
    const { data, error } = await admin
      .from('notification_outbox')
      .update({
        ...values,
        status,
        claimed_at: null,
        claim_token: null,
        next_attempt_at: status === 'pending' ? (values.next_attempt_at ?? null) : null,
        processed_at: status === 'pending' ? null : new Date().toISOString(),
      })
      .eq('id', row.id)
      .eq('claim_token', row.claim_token)
      .select('id');
    return !error && Array.isArray(data) && data.length === 1;
  };

  const retry = async (row: OutboxRow, reason: string): Promise<boolean> => {
    const attempts = (row.attempts ?? 0) + 1;
    const status = attempts >= 3 ? 'failed' : 'pending';
    const backoffMs = 60_000 * Math.pow(2, attempts - 1);
    const nextAttemptAt = status === 'pending' ? new Date(Date.now() + backoffMs).toISOString() : null;
    return persistStatus(row, status, {
      attempts,
      last_error: reason,
      next_attempt_at: nextAttemptAt,
    });
  };

  let sent = 0;
  let skipped = 0;
  let failed = 0;

  for (const row of ownedRows) {
    const settings = settingsMap.get(row.user_id);
    const userTokens = tokenMap.get(row.user_id) ?? [];
    const kind = row.kind;
    const enabled =
      settings?.notify_push !== false &&
      (!(kind === 'match_reminder' || kind === 'reminder') || settings?.notify_reminders !== false) &&
      (!['join_request', 'team_request', 'member_joined', 'spot_request', 'invite_accepted', 'invite_declined'].includes(kind) ||
        settings?.notify_team_requests !== false) &&
      (!['chat_message', 'direct_message', 'message'].includes(kind) || settings?.notify_chat !== false);

    if (!enabled || userTokens.length === 0) {
      if (await persistStatus(row, 'skipped')) skipped += 1;
      else failed += 1;
      continue;
    }

    const messages = userTokens
      .filter((token) => token.startsWith('ExponentPushToken[') || token.startsWith('ExpoPushToken['))
      .map((to) => ({
        to,
        sound: 'default',
        title: row.title,
        body: row.body,
        data: { kind: row.kind, ...(row.data ?? {}) },
        priority: 'high',
        channelId: 'default',
      }));

    if (messages.length === 0) {
      if (await persistStatus(row, 'skipped', { last_error: 'no_valid_expo_push_tokens' })) skipped += 1;
      else failed += 1;
      continue;
    }

    try {
      const response = await fetch('https://exp.host/--/api/v2/push/send', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify(messages),
        signal: AbortSignal.timeout(15_000),
      });
      if (!response.ok) {
        if (await retry(row, `expo_http_${response.status}`)) failed += 1;
        else failed += 1;
        continue;
      }

      const payload: { data?: ExpoTicket[] } = await response.json();
      const tickets = Array.isArray(payload.data) ? payload.data : [];
      const accepted = tickets.some((ticket) => ticket.status === 'ok');

      for (let index = 0; index < tickets.length && index < messages.length; index += 1) {
        if (tickets[index].status === 'error' && tickets[index].details?.error === 'DeviceNotRegistered') {
          const { error } = await admin.from('device_tokens').delete().eq('token', messages[index].to);
          if (error) console.error('Failed to remove an invalid push token.');
        }
      }

      if (!accepted) {
        if (await retry(row, 'expo_ticket_rejected')) failed += 1;
        else failed += 1;
        continue;
      }

      if (await persistStatus(row, 'sent', { last_error: null })) sent += 1;
      else failed += 1;
    } catch {
      if (await retry(row, 'expo_transport_error')) failed += 1;
      else failed += 1;
    }
  }

  return json({ processed: ownedRows.length, sent, skipped, failed });
});
