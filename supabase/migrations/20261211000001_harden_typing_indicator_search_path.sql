BEGIN;

-- This trigger runs with elevated privileges and previously resolved
-- message_typing through the caller-controlled search_path.
CREATE OR REPLACE FUNCTION public.update_typing_indicator()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  INSERT INTO public.message_typing (conversation_id, user_id, timestamp)
  VALUES (NEW.conversation_id, NEW.sender_id, pg_catalog.now())
  ON CONFLICT (conversation_id, user_id)
  DO UPDATE SET timestamp = pg_catalog.now();

  RETURN NEW;
END;
$$;

COMMIT;
