-- =====================================================================
-- NSL - Honour notification preference bits on server
-- Updates private.notify to respect user_settings notification columns
-- (notify_push, notify_reminders, notify_team_requests, notify_chat).
-- =====================================================================

create or replace function private.notify(
  p_user uuid,
  p_kind text,
  p_title text,
  p_body text,
  p_data jsonb default '{}'::jsonb
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_settings record;
begin
  if p_user is null or p_user = auth.uid() then return; end if;
  if not exists (select 1 from public.profiles where id = p_user and status = 'active') then
    return;
  end if;

  select notify_push, notify_reminders, notify_team_requests, notify_chat
    into v_settings
    from public.user_settings
   where user_id = p_user;

  if found then
    -- Master push notification toggle
    if coalesce(v_settings.notify_push, true) is false then
      return;
    end if;

    -- Team & join requests
    if p_kind in ('join_request', 'team_request', 'member_joined', 'spot_request', 'invite_accepted', 'invite_declined')
       and coalesce(v_settings.notify_team_requests, true) is false then
      return;
    end if;

    -- Match reminders
    if p_kind in ('match_reminder', 'reminder')
       and coalesce(v_settings.notify_reminders, true) is false then
      return;
    end if;

    -- Direct and team chat messages
    if p_kind in ('chat_message', 'direct_message', 'message')
       and coalesce(v_settings.notify_chat, true) is false then
      return;
    end if;
  end if;

  insert into public.notifications(user_id, kind, title, body, data)
  values (p_user, p_kind, left(p_title, 120), left(coalesce(p_body, ''), 300), coalesce(p_data, '{}'::jsonb));
end;
$$;
