/**
 * "League table" (linked from the tournament detail screen).
 *
 * The previous implementation selected from a `standings` table that never existed,
 * so the page always rendered an empty table. Standings are computed by the
 * `league_standings` RPC and rendered by `leaguestandingsscreen`, which this route
 * now reuses. Callers must pass `leagueId`.
 */
export { default } from './leaguestandingsscreen';
