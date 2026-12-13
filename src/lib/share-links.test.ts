import {
  buildPlayerShareMessage,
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
});
