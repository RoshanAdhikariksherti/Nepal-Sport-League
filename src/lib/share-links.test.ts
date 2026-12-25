import {
  buildChallengeShareMessage,
  buildMatchShareMessage,
  buildPlayerShareMessage,
  buildPostShareMessage,
  buildTeamInviteShareMessage,
  buildTeamShareMessage,
  buildTournamentInviteShareMessage,
} from './share-links';

describe('share-links', () => {
  it('builds a rich athlete profile share message with deep link', () => {
    const msg = buildPlayerShareMessage({
      userId: 'user-123',
      displayName: 'Aarav Gurung',
      area: 'Pokhara',
      sportsSummary: 'Football (Striker · pro)',
      matchesPlayed: 24,
      ratingAvg: 4.75,
      teamsSummary: 'Machhapuchhre FC',
    });
    expect(msg).toContain('Aarav Gurung · Pokhara');
    expect(msg).toContain('Sports: Football (Striker · pro)');
    expect(msg).toContain('Stats: 24 matches · ★ 4.8 rating');
    expect(msg).toContain('Teams: Machhapuchhre FC');
    expect(msg).toContain('singleplayerprofilescreen');
    expect(msg).toContain('user-123');
  });

  it('builds an official club share message', () => {
    const msg = buildTeamShareMessage({
      teamId: 'team-1',
      teamName: 'Himalayan United',
      sportName: 'Football',
      area: 'Lalitpur',
      isOfficialClub: true,
      foundedYear: 2018,
    });
    expect(msg).toContain('Himalayan United (Official Sports Club)');
    expect(msg).toContain('Est. 2018');
    expect(msg).toContain('teamprofiledetailscreen');
  });

  it('builds a coach/team invite share message with code and link', () => {
    const msg = buildTeamInviteShareMessage({
      teamName: 'Kathmandu Strikers',
      inviteCode: 'ABC123',
      isCoachInvite: true,
    });
    expect(msg).toContain('Coach invited you to join Kathmandu Strikers');
    expect(msg).toContain('Invite Code: ABC123');
    expect(msg).toContain('teaminvitescreen');
  });

  it('builds a tournament invite share message with code and link', () => {
    const msg = buildTournamentInviteShareMessage({
      tournamentId: 'league-9',
      tournamentName: 'Nepal Cup',
      inviteCode: 'TRN-XYZ999',
      sportName: 'Futsal',
    });
    expect(msg).toContain('Register your team for Nepal Cup (Futsal)');
    expect(msg).toContain('Tournament Code: TRN-XYZ999');
    expect(msg).toContain('tournamentdetailsscreen');
  });

  it('builds a match share message with upcoming format', () => {
    const msg = buildMatchShareMessage({
      matchId: 'match-abc',
      teamA: 'Kathmandu Warriors',
      teamB: 'Pokhara United',
      startsAt: '2026-01-15T09:00:00Z',
      groundName: 'Dasharath Stadium',
      format: '7v7',
      status: 'scheduled',
    });
    expect(msg).toContain('Kathmandu Warriors vs Pokhara United');
    expect(msg).toContain('Dasharath Stadium');
    expect(msg).toContain('7v7');
    expect(msg).toContain('matchdetailsscreen');
    expect(msg).toContain('match-abc');
  });

  it('builds a match share message with final score', () => {
    const msg = buildMatchShareMessage({
      matchId: 'match-xyz',
      teamA: 'Lalitpur FC',
      teamB: 'Bhaktapur XI',
      scoreA: 3,
      scoreB: 1,
      status: 'completed',
      groundName: 'ANFA Hall',
    });
    expect(msg).toContain('Lalitpur FC 3 – 1 Bhaktapur XI');
    expect(msg).toContain('ANFA Hall');
    expect(msg).toContain('matchdetailsscreen');
  });

  it('builds a challenge share message with all details', () => {
    const msg = buildChallengeShareMessage({
      challengeId: 'ch-123',
      teamName: 'Chitwan Strikers',
      sportName: 'Football',
      startsAt: '2026-02-20T14:00:00Z',
      groundName: 'Full Football Ground',
      playersPerSide: 11,
      skill: 'intermediate',
      format: 'full',
      status: 'open',
    });
    expect(msg).toContain('Chitwan Strikers challenges you to Football');
    expect(msg).toContain('Full Football Ground');
    expect(msg).toContain('11v11');
    expect(msg).toContain('intermediate');
    expect(msg).toContain('challengedetailscreen');
    expect(msg).toContain('ch-123');
  });

  it('builds a post share message with excerpt and team feed deep link', () => {
    const msg = buildPostShareMessage({
      postId: 'post-1',
      teamId: 'team-77',
      teamName: 'Everest FC',
      authorName: 'Sujan',
      kind: 'announcement',
      body: 'Training moved to 6 AM this Saturday at the futsal arena.',
    });
    expect(msg).toContain('Announcement by Sujan from Everest FC');
    expect(msg).toContain('Training moved to 6 AM');
    expect(msg).toContain('teampostsfeedscreen');
    expect(msg).toContain('team-77');
  });

  it('truncates long post bodies in the share message', () => {
    const msg = buildPostShareMessage({
      postId: 'post-2',
      teamId: 'team-78',
      teamName: 'Himal FC',
      kind: 'result',
      body: 'x'.repeat(300),
    });
    expect(msg).toContain('Match result from Himal FC');
    expect(msg).toContain('…');
    expect(msg.match(/x/g)!.length).toBe(140);
  });

  it('builds a minimal challenge share when optional fields are missing', () => {
    const msg = buildChallengeShareMessage({
      challengeId: 'ch-456',
      teamName: 'Butwal Wolves',
    });
    expect(msg).toContain('Butwal Wolves challenges you to a match');
    expect(msg).toContain('challengedetailscreen');
    expect(msg).toContain('ch-456');
  });
});
