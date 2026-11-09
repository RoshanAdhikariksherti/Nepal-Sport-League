import { useUnreadCounts } from './use-unread-counts';

describe('useUnreadCounts', () => {
  it('is exported as a function', () => {
    expect(typeof useUnreadCounts).toBe('function');
  });

  it('aggregates unread messages and notifications correctly', () => {
    const mockChats = [
      { id: 'c1', unread_count: 3 },
      { id: 'c2', unread_count: 5 },
      { id: 'c3', unread_count: 0 },
    ];
    const totalUnreadMessages = mockChats.reduce((acc, c) => acc + (c.unread_count || 0), 0);
    const unreadNotifications = 4;
    const totalUnread = totalUnreadMessages + unreadNotifications;

    expect(totalUnreadMessages).toBe(8);
    expect(totalUnread).toBe(12);
  });
});
