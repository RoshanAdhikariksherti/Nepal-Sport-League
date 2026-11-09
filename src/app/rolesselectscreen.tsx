import { Redirect } from 'expo-router';

/**
 * Onboarding role step (deprecated).
 *
 * This screen wrote `profiles.role`, a column that exists in no migration, so every
 * new user's choice was silently discarded (the update failed with 42501 and the
 * error was ignored) before the flow continued to the location step.
 *
 * Roles in this product are per-team (`team_members.role`: admin / vice_captain /
 * player) and are granted when a player creates or joins a team — there is no global
 * "coach" or "referee" account type to store. The step is therefore kept as a route
 * (deep links and older builds still resolve) but forwards straight to the location
 * step that follows it.
 */
export default function RoleSelectScreen() {
  return <Redirect href="/locationselectscreen" />;
}
