-- Keep a history of all verified phone numbers per account and prevent a
-- verified number from being attached to more than one account.
create table if not exists public.user_verified_phones (
  phone_e164 text primary key check (phone_e164 ~ '^\+[1-9][0-9]{7,14}$'),
  user_id uuid not null references public.profiles(id),
  verified_at timestamptz not null default now(),
  unique (user_id, phone_e164)
);

alter table public.user_verified_phones enable row level security;
revoke all on table public.user_verified_phones from public, anon, authenticated;
grant select on table public.user_verified_phones to authenticated;
drop policy if exists user_verified_phones_read_own on public.user_verified_phones;
create policy user_verified_phones_read_own
  on public.user_verified_phones for select to authenticated
  using (user_id = auth.uid());

-- Backfill already confirmed Supabase Auth phone numbers.
insert into public.user_verified_phones (phone_e164, user_id, verified_at)
select '+' || private.norm_phone(u.phone), u.id, coalesce(u.phone_confirmed_at, now())
  from auth.users u
 where u.phone is not null
   and u.phone_confirmed_at is not null
   and private.norm_phone(u.phone) is not null
on conflict (phone_e164) do nothing;

create or replace function private.record_verified_phone()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare v_phone text;
begin
  if new.phone is null or new.phone_confirmed_at is null then return new; end if;
  v_phone := '+' || private.norm_phone(new.phone);
  if v_phone is null then return new; end if;

  insert into public.user_verified_phones (phone_e164, user_id, verified_at)
  values (v_phone, new.id, new.phone_confirmed_at)
  on conflict (phone_e164) do update
    set verified_at = excluded.verified_at
    where public.user_verified_phones.user_id = excluded.user_id;

  if not found then
    raise exception using
      errcode = '23505',
      message = 'phone_exists',
      detail = 'This phone number is already verified on another account.';
  end if;
  return new;
end;
$$;
revoke all on function private.record_verified_phone() from public, anon, authenticated;

drop trigger if exists record_verified_auth_phone on auth.users;
create trigger record_verified_auth_phone
  after insert or update of phone, phone_confirmed_at on auth.users
  for each row execute function private.record_verified_phone();

create or replace function private.release_deleted_user_phones()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  delete from public.user_verified_phones where user_id = old.id;
  return old;
end;
$$;
revoke all on function private.release_deleted_user_phones() from public, anon, authenticated;

drop trigger if exists release_deleted_auth_user_phones on auth.users;
create trigger release_deleted_auth_user_phones
  after delete on auth.users
  for each row execute function private.release_deleted_user_phones();
