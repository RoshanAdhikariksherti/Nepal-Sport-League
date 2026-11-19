// Visits every route in one browser tab, applies the #__audit viewport shim,
// and stores a per-route dump keyed by path in localStorage.__uxAudit.
// Usage: paste this file's contents into scripts/ux-audit.mjs `eval` (see README).
const ROUTES = [
  '/achievementsscreen', '/admindashboardscreen', '/adminreportsscreen', '/appnotificationscreen',
  '/appsettingsscreen', '/asktoplayscreen', '/blockedusersscreen', '/bookgroundscreen', '/bracketscreen',
  '/calendarscreen', '/challengedetailscreen', '/chatslistscreen', '/creatematchscreen',
  '/createpostmodalscreen', '/createteamscreen', '/createtournamentscreen', '/edituserprofilescreen',
  '/findmatch', '/findtournscreen', '/findvenuescreen', '/fixturesscreen', '/groundavailabilitiescreen',
  '/groundlocationsscreen', '/joinrequestsscreen', '/leaderboardscreen', '/leaguescreen',
  '/leaguestandingsscreen', '/lineupscreen', '/livescorescreen', '/locationselectscreen', '/managechallengesscreen',
  '/managegroundsscreen', '/managematchscreen', '/manageplayerscreen', '/manageteamdetailsscreen',
  '/manageteamscreen', '/managetournamentsscreen', '/mapviewscreen', '/matchchatscreen', '/matchdetailsscreen',
  '/matchhistoryscreen', '/matchratingscreen', '/matchresultsubmitscreen', '/mymatcheslistscreen',
  '/myteamsscreen', '/newchallengescreen', '/openchallengesscreen', '/playerprofilescreen',
  '/playersdirectoryscreen', '/playersneededscreen', '/postopenspotsscreen', '/rateindividualplayersscreen',
  '/reportcontentscreen', '/resultsscreen', '/reviewsscreen', '/rolesselectscreen', '/searchfiltersmodalscreen',
  '/shareteamsheetscreen', '/singleplayerprofilescreen', '/smsverifyscreen', '/sportsselectscreen',
  '/teamdetailedratingscreen', '/teamdirectoryscreen', '/teaminvitescreen', '/teammanagementscreen',
  '/teammatchesscreen', '/teamplayerscreen', '/teampostsfeedscreen', '/teamprofiledetailscreen',
  '/teamstatsscreen', '/tournamentdashboardscreen', '/tournamentdetailsscreen', '/tournaments',
  '/userprofilescreen', '/verificationcodescreen', '/verifyaccountscreen', '/not-a-real-route',
];

(() => {
  const state = JSON.parse(localStorage.getItem('__uxAudit') || '{}');
  state.__routes = ROUTES;
  state.__i = state.__i || 0Utils++;
  localStorage.setItem('__uxAudit', JSON.stringify(state));
  const p = ROUTES[state.__i];
  if (!p) return 'DONE';
  location.href = 'http://localhost:4173' + (p.startsWith('/tournament') || p === '/not-a-real-route' ? p : p + '?audit=1');
  return p;
})();
