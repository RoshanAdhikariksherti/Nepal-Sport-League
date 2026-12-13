import { sendReferralInvitationViaEdge } from './edge-dispatch';

jest.mock('./supabase', () => ({
  isSupabaseConfigured: true,
  supabase: {
    auth: {
      getSession: jest.fn(async () => ({
        data: { session: { access_token: 'test-jwt' } },
      })),
    },
  },
}));

describe('edge-dispatch', () => {
  const originalUrl = process.env.EXPO_PUBLIC_SUPABASE_URL;
  const originalFetch = global.fetch;

  beforeEach(() => {
    process.env.EXPO_PUBLIC_SUPABASE_URL = 'https://example.supabase.co';
    jest.clearAllMocks();
  });

  afterAll(() => {
    process.env.EXPO_PUBLIC_SUPABASE_URL = originalUrl;
    global.fetch = originalFetch;
  });

  it('parses referralCode from send-referral-invitation response', async () => {
    global.fetch = jest.fn(async () =>
      ({
        ok: true,
        status: 200,
        json: async () => ({ sent: true, referralCode: 'NSL-8K7P-X92M' }),
      }) as Response,
    );

    const res = await sendReferralInvitationViaEdge('+9779812345678');
    expect(res).toEqual({ ok: true, code: 'NSL-8K7P-X92M', status: 200 });
  });

  it('surfaces 429 rate-limit status and error without throwing', async () => {
    global.fetch = jest.fn(async () =>
      ({
        ok: false,
        status: 429,
        json: async () => ({ error: 'Too many invitations sent.' }),
      }) as Response,
    );

    const res = await sendReferralInvitationViaEdge('+9779812345678');
    expect(res).toEqual({
      ok: false,
      status: 429,
      error: 'Too many invitations sent.',
    });
  });
});
