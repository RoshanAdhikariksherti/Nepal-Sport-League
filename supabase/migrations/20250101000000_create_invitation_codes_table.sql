-- Create invitation_codes table
CREATE TABLE IF NOT EXISTS invitation_codes (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  code VARCHAR(6) NOT NULL UNIQUE,
  sender_phone VARCHAR(20) NOT NULL,
  recipient_phone VARCHAR(20) NOT NULL,
  recipient_name VARCHAR(255) NOT NULL,
  expires_at TIMESTAMPTZ NOT NULL,
  used BOOLEAN DEFAULT FALSE,
  used_at TIMESTAMPTZ,
  used_by UUID REFERENCES auth.users(id),
  created_at TIMESTAMPTZ DEFAULT NOW()
);

-- Create index on code for faster lookups
CREATE INDEX IF NOT EXISTS idx_invitation_codes_code ON invitation_codes(code);

-- Create index on expires_at for cleanup
CREATE INDEX IF NOT EXISTS idx_invitation_codes_expires_at ON invitation_codes(expires_at);

-- Create index on used for filtering
CREATE INDEX IF NOT EXISTS idx_invitation_codes_used ON invitation_codes(used);

-- Enable RLS (Row Level Security)
ALTER TABLE invitation_codes ENABLE ROW LEVEL SECURITY;

-- Create policy to allow authenticated users to read invitation codes
CREATE POLICY "Authenticated users can read invitation codes"
  ON invitation_codes
  FOR SELECT
  TO authenticated
  USING (true);

-- Create policy to allow authenticated users to insert invitation codes
CREATE POLICY "Authenticated users can insert invitation codes"
  ON invitation_codes
  FOR INSERT
  TO authenticated
  WITH CHECK (auth.uid() IS NOT NULL);

-- Create policy to allow users to update their own invitation codes
CREATE POLICY "Users can update their own invitation codes"
  ON invitation_codes
  FOR UPDATE
  TO authenticated
  USING (true);

-- Create function to clean up expired invitation codes
CREATE OR REPLACE FUNCTION cleanup_expired_invitation_codes()
RETURNS void AS $$
BEGIN
  DELETE FROM invitation_codes
  WHERE expires_at < NOW();
END;
$$ LANGUAGE plpgsql;

-- Create function to mark invitation code as used
CREATE OR REPLACE FUNCTION mark_invitation_code_as_used(code VARCHAR, user_id UUID)
RETURNS BOOLEAN AS $$
DECLARE
  code_record RECORD;
BEGIN
  -- Get the invitation code record
  SELECT * INTO code_record
  FROM invitation_codes
  WHERE invitation_codes.code = code
    AND invitation_codes.used = FALSE
    AND invitation_codes.expires_at > NOW();
  
  -- If code not found or already used, return false
  IF NOT FOUND THEN
    RETURN FALSE;
  END IF;
  
  -- Mark the code as used
  UPDATE invitation_codes
  SET used = TRUE,
      used_at = NOW(),
      used_by = user_id
  WHERE invitation_codes.code = code;
  
  RETURN TRUE;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- Grant execute permission on the function to authenticated users
GRANT EXECUTE ON FUNCTION mark_invitation_code_as_used(VARCHAR, UUID) TO authenticated;