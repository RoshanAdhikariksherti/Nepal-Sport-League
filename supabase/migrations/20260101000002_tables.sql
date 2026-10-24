-- =====================================================================
-- NSL - 0002 tables
-- Every table: RLS enabled in 0004. Constraints here are the last line of
-- defence (the RPCs validate first and return friendly codes).
-- =====================================================================

-- ---------------- sports (static catalogue) ----------------
create table public.sports (
  id               smallint primary key,
  slug             text not null unique check (slug ~ '^[a-z0-9_]{2,30}$'),
  name             text not null,
  min_team_size    smallint not null check (min_team_size between 1 and 30),
  max_team_size    smallint not null check (max_team_size between 1 and 30),
  default_team_size smallint not null,
  check (min_team_size <= default_team_size and default_team_size <= max_team_size)
);
insert into public.sports (id, slug, name, min_team_size, max_team_size, default_team_size) values
  (1, 'cricket',    'Cricket',    5, 15, 11),
  (2, 'futsal',     'Futsal',     3,  8,  5),
  (3, 'football',   'Football',   5, 15, 11),
  (4, 'basketball', 'Basketball', 3,  8,  5),
  (5, 'volleyball', 'Volleyball', 3, 12,  6);

-- ---------------- profiles ----------------
-- id equals auth.users.id but is NOT a foreign key on purpose: when an auth user is
-- deleted we anonymise the profile and keep history (matches, ratings) intact.
create table public.profiles (
  id             uuid primary key,
  display_name   text not null check (private.is_clean_text(display_name, 2, 40)),
  avatar_path    text,
  bio            text check (private.is_clean_opt(bio, 280)),
  is_public      boolean not null default true,
  discoverable   boolean not null default false,
  status         text not null default 'active' check (status in ('active', 'suspended', 'deleted')),
  email_verified boolean not null default false,
  phone_verified boolean not null default false,
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now(),
  constraint avatar_path_own_folder check (
    avatar_path is null
    or (avatar_path ~ '^[0-9a-f-]{36}/[A-Za-z0-9._-]{1,80}\.(jpg|jpeg|png|webp)$'
        and split_part(avatar_path, '/', 1) = id::text)
  )
);
create trigger profiles_touch before update on public.profiles
  for each row execute function private.touch_updated_at();

create table public.profile_areas (
  user_id    uuid primary key references public.profiles(id) on delete cascade,
  area_label text not null check (private.is_clean_text(area_label, 2, 60)),
  show_area  boolean not null default true
);

-- Exact-ish location is never exposed to other users (no policy, no grant).
create table private.user_home (
  user_id uuid primary key references public.profiles(id) on delete cascade,
  lat     numeric(5,2) not null check (lat between -90 and 90),
  lng     numeric(5,2) not null check (lng between -180 and 180)
);
alter table private.user_home enable row level security;
revoke all on private.user_home from public, anon, authenticated;

create table public.user_settings (
  user_id               uuid primary key references public.profiles(id) on delete cascade,
  language              text not null default 'en' check (language in ('en', 'ne')),
  notify_push           boolean not null default true,
  notify_reminders      boolean not null default true,
  notify_team_requests  boolean not null default true,
  notify_chat           boolean not null default true,
  updated_at            timestamptz not null default now()
);
create trigger user_settings_touch before update on public.user_settings
  for each row execute function private.touch_updated_at();

create table public.player_sports (
  user_id  uuid not null references public.profiles(id) on delete cascade,
  sport_id smallint not null references public.sports(id),
  skill    text not null check (skill in ('beginner', 'intermediate', 'pro')),
  primary key (user_id, sport_id)
);

-- System-maintained numbers. Clients can only read them.
create table public.player_stats (
  user_id        uuid primary key references public.profiles(id) on delete cascade,
  matches_played int not null default 0 check (matches_played >= 0),
  wins           int not null default 0 check (wins >= 0),
  losses         int not null default 0 check (losses >= 0),
  draws          int not null default 0 check (draws >= 0),
  late_cancels   int not null default 0 check (late_cancels >= 0),
  r_count        int not null default 0 check (r_count >= 0),
  skill_sum      int not null default 0,
  teamwork_sum   int not null default 0,
  punctuality_sum int not null default 0,
  sportsmanship_sum int not null default 0,
  skill_avg numeric(3,2) generated always as (case when r_count = 0 then null else round(skill_sum::numeric / r_count, 2) end) stored,
  teamwork_avg numeric(3,2) generated always as (case when r_count = 0 then null else round(teamwork_sum::numeric / r_count, 2) end) stored,
  punctuality_avg numeric(3,2) generated always as (case when r_count = 0 then null else round(punctuality_sum::numeric / r_count, 2) end) stored,
  sportsmanship_avg numeric(3,2) generated always as (case when r_count = 0 then null else round(sportsmanship_sum::numeric / r_count, 2) end) stored,
  rating_avg numeric(3,2) generated always as (case when r_count = 0 then null else round((skill_sum + teamwork_sum + punctuality_sum + sportsmanship_sum)::numeric / (4 * r_count), 2) end) stored,
  reliability_pct numeric(5,1) generated always as (case when matches_played + late_cancels = 0 then null else round(100.0 * matches_played / (matches_played + late_cancels), 1) end) stored
);

-- ---------------- grounds ----------------
create table public.grounds (
  id         uuid primary key default gen_random_uuid(),
  name       text not null check (private.is_clean_text(name, 2, 80)),
  area_label text check (private.is_clean_opt(area_label, 60)),
  lat        numeric(8,5) not null check (lat between -90 and 90),
  lng        numeric(8,5) not null check (lng between -180 and 180),
  verified   boolean not null default false,
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now()
);
create index grounds_geo on public.grounds (lat, lng);

-- ---------------- teams ----------------
create table public.teams (
  id         uuid primary key default gen_random_uuid(),
  name       text not null check (private.is_clean_text(name, 3, 40)),
  sport_id   smallint not null references public.sports(id),
  logo_path  text,
  home_area  text not null check (private.is_clean_text(home_area, 2, 60)),
  home_lat   numeric(5,2) check (home_lat between -90 and 90),
  home_lng   numeric(5,2) check (home_lng between -180 and 180),
  about      text check (private.is_clean_opt(about, 280)),
  team_size  smallint not null check (team_size between 2 and 30),
  is_public  boolean not null default true,
  status     text not null default 'active' check (status in ('active', 'deleted')),
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  constraint logo_path_own_folder check (
    logo_path is null
    or (logo_path ~ '^[0-9a-f-]{36}/[A-Za-z0-9._-]{1,80}\.(jpg|jpeg|png|webp)$'
        and split_part(logo_path, '/', 1) = id::text)
  )
);
create unique index teams_name_unique on public.teams (lower(name)) where status = 'active';
create index teams_sport on public.teams (sport_id) where status = 'active';
create trigger teams_touch before update on public.teams
  for each row execute function private.touch_updated_at();

create table public.team_members (
  team_id   uuid not null references public.teams(id) on delete cascade,
  user_id   uuid not null references public.profiles(id) on delete cascade,
  role      text not null default 'player' check (role in ('captain', 'vice_captain', 'player')),
  position  text check (private.is_clean_opt(position, 30)),
  joined_at timestamptz not null default now(),
  primary key (team_id, user_id)
);
create unique index team_one_captain on public.team_members (team_id) where role = 'captain';
create unique index team_one_vice on public.team_members (team_id) where role = 'vice_captain';
create index team_members_user on public.team_members (user_id);

create table public.team_stats (
  team_id     uuid primary key references public.teams(id) on delete cascade,
  played      int not null default 0 check (played >= 0),
  won         int not null default 0 check (won >= 0),
  lost        int not null default 0 check (lost >= 0),
  draw        int not null default 0 check (draw >= 0),
  late_cancels int not null default 0 check (late_cancels >= 0),
  r_count     int not null default 0 check (r_count >= 0),
  r_sum       int not null default 0,
  rating_avg  numeric(3,2) generated always as (case when r_count = 0 then null else round(r_sum::numeric / r_count, 2) end) stored
);

create table public.team_join_requests (
  id         uuid primary key default gen_random_uuid(),
  team_id    uuid not null references public.teams(id) on delete cascade,
  user_id    uuid not null references public.profiles(id) on delete cascade,
  message    text check (private.is_clean_opt(message, 200)),
  status     text not null default 'pending' check (status in ('pending', 'accepted', 'declined', 'cancelled')),
  created_at timestamptz not null default now(),
  decided_by uuid references public.profiles(id) on delete set null,
  decided_at timestamptz
);
create unique index join_request_one_pending on public.team_join_requests (team_id, user_id) where status = 'pending';
create index join_requests_team on public.team_join_requests (team_id, status);

create table public.team_invites (
  id         uuid primary key default gen_random_uuid(),
  team_id    uuid not null references public.teams(id) on delete cascade,
  created_by uuid references public.profiles(id) on delete set null,
  code_hash  bytea not null unique,
  expires_at timestamptz not null,
  max_uses   smallint not null default 10 check (max_uses between 1 and 50),
  uses       smallint not null default 0 check (uses >= 0),
  revoked    boolean not null default false,
  created_at timestamptz not null default now()
);

-- ---------------- challenges / matches ----------------
create table public.challenges (
  id               uuid primary key default gen_random_uuid(),
  team_id          uuid not null references public.teams(id) on delete cascade,
  created_by       uuid references public.profiles(id) on delete set null,
  sport_id         smallint not null references public.sports(id),
  ground_id        uuid references public.grounds(id) on delete set null,
  ground_name      text not null check (private.is_clean_text(ground_name, 2, 80)),
  lat              numeric(8,5) not null check (lat between -90 and 90),
  lng              numeric(8,5) not null check (lng between -180 and 180),
  starts_at        timestamptz not null,
  players_per_side smallint not null check (players_per_side between 2 and 22),
  skill            text not null check (skill in ('beginner', 'intermediate', 'pro')),
  notes            text check (private.is_clean_opt(notes, 200)),
  status           text not null default 'open' check (status in ('open', 'confirmed', 'cancelled', 'expired')),
  accepted_request_id uuid,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now()
);
create index challenges_open on public.challenges (starts_at) where status = 'open';
create index challenges_geo on public.challenges (lat, lng) where status = 'open';
create index challenges_team on public.challenges (team_id, status);
create trigger challenges_touch before update on public.challenges
  for each row execute function private.touch_updated_at();

create table public.challenge_requests (
  id           uuid primary key default gen_random_uuid(),
  challenge_id uuid not null references public.challenges(id) on delete cascade,
  team_id      uuid not null references public.teams(id) on delete cascade,
  requested_by uuid references public.profiles(id) on delete set null,
  message      text check (private.is_clean_opt(message, 200)),
  status       text not null default 'pending' check (status in ('pending', 'accepted', 'declined', 'withdrawn')),
  created_at   timestamptz not null default now(),
  decided_at   timestamptz,
  unique (challenge_id, team_id)
);
create index challenge_requests_team on public.challenge_requests (team_id);

create table public.matches (
  id               uuid primary key default gen_random_uuid(),
  challenge_id     uuid not null unique references public.challenges(id) on delete restrict,
  sport_id         smallint not null references public.sports(id),
  team_a           uuid not null references public.teams(id) on delete restrict,
  team_b           uuid not null references public.teams(id) on delete restrict,
  ground_name      text not null,
  starts_at        timestamptz not null,
  players_per_side smallint not null check (players_per_side between 2 and 22),
  status           text not null default 'scheduled' check (status in ('scheduled', 'awaiting_result', 'completed', 'cancelled', 'disputed')),
  cancelled_by     uuid references public.profiles(id) on delete set null,
  cancel_reason    text check (private.is_clean_opt(cancel_reason, 200)),
  completed_at     timestamptz,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  check (team_a <> team_b)
);
create index matches_team_a on public.matches (team_a, status);
create index matches_team_b on public.matches (team_b, status);
create trigger matches_touch before update on public.matches
  for each row execute function private.touch_updated_at();

create table public.match_players (
  match_id uuid not null references public.matches(id) on delete cascade,
  user_id  uuid not null references public.profiles(id) on delete cascade,
  team_id  uuid not null references public.teams(id) on delete restrict,
  source   text not null default 'team' check (source in ('team', 'spot')),
  position text check (private.is_clean_opt(position, 30)),
  added_at timestamptz not null default now(),
  primary key (match_id, user_id)
);
create index match_players_user on public.match_players (user_id);

create table public.match_time_proposals (
  id         uuid primary key default gen_random_uuid(),
  match_id   uuid not null references public.matches(id) on delete cascade,
  proposed_by uuid references public.profiles(id) on delete set null,
  proposed_by_team uuid not null references public.teams(id) on delete cascade,
  starts_at  timestamptz not null,
  note       text check (private.is_clean_opt(note, 200)),
  status     text not null default 'pending' check (status in ('pending', 'accepted', 'declined', 'withdrawn')),
  created_at timestamptz not null default now()
);
create unique index time_proposal_one_pending on public.match_time_proposals (match_id) where status = 'pending';

-- Open spots ("players needed"). Match basics are copied so the opposing team stays hidden.
create table public.spot_posts (
  id         uuid primary key default gen_random_uuid(),
  match_id   uuid not null references public.matches(id) on delete cascade,
  team_id    uuid not null references public.teams(id) on delete cascade,
  sport_id   smallint not null references public.sports(id),
  starts_at  timestamptz not null,
  ground_name text not null,
  positions  text[] not null default '{}' check (cardinality(positions) <= 8),
  spots      smallint not null check (spots between 0 and 11),
  note       text check (private.is_clean_opt(note, 200)),
  status     text not null default 'open' check (status in ('open', 'filled', 'closed')),
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now()
);
create unique index spot_one_open on public.spot_posts (match_id, team_id) where status = 'open';
create index spot_open on public.spot_posts (starts_at) where status = 'open';

create table public.spot_requests (
  id           uuid primary key default gen_random_uuid(),
  spot_post_id uuid not null references public.spot_posts(id) on delete cascade,
  user_id      uuid not null references public.profiles(id) on delete cascade,
  position     text check (private.is_clean_opt(position, 30)),
  message      text check (private.is_clean_opt(message, 200)),
  status       text not null default 'pending' check (status in ('pending', 'accepted', 'declined', 'withdrawn')),
  created_at   timestamptz not null default now(),
  unique (spot_post_id, user_id)
);

-- ---------------- results & ratings ----------------
create table public.match_results (
  match_id          uuid primary key references public.matches(id) on delete cascade,
  submitted_by_team uuid not null references public.teams(id) on delete restrict,
  submitted_by      uuid references public.profiles(id) on delete set null,
  a_primary         int  not null check (a_primary between 0 and 9999),
  a_secondary       int  check (a_secondary between 0 and 99),
  b_primary         int  not null check (b_primary between 0 and 9999),
  b_secondary       int  check (b_secondary between 0 and 99),
  winner            text not null check (winner in ('team_a', 'team_b', 'draw', 'no_result')),
  notes             text check (private.is_clean_opt(notes, 200)),
  status            text not null default 'pending' check (status in ('pending', 'confirmed', 'disputed')),
  attempts          smallint not null default 1 check (attempts between 1 and 3),
  responded_by      uuid references public.profiles(id) on delete set null,
  responded_at      timestamptz,
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now()
);
create trigger match_results_touch before update on public.match_results
  for each row execute function private.touch_updated_at();

create table public.player_ratings (
  id          uuid primary key default gen_random_uuid(),
  match_id    uuid not null references public.matches(id) on delete cascade,
  rater_id    uuid not null references public.profiles(id) on delete restrict,
  ratee_id    uuid not null references public.profiles(id) on delete restrict,
  skill       smallint not null check (skill between 1 and 5),
  teamwork    smallint not null check (teamwork between 1 and 5),
  punctuality smallint not null check (punctuality between 1 and 5),
  sportsmanship smallint not null check (sportsmanship between 1 and 5),
  comment     text check (private.is_clean_opt(comment, 280)),
  hidden      boolean not null default false,
  created_at  timestamptz not null default now(),
  unique (match_id, rater_id, ratee_id),
  check (rater_id <> ratee_id)
);
create index player_ratings_ratee on public.player_ratings (ratee_id, created_at desc);

create table public.team_ratings (
  id         uuid primary key default gen_random_uuid(),
  match_id   uuid not null references public.matches(id) on delete cascade,
  rater_id   uuid not null references public.profiles(id) on delete restrict,
  team_id    uuid not null references public.teams(id) on delete restrict,
  stars      smallint not null check (stars between 1 and 5),
  comment    text check (private.is_clean_opt(comment, 280)),
  hidden     boolean not null default false,
  created_at timestamptz not null default now(),
  unique (match_id, rater_id, team_id)
);
create index team_ratings_team on public.team_ratings (team_id, created_at desc);

-- ---------------- team posts ----------------
create table public.team_posts (
  id         uuid primary key default gen_random_uuid(),
  team_id    uuid not null references public.teams(id) on delete cascade,
  author_id  uuid references public.profiles(id) on delete set null,
  kind       text not null check (kind in ('announcement', 'result', 'looking')),
  body       text not null check (private.is_clean_text(body, 1, 1000)),
  like_count int not null default 0 check (like_count >= 0),
  created_at timestamptz not null default now(),
  deleted_at timestamptz
);
create index team_posts_team on public.team_posts (team_id, created_at desc) where deleted_at is null;

create table public.team_post_likes (
  post_id    uuid not null references public.team_posts(id) on delete cascade,
  user_id    uuid not null references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (post_id, user_id)
);

-- ---------------- chat ----------------
create table public.conversations (
  id         uuid primary key default gen_random_uuid(),
  kind       text not null check (kind in ('match', 'team')),
  match_id   uuid unique references public.matches(id) on delete cascade,
  team_id    uuid unique references public.teams(id) on delete cascade,
  created_at timestamptz not null default now(),
  check ((kind = 'match' and match_id is not null and team_id is null)
      or (kind = 'team'  and team_id  is not null and match_id is null))
);

create table public.conversation_members (
  conversation_id uuid not null references public.conversations(id) on delete cascade,
  user_id         uuid not null references public.profiles(id) on delete cascade,
  last_read_at    timestamptz not null default now(),
  muted           boolean not null default false,
  primary key (conversation_id, user_id)
);
create index conversation_members_user on public.conversation_members (user_id);

create table public.messages (
  id              bigint generated always as identity primary key,
  conversation_id uuid not null references public.conversations(id) on delete cascade,
  sender_id       uuid not null references public.profiles(id) on delete cascade,
  body            text not null check (private.is_clean_text(body, 1, 2000)),
  created_at      timestamptz not null default now(),
  deleted_at      timestamptz
);
create index messages_conv on public.messages (conversation_id, id desc);

-- ---------------- notifications / devices ----------------
create table public.notifications (
  id         bigint generated always as identity primary key,
  user_id    uuid not null references public.profiles(id) on delete cascade,
  kind       text not null check (kind ~ '^[a-z_]{3,40}$'),
  title      text not null check (char_length(title) between 1 and 120),
  body       text not null check (char_length(body) between 0 and 300),
  data       jsonb not null default '{}'::jsonb check (pg_column_size(data) <= 1024),
  read_at    timestamptz,
  created_at timestamptz not null default now()
);
create index notifications_user on public.notifications (user_id, id desc);

create table public.device_tokens (
  id           uuid primary key default gen_random_uuid(),
  user_id      uuid not null references public.profiles(id) on delete cascade,
  token        text not null unique check (char_length(token) between 20 and 300),
  platform     text not null check (platform in ('ios', 'android', 'web')),
  created_at   timestamptz not null default now(),
  last_seen_at timestamptz not null default now()
);
create index device_tokens_user on public.device_tokens (user_id);

-- ---------------- safety ----------------
create table public.blocks (
  blocker_id uuid not null references public.profiles(id) on delete cascade,
  blocked_id uuid not null references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (blocker_id, blocked_id),
  check (blocker_id <> blocked_id)
);
create index blocks_blocked on public.blocks (blocked_id);

create table public.reports (
  id          uuid primary key default gen_random_uuid(),
  reporter_id uuid not null references public.profiles(id) on delete cascade,
  target_type text not null check (target_type in ('user', 'team', 'message', 'post', 'challenge', 'rating')),
  target_id   text not null check (char_length(target_id) between 1 and 64),
  reason      text not null check (reason in ('spam', 'abuse', 'fake', 'unsafe', 'other')),
  details     text check (private.is_clean_opt(details, 500)),
  status      text not null default 'open' check (status in ('open', 'reviewing', 'closed')),
  created_at  timestamptz not null default now()
);
create unique index report_one_open on public.reports (reporter_id, target_type, target_id) where status = 'open';
