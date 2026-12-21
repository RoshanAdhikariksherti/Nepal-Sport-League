import { useCallback, useMemo } from 'react';
import { useRouter } from 'expo-router';

export const routes = {
  Achievements: '/achievementsscreen',
  AdminDashboard: '/admindashboardscreen',
  AdminOwnershipClaims: '/adminownershipclaimsscreen',
  AdminReports: '/adminreportsscreen',
  AppNotifications: '/appnotificationscreen',
  AppSettings: '/appsettingsscreen',
  AskToPlay: '/asktoplayscreen',
  AuthCallback: '/auth/callback',
  BlockedUsers: '/blockedusersscreen',
  BookGround: '/bookgroundscreen',
  Bracket: '/bracketscreen',
  Calendar: '/calendarscreen',
  ChallengeDetail: '/challengedetailscreen',
  ChatsList: '/(tabs)/chats',
  ChatsListScreen: '/chatslistscreen',
  CreateMatch: '/creatematchscreen',
  CreatePostModal: '/createpostmodalscreen',
  CreateTeam: '/createteamscreen',
  CreateTournament: '/createtournamentscreen',
  EditUserProfile: '/edituserprofilescreen',
  EnterInvitationCode: '/auth/enter-invitation-code',
  Explore: '/(tabs)/explore',
  FindMatch: '/findmatch',
  FindTeam: '/teamdirectoryscreen',
  FindTournament: '/findtournscreen',
  FindVenue: '/findvenuescreen',
  Fixtures: '/fixturesscreen',
  ForgotPassword: '/auth/forgot-password',
  GroundAvailability: '/groundavailabilitiescreen',
  GroundLocations: '/groundlocationsscreen',
  Home: '/(tabs)/home',
  JoinRequests: '/joinrequestsscreen',
  Leaderboard: '/leaderboardscreen',
  LeagueList: '/leaguescreen',
  LeagueStandings: '/leaguestandingsscreen',
  Lineup: '/lineupscreen',
  LiveScores: '/livescorescreen',
  LocationSelect: '/locationselectscreen',
  Login: '/auth/login',
  ManageChallenges: '/managechallengesscreen',
  ManageGrounds: '/managegroundsscreen',
  ManageMatches: '/managematchscreen',
  ManagePlayers: '/manageplayerscreen',
  ManageTeamDetails: '/manageteamdetailsscreen',
  ManageTeams: '/manageteamscreen',
  ManageTournaments: '/managetournamentsscreen',
  MapView: '/mapviewscreen',
  MatchChat: '/matchchatscreen',
  MatchDetails: '/matchdetailsscreen',
  MatchHistory: '/matchhistoryscreen',
  MatchRating: '/matchratingscreen',
  MatchResultSubmit: '/matchresultsubmitscreen',
  MyMatches: '/mymatcheslistscreen',
  MyTeams: '/myteamsscreen',
  NewChallenge: '/newchallengescreen',
  Onboarding: '/onboardingscreen',
  OpenChallenges: '/openchallengesscreen',
  PlayersDirectory: '/playersdirectoryscreen',
  PlayerProfile: '/playerprofilescreen',
  PlayersNeeded: '/playersneededscreen',
  PostOpenSpots: '/postopenspotsscreen',
  RateIndividualPlayers: '/rateindividualplayersscreen',
  ReportContent: '/reportcontentscreen',
  ResetPassword: '/auth/reset-password',
  Results: '/resultsscreen',
  Reviews: '/reviewsscreen',
  RolesSelect: '/rolesselectscreen',
  SearchFilters: '/searchfiltersmodalscreen',
  SendInvitation: '/auth/send-invitation',
  SetNewPassword: '/setnewpasswordscreen',
  SetupProfile: '/setupprofilescreen',
  ShareTeamSheet: '/shareteamsheetscreen',
  SignUp: '/auth/signup',
  SinglePlayerProfile: '/singleplayerprofilescreen',
  SplashScreen: '/splashscreen',
  SportsSelect: '/sportsselectscreen',
  TeamDirectory: '/teamdirectoryscreen',
  TeamDetailedRating: '/teamdetailedratingscreen',
  TeamInvite: '/teaminvitescreen',
  CommunityFeed: '/(tabs)/post',
  TeamManagementScreen: '/teammanagementscreen',
  TeamMatches: '/teammatchesscreen',
  TeamPlayers: '/teamplayerscreen',
  TeamPostsFeed: '/teampostsfeedscreen',
  TeamProfileDetail: '/teamprofiledetailscreen',
  TeamStatistics: '/teamstatsscreen',
  TournamentDashboard: '/tournamentdashboardscreen',
  TournamentDetails: '/tournamentdetailsscreen',
  UpgradeProfile: '/upgradeprofilescreen',
  HireRequests: '/hirerequestsscreen',
  MyFollowing: '/myfollowingscreen',
  GroundOwnerPortal: '/groundownerportalscreen',
  UserProfile: '/(tabs)/profile',
  UserProfileScreen: '/userprofilescreen',
  VerifyAccount: '/verifyaccountscreen',
  VerifyEmail: '/auth/verify-email',
  VerifyWhatsApp: '/auth/verify-whatsapp',
  VerificationCode: '/verificationcodescreen',
} as const;

/** Valid navigation keys. Passing anything else to `navigate`/`replace` is now a compile-time error. */
export type RouteKey = keyof typeof routes;

// Lazy import to avoid circular dependencies
let navigationHistory: any = null;
const getNavigationHistory = () => {
  if (!navigationHistory) {
    try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports -- lazy import intentionally breaks a circular dependency
    navigationHistory = require('@/lib/navigation-history').navigationHistory;
    } catch {
      // Navigation history not available yet
      return null;
    }
  }
  return navigationHistory;
};

/**
 * Navigation helper bound to the route table above.
 *
 * The returned object is memoised: screens pass `navigation.navigate` (or the
 * whole object) into `useCallback`/list render callbacks, and a fresh object on
 * every render would re-create those callbacks and re-render every list row.
 */
export function useAppNavigation() {
  const router = useRouter();

  const navigate = useCallback((screen: keyof typeof routes, params?: Record<string, string>) => {
    const route = routes[screen];
    if (!route) {
      console.warn(`useAppNavigation: No route mapped for screen "${String(screen)}"`);
      return;
    }
    // When navigating to a tab screen from any depth in the app,
    // switch to the tab and replace/dismiss stack screens so it reliably lands on that tab.
    if (route.startsWith('/(tabs)/')) {
      try {
        if (typeof (router as any).dismissAll === 'function') {
          (router as any).dismissAll();
        }
      } catch {
        // Ignore if dismissAll not supported in current state
      }
      // Clear navigation history when going to tabs
      const navHistory = getNavigationHistory();
      if (navHistory) {
        navHistory.clearToTab(route);
      }
      if (params) {
        router.replace({ pathname: route, params } as any);
      } else {
        router.replace(route as any);
      }
      return;
    }
    
    // Track navigation in history
    const navHistory = getNavigationHistory();
    if (navHistory) {
      navHistory.push(route, params);
    }
    
    if (params) {
      router.push({ pathname: route, params } as any);
    } else {
      router.push(route as any);
    }
  }, [router]);

  const replace = useCallback((screen: keyof typeof routes, params?: Record<string, string>) => {
    const route = routes[screen];
    if (!route) {
      console.warn(`useAppNavigation: No route mapped for screen "${String(screen)}"`);
      return;
    }
    if (params) {
      router.replace({ pathname: route, params } as any);
    } else {
      router.replace(route as any);
    }
  }, [router]);

  const goBack = useCallback(() => {
    // Try to use navigation history first for better back experience
    const navHistory = getNavigationHistory();
    if (navHistory && navHistory.canGoBack()) {
      navHistory.goBack();
      return;
    }
    
    // Fall back to router back
    if (router.canGoBack()) {
      router.back();
    } else {
      router.replace('/(tabs)/home');
    }
  }, [router]);

  return useMemo(() => ({ navigate, replace, goBack }), [navigate, replace, goBack]);
}
