-- Direct conversations started from the Players and User chat filters.
alter table public.conversations drop constraint if exists conversations_kind_check;
alter table public.conversations add constraint conversations_kind_check
  check (kind in ('match', 'team', 'direct'));
alter table public.conversations drop constraint if exists conversations_check;
alter table public.conversations add constraint conversations_check
  check (
    (kind = 'match' and match_id is not null and team_id is null)
    or (kind = 'team' and team_id is not null and match_id is null)
    or (kind = 'direct' and match_id is null and team_id is null)
  );

create table if not exists public.direct_conversation_pairs (
  user_low uuid not null references public.profiles(id) on delete cascade,
  user_high uuid not null references public.profiles(id) on delete cascade,
  conversation_id uuid not null unique references public.conversations(id) on delete cascade,
  primary key (user_low, user_high),
  check (user_low < user_high)
);
alter table public.direct_conversation_pairs enable row level security;
revoke all on public.direct_conversation_pairs from anon, authenticated;

create or replace function public.start_direct_chat(p_user_id uuid)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := private.require_user(true);
  v_low uuid;
  v_high uuid;
  v_conversation_id uuid;
begin
  if p_user_id is null or p_user_id = v_uid then perform private.fail('validation', 400); end if;
  if not private.can_see_profile(p_user_id) then perform private.fail('not_found', 404); end if;
  if not private.is_verified_user() then perform private.fail('verify_account', 403); end if;

  v_low := least(v_uid, p_user_id);
  v_high := greatest(v_uid, p_user_id);
  perform pg_advisory_xact_lock(hashtextextended(v_low::text || ':' || v_high::text, 0));

  select conversation_id into v_conversation_id
    from public.direct_conversation_pairs
   where user_low = v_low and user_high = v_high;
  if v_conversation_id is null then
    insert into public.conversations (kind) values ('direct') returning id into v_conversation_id;
    insert into public.direct_conversation_pairs (user_low, user_high, conversation_id)
      values (v_low, v_high, v_conversation_id);
    insert into public.conversation_members (conversation_id, user_id)
      values (v_conversation_id, v_uid), (v_conversation_id, p_user_id);
  end if;
  return v_conversation_id;
end;
$$;
revoke all on function public.start_direct_chat(uuid) from public, anon;
grant execute on function public.start_direct_chat(uuid) to authenticated;

create or replace function private.can_post_in(p_conv uuid)
returns boolean
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v uuid := auth.uid();
  c public.conversations%rowtype;
  m public.matches%rowtype;
begin
  if v is null or not private.is_verified_user() then return false; end if;
  select * into c from public.conversations where id = p_conv;
  if not found or not private.is_conv_member(p_conv, v) then return false; end if;
  if c.kind = 'team' then
    return exists (select 1 from public.teams where id = c.team_id and status = 'active');
  end if;
  if c.kind = 'direct' then
    return not exists (
      select 1 from public.conversation_members cm
       where cm.conversation_id = p_conv and cm.user_id <> v
         and private.is_blocked_between(v, cm.user_id)
    );
  end if;
  select * into m from public.matches where id = c.match_id;
  if not found or m.status = 'cancelled' then return false; end if;
  return not exists (
    select 1 from public.conversation_members cm
     where cm.conversation_id = p_conv and cm.user_id <> v
       and private.is_blocked_between(v, cm.user_id)
  );
end;
$$;

create or replace function public.list_my_chats(p_q text default null, p_limit int default 30, p_offset int default 0)
returns table (conversation_id uuid, kind text, title text, match_id uuid, team_id uuid, starts_at timestamptz,
               last_body text, last_at timestamptz, last_sender text, unread_count int, muted boolean)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare v_uid uuid := private.require_user();
begin
  return query
  select * from (
    select c.id, c.kind,
           case c.kind when 'team' then t.name when 'direct' then coalesce(other_user.display_name, 'Direct chat')
             else coalesce(opp.name, 'Match chat') end as title,
           c.match_id, c.team_id, m.starts_at,
           lm.body, coalesce(lm.created_at, c.created_at) as last_at, lm.display_name,
           (select count(*)::int from public.messages x where x.conversation_id = c.id
               and x.created_at > cm.last_read_at and x.sender_id <> v_uid and x.deleted_at is null),
           cm.muted
      from public.conversation_members cm
      join public.conversations c on c.id = cm.conversation_id
      left join public.teams t on t.id = c.team_id
      left join public.matches m on m.id = c.match_id
      left join lateral (select tm.team_id from public.team_members tm
                          where tm.user_id = v_uid and tm.team_id in (m.team_a, m.team_b) limit 1) mine on true
      left join public.teams opp on opp.id = case when mine.team_id = m.team_a then m.team_b else m.team_a end
      left join lateral (select p.display_name from public.conversation_members other_cm
                           join public.profiles p on p.id = other_cm.user_id
                          where other_cm.conversation_id = c.id and other_cm.user_id <> v_uid limit 1) other_user on true
      left join lateral (select ms.body, ms.created_at, p.display_name from public.messages ms
                           join public.profiles p on p.id = ms.sender_id
                          where ms.conversation_id = c.id order by ms.id desc limit 1) lm on true
     where cm.user_id = v_uid
  ) q
  where p_q is null or q.title ilike '%' || private.like_escape(left(p_q, 40)) || '%' escape '\'
  order by q.last_at desc
  limit least(greatest(coalesce(p_limit, 30), 1), 50) offset least(greatest(coalesce(p_offset, 0), 0), 1000);
end;
$$;

notify pgrst, 'reload schema';
