-- Create a table to track premium theme access
CREATE TABLE IF NOT EXISTS public.user_premium_access (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  premium_expires_at TIMESTAMPTZ NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Enable Row-Level Security (RLS)
ALTER TABLE public.user_premium_access ENABLE ROW LEVEL SECURITY;

-- Policy: Users can only read their own premium access
CREATE POLICY user_premium_access_read ON public.user_premium_access
  FOR SELECT TO authenticated
  USING (auth.uid() = user_id);

-- Only the service role can update premium access through the Edge Function
CREATE POLICY user_premium_access_update ON public.user_premium_access
  FOR UPDATE TO service_role
  USING (true)
  WITH CHECK (true);

-- Policy: Only service role can insert (via Edge Function)
CREATE POLICY user_premium_access_insert ON public.user_premium_access
  FOR INSERT TO service_role
  WITH CHECK (true);

-- Index for faster queries
CREATE INDEX IF NOT EXISTS idx_user_premium_access_user_id ON public.user_premium_access(user_id);
CREATE INDEX IF NOT EXISTS idx_user_premium_access_expires_at ON public.user_premium_access(premium_expires_at);

GRANT SELECT ON public.user_premium_access TO authenticated;
GRANT SELECT, INSERT, UPDATE ON public.user_premium_access TO service_role;
