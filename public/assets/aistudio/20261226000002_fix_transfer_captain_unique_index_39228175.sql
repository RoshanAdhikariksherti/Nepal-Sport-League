

BEGIN;

CREATE OR REPLACE FUNCTION public.transfer_captain(
  p_team_id uuid,
  p_new_captain uuid
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_uid uuid := private.require_user(true);
  t public.teams%rowtype;
BEGIN
  SELECT *
    INTO t
    FROM public.teams
   WHERE id = p_team_id
     AND status = 'active'
     FOR UPDATE;

  IF NOT FOUND THEN
    PERFORM private.fail('not_found', 404);
  END IF;

  IF NOT private.is_team_captain(p_team_id, v_uid) THEN
    PERFORM private.fail('forbidden', 403);
  END IF;

  IF p_new_captain IS NULL
     OR p_new_captain = v_uid
     OR NOT private.is_team_member(p_team_id, p_new_captain) THEN
    PERFORM private.fail('validation', 400);
  END IF;

  IF NOT EXISTS (
    SELECT 1
      FROM public.profiles
     WHERE id = p_new_captain
       AND status = 'active'
       AND (email_verified OR phone_verified)
  ) THEN
    PERFORM private.fail('validation', 400);
  END IF;

  UPDATE public.team_members
     SET role = 'player'
   WHERE team_id = p_team_id
     AND role = 'captain'
     AND user_id <> p_new_captain;

  UPDATE public.team_members
     SET role = 'captain'
   WHERE team_id = p_team_id
     AND user_id = p_new_captain;

  UPDATE public.teams
     SET created_by = p_new_captain
   WHERE id = p_team_id;

  PERFORM private.notify(
    p_new_captain,
    'captain_assigned',
    'You are the captain',
    'You are now captain of ' || t.name || '.',
    jsonb_build_object('team_id', p_team_id)
  );

  PERFORM private.audit(
    'captain_transfer',
    'team',
    p_team_id::text,
    jsonb_build_object('to', p_new_captain)
  );
END;
$$;

REVOKE ALL ON FUNCTION public.transfer_captain(uuid, uuid)
  FROM PUBLIC, anon;

GRANT EXECUTE ON FUNCTION public.transfer_captain(uuid, uuid)
  TO authenticated;

NOTIFY pgrst, 'reload schema';

COMMIT;
