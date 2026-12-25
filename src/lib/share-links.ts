import * as Linking from 'expo-linking';
import { Platform } from 'react-native';

function buildAppLink(path: string, params?: Record<string, string>): string {
  if (Platform.OS === 'web') {
    const configured = process.env.EXPO_PUBLIC_WEB_URL?.trim();
    const origin = typeof window !== 'undefined' ? window.location.origin : '';
    const base = (configured || origin || 'https://nepalsportleague.com').replace(/\/$/, '');
    const url = new URL(`/${path.replace(/^\//, '')}`, base);
    if (params) {
      for (const [k, v] of Object.entries(params)) {
        if (v) url.searchParams.set(k, v);
      }
    }
    return url.toString();
  }
  return Linking.createURL(path, { queryParams: params });
}

export function buildPlayerShareMessage(input: {
  userId?: string | null;
  displayName: string;
  area?: string | null;
  sportsSummary?: string | null;
  matchesPlayed?: number | null;
  ratingAvg?: number | null;
  teamsSummary?: string | null;
}): string {
  const lines: string[] = [
    `${input.displayName}${input.area ? ` · ${input.area}` : ''} — Athlete Profile on Nepal Sport League`,
  ];
  if (input.sportsSummary) lines.push(`Sports: ${input.sportsSummary}`);
  const statParts: string[] = [];
  if (typeof input.matchesPlayed === 'number') statParts.push(`${input.matchesPlayed} matches`);
  if (input.ratingAvg != null) statParts.push(`★ ${Number(input.ratingAvg).toFixed(1)} rating`);
  if (statParts.length) lines.push(`Stats: ${statParts.join(' · ')}`);
  if (input.teamsSummary) lines.push(`Teams: ${input.teamsSummary}`);
  if (input.userId) {
    lines.push(`View profile: ${buildAppLink('singleplayerprofilescreen', { id: input.userId })}`);
  }
  return lines.join('\n');
}

export function buildPostShareMessage(input: {
  postId: string;
  teamId: string;
  teamName: string;
  authorName?: string | null;
  kind?: string | null;
  body: string;
}): string {
  const kindLabel = input.kind === 'result'
    ? 'Match result'
    : input.kind === 'looking'
      ? 'Looking for players'
      : 'Announcement';
  const excerpt = input.body.length > 140 ? `${input.body.slice(0, 140).trimEnd()}…` : input.body;
  const by = input.authorName ? ` by ${input.authorName}` : '';
  const link = buildAppLink('teampostsfeedscreen', { teamId: input.teamId });
  return `${kindLabel}${by} from ${input.teamName} on Nepal Sport League:\n"${excerpt}"\nView team posts: ${link}`;
}

export function buildTeamShareMessage(input: {
  teamId: string;
  teamName: string;
  sportName?: string | null;
  area?: string | null;
  isOfficialClub?: boolean;
  foundedYear?: number | null;
}): string {
  const label = input.isOfficialClub ? 'Official Sports Club' : 'Team';
  const meta = [input.sportName, input.area, input.foundedYear ? `Est. ${input.foundedYear}` : null].filter(Boolean).join(' · ');
  const link = buildAppLink('teamprofiledetailscreen', { id: input.teamId });
  return `${input.teamName} (${label})${meta ? `\n${meta}` : ''}\nView on Nepal Sport League: ${link}`;
}

export function buildTeamInviteShareMessage(input: {
  teamName: string;
  inviteCode: string;
  isCoachInvite?: boolean;
}): string {
  const link = buildAppLink('teaminvitescreen', { code: input.inviteCode });
  const rolePrefix = input.isCoachInvite ? 'Coach invited you to join' : 'Join';
  return `${rolePrefix} ${input.teamName} on Nepal Sport League!\nInvite Code: ${input.inviteCode}\nJoin directly: ${link}`;
}

export function buildTournamentInviteShareMessage(input: {
  tournamentId: string;
  tournamentName: string;
  inviteCode: string;
  sportName?: string | null;
}): string {
  const link = buildAppLink('tournamentdetailsscreen', { id: input.tournamentId, code: input.inviteCode });
  return `Register your team for ${input.tournamentName}${input.sportName ? ` (${input.sportName})` : ''} on Nepal Sport League!\nTournament Code: ${input.inviteCode}\nOpen tournament: ${link}`;
}

export function buildMatchShareMessage(input: {
  matchId: string;
  teamA: string;
  teamB: string;
  startsAt?: string | null;
  groundName?: string | null;
  format?: string | null;
  scoreA?: number | null;
  scoreB?: number | null;
  status?: string | null;
}): string {
  const lines: string[] = [];
  const isFinal = input.status === 'completed' || (input.scoreA != null && input.scoreB != null);
  if (isFinal && input.scoreA != null && input.scoreB != null) {
    lines.push(`${input.teamA} ${input.scoreA} – ${input.scoreB} ${input.teamB}`);
  } else {
    lines.push(`${input.teamA} vs ${input.teamB}`);
  }
  const meta: string[] = [];
  if (input.startsAt) {
    try {
      meta.push(new Date(input.startsAt).toLocaleString('en', { dateStyle: 'medium', timeStyle: 'short' }));
    } catch {
      meta.push(input.startsAt);
    }
  }
  if (input.groundName) meta.push(input.groundName);
  if (input.format) meta.push(input.format);
  if (meta.length) lines.push(meta.join(' · '));
  const link = buildAppLink('matchdetailsscreen', { id: input.matchId });
  lines.push(`View on Nepal Sport League: ${link}`);
  return lines.join('\n');
}

export function buildChallengeShareMessage(input: {
  challengeId: string;
  teamName: string;
  sportName?: string | null;
  startsAt?: string | null;
  groundName?: string | null;
  playersPerSide?: number | null;
  skill?: string | null;
  format?: string | null;
  status?: string | null;
}): string {
  const lines: string[] = [];
  lines.push(`${input.teamName} challenges you to ${input.sportName ?? 'a match'}!`);
  const meta: string[] = [];
  if (input.startsAt) {
    try {
      meta.push(new Date(input.startsAt).toLocaleString('en', { dateStyle: 'medium', timeStyle: 'short' }));
    } catch {
      meta.push(input.startsAt);
    }
  }
  if (input.groundName) meta.push(input.groundName);
  if (input.playersPerSide) meta.push(`${input.playersPerSide}v${input.playersPerSide}`);
  if (input.skill) meta.push(input.skill);
  if (input.format) meta.push(input.format);
  if (meta.length) lines.push(meta.join(' · '));
  if (input.status && input.status !== 'open') lines.push(`Status: ${input.status}`);
  const link = buildAppLink('challengedetailscreen', { id: input.challengeId });
  lines.push(`View challenge: ${link}`);
  return lines.join('\n');
}
