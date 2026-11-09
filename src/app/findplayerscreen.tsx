/**
 * "Find players" (linked from Home and Discover).
 *
 * The previous implementation filtered `profiles` on `role`, `rating_avg` and
 * `district` — none of those columns exist in the schema — so the query failed with
 * 42703 and the screen always rendered "No players found" while the error was
 * discarded. `playersdirectoryscreen` already implements this correctly on top of the
 * `search_players` RPC (guest-enabled, geo-aware, privacy-filtered). This route now
 * reuses it instead of keeping a second, permanently empty implementation.
 */
export { default } from './playersdirectoryscreen';
