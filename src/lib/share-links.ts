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
