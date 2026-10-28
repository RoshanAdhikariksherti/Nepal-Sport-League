/**
 * Advanced Messaging Service
 * Provides real-time chat functionality with enhanced features
 */

import { supabase } from './supabase';

type Message = {
  id: string;
  conversation_id: string;
  sender_id: string;
  body: string;
  created_at: string;
  edited_at: string | null;
  deleted_at: string | null;
  attachments?: unknown;
  read_by?: string[];
};

type Conversation = {
  id: string;
  kind: string;
  match_id: string | null;
  team_id: string | null;
  created_at: string;
};

export interface ExtendedMessage extends Message {
  sender?: {
    display_name: string;
    avatar_path: string | null;
  };
}

export interface TypingIndicator {
  conversation_id: string;
  user_id: string;
  timestamp: number;
}

/**
 * Get messages with sender information
 */
export async function getMessages(conversationId: string, limit = 100): Promise<ExtendedMessage[]> {
  const { data, error } = await supabase
    .from('messages')
    .select(`
      *,
      sender:sender_id (
        display_name,
        avatar_path
      )
    `)
    .eq('conversation_id', conversationId)
    .is('deleted_at', null)
    .order('created_at', { ascending: true })
    .limit(limit);

  if (error) throw error;
  
  return (data || []).map(msg => ({
    ...msg,
    sender: msg.sender || { display_name: 'Unknown', avatar_path: null },
  }));
}

/**
 * Send a message with optional attachments
 */
export async function sendMessage({
  conversationId,
  body,
  attachments,
}: {
  conversationId: string;
  body: string;
  attachments?: { type: 'image' | 'video' | 'file'; url: string; name?: string }[];
}) {
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) throw new Error('Not authenticated');

  const { data, error } = await supabase
    .from('messages')
    .insert({
      conversation_id: conversationId,
      sender_id: user.id,
      body,
      attachments: attachments ? JSON.stringify(attachments) : null,
    })
    .select()
    .single();

  if (error) throw error;
  return data;
}

/**
 * Delete a message (soft delete)
 */
export async function deleteMessage(messageId: number) {
  const { error } = await supabase.rpc('delete_message', { p_message_id: messageId });
  if (error) throw error;
}

/**
 * Edit a message
 */
export async function editMessage(messageId: number, newBody: string) {
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) throw new Error('Not authenticated');

  const { data, error } = await supabase
    .from('messages')
    .update({ 
      body: newBody,
      edited_at: new Date().toISOString(),
    })
    .eq('id', messageId)
    .eq('sender_id', user.id)
    .select()
    .single();

  if (error) throw error;
  return data;
}

/**
 * Set typing indicator
 */
export async function setTyping(conversationId: string) {
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return;

  // Best-effort: the message_typing table only exists once the typing
  // migration has been applied on the server, so failures degrade silently.
  const { error } = await supabase
    .from('message_typing')
    .upsert({
      conversation_id: conversationId,
      user_id: user.id,
      timestamp: new Date().toISOString(),
    }, { onConflict: 'conversation_id,user_id' });

  if (error) return;
}

/**
 * Listen for typing indicators
 */
export function listenForTyping(
  conversationId: string,
  onTyping: (userIds: string[]) => void
) {
  const channel = supabase
    .channel(`typing:${conversationId}`)
    .on(
      'postgres_changes',
      {
        event: '*',
        schema: 'public',
        table: 'message_typing',
        filter: `conversation_id=eq.${conversationId}`,
      },
      (payload) => {
        const userId = (payload.new as { user_id?: string })?.user_id;
        if (userId) {
          onTyping([userId]);
        }
      }
    )
    .subscribe();

  return () => {
    void supabase.removeChannel(channel);
  };
}

/**
 * Mark conversation as read
 */
export async function markAsRead(conversationId: string) {
  await supabase.rpc('mark_conversation_read', { p_conversation_id: conversationId });
}

/**
 * Create conversation
 */
export async function createConversation(kind: 'direct' | 'team' | 'match', params: {
  userId?: string;
  teamId?: string;
  matchId?: string;
}): Promise<string> {
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) throw new Error('Not authenticated');

  let conversationId: string;

  if (kind === 'direct' && params.userId) {
    const { data } = await supabase.rpc('start_direct_chat', { p_user_id: params.userId });
    if (!data) throw new Error('Failed to create chat');
    conversationId = data;
  } else if (kind === 'team' && params.teamId) {
    const { data } = await supabase
      .from('conversations')
      .select('id')
      .eq('kind', 'team')
      .eq('team_id', params.teamId)
      .maybeSingle();
    
    conversationId = data?.id || '';
    
    if (!conversationId) {
      const { data: inserted } = await supabase
        .from('conversations')
        .insert({ kind: 'team', team_id: params.teamId })
        .select('id')
        .single();
      conversationId = inserted?.id ?? '';
      if (!conversationId) throw new Error('Failed to create team chat');
    }
  } else {
    throw new Error('Invalid conversation type');
  }

  return conversationId;
}

/**
 * Get conversations list
 */
export async function getConversations(limit = 50, offset = 0): Promise<{
  conversation: Conversation;
  lastMessage?: Message;
  unreadCount: number;
}[]> {
  const { data, error } = await supabase
    .rpc('list_my_chats', {
      p_q: null,
      p_limit: limit,
      p_offset: offset,
    });

  if (error) throw error;
  return data || [];
}

/**
 * Search messages in a conversation
 */
export async function searchMessages(conversationId: string, query: string): Promise<Message[]> {
  if (!query.trim()) return [];

  const { data, error } = await supabase
    .from('messages')
    .select('*')
    .eq('conversation_id', conversationId)
    .is('deleted_at', null)
    .ilike('body', `%${query}%`)
    .order('created_at', { ascending: false })
    .limit(50);

  if (error) throw error;
  return data || [];
}

/**
 * Get conversation members
 */
export async function getConversationMembers(conversationId: string) {
  const { data, error } = await supabase
    .from('conversation_members')
    .select(`
      user_id,
      profiles!conversation_members_user_id_fkey (
        id,
        display_name,
        avatar_path
      )
    `)
    .eq('conversation_id', conversationId);

  if (error) throw error;
  return data || [];
}

/**
 * Leave a conversation
 */
export async function leaveConversation(conversationId: string) {
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) throw new Error('Not authenticated');

  const { error } = await supabase
    .from('conversation_members')
    .delete()
    .eq('conversation_id', conversationId)
    .eq('user_id', user.id);

  if (error) throw error;
}

/**
 * Mute/unmute conversation notifications
 */
export async function toggleMute(conversationId: string, muted: boolean) {
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) throw new Error('Not authenticated');

  const { error } = await supabase
    .from('conversation_members')
    .update({ muted })
    .eq('conversation_id', conversationId)
    .eq('user_id', user.id);

  if (error) throw error;
  return !muted;
}