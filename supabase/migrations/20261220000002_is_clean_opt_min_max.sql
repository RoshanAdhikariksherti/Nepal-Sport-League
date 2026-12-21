-- Adds the missing 3-arg private.is_clean_opt(p_text, p_min, p_max) overload.
-- 20261221000001 / 20261221000003 reference is_clean_opt(message, 1, 500) in CHECK
-- constraints, but only the 2-arg (text, max) form existed (foundation 20260101000001).
-- Mirrors the existing 2-arg semantics but honours an explicit min length.
-- Numbered before 20261221000001 so a fresh `db reset` resolves the dependency.

CREATE OR REPLACE FUNCTION private.is_clean_opt(p_text text, p_min int, p_max int)
RETURNS boolean
LANGUAGE sql
IMMUTABLE
SET search_path = ''
AS $$
  SELECT p_text IS NULL OR private.is_clean_text(p_text, p_min, p_max);
$$;

REVOKE ALL ON FUNCTION private.is_clean_opt(text, int, int) FROM PUBLIC;
