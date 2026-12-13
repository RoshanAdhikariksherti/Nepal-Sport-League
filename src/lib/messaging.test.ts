import {
  clearTyping,
  createConversation,
  deleteMessage,
  editMessage,
  getConversationMembers,
  listenForTyping,
  markAsRead,
  searchMessages,
  sendMessage,
  setTyping,
  toggleMute,
} from './messaging';

const mockRpc = jest.fn();
const mockFrom = jest.fn();
const mockGetUser = jest.fn();
const mockGetSession = jest.fn();
const mockChannel = jest.fn();
const mockRemoveChannel = jest.fn();
const mockNotifyUnread = jest.fn();

jest.mock('./supabase', () => ({
  supabase: {
    rpc: (...args: unknown[]) => mockRpc(...args),
    from: (...args: unknown[]) => mockFrom(...args),
    auth: {
      getUser: (...args: unknown[]) => mockGetUser(...args),
      getSession: (...args: unknown[]) => mockGetSession(...args),
    },
    channel: (...args: unknown[]) => mockChannel(...args),
    removeChannel: (...args: unknown[]) => mockRemoveChannel(...args),
  },
}));

jest.mock('@/hooks/use-unread-counts', () => ({
  notifyUnreadCountsChanged: () => mockNotifyUnread(),
}));

describe('messaging service', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockGetUser.mockResolvedValue({ data: { user: { id: 'user-1' } } });
    mockGetSession.mockResolvedValue({ data: { session: { user: { id: 'user-1' } } } });
  });

  it('sendMessage rejects empty or whitespace-only bodies', async () => {
    await expect(sendMessage({ conversationId: 'conv-1', body: '   ' })).rejects.toThrow('Message body cannot be empty');
  });

  it('editMessage calls edit_message RPC with sanitized body', async () => {
    const updated = {
      id: 42,
      conversation_id: 'conv-1',
      sender_id: 'user-1',
      body: 'Updated text',
      created_at: '2026-12-13T00:00:00Z',
      edited_at: '2026-12-13T00:01:00Z',
      deleted_at: null,
    };
    mockRpc.mockResolvedValue({ data: updated, error: null });

    const result = await editMessage(42, '  Updated text  ');
    expect(mockRpc).toHaveBeenCalledWith('edit_message', {
      p_message_id: 42,
      p_body: 'Updated text',
    });
    expect(result).toEqual(updated);
  });

  it('deleteMessage calls delete_message RPC', async () => {
    mockRpc.mockResolvedValue({ error: null });
    await deleteMessage(99);
    expect(mockRpc).toHaveBeenCalledWith('delete_message', { p_message_id: 99 });
  });

  it('getConversationMembers calls get_conversation_members RPC', async () => {
    const members = [
      { user_id: 'user-1', display_name: 'Alice', avatar_path: null, last_read_at: '2026-12-13T00:00:00Z' },
    ];
    mockRpc.mockResolvedValue({ data: members, error: null });
    const result = await getConversationMembers('conv-1');
    expect(mockRpc).toHaveBeenCalledWith('get_conversation_members', { p_conversation_id: 'conv-1' });
    expect(result).toEqual(members);
  });

  it('markAsRead calls mark_conversation_read and notifies unread listeners', async () => {
    mockRpc.mockResolvedValue({ error: null });
    await markAsRead('conv-1');
    expect(mockRpc).toHaveBeenCalledWith('mark_conversation_read', { p_conversation_id: 'conv-1' });
    expect(mockNotifyUnread).toHaveBeenCalledTimes(1);
  });

  it('toggleMute calls set_conversation_muted RPC', async () => {
    mockRpc.mockResolvedValue({ error: null });
    const muted = await toggleMute('conv-1', true);
    expect(mockRpc).toHaveBeenCalledWith('set_conversation_muted', {
      p_conversation_id: 'conv-1',
      p_muted: true,
    });
    expect(muted).toBe(true);
  });

  it('createConversation uses start_direct_chat RPC for direct chats', async () => {
    mockRpc.mockResolvedValue({ data: 'conv-direct-1', error: null });
    const id = await createConversation('direct', { userId: 'user-2' });
    expect(mockRpc).toHaveBeenCalledWith('start_direct_chat', { p_user_id: 'user-2' });
    expect(id).toBe('conv-direct-1');
  });

  it('searchMessages returns empty array for blank query without querying DB', async () => {
    const result = await searchMessages('conv-1', '   ');
    expect(result).toEqual([]);
    expect(mockFrom).not.toHaveBeenCalled();
  });

  it('setTyping and clearTyping degrade silently when unauthenticated', async () => {
    mockGetSession.mockResolvedValue({ data: { session: null } });
    await expect(setTyping('conv-1')).resolves.toBeUndefined();
    await expect(clearTyping('conv-1')).resolves.toBeUndefined();
  });

  it('listenForTyping ignores currentUserId and expires stale typing users', () => {
    jest.useFakeTimers();
    let handler: ((payload: any) => void) | undefined;
    const channelObj: { on: jest.Mock; subscribe: jest.Mock } = {
      on: jest.fn((_type: string, _filter: unknown, cb: (payload: any) => void) => {
        handler = cb;
        return channelObj;
      }),
      subscribe: jest.fn(() => channelObj),
    };
    mockChannel.mockReturnValue(channelObj);

    const updates: string[][] = [];
    const unsubscribe = listenForTyping('conv-1', (ids) => updates.push(ids), 'user-1');

    handler?.({ eventType: 'INSERT', new: { user_id: 'user-1' } });
    expect(updates).toEqual([]);

    handler?.({ eventType: 'INSERT', new: { user_id: 'user-2' } });
    expect(updates).toEqual([['user-2']]);

    jest.advanceTimersByTime(4600);
    expect(updates).toEqual([['user-2'], []]);

    unsubscribe();
    expect(mockRemoveChannel).toHaveBeenCalledWith(channelObj);
    jest.useRealTimers();
  });
});
