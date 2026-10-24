-- Advanced Messaging Features Migration
-- Adds typing indicators, reactions, message edits, and enhanced notifications

-- Create table for message typing indicators
CREATE TABLE IF NOT EXISTS message_typing (
  id BIGSERIAL PRIMARY KEY,
  conversation_id UUID NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  timestamp TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (conversation_id, user_id)
);

CREATE INDEX IF NOT EXISTS idx_message_typing_conversation 
  ON message_typing(conversation_id, timestamp DESC);

-- Add edited_at column to messages if it doesn't exist
ALTER TABLE messages ADD COLUMN IF NOT EXISTS edited_at TIMESTAMPTZ;
ALTER TABLE messages ADD COLUMN IF NOT EXISTS attachments JSONB;

-- Add read_by array to track which users have read a message
ALTER TABLE messages ADD COLUMN IF NOT EXISTS read_by UUID[];

-- Function to update typing indicator
CREATE OR REPLACE FUNCTION update_typing_indicator()
RETURNS TRIGGER AS $$
BEGIN
  -- Insert or update typing status
  INSERT INTO message_typing (conversation_id, user_id, timestamp)
  VALUES (NEW.conversation_id, NEW.sender_id, NOW())
  ON CONFLICT (conversation_id, user_id)
  DO UPDATE SET timestamp = NOW();
  
  RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- Trigger to update typing on message insert
DROP TRIGGER IF EXISTS typing_trigger ON messages;
CREATE TRIGGER typing_trigger
  AFTER INSERT ON messages
  FOR EACH ROW
  EXECUTE FUNCTION update_typing_indicator();

-- Function to clean up old typing indicators
CREATE OR REPLACE FUNCTION cleanup_old_typing()
RETURNS void AS $$
BEGIN
  DELETE FROM message_typing
  WHERE timestamp < NOW() - INTERVAL '5 minutes';
END;
$$ LANGUAGE plpgsql;

-- Function to mark message as read
CREATE OR REPLACE FUNCTION mark_message_read(p_message_id INT, p_user_id UUID)
RETURNS void AS $$
BEGIN
  ALTER TABLE messages DROP COLUMN IF EXISTS read_by;
  ALTER TABLE messages ADD COLUMN read_by UUID[];
  
  UPDATE messages 
  SET read_by = COALESCE(read_by, ARRAY[])::UUID[] || p_user_id
  WHERE id = p_message_id AND NOT p_user_id = ANY(COALESCE(read_by, ARRAY[]::UUID[]));
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- Function to get unread message count for a user
CREATE OR REPLACE FUNCTION get_unread_count(p_conversation_id UUID, p_user_id UUID)
RETURNS INT AS $$
DECLARE
  v_count INT;
BEGIN
  SELECT COUNT(*) INTO v_count
  FROM messages m
  WHERE m.conversation_id = p_conversation_id
    AND m.id > (
      SELECT MAX(cm.last_message_id)
      FROM conversation_members cm
      WHERE cm.conversation_id = p_conversation_id
        AND cm.user_id = p_user_id
    );
  
  RETURN COALESCE(v_count, 0);
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- RLS Policies for message_typing table
ALTER TABLE message_typing ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Allow authenticated users to insert typing"
  ON message_typing
  FOR INSERT
  TO authenticated
  WITH CHECK (auth.uid() = user_id);

CREATE POLICY "Allow reading typing indicators"
  ON message_typing
  FOR SELECT
  TO authenticated
  USING (true);

CREATE POLICY "Auto-delete own typing"
  ON message_typing
  FOR DELETE
  TO authenticated
  USING (auth.uid() = user_id);

-- Add policy for attachments upload/download
-- Note: In production, you'd set up Storage buckets for image/video uploads

-- Grant permissions
GRANT ALL ON message_typing TO authenticated;
GRANT EXECUTE ON FUNCTION update_typing_indicator() TO authenticated;
GRANT EXECUTE ON FUNCTION cleanup_old_typing() TO authenticated;
GRANT EXECUTE ON FUNCTION mark_message_read(INT, UUID) TO authenticated;
GRANT EXECUTE ON FUNCTION get_unread_count(UUID, UUID) TO authenticated;

-- Create view for enhanced message listing with sender info
CREATE OR REPLACE VIEW messages_with_sender AS
SELECT 
  m.*,
  p.display_name as sender_name,
  p.avatar_path as sender_avatar
FROM messages m
LEFT JOIN profiles p ON m.sender_id = p.id;