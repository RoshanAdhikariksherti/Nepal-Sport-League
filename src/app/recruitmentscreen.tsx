/**
 * "Recruitment board" (linked from the team profile tools).
 *
 * The previous implementation read a `recruitments` table that has never existed in
 * the schema, so it always showed "No applications" and its Accept/Reject buttons
 * only mutated local state. The real recruitment data is already modelled by
 * `team_join_requests` and `spot_requests`, and `joinrequestsscreen` renders and
 * decides both through the `list_join_requests` / `decide_join_request` and
 * `list_spot_requests` / `decide_spot_request` RPCs. This route now shows that
 * screen instead of a second, dead implementation.
 */
export { default } from './joinrequestsscreen';
