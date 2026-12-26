/**
 * Messaging Service
 * Real-time chat helpers aligned with backend schema and RLS policies.
 */

import { supabase } from './supabase';
import { sanitizeText } from './sanitization';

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

export interface TypingIndicator {
  conversation_id: string;
  user_id: string;
  timestamp: number;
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
    // SECURITY DEFINER RPC: bypasses message_typing RLS and no-ops for
    // non-members, so a chat the user can view but is not a member of no
    // longer returns 403 on every keystroke.
    await supabase.rpc('set_typing', { p_conversation_id: conversationId });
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
    await supabase.rpc('clear_typing', { p_conversation_id: conversationId });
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
    .channel(`typing:${conversationId}:${Date.now()}:${Math.random().toString(36).slice(2, 7)}`)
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
 * Search messages within a conversation.
 */
export async function searchMessages(conversationId: string, query: string): Promise<Message[]> {
  const trimmed = query.trim();
  if (!trimmed) return [];
  // Escape SQL ILIKE wildcards so user input is matched literally.
  const sanitized = trimmed.replace(/[\\%_]/g, '\\$&');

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
