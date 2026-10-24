import { useRouter } from 'expo-router';

const routes: Record<string, string> = {
  Achievements: '/achievementsscreen',
  AdminDashboard: '/admindashboardscreen',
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
  EmptyState: '/emptystatescreen',
  EnterInvitationCode: '/auth/enter-invitation-code',
  Explore: '/(tabs)/explore',
  FindMatch: '/findmatch',
  FindPlayer: '/findplayerscreen',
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
  LeaderboardView: '/leaderboardviewscreen',
  LeagueList: '/leaguescreen',
  LeagueStandings: '/leaguestandingsscreen',
  LeagueTable: '/leaguetablescreen',
  Lineup: '/lineupscreen',
  LiveScores: '/livescorescreen',
  LiveScoresView: '/livescoreviewscreen',
  LocationSelect: '/locationselectscreen',
  Login: '/auth/login',
  ManageChallenges: '/managechallengesscreen',
  ManageMatches: '/managematchscreen',
  ManagePlayers: '/manageplayerscreen',
  ManageTeamDetails: '/manageteamdetailsscreen',
  ManageTeams: '/manageteamscreen',
  ManageTournaments: '/managetournamentsscreen',
  MapView: '/mapviewscreen',
  MatchChat: '/matchchatscreen',
  MatchDetails: '/matchdetailsscreen',
  MatchRating: '/matchratingscreen',
  MatchResultSubmit: '/matchresultsubmitscreen',
  MyMatches: '/mymatcheslistscreen',
  MyTeams: '/myteamsscreen',
  NewChallenge: '/newchallengescreen',
  Onboarding: '/onboardingscreen',
  OpenChallenges: '/openchallengesscreen',
  PlayersDirectory: '/playersdirectoryscreen',
  PlayersNeeded: '/playersneededscreen',
  PostOpenSpots: '/postopenspotsscreen',
  RateIndividualPlayers: '/rateindividualplayersscreen',
  Recruitment: '/recruitmentscreen',
  ReportContent: '/reportcontentscreen',
  ResetPassword: '/auth/reset-password',
  Results: '/resultsscreen',
  Reviews: '/reviewsscreen',
  RoleSelect: '/rolesselectscreen',
  SearchFilters: '/searchfiltersmodalscreen',
  SendInvitation: '/auth/send-invitation',
  SetNewPassword: '/setnewpasswordscreen',
  SettingsDashboard: '/settingsdashboardscreen',
  ShareTeamSheet: '/shareteamsheetscreen',
  SetupProfile: '/setupprofilescreen',
  SignUp: '/auth/signup',
  SinglePlayerProfile: '/singleplayerprofilescreen',
  SmsVerify: '/smsverifyscreen',
  SplashScreen: '/splashscreen',
  SportsSelect: '/sportsselectscreen',
  TeamChat: '/teamchatscreen',
  TeamDirectory: '/teamdirectoryscreen',
  TeamDetailedRating: '/teamdetailedratingscreen',
  TeamInvite: '/teaminvitescreen',
  TeamManagement: '/(tabs)/team',
  TeamManagementScreen: '/teammanagementscreen',
  TeamMatches: '/teammatchesscreen',
  TeamPlayers: '/teamplayerscreen',
  TeamPostsFeed: '/teampostsfeedscreen',
  TeamProfileDetail: '/teamprofiledetailscreen',
  TeamStatistics: '/teamstatsscreen',
  TournamentDashboard: '/tournamentdashboardscreen',
  TournamentDetails: '/tournamentdetailsscreen',
  UserProfile: '/(tabs)/profile',
  UserProfileScreen: '/userprofilescreen',
  VerifyAccount: '/verifyaccountscreen',
  VerifyEmail: '/auth/verify-email',
  VerifyWhatsApp: '/auth/verify-whatsapp',
  VerificationCode: '/verificationcodescreen',
};

export function useAppNavigation() {
  const router = useRouter();

  return {
    navigate(screen: keyof typeof routes, params?: Record<string, string>) {
      const route = routes[screen];
      if (params) {
        router.push({ pathname: route, params } as any);
      } else {
        router.push(route as any);
      }
    },
    goBack() {
      if (router.canGoBack()) {
        router.back();
      } else {
        router.replace('/(tabs)/home');
      }
    },
  };
}
