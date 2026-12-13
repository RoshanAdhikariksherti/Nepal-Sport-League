-- =====================================================================
-- NSL - Community, Official Sports Clubs, Coach Role, Team Recruitment,
-- and Tournament Organizer Team Connection (Growth Loop)
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1. Coach role in team_members
-- ---------------------------------------------------------------------
ALTER TABLE public.team_members DROP CONSTRAINT IF EXISTS team_members_role_check;
ALTER TABLE public.team_members
  ADD CONSTRAINT team_members_role_check
  CHECK (role IN ('admin', 'captain', 'vice_captain', 'coach', 'player'));

CREATE OR REPLACE FUNCTION private.is_team_admin(p_team uuid, p_user uuid DEFAULT auth.uid())
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.team_members
     WHERE team_id = p_team
       AND user_id = p_user
       AND role IN ('admin', 'captain', 'vice_captain', 'coach')
  )
$$;

CREATE OR REPLACE FUNCTION private.notify_team_admins(
  p_team uuid, p_kind text, p_title text, p_body text, p_data jsonb DEFAULT '{}'::jsonb
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE r record;
BEGIN
  FOR r IN
    SELECT user_id FROM public.team_members
     WHERE team_id = p_team
       AND role IN ('admin', 'captain', 'vice_captain', 'coach')
  LOOP
    PERFORM private.notify(r.user_id, p_kind, p_title, p_body, p_data);
  END LOOP;
END;
$$;

CREATE OR REPLACE FUNCTION public.set_member_role(p_team_id uuid, p_user_id uuid, p_role text)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE v_uid uuid := private.require_user(true); t public.teams%rowtype;
BEGIN
  SELECT * INTO t FROM public.teams WHERE id = p_team_id AND status = 'active' FOR UPDATE;
  IF NOT FOUND THEN PERFORM private.fail('not_found', 404); END IF;
  IF NOT private.is_team_captain(p_team_id, v_uid) THEN PERFORM private.fail('forbidden', 403); END IF;
  IF p_role NOT IN ('admin', 'vice_captain', 'coach', 'player') THEN PERFORM private.fail('validation', 400); END IF;
  IF p_user_id IS NULL OR p_user_id = v_uid THEN PERFORM private.fail('validation', 400); END IF;
  IF NOT private.is_team_member(p_team_id, p_user_id) THEN PERFORM private.fail('not_found', 404); END IF;
  IF p_role = 'vice_captain' THEN
    UPDATE public.team_members SET role = 'player' WHERE team_id = p_team_id AND role = 'vice_captain';
  END IF;
  UPDATE public.team_members SET role = p_role WHERE team_id = p_team_id AND user_id = p_user_id;
  PERFORM private.notify(
    p_user_id,
    'role_changed',
    'Your team role changed',
    'You are now ' || replace(p_role, '_', ' ') || ' of ' || t.name || '.',
    jsonb_build_object('team_id', p_team_id, 'role', p_role)
  );
  PERFORM private.audit('member_role', 'team', p_team_id::text, jsonb_build_object('user', p_user_id, 'role', p_role));
END;
$$;
GRANT EXECUTE ON FUNCTION public.set_member_role(uuid, uuid, text) TO authenticated;

CREATE OR REPLACE FUNCTION public.get_team_squad(p_team_id uuid)
RETURNS TABLE (
  user_id uuid, display_name text, avatar_path text, role text,
  "position" text, matches_played int, rating_avg numeric
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  PERFORM private.require_user();
  IF NOT private.can_view_team(p_team_id) THEN PERFORM private.fail('not_found', 404); END IF;
  RETURN QUERY
  SELECT CASE WHEN private.can_see_profile(tm.user_id) THEN tm.user_id END,
         CASE WHEN private.can_see_profile(tm.user_id) THEN p.display_name ELSE 'Private player' END,
         CASE WHEN private.can_see_profile(tm.user_id) THEN p.avatar_path END,
         tm.role, tm.position, s.matches_played, s.rating_avg
    FROM public.team_members tm
    JOIN public.profiles p ON p.id = tm.user_id
    LEFT JOIN public.player_stats s ON s.user_id = tm.user_id
   WHERE tm.team_id = p_team_id
   ORDER BY CASE tm.role
              WHEN 'admin' THEN 0
              WHEN 'captain' THEN 0
              WHEN 'coach' THEN 1
              WHEN 'vice_captain' THEN 2
              ELSE 3
            END,
            tm.joined_at;
END;
$$;

-- ---------------------------------------------------------------------
-- 2. Official Sports Clubs presence on public.teams
-- ---------------------------------------------------------------------
ALTER TABLE public.teams
  ADD COLUMN IF NOT EXISTS entity_type text NOT NULL DEFAULT 'team' CHECK (entity_type IN ('team', 'club')),
  ADD COLUMN IF NOT EXISTS is_official boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS founded_year smallint CHECK (founded_year IS NULL OR founded_year BETWEEN 1900 AND 2100),
  ADD COLUMN IF NOT EXISTS website text CHECK (private.is_clean_opt(website, 120));

CREATE OR REPLACE FUNCTION public.set_team_club_profile(
  p_team_id uuid,
  p_entity_type text,
  p_is_official boolean DEFAULT true,
  p_founded_year smallint DEFAULT null,
  p_website text DEFAULT null
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_uid uuid := private.require_user(true);
  v_website text := private.v_opt_text(p_website, 120);
BEGIN
  IF p_entity_type NOT IN ('team', 'club') THEN PERFORM private.fail('validation', 400); END IF;
  IF p_founded_year IS NOT NULL AND (p_founded_year < 1900 OR p_founded_year > 2100) THEN
    PERFORM private.fail('validation', 400);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.teams WHERE id = p_team_id AND status = 'active') THEN
    PERFORM private.fail('not_found', 404);
  END IF;
  IF NOT private.is_team_captain(p_team_id, v_uid) AND NOT private.is_platform_admin() THEN
    PERFORM private.fail('forbidden', 403);
  END IF;
  UPDATE public.teams
     SET entity_type = p_entity_type,
         is_official = CASE WHEN p_entity_type = 'club' THEN COALESCE(p_is_official, true) ELSE false END,
         founded_year = CASE WHEN p_entity_type = 'club' THEN p_founded_year ELSE null END,
         website = CASE WHEN p_entity_type = 'club' THEN v_website ELSE null END
   WHERE id = p_team_id;
  PERFORM private.audit('team_club_profile', 'team', p_team_id::text, jsonb_build_object('entity_type', p_entity_type));
END;
$$;
GRANT EXECUTE ON FUNCTION public.set_team_club_profile(uuid, text, boolean, smallint, text) TO authenticated;

CREATE OR REPLACE FUNCTION public.get_team_profile(p_team_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE v_uid uuid := private.require_user(); t public.teams%rowtype; v jsonb;
BEGIN
  IF NOT private.can_view_team(p_team_id) THEN PERFORM private.fail('not_found', 404); END IF;
  SELECT * INTO t FROM public.teams WHERE id = p_team_id;
  SELECT jsonb_build_object(
    'id', t.id, 'name', t.name, 'slug', t.slug, 'sport_id', t.sport_id, 'skill', t.skill, 'home_area', t.home_area,
    'home_ground', t.home_ground, 'logo_path', t.logo_path, 'logo_updated_at', t.logo_updated_at, 'about', t.about,
    'team_size', t.team_size, 'is_public', t.is_public,
    'entity_type', t.entity_type, 'is_official', t.is_official, 'founded_year', t.founded_year, 'website', t.website,
    'members', private.team_member_count(t.id), 'is_full', private.team_member_count(t.id) >= t.team_size,
    'admin_name', (SELECT CASE WHEN private.can_see_profile(tm.user_id) THEN p.display_name ELSE 'Admin' END
                     FROM public.team_members tm JOIN public.profiles p ON p.id = tm.user_id
                    WHERE tm.team_id = t.id AND tm.role IN ('admin', 'captain')
                    ORDER BY CASE tm.role WHEN 'admin' THEN 0 ELSE 1 END, tm.joined_at LIMIT 1),
    'stats', (SELECT to_jsonb(x) FROM (SELECT played, won, lost, draw, rating_avg, r_count, sportsmanship_avg, punctuality_avg,
                                              skill_avg, reliability_pct FROM public.team_stats WHERE team_id = t.id) x),
    'looking_for', (SELECT coalesce(jsonb_agg(DISTINCT pos), '[]'::jsonb) FROM public.spot_posts sp, unnest(sp.positions) pos
                     WHERE sp.team_id = t.id AND sp.status = 'open' AND sp.starts_at > now()),
    'posts', (SELECT coalesce(jsonb_agg(q), '[]'::jsonb) FROM (
                SELECT tp.id, tp.kind, tp.body, tp.image_path, tp.like_count, tp.created_at,
                       CASE WHEN private.can_see_profile(tp.author_id) THEN pa.display_name ELSE 'Admin' END AS author_name,
                       EXISTS (SELECT 1 FROM public.team_post_likes l WHERE l.post_id = tp.id AND l.user_id = v_uid) AS liked
                  FROM public.team_posts tp LEFT JOIN public.profiles pa ON pa.id = tp.author_id
                 WHERE tp.team_id = t.id AND tp.deleted_at IS NULL ORDER BY tp.created_at DESC LIMIT 10) q),
    'my_role', private.team_role(t.id, v_uid),
    'is_platform_admin', private.is_platform_admin(),
    'my_join_request', (SELECT r.status FROM public.team_join_requests r WHERE r.team_id = t.id AND r.user_id = v_uid AND r.status = 'pending')
  ) INTO v;
  RETURN v;
END;
$$;

DROP FUNCTION IF EXISTS public.search_teams(text, smallint, text, numeric, numeric, numeric, text, int, int);
CREATE OR REPLACE FUNCTION public.search_teams(
  p_q text DEFAULT null, p_sport smallint DEFAULT null, p_skill text DEFAULT null,
  p_lat numeric DEFAULT null, p_lng numeric DEFAULT null, p_radius_km numeric DEFAULT null,
  p_sort text DEFAULT 'top', p_limit int DEFAULT 20, p_offset int DEFAULT 0,
  p_entity_type text DEFAULT null
)
RETURNS TABLE (
  id uuid, name text, slug text, sport_id smallint, skill text, home_area text, logo_path text, team_size smallint,
  members int, rating_avg numeric, r_count int, reliability_pct numeric, distance_km numeric, is_full boolean,
  my_membership text, entity_type text, is_official boolean, founded_year smallint, total_count bigint
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  WITH q AS (
    SELECT t.id, t.name, t.slug, t.sport_id, t.skill, t.home_area, t.logo_path, t.team_size,
           (SELECT count(*)::int FROM public.team_members tm WHERE tm.team_id = t.id) AS members,
           s.rating_avg, s.r_count, s.reliability_pct,
           CASE WHEN p_lat IS NULL OR p_lng IS NULL OR t.home_lat IS NULL THEN NULL ELSE private.km(p_lat, p_lng, t.home_lat, t.home_lng) END AS dist,
           CASE WHEN private.is_team_member(t.id) THEN 'member'
                WHEN EXISTS (SELECT 1 FROM public.team_join_requests r WHERE r.team_id = t.id AND r.user_id = auth.uid() AND r.status = 'pending') THEN 'pending' END AS mem,
           t.entity_type, t.is_official, t.founded_year
      FROM public.teams t LEFT JOIN public.team_stats s ON s.team_id = t.id
     WHERE t.status = 'active' AND t.is_public
       AND (p_sport IS NULL OR t.sport_id = p_sport)
       AND (p_skill IS NULL OR t.skill = p_skill)
       AND (p_entity_type IS NULL OR t.entity_type = p_entity_type)
       AND (p_q IS NULL OR t.name ILIKE '%' || private.like_escape(left(p_q, 40)) || '%' ESCAPE '\')
  )
  SELECT q.id, q.name, q.slug, q.sport_id, q.skill, q.home_area, q.logo_path, q.team_size, q.members, q.rating_avg, q.r_count,
         q.reliability_pct, q.dist, q.members >= q.team_size, q.mem, q.entity_type, q.is_official, q.founded_year, count(*) OVER ()
    FROM q
   WHERE p_radius_km IS NULL OR q.dist IS NULL OR q.dist <= least(greatest(p_radius_km, 1), 100)
   ORDER BY CASE WHEN p_sort = 'distance' THEN q.dist END ASC NULLS LAST,
            CASE WHEN p_sort = 'name' THEN q.name END ASC,
            q.is_official DESC,
            q.rating_avg DESC NULLS LAST, q.r_count DESC, q.name
   LIMIT least(greatest(coalesce(p_limit, 20), 1), 50) OFFSET least(greatest(coalesce(p_offset, 0), 0), 1000)
$$;
GRANT EXECUTE ON FUNCTION public.search_teams(text, smallint, text, numeric, numeric, numeric, text, int, int, text) TO authenticated, anon;

-- ---------------------------------------------------------------------
-- 3. Team Recruitment Posts (general squad recruitment)
-- ---------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.team_recruitments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  team_id uuid NOT NULL REFERENCES public.teams(id) ON DELETE CASCADE,
  sport_id smallint NOT NULL REFERENCES public.sports(id),
  created_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  title text NOT NULL CHECK (private.is_clean_text(title, 3, 80)),
  positions text[] NOT NULL DEFAULT '{}',
  min_skill text NOT NULL DEFAULT 'any' CHECK (min_skill IN ('any', 'beginner', 'intermediate', 'pro')),
  area text CHECK (private.is_clean_opt(area, 60)),
  description text CHECK (private.is_clean_opt(description, 400)),
  status text NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'closed')),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS team_recruitments_open_idx ON public.team_recruitments (sport_id, created_at DESC) WHERE status = 'open';
ALTER TABLE public.team_recruitments ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS team_recruitments_read ON public.team_recruitments;
CREATE POLICY team_recruitments_read ON public.team_recruitments
  FOR SELECT TO authenticated, anon
  USING (
    status = 'open'
    AND EXISTS (SELECT 1 FROM public.teams t WHERE t.id = team_id AND t.status = 'active' AND (t.is_public OR private.is_team_member(t.id)))
  );

CREATE OR REPLACE FUNCTION public.create_team_recruitment(
  p_team_id uuid,
  p_title text,
  p_positions text[] DEFAULT '{}',
  p_min_skill text DEFAULT 'any',
  p_area text DEFAULT null,
  p_description text DEFAULT null
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_uid uuid := private.require_user(true);
  v_title text := private.v_text(p_title, 3, 80);
  v_area text := private.v_opt_text(p_area, 60);
  v_desc text := private.v_opt_text(p_description, 400);
  v_team public.teams%rowtype;
  v_id uuid;
BEGIN
  PERFORM private.rate_limit('create_recruitment', 10, interval '1 day');
  SELECT * INTO v_team FROM public.teams WHERE id = p_team_id AND status = 'active';
  IF NOT FOUND THEN PERFORM private.fail('not_found', 404); END IF;
  IF NOT private.is_team_admin(p_team_id, v_uid) THEN PERFORM private.fail('forbidden', 403); END IF;
  IF p_min_skill NOT IN ('any', 'beginner', 'intermediate', 'pro') THEN PERFORM private.fail('validation', 400); END IF;

  INSERT INTO public.team_recruitments (team_id, sport_id, created_by, title, positions, min_skill, area, description)
  VALUES (
    p_team_id,
    v_team.sport_id,
    v_uid,
    v_title,
    COALESCE(p_positions, '{}'),
    p_min_skill,
    COALESCE(v_area, v_team.home_area),
    v_desc
  )
  RETURNING id INTO v_id;

  PERFORM private.audit('team_recruitment_create', 'team', p_team_id::text, jsonb_build_object('recruitment_id', v_id));
  RETURN v_id;
END;
$$;
GRANT EXECUTE ON FUNCTION public.create_team_recruitment(uuid, text, text[], text, text, text) TO authenticated;

CREATE OR REPLACE FUNCTION public.close_team_recruitment(p_recruitment_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE v_uid uuid := private.require_user(true); v_rec public.team_recruitments%rowtype;
BEGIN
  SELECT * INTO v_rec FROM public.team_recruitments WHERE id = p_recruitment_id;
  IF NOT FOUND THEN PERFORM private.fail('not_found', 404); END IF;
  IF NOT private.is_team_admin(v_rec.team_id, v_uid) THEN PERFORM private.fail('forbidden', 403); END IF;
  UPDATE public.team_recruitments SET status = 'closed' WHERE id = p_recruitment_id;
END;
$$;
GRANT EXECUTE ON FUNCTION public.close_team_recruitment(uuid) TO authenticated;

CREATE OR REPLACE FUNCTION public.apply_to_recruitment(p_recruitment_id uuid, p_message text DEFAULT null)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_uid uuid := private.require_user(true);
  v_rec public.team_recruitments%rowtype;
  v_team public.teams%rowtype;
  v_msg text := private.v_opt_text(p_message, 200);
BEGIN
  PERFORM private.rate_limit('apply_recruitment', 20, interval '1 day');
  SELECT * INTO v_rec FROM public.team_recruitments WHERE id = p_recruitment_id AND status = 'open';
  IF NOT FOUND THEN PERFORM private.fail('not_found', 404); END IF;
  SELECT * INTO v_team FROM public.teams WHERE id = v_rec.team_id AND status = 'active';
  IF NOT FOUND THEN PERFORM private.fail('not_found', 404); END IF;
  IF private.is_team_member(v_rec.team_id, v_uid) THEN PERFORM private.fail('already_member', 409); END IF;
  IF private.team_member_count(v_rec.team_id) >= v_team.team_size THEN PERFORM private.fail('team_full', 409); END IF;

  INSERT INTO public.team_join_requests (team_id, user_id, message, status)
  VALUES (v_rec.team_id, v_uid, COALESCE(v_msg, 'Applied via recruitment: ' || v_rec.title), 'pending')
  ON CONFLICT (team_id, user_id) WHERE status = 'pending' DO NOTHING;

  PERFORM private.notify_team_admins(
    v_rec.team_id,
    'join_request',
    'New recruitment applicant',
    'A player applied to "' || v_rec.title || '" for ' || v_team.name || '.',
    jsonb_build_object('team_id', v_rec.team_id, 'recruitment_id', v_rec.id)
  );
END;
$$;
GRANT EXECUTE ON FUNCTION public.apply_to_recruitment(uuid, text) TO authenticated;

-- ---------------------------------------------------------------------
-- 4. Tournament Organizer: Create, Invite & Connect Participating Teams
-- ---------------------------------------------------------------------
ALTER TABLE public.leagues
  ADD COLUMN IF NOT EXISTS invite_code text UNIQUE;

CREATE TABLE IF NOT EXISTS public.league_team_invites (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  league_id uuid NOT NULL REFERENCES public.leagues(id) ON DELETE CASCADE,
  team_id uuid NOT NULL REFERENCES public.teams(id) ON DELETE CASCADE,
  invited_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'accepted', 'declined')),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (league_id, team_id)
);
ALTER TABLE public.league_team_invites ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS league_team_invites_read ON public.league_team_invites;
CREATE POLICY league_team_invites_read ON public.league_team_invites
  FOR SELECT TO authenticated
  USING (
    private.is_team_admin(team_id)
    OR EXISTS (SELECT 1 FROM public.leagues l WHERE l.id = league_id AND l.created_by = auth.uid())
    OR private.is_platform_admin()
  );

CREATE OR REPLACE FUNCTION public.create_tournament(
  p_name text,
  p_sport_id smallint,
  p_description text,
  p_starts_on date,
  p_ends_on date,
  p_registration_closes_at timestamptz DEFAULT null
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_uid uuid := private.require_user(true);
  v_name text := private.v_text(p_name, 3, 60);
  v_desc text := private.v_opt_text(p_description, 280);
  v_code text := 'TRN-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 6));
  v_id uuid;
BEGIN
  PERFORM private.rate_limit('create_tournament', 5, interval '7 days');
  IF NOT EXISTS (SELECT 1 FROM public.sports WHERE id = p_sport_id)
     OR p_starts_on IS NULL OR p_ends_on IS NULL
     OR p_ends_on < p_starts_on OR p_ends_on > p_starts_on + 366 THEN
    PERFORM private.fail('validation', 400);
  END IF;

  INSERT INTO public.leagues (name, sport_id, description, starts_on, ends_on, registration_closes_at, created_by, invite_code)
  VALUES (v_name, p_sport_id, v_desc, p_starts_on, p_ends_on, p_registration_closes_at, v_uid, v_code)
  RETURNING id INTO v_id;

  PERFORM private.audit('tournament_create', 'league', v_id::text);
  RETURN v_id;
END;
$$;
GRANT EXECUTE ON FUNCTION public.create_tournament(text, smallint, text, date, date, timestamptz) TO authenticated;

CREATE OR REPLACE FUNCTION public.get_or_create_league_invite_code(p_league_id uuid)
RETURNS text
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_uid uuid := private.require_user(true);
  v_league public.leagues%rowtype;
  v_code text;
BEGIN
  SELECT * INTO v_league FROM public.leagues WHERE id = p_league_id FOR UPDATE;
  IF NOT FOUND THEN PERFORM private.fail('not_found', 404); END IF;
  IF v_league.created_by IS DISTINCT FROM v_uid AND NOT private.is_platform_admin() THEN
    PERFORM private.fail('forbidden', 403);
  END IF;
  IF v_league.invite_code IS NOT NULL THEN
    RETURN v_league.invite_code;
  END IF;
  v_code := 'TRN-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 6));
  UPDATE public.leagues SET invite_code = v_code WHERE id = p_league_id;
  RETURN v_code;
END;
$$;
GRANT EXECUTE ON FUNCTION public.get_or_create_league_invite_code(uuid) TO authenticated;

CREATE OR REPLACE FUNCTION public.invite_team_to_league(p_league_id uuid, p_team_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_uid uuid := private.require_user(true);
  v_league public.leagues%rowtype;
  v_team public.teams%rowtype;
BEGIN
  PERFORM private.rate_limit('invite_team_league', 40, interval '1 day');
  SELECT * INTO v_league FROM public.leagues WHERE id = p_league_id AND status IN ('upcoming', 'active');
  IF NOT FOUND THEN PERFORM private.fail('not_found', 404); END IF;
  IF v_league.created_by IS DISTINCT FROM v_uid AND NOT private.is_platform_admin() THEN
    PERFORM private.fail('forbidden', 403);
  END IF;
  SELECT * INTO v_team FROM public.teams WHERE id = p_team_id AND status = 'active';
  IF NOT FOUND OR v_team.sport_id <> v_league.sport_id THEN
    PERFORM private.fail('validation', 400);
  END IF;
  IF EXISTS (SELECT 1 FROM public.league_teams WHERE league_id = p_league_id AND team_id = p_team_id) THEN
    PERFORM private.fail('already_joined', 409);
  END IF;

  INSERT INTO public.league_team_invites (league_id, team_id, invited_by, status)
  VALUES (p_league_id, p_team_id, v_uid, 'pending')
  ON CONFLICT (league_id, team_id) DO UPDATE SET status = 'pending', invited_by = v_uid;

  PERFORM private.notify_team_admins(
    p_team_id,
    'league_invite',
    'Tournament invitation',
    v_team.name || ' is invited to join ' || v_league.name || '.',
    jsonb_build_object('league_id', p_league_id, 'team_id', p_team_id)
  );
END;
$$;
GRANT EXECUTE ON FUNCTION public.invite_team_to_league(uuid, uuid) TO authenticated;

CREATE OR REPLACE FUNCTION public.respond_league_invite(p_league_id uuid, p_team_id uuid, p_accept boolean)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_uid uuid := private.require_user(true);
  v_inv public.league_team_invites%rowtype;
BEGIN
  IF NOT private.is_team_admin(p_team_id, v_uid) THEN PERFORM private.fail('forbidden', 403); END IF;
  SELECT * INTO v_inv FROM public.league_team_invites WHERE league_id = p_league_id AND team_id = p_team_id AND status = 'pending' FOR UPDATE;
  IF NOT FOUND THEN PERFORM private.fail('not_found', 404); END IF;
  UPDATE public.league_team_invites SET status = CASE WHEN p_accept THEN 'accepted' ELSE 'declined' END WHERE id = v_inv.id;
  IF p_accept THEN
    INSERT INTO public.league_teams (league_id, team_id) VALUES (p_league_id, p_team_id) ON CONFLICT DO NOTHING;
  END IF;
END;
$$;
GRANT EXECUTE ON FUNCTION public.respond_league_invite(uuid, uuid, boolean) TO authenticated;

CREATE OR REPLACE FUNCTION public.join_league_by_code(p_invite_code text, p_team_id uuid)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_uid uuid := private.require_user(true);
  v_code text := upper(trim(coalesce(p_invite_code, '')));
  v_league public.leagues%rowtype;
  v_team public.teams%rowtype;
BEGIN
  PERFORM private.rate_limit('join_league_code', 20, interval '1 day');
  IF v_code = '' THEN PERFORM private.fail('validation', 400); END IF;
  SELECT * INTO v_team FROM public.teams WHERE id = p_team_id AND status = 'active';
  IF NOT FOUND OR NOT private.is_team_admin(p_team_id, v_uid) THEN PERFORM private.fail('forbidden', 403); END IF;
  SELECT * INTO v_league FROM public.leagues WHERE upper(invite_code) = v_code AND status IN ('upcoming', 'active') FOR UPDATE;
  IF NOT FOUND THEN PERFORM private.fail('not_found', 404); END IF;
  IF v_league.sport_id <> v_team.sport_id THEN PERFORM private.fail('sport_mismatch', 400); END IF;
  IF v_league.registration_closes_at IS NOT NULL AND v_league.registration_closes_at < now() THEN
    PERFORM private.fail('registration_closed', 409);
  END IF;
  IF (SELECT count(*) FROM public.league_teams WHERE league_id = v_league.id) >= 64 THEN
    PERFORM private.fail('league_full', 409);
  END IF;

  INSERT INTO public.league_teams (league_id, team_id) VALUES (v_league.id, p_team_id) ON CONFLICT DO NOTHING;
  UPDATE public.league_team_invites SET status = 'accepted' WHERE league_id = v_league.id AND team_id = p_team_id AND status = 'pending';
  RETURN v_league.id;
END;
$$;
GRANT EXECUTE ON FUNCTION public.join_league_by_code(text, uuid) TO authenticated;
