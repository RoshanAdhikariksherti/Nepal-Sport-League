/**
 * `/leaderboardviewscreen` is the route the Explore grid links to. It used to be a
 * separate scaffold that queried a `leaderboard` table which has never existed in
 * the schema, so it always rendered "No data".
 *
 * The real, RPC-backed leaderboard lives in `leaderboardscreen` (`player_leaderboard`
 * / `team_leaderboard`). Both routes now render the same screen instead of keeping a
 * second, permanently empty implementation.
 */
export { default } from './leaderboardscreen';
