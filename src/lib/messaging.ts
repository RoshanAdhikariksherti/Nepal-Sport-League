/**
 * Messaging Service
 * Real-time chat helpers aligned with backend schema and RLS policies.
 */

import { supabase } from './supabase';
import { sanitizeText } from './sanitization';
import { notifyUnreadCountsChanged } from '@/hooks/use-unread-counts';

export type Message = {
  id: number;
  conversation_id: string;
  sender_id: string;
  body: string;
  created_at: string;
  edited_at: string | null;
  deleted_at: string | null;
};

export type Conversation = {
  id: string;
  kind: 'direct' | 'team' | 'match';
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
 * Get messages for a conversation with sender information.
 */
export async function getMessages(conversationId: string, limit = 100): Promise<ExtendedMessage[]> {
  const { data, error } = await supabase
    .from('messages')
    .select(`
      id,
      conversation_id,
      sender_id,
      body,
      created_at,
      edited_at,
      deleted_at,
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

  return (data || []).map((msg: any) => ({
    ...msg,
    sender: msg.sender || { display_name: 'Unknown', avatar_path: null },
  }));
}

/**
 * Send a message to a conversation.
 * Adheres strictly to the insert grant on (conversation_id, sender_id, body).
 */
export async function sendMessage({
  conversationId,
  body,
}: {
  conversationId: string;
  body: string;
}): Promise<Message> {
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) throw new Error('Not authenticated');

  const sanitized = sanitizeText(body).trim();
  if (!sanitized) throw new Error('Message body cannot be empty');

  const { data, error } = await supabase
    .from('messages')
    .insert({
      conversation_id: conversationId,
      sender_id: user.id,
      body: sanitized,
    })
    .select('id, conversation_id, sender_id, body, created_at, edited_at, deleted_at')
    .single();

  if (error) throw error;
  return data as Message;
}

/**
 * Delete a message (soft delete via server RPC).
 */
export async function deleteMessage(messageId: number | bigint): Promise<void> {
  const { error } = await supabase.rpc('delete_message', {
    p_message_id: Number(messageId),
  });
  if (error) throw error;
}

/**
 * Edit a message previously sent by the user.
 */
export async function editMessage(messageId: number | bigint, newBody: string): Promise<Message> {
  const sanitized = sanitizeText(newBody).trim();
  if (!sanitized) throw new Error('Message body cannot be empty');

  const { data, error } = await supabase.rpc('edit_message', {
    p_message_id: Number(messageId),
    p_body: sanitized,
  });

  if (error) throw error;
  return data as Message;
}

/**
 * Set typing indicator (best effort).
 */
export async function setTyping(conversationId: string): Promise<void> {
  const { data: sessionData } = await supabase.auth.getSession();
  const user = sessionData.session?.user;
  if (!user) return;

  try {
    await supabase
      .from('message_typing')
      .upsert(
        {
          conversation_id: conversationId,
          user_id: user.id,
          timestamp: new Date().toISOString(),
        },
        { onConflict: 'conversation_id,user_id' }
      );
  } catch {
    // Degrades silently if typing table/channel is unavailable
  }
}

/**
 * Clear own typing indicator (best effort, e.g. on send).
 */
export async function clearTyping(conversationId: string): Promise<void> {
  const { data: sessionData } = await supabase.auth.getSession();
  const user = sessionData.session?.user;
  if (!user) return;

  try {
    await supabase
      .from('message_typing')
      .delete()
      .eq('conversation_id', conversationId)
      .eq('user_id', user.id);
  } catch {
    // Degrades silently
  }
}

/**
 * Listen for typing indicators in a conversation with automatic expiry.
 */
export function listenForTyping(
  conversationId: string,
  onTyping: (userIds: string[]) => void,
  currentUserId?: string,
): () => void {
  const activeTimers = new Map<string, ReturnType<typeof setTimeout>>();

  const emitActive = () => {
    onTyping(Array.from(activeTimers.keys()));
  };

  const clearUser = (userId: string) => {
    const existing = activeTimers.get(userId);
    if (existing) clearTimeout(existing);
    if (activeTimers.delete(userId)) emitActive();
  };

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
        if (payload.eventType === 'DELETE') {
          const oldUserId = (payload.old as { user_id?: string } | null)?.user_id;
          if (oldUserId) clearUser(oldUserId);
          return;
        }
        const userId = (payload.new as { user_id?: string } | null)?.user_id;
        if (!userId || (currentUserId && userId === currentUserId)) return;
        const existing = activeTimers.get(userId);
        if (existing) clearTimeout(existing);
        const timer = setTimeout(() => {
          activeTimers.delete(userId);
          emitActive();
        }, 4500);
        activeTimers.set(userId, timer);
        emitActive();
      }
    )
    .subscribe();

  return () => {
    for (const timer of activeTimers.values()) clearTimeout(timer);
    activeTimers.clear();
    void supabase.removeChannel(channel);
  };
}

/**
 * Mark a conversation as read via RPC.
 */
export async function markAsRead(conversationId: string): Promise<void> {
  await supabase.rpc('mark_conversation_read', { p_conversation_id: conversationId });
  notifyUnreadCountsChanged();
}

/**
 * Open or find a conversation ID by kind and entity parameters.
 * Does not perform client-side inserts on conversations table.
 */
export async function createConversation(
  kind: 'direct' | 'team' | 'match',
  params: {
    userId?: string;
    teamId?: string;
    matchId?: string;
  }
): Promise<string> {
  if (kind === 'direct' && params.userId) {
    const { data, error } = await supabase.rpc('start_direct_chat', { p_user_id: params.userId });
    if (error || !data) throw error || new Error('Failed to start direct chat');
    return data;
  }

  if (kind === 'team' && params.teamId) {
    const { data, error } = await supabase
      .from('conversations')
      .select('id')
      .eq('kind', 'team')
      .eq('team_id', params.teamId)
      .maybeSingle();

    if (error || !data?.id) throw error || new Error('Team conversation not found');
    return data.id;
  }

  if (kind === 'match' && params.matchId) {
    const { data, error } = await supabase
      .from('conversations')
      .select('id')
      .eq('kind', 'match')
      .eq('match_id', params.matchId)
      .maybeSingle();

    if (error || !data?.id) throw error || new Error('Match conversation not found');
    return data.id;
  }

  throw new Error('Invalid conversation parameters');
}

/**
 * Get active conversations list for current user via list_my_chats RPC.
 */
export async function getConversations(
  limit = 50,
  offset = 0
): Promise<any[]> {
  const { data, error } = await supabase.rpc('list_my_chats', {
    p_q: null,
    p_limit: limit,
    p_offset: offset,
  });

  if (error) throw error;
  return data || [];
}

/**
 * Search messages within a conversation.
 */
export async function searchMessages(conversationId: string, query: string): Promise<Message[]> {
  const sanitized = query.trim();
  if (!sanitized) return [];

  const { data, error } = await supabase
    .from('messages')
    .select('id, conversation_id, sender_id, body, created_at, edited_at, deleted_at')
    .eq('conversation_id', conversationId)
    .is('deleted_at', null)
    .ilike('body', `%${sanitized}%`)
    .order('created_at', { ascending: false })
    .limit(50);

  if (error) throw error;
  return (data || []) as Message[];
}

export type ConversationMember = {
  user_id: string;
  display_name: string;
  avatar_path: string | null;
  last_read_at: string;
};

/**
 * Get conversation members via security-definer RPC.
 */
export async function getConversationMembers(conversationId: string): Promise<ConversationMember[]> {
  const { data, error } = await supabase.rpc('get_conversation_members', {
    p_conversation_id: conversationId,
  });

  if (error) throw error;
  return (data ?? []) as ConversationMember[];
}

/**
 * Toggle conversation muted status using database RPC.
 */
export async function toggleMute(conversationId: string, muted: boolean): Promise<boolean> {
  const { error } = await supabase.rpc('set_conversation_muted', {
    p_conversation_id: conversationId,
    p_muted: muted,
  });

  if (error) throw error;
  return muted;
}
