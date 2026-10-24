-- =====================================================================
-- NSL (Nepal Sport League) - Security, Integrity & Architecture Fixes
-- Addresses:
--  * P0-2: Enable RLS on leagues and league_teams
--  * P0-3: Secure invitation_codes policies and mark_invitation_code_as_used
--  * P1-2: Create calendar_events table with RLS
--  * P1-5: Safe mark_message_read (remove DDL from function)
--  * P1-6: Fix get_unread_count (use last_read_at)
--  * P1-9: Scope message_typing policies and add to realtime publication
--  * P1-10: Add messages UPDATE policy for message editing
--  * P2-5: Add security_invoker = true to messages_with_sender
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1. P0-2: Leagues and League Teams RLS
-- ---------------------------------------------------------------------
ALTER TABLE public.leagues ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.league_teams ENABLE ROW LEVEL SECURITY;

GRANT SELECT ON public.leagues, public.league_teams TO authenticated;

DROP POLICY IF EXISTS leagues_read ON public.leagues;
CREATE POLICY leagues_read ON public.leagues FOR SELECT TO authenticated
  USING (status <> 'cancelled' OR private.is_platform_admin());

DROP POLICY IF EXISTS league_teams_read ON public.league_teams;
CREATE POLICY league_teams_read ON public.league_teams FOR SELECT TO authenticated
  USING (private.can_view_team(team_id));

-- Restrictive policies for active accounts
DROP POLICY IF EXISTS active_accounts_only ON public.leagues;
CREATE POLICY active_accounts_only ON public.leagues AS RESTRICTIVE FOR ALL TO authenticated
  USING ((SELECT private.is_active_user()));

DROP POLICY IF EXISTS active_accounts_only ON public.league_teams;
CREATE POLICY active_accounts_only ON public.league_teams AS RESTRICTIVE FOR ALL TO authenticated
  USING ((SELECT private.is_active_user()));


-- ---------------------------------------------------------------------
-- 2. P0-3: invitation_codes security hardening
-- ---------------------------------------------------------------------
ALTER TABLE public.invitation_codes ENABLE ROW LEVEL SECURITY;

-- Drop insecure open policies
DROP POLICY IF EXISTS "Authenticated users can read invitation codes" ON public.invitation_codes;
DROP POLICY IF EXISTS "Authenticated users can insert invitation codes" ON public.invitation_codes;
DROP POLICY IF EXISTS "Users can update their own invitation codes" ON public.invitation_codes;
DROP POLICY IF EXISTS invitation_codes_read ON public.invitation_codes;
DROP POLICY IF EXISTS invitation_codes_insert ON public.invitation_codes;
DROP POLICY IF EXISTS invitation_codes_update ON public.invitation_codes;

-- Scoped select: Only creator (sender) or recipient can read
CREATE POLICY invitation_codes_read ON public.invitation_codes
  FOR SELECT TO authenticated
  USING (
    used_by = auth.uid()
    OR sender_phone IN (SELECT phone FROM auth.users WHERE id = auth.uid())
    OR sender_phone = auth.uid()::text
    OR sender_phone IN (SELECT phone_e164 FROM public.user_verified_phones WHERE user_id = auth.uid())
    OR recipient_phone IN (SELECT phone FROM auth.users WHERE id = auth.uid())
    OR recipient_phone IN (SELECT phone_e164 FROM public.user_verified_phones WHERE user_id = auth.uid())
    OR private.is_platform_admin()
  );

CREATE POLICY invitation_codes_insert ON public.invitation_codes
  FOR INSERT TO authenticated
  WITH CHECK (auth.uid() IS NOT NULL);

CREATE POLICY invitation_codes_update ON public.invitation_codes
  FOR UPDATE TO authenticated
  USING (
    used_by = auth.uid()
    OR sender_phone IN (SELECT phone FROM auth.users WHERE id = auth.uid())
    OR sender_phone = auth.uid()::text
    OR sender_phone IN (SELECT phone_e164 FROM public.user_verified_phones WHERE user_id = auth.uid())
    OR private.is_platform_admin()
  );

-- Secure verification RPC accessible to both anon & authenticated (for signup flows)
CREATE OR REPLACE FUNCTION public.verify_invitation_code(p_code text)
RETURNS TABLE (
  id uuid,
  code varchar,
  recipient_name varchar,
  expires_at timestamptz,
  is_valid boolean
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  RETURN QUERY
  SELECT ic.id, ic.code, ic.recipient_name, ic.expires_at,
         (NOT ic.used AND ic.expires_at > now()) AS is_valid
    FROM public.invitation_codes ic
   WHERE ic.code = trim(p_code)
   LIMIT 1;
END;
$$;
REVOKE ALL ON FUNCTION public.verify_invitation_code(text) FROM public;
GRANT EXECUTE ON FUNCTION public.verify_invitation_code(text) TO anon, authenticated;

-- Secure mark_invitation_code_as_used
CREATE OR REPLACE FUNCTION public.mark_invitation_code_as_used(code VARCHAR, user_id UUID)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_uid uuid := coalesce(user_id, auth.uid());
  v_found boolean := false;
BEGIN
  IF auth.uid() IS NOT NULL AND auth.uid() <> v_uid AND NOT private.is_platform_admin() THEN
    PERFORM private.fail('forbidden', 403);
  END IF;

  UPDATE public.invitation_codes
     SET used = true,
         used_at = now(),
         used_by = v_uid
   WHERE invitation_codes.code = code
     AND invitation_codes.used = false
     AND invitation_codes.expires_at > now();

  GET DIAGNOSTICS v_found = ROW_COUNT;
  RETURN v_found;
END;
$$;
REVOKE ALL ON FUNCTION public.mark_invitation_code_as_used(varchar, uuid) FROM public;
GRANT EXECUTE ON FUNCTION public.mark_invitation_code_as_used(varchar, uuid) TO authenticated;


-- ---------------------------------------------------------------------
-- 3. P1-2: Calendar events table
-- ---------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.calendar_events (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID REFERENCES public.profiles(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  date TIMESTAMPTZ NOT NULL,
  type TEXT NOT NULL DEFAULT 'match' CHECK (type IN ('match', 'tournament', 'training', 'other')),
  details JSONB DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_calendar_events_date ON public.calendar_events(date);
CREATE INDEX IF NOT EXISTS idx_calendar_events_user ON public.calendar_events(user_id);

ALTER TABLE public.calendar_events ENABLE ROW LEVEL SECURITY;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.calendar_events TO authenticated;

DROP POLICY IF EXISTS calendar_events_read ON public.calendar_events;
CREATE POLICY calendar_events_read ON public.calendar_events FOR SELECT TO authenticated
  USING (user_id IS NULL OR user_id = auth.uid());

DROP POLICY IF EXISTS calendar_events_write ON public.calendar_events;
CREATE POLICY calendar_events_write ON public.calendar_events FOR ALL TO authenticated
  USING (user_id = auth.uid())
  WITH CHECK (user_id = auth.uid());


-- ---------------------------------------------------------------------
-- 4. P1-5: Safe mark_message_read (remove DDL inside function)
-- ---------------------------------------------------------------------
-- Ensure column exists once, not dropped/recreated repeatedly
ALTER TABLE public.messages ADD COLUMN IF NOT EXISTS read_by UUID[];

DROP FUNCTION IF EXISTS public.mark_message_read(int, uuid);
DROP FUNCTION IF EXISTS public.mark_message_read(bigint, uuid);

CREATE OR REPLACE FUNCTION public.mark_message_read(p_message_id bigint, p_user_id uuid default null)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_uid uuid := coalesce(p_user_id, auth.uid());
  v_conv_id uuid;
BEGIN
  IF v_uid IS NULL THEN PERFORM private.fail('unauthorized', 401); END IF;
  IF auth.uid() IS NOT NULL AND auth.uid() <> v_uid AND NOT private.is_platform_admin() THEN
    PERFORM private.fail('forbidden', 403);
  END IF;

  SELECT conversation_id INTO v_conv_id FROM public.messages WHERE id = p_message_id;
  IF v_conv_id IS NOT NULL THEN
    UPDATE public.conversation_members
       SET last_read_at = now()
     WHERE conversation_id = v_conv_id AND user_id = v_uid;

    UPDATE public.messages
       SET read_by = array_append(coalesce(read_by, array[]::uuid[]), v_uid)
     WHERE id = p_message_id
       AND NOT (coalesce(read_by, array[]::uuid[]) @> array[v_uid]);
  END IF;
END;
$$;
REVOKE ALL ON FUNCTION public.mark_message_read(bigint, uuid) FROM public;
GRANT EXECUTE ON FUNCTION public.mark_message_read(bigint, uuid) TO authenticated;


-- ---------------------------------------------------------------------
-- 5. P1-6: Fix get_unread_count (use last_read_at)
-- ---------------------------------------------------------------------
DROP FUNCTION IF EXISTS public.get_unread_count(uuid, uuid);

CREATE OR REPLACE FUNCTION public.get_unread_count(p_conversation_id uuid, p_user_id uuid default null)
RETURNS int
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_uid uuid := coalesce(p_user_id, auth.uid());
  v_last_read timestamptz;
  v_count int;
BEGIN
  IF v_uid IS NULL THEN PERFORM private.fail('unauthorized', 401); END IF;
  IF auth.uid() IS NOT NULL AND auth.uid() <> v_uid AND NOT private.is_platform_admin() THEN
    PERFORM private.fail('forbidden', 403);
  END IF;

  SELECT last_read_at INTO v_last_read
    FROM public.conversation_members
   WHERE conversation_id = p_conversation_id AND user_id = v_uid;

  SELECT count(*)::int INTO v_count
    FROM public.messages m
   WHERE m.conversation_id = p_conversation_id
     AND m.sender_id <> v_uid
     AND m.deleted_at IS NULL
     AND (v_last_read IS NULL OR m.created_at > v_last_read);

  RETURN coalesce(v_count, 0);
END;
$$;
REVOKE ALL ON FUNCTION public.get_unread_count(uuid, uuid) FROM public;
GRANT EXECUTE ON FUNCTION public.get_unread_count(uuid, uuid) TO authenticated;


-- ---------------------------------------------------------------------
-- 6. P1-9 & P1-10: message_typing & messages UPDATE policies
-- ---------------------------------------------------------------------
-- Scope message_typing policies to conversation members
DROP POLICY IF EXISTS "Allow reading typing indicators" ON public.message_typing;
DROP POLICY IF EXISTS message_typing_select ON public.message_typing;
CREATE POLICY message_typing_select ON public.message_typing FOR SELECT TO authenticated
  USING (private.is_conversation_member(conversation_id, auth.uid()));

DROP POLICY IF EXISTS "Allow authenticated users to insert typing" ON public.message_typing;
DROP POLICY IF EXISTS message_typing_insert ON public.message_typing;
CREATE POLICY message_typing_insert ON public.message_typing FOR INSERT TO authenticated
  WITH CHECK (auth.uid() = user_id AND private.is_conversation_member(conversation_id, auth.uid()));

-- Add message_typing to realtime publication
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_publication_tables
     WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'message_typing'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.message_typing;
  END IF;
END $$;

-- Message UPDATE policy for editing messages
ALTER TABLE public.messages ADD COLUMN IF NOT EXISTS edited_at TIMESTAMPTZ;
DROP POLICY IF EXISTS messages_update_own ON public.messages;
CREATE POLICY messages_update_own ON public.messages FOR UPDATE TO authenticated
  USING (sender_id = auth.uid() AND deleted_at IS NULL)
  WITH CHECK (sender_id = auth.uid());


-- ---------------------------------------------------------------------
-- 7. P2-5: Secure messages_with_sender view
-- ---------------------------------------------------------------------
DROP VIEW IF EXISTS public.messages_with_sender;
CREATE VIEW public.messages_with_sender
WITH (security_invoker = true)
AS
SELECT 
  m.*,
  p.display_name AS sender_name,
  p.avatar_path AS sender_avatar
FROM public.messages m
LEFT JOIN public.profiles p ON m.sender_id = p.id;

GRANT SELECT ON public.messages_with_sender TO authenticated;


-- ---------------------------------------------------------------------
-- 8. P1-11: Ground Bookings table & RLS
-- ---------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.ground_bookings (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  venue_id UUID NOT NULL REFERENCES public.grounds(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  date DATE NOT NULL,
  time_slot TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'confirmed' CHECK (status IN ('confirmed', 'cancelled')),
  notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (venue_id, date, time_slot)
);

CREATE INDEX IF NOT EXISTS idx_ground_bookings_venue_date ON public.ground_bookings(venue_id, date);
CREATE INDEX IF NOT EXISTS idx_ground_bookings_user ON public.ground_bookings(user_id);

ALTER TABLE public.ground_bookings ENABLE ROW LEVEL SECURITY;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.ground_bookings TO authenticated;

DROP POLICY IF EXISTS ground_bookings_read ON public.ground_bookings;
CREATE POLICY ground_bookings_read ON public.ground_bookings FOR SELECT TO authenticated
  USING (true);

DROP POLICY IF EXISTS ground_bookings_insert ON public.ground_bookings;
CREATE POLICY ground_bookings_insert ON public.ground_bookings FOR INSERT TO authenticated
  WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS ground_bookings_update ON public.ground_bookings;
CREATE POLICY ground_bookings_update ON public.ground_bookings FOR UPDATE TO authenticated
  USING (auth.uid() = user_id);
