-- Store the provider's actual name on the profile created by Supabase Auth.
-- Google commonly supplies full_name/name; some providers split it into
-- given_name and family_name. Keep username/email out of the public name.
create or replace function private.auth_user_name(p_metadata jsonb)
returns text
language sql
immutable
set search_path = ''
as $$
  select nullif(btrim(coalesce(
    nullif(btrim(p_metadata ->> 'full_name'), ''),
    nullif(btrim(p_metadata ->> 'name'), ''),
    nullif(btrim(p_metadata ->> 'display_name'), ''),
    nullif(btrim(concat_ws(' ',
      nullif(btrim(p_metadata ->> 'given_name'), ''),
      nullif(btrim(p_metadata ->> 'family_name'), '')
    )), '')
  )), '');
$$;
revoke all on function private.auth_user_name(jsonb) from public, anon, authenticated;

create or replace function private.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare v_name text;
begin
  v_name := private.clean_name(coalesce(private.auth_user_name(new.raw_user_meta_data), ''));
  insert into public.profiles (id, display_name, email_verified, phone_verified)
  values (new.id, v_name, new.email_confirmed_at is not null, new.phone_confirmed_at is not null)
  on conflict (id) do nothing;
  insert into public.user_settings (user_id) values (new.id) on conflict do nothing;
  insert into public.player_stats (user_id) values (new.id) on conflict do nothing;
  return new;
end;
$$;

-- Repair only generated placeholder names. Never replace a name a user chose.
update public.profiles p
   set display_name = private.clean_name(private.auth_user_name(u.raw_user_meta_data))
  from auth.users u
 where u.id = p.id
   and p.display_name ~ '^Player [0-9]{4}$'
   and private.auth_user_name(u.raw_user_meta_data) is not null;
