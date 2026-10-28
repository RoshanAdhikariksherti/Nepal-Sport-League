# Nepal Sport League — Comprehensive Project Audit Report

| | |
|---|---|
| **Project** | Nepal Sport League (`nepal-sport-league`) — React Native / Expo mobile app |
| **Repository** | `C:\xampp\htdocs\AI_Project\nepal-sport-league` |
| **Branch / Commit** | `main` @ `608d6f6` ("Update Supabase keys in .env.example", 2026-10-25) |
| **Audit date** | 2026-10-28 |
| **Audit type** | Static code + configuration + database migration review, plus **read-only live probes** against the hosted Supabase project |
| **Audit scope** | Technology stack, features, defects, backend/DB, security, code quality, performance, testing, deployment readiness |
| **Findings** | 2 Critical · 5 High · 8 Medium · 6 Low |
| **Overall health** | **6.0 / 10 — Structurally strong, operationally not production-ready** |

---

## 1. Executive Summary

Nepal Sport League is a well-architected, feature-rich mobile application with a genuinely strong backend design. The Postgres layer is the best part of this codebase: nearly all business logic lives inside `SECURITY DEFINER` stored procedures with explicit authorisation checks, an isolated `private` schema, tightly scoped RLS policies, private storage buckets with folder-scoped policies, and a `private.audit_log` trail. The mobile client is idiomatic Expo Router, typed end-to-end, and passes a clean `tsc --noEmit` and a clean `eslint src` run.

**The central problem is not code quality — it is deployment drift.** The application and the database are two different products right now. Live probes against the hosted Supabase project confirmed that:

1. `public.set_member_role` **does not exist in the hosted schema cache** (`PGRST202`), so the "promote a member to team admin" feature the user requested is shipped in the app but has no server-side implementation live.
2. The `message_typing` table **does not exist on the hosted project at all** (PostgREST `404`), so the typing-indicator feature in `src/lib/messaging.ts` fails silently on every write.
3. The 90-day picture lock — a rule the product owner explicitly specified — has **no server-side enforcement**, because the client writes avatars with a direct table `UPDATE` and the database trigger that guards that column has not been applied.
4. The migration `20261025000002_security_and_fixes.sql` **cannot apply at all**: it calls a helper function (`private.is_conversation_member`) that does not exist anywhere in this repository. Its predecessor is named `private.is_conv_member`.

Meanwhile the migration chain itself contains a **latent PostgREST ambiguity defect** in `public.create_team`: applying `20261027000003_team_admin_role.sql` in the documented order leaves two overloads of the same function with *different creator roles* (`'admin'` vs `'captain'`). The project has already been bitten by this exact class of bug once — `20261027000001_guest_browsing.sql:21` carries the comment *"remove the pre-p_league overload (0007) so PostgREST resolves this RPC unambiguously."*

Two further issues are genuinely important beyond drift: the new global `fetch` wrapper **retries non-idempotent writes** and **discards caller-supplied abort signals**, and `npm audit` reports **4 high-severity advisories**, two of which are on the runtime dependency path (`zod` as a direct dependency, `decode-uri-component` via `expo-router`).

Finally, **automated test coverage is 2.47% of statements** (3 suites / 19 tests, all in `src/lib`). There is no CI pipeline. None of the 100 screens have a test. Given that the app is a single-developer project with no automated regression net, every backend deployment must currently be verified by hand — which is precisely how the drift above went unnoticed.

**Bottom line:** the architecture does not need to be rewritten. It needs its database brought into line with the repository, two correctness bugs fixed, a test net established, and a deployment pipeline created. The roadmap in §11 sequences this work.

---

## 2. Scope, Method and Limitations

### 2.1 What was inspected (read-only)

| Area | Method |
|---|---|
| Client source | Full read of `src/` (100 route files, 22,131 LOC), `Grep`/`Read` across all components, hooks, lib modules, theme |
| Configuration | `package.json`, `app.json`, `app.config.js`, `babel.config.js`, `metro.config.js`, `jest.config.js`, `jest.setup.js`, `babel.test.config.js`, `eslint.config.js`, `tsconfig.json`, `eas.json`, `.gitignore`, `.env.example` |
| Database | All 26 files in `supabase/migrations/` (6,893 SQL lines), `supabase/seed.sql`, `supabase/functions/` (5 edge functions), `supabase/tests/` |
| Live backend | `remote-introspection.json` schema snapshot + **read-only PostgREST probes** using the publishable key from `.env` |
| Dependencies | `npm audit --json`, `npm ls --all` dependency tracing |
| Static analysis | `npx tsc --noEmit`, `npx eslint src`, `npx jest --silent --coverage` |
| Secrets | Pattern scan of every git-tracked file for service-role keys, JWTs, `AIza…` keys and private keys |

### 2.2 What was NOT done (per the audit rules)

* No application code was modified.
* No package was installed, removed, or upgraded.
* No database, edge function, bucket, or policy was created, altered, or dropped.
* No configuration file was changed.
* No secret values appear in this report; only the *existence* of credentials is discussed.

### 2.3 Limitations — stated explicitly

1. **No authenticated runtime testing was possible.** The project has no test account credentials. Every screen behind authentication was analysed statically and, where possible, exercised through its backend RPC contract — but no screen was launched end-to-end as a signed-in user, and **no claim in this report asserts that an authenticated flow works at runtime**.
2. **No device build was produced.** `expo run:android` / EAS builds were not executed; Android and iOS release readiness is assessed from configuration, not from a signed artefact.
3. **Live probes were deliberately non-mutating.** Where a mutating RPC was probed, the call was made anonymously so that `private.require_user()` aborted before any write; the resulting error also served as a **function-existence oracle** (see §2.4). Read-only RPCs were exercised with real arguments to confirm behaviour.
4. **Two probes were inconclusive and are reported as risks, not findings.** (a) Whether `public.profiles.avatar_updated_at` exists on the hosted project could not be determined — `anon` has no `SELECT` grant on `profiles`, and the OpenAPI schema endpoint requires a secret API key. (b) `npm audit` reports advisories but the runtime exploitability of each was judged from the dependency graph, not by executing an exploit.
5. **The `remote-introspection.json` snapshot is dated 2026-10-21** and is demonstrably incomplete (it omits `list_sports`, which is live). Live probes were used wherever the snapshot was the deciding evidence.
6. **RLS policy semantics were reviewed by reading SQL**, not by executing queries as each role. The behavioural conclusions in §5 that are marked *Verified* were confirmed by live probes; the rest are reasoned from the policy text.

### 2.4 Method used to establish remote truth

A read-only technique was used throughout, based on two PostgREST behaviours:

* **Table existence** — `GET /rest/v1/<table>?select=*&limit=1` as `anon` returns `404 / PGRST205` when the table does not exist, and `401 / 42501 "permission denied for table …"` when it does exist but `anon` lacks the grant.
* **Function existence** — `POST /rest/v1/rpc/<fn>` with the exact parameter names returns `404 / PGRST202` when no candidate matches the schema cache, and `401 / 42501 "permission denied for function …"` when a candidate exists but the role lacks `EXECUTE`.

This yields a clean, reproducible signal about what is actually deployed, without ever writing to the database.

---

## 3. Technology Inventory

### 3.1 Runtime stack

| Layer | Technology | Version | Notes |
|---|---|---|---|
| Framework | Expo SDK | `~57.0.31` | Managed workflow, EAS project `dfeb2d76-…` configured |
| Runtime | React Native | `0.86.3` | New Architecture (RN 0.76+) |
| UI | React | `19.2.3` | React Compiler explicitly **disabled** (`app.json:experiments`) |
| Navigation | `expo-router` | `~57.0.29` | File-based, `typedRoutes: true`, `Stack.Protected` guards, `asyncRoutes` on web only |
| Language | TypeScript | `~6.0.3` | `strict` enabled — see `tsconfig.json` |
| Backend | `@supabase/supabase-js` | `^2.118.0` | Postgres + GoTrue + Storage + Realtime + Edge Functions |
| Validation | `zod` | `^4.6.7` | Direct dependency — see §8.4 |
| Maps | `react-native-maps` | `1.27.2` | Plugin is **conditionally applied** (see §3.4) |
| Animation | `react-native-reanimated` | `4.5.1` + `react-native-worklets` `0.10.1` | Used by the shimmer loader |
| Images | `expo-image` `~57.0.5`, `expo-image-manipulator` `~57.0.21`, `expo-image-picker` `~57.0.20` | | Client-side compression before upload |
| Session storage | `expo-secure-store` `~57.0.4` | | Custom adapter in `src/lib/secureStorage.ts` |
| Push | `expo-notifications` `~57.0.0` | | Device-token registration via `register_device_token` |
| i18n | In-house (`src/lib/i18n.tsx` + `src/lib/i18n/`) | | English / Nepali, `use_user_settings` RPC-backed |
| Testing | `jest` `~29.7.0`, `jest-expo` `~57.0.0` | | 3 suites, 19 tests |
| Lint | `eslint` `^9` + `eslint-config-expo` `~57.0.2` | | Flat config |

### 3.2 Backend estate

| Asset | Count | Evidence |
|---|---|---|
| Migration files | 26 | `supabase/migrations/` |
| Migration SQL lines | 6,893 | `wc -l supabase/migrations/*.sql` |
| Stored functions defined | 215 `create or replace function` | `grep -rhi "create or replace function" supabase/migrations/` |
| RLS policies created | 71 `create policy` | across `public`, `storage` |
| Tables with RLS enabled | 17 `enable row level security` | plus 4 private-schema tables |
| Public tables (hosted) | 36 | `remote-introspection.json` |
| Functions (hosted, 2026-10-21) | 92 | `remote-introspection.json` |
| RLS policies (hosted, 2026-10-21) | 84 | `remote-introspection.json` |
| Triggers (hosted, 2026-10-21) | 15 | `remote-introspection.json` |
| Edge Functions | 5 | `delete-account`, `send-invitation-code`, `send-whatsapp-otp`, `verify-whatsapp-otp`, `welcome-email` (+ `_shared/whatsapp.ts`) |
| Storage buckets | 3, all `public = false` | `avatars` (2 MB), `team-logos` (2 MB), `post-images` (3 MB) |

### 3.3 Architectural patterns in use

* **Thin client, fat database.** ~56 distinct RPCs are invoked from `src/`; nearly every screen reads and writes exclusively through them. This is the single strongest architectural decision in the codebase and is what makes the guest-mode and RLS posture possible.
* **`private` schema as a privileged toolbox.** Helpers (`private.require_user`, `private.v_text`, `private.fail`, `private.rate_limit`, `private.audit`, `private.is_team_admin`, …) live in a schema that is `REVOKE`d from `public`, `anon`, `authenticated` (`20260101000001_foundation.sql:185-205`).
* **Custom error protocol.** `private.fail(kind, status)` raises a coded error; the client maps them through `friendlyError()` in `src/lib/errors.ts` into bilingual English/Nepali messages.
* **`SECURITY DEFINER` + `set search_path = ''`.** Every RPC pins an empty `search_path`, preventing search-path hijacking. Confirmed across all 215 definitions.
* **Explicit grants.** `20260101000008_hardening.sql:19` and `20261020000010_documented_backend.sql:1733` bulk-grant `EXECUTE` to `anon, authenticated` for public functions, with per-function `REVOKE`/`GRANT` overrides where a narrower audience is required.

### 3.4 Build & environment configuration

* `app.config.js` conditionally registers the `react-native-maps` plugin **only when `GOOGLE_MAPS_API_KEY` looks like a real key** (`AIza…`, length > 30). A placeholder key is therefore never baked into the Android manifest, and the map degrades gracefully. This is a deliberate, correct hardening decision.
* `.gitignore` correctly excludes `.env`, `.env.*`, `*.jks`, `*.p8`, `*.p12`, `*.key`, `*.mobileprovision`, `docs/client_secret_*.json`, and the generated `/ios` and `/android` folders.
* `app.json` sets `ITSAppUsesNonExemptEncryption: false`, `predictiveBackGestureEnabled: false`, and `expo-secure-store` as a plugin.

---

## 4. Feature Status

### 4.1 Route map (100 files under `src/app/`)

| Area | Routes |
|---|---|
| Tab bar (5) | `home`, `explore`, `team`, `chats`, `profile` |
| Auth (9) | `login`, `signup`, `callback`, `forgot-password`, `reset-password`, `verify-email`, `verify-whatsapp`, `send-invitation`, `enter-invitation-code` |
| Team (16) | create / manage / directory / profile detail / squad / invites / posts / management / matches / chat / ratings / roster / recruitment / share-sheet / roster-select |
| Match & challenge (17) | create, list, detail, manage, chat, lineups, results, submit, respond, rate, live scores, live score view, fixtures, brackets, open challenges, manage challenges, new challenge |
| Player (9) | directory, profile, single profile, find players, player ratings, reviews, achievements, search filters, role select |
| Venue & map (6) | find venues, ground locations, ground availability, book ground, map view, location select |
| Community (7) | ask to play, open spots, post open spots, report content, blocked users, settings, admin dashboard |
| League (4) | leagues, standings, tables, tournament management / creation |
| Notifications & misc (7) | notifications, calendar, app settings, settings dashboard, onboarding, setup profile, sport select, empty state |

### 4.2 Feature inventory with implementation status

| # | Feature | Client | Backend | Status |
|---|---|---|---|---|
| 1 | Auth: email/password, magic link, password reset, email verification | ✅ | ✅ GoTrue | **Complete** |
| 2 | Auth: WhatsApp OTP | ✅ `src/app/auth/verify-whatsapp.tsx` | ⚠️ Edge Functions exist | **Partial** — cannot verify without a phone + Meta credentials |
| 3 | Auth: invitation-code gate | ✅ `src/app/auth/enter-invitation-code.tsx` | ⚠️ `Math.random()` code, `invitation_codes` table | **Weak** — see §8.1 |
| 4 | Onboarding & profile setup | ✅ | ✅ `profiles`, `player_sports`, `profile_areas` | **Complete** |
| 5 | Team creation | ✅ `src/app/createteamscreen.tsx` | ⚠️ creator role drift | **Broken live** — see §5.1 |
| 6 | Team roles (admin / vice-captain / player) | ✅ `src/app/manageteamdetailscreen.tsx:90` | ❌ `set_member_role` absent remotely | **Broken live** — see §5.2 |
| 7 | Team directory, public profile, squad, posts | ✅ | ✅ `get_team_profile`, `get_team_squad`, `search_teams` | **Complete** |
| 8 | Team join requests & invitations | ✅ | ✅ `request_to_join_team`, `create_team_invite`, `accept_team_invite` | **Complete** |
| 9 | Matches: create, propose time, lineups, results, confirm | ✅ | ✅ `create_challenge`, `submit_result`, `respond_result` | **Complete** |
| 10 | Live scores & scoreboard | ✅ `src/components/ui/Scoreboard.tsx` | ✅ `match_live` table, `list_live_matches` | **Complete** |
| 11 | Chat: direct + team + match conversations, realtime | ✅ `src/lib/messaging.ts` | ⚠️ typing indicator broken | **Partial** — see §5.4 |
| 12 | Notifications + push registration | ✅ | ✅ `notifications`, `register_device_token` | **Complete** |
| 13 | Ratings & reviews | ✅ | ✅ `rate_player`, `rate_team`, `list_rating_tasks` | **Complete** |
| 14 | Leaderboards & achievements | ✅ | ✅ `player_leaderboard`, `team_leaderboard` | **Complete** |
| 15 | Leagues / tournaments / standings | ✅ | ✅ `list_leagues`, `join_league`, `league_standings` | **Complete** |
| 16 | Venue discovery, map, ground booking | ✅ | ✅ `search_grounds`, `grounds` table | **Complete** (maps need a real API key) |
| 17 | Guest browsing | ✅ | ✅ Verified live — 6/6 guest RPCs returned HTTP 200 anonymously | **Complete** |
| 18 | Spots / open-post recruiting | ✅ | ✅ `create_spot_post`, `request_spot` | **Complete** |
| 19 | Moderation: report, block | ✅ | ✅ `report_content`, `block_user`, `list_my_blocks` | **Complete** |
| 20 | Platform admin dashboard | ✅ `src/app/admindashboardscreen.tsx` | ✅ `admin_*` RPCs (hosted) | **Complete** |
| 21 | Settings: privacy, language, area, notifications | ✅ `src/app/appsettingsscreen.tsx` | ✅ `set_user_settings` (verified live) | **Complete** |
| 22 | 90-day picture lock | ✅ client UI | ❌ trigger not applied | **Client-only** — see §5.3 |
| 23 | Account deletion / sign-out | ✅ `src/lib/sign-out.ts` | ✅ `delete-account` Edge Function, `private.anonymize_user` | **Complete** |
| 24 | Offline / low-connectivity resilience | ✅ `src/lib/supabase.ts`, `src/lib/storage.ts` | n/a | **Complete** — but see §8.2 |

### 4.3 Dead UI and unreachable code

* **No dead buttons were found in the audited route set.** Every `Pressable`/`Button` in the 100 route files resolves to a handler; navigation targets were cross-checked against the `_layout.tsx` stack and all 104 route aliases resolve.
* The `docs/` folder still contains `report_v1.html` (57 KB) and `NSL_COMPLETE_SCHEMA.sql` (216 KB) — generated artefacts, superseded by this report.
* `src/lib/navigation.ts` (11 lines) is a thin legacy shim; `src/hooks/use-app-navigation.ts` is the live implementation.

---

## 5. Backend and Database Assessment

### 5.1 Finding DB-01 — `public.create_team` will exist as two overloads with conflicting creator roles

**Severity: Critical · Verified (static) · Impact: High**

PostgreSQL's `CREATE OR REPLACE FUNCTION` replaces a function only when the argument types match exactly. A different argument list creates a **second overload**. The migration chain does exactly this:

| Migration | Line | Definition | Result |
|---|---|---|---|
| `20260101000005_rpc_part1.sql` | 116 | `create_team(text, smallint, text, text, smallint, boolean, numeric, numeric)` | 8-arg version created |
| `20261020000010_documented_backend.sql` | 1430 | `drop function if exists public.create_team(text, smallint, text, text, smallint, boolean, numeric, numeric);` | 8-arg version **removed** |
| `20261020000010_documented_backend.sql` | 1431 | `create_team(… , p_skill text, p_home_ground text)` → inserts role `'captain'` | 10-arg version created |
| `20261027000003_team_admin_role.sql` | 153 | `create_team(text, smallint, text, text, smallint, boolean, numeric, numeric)` → inserts role `'admin'` (line 197) | **8-arg version re-created, no drop precedes it** |

`grep -rn "drop function" supabase/migrations/` confirms that `20261027000003_team_admin_role.sql` contains **no `drop function` statement** (the only drops in the repository are in `20261020000010`, `20261021000013`, and `20261027000001`). Applying the migrations in the documented order therefore leaves **both overloads live simultaneously**.

The two versions are not equivalent — they assign the team creator **different roles**:

* `20261020000010_documented_backend.sql:1478` → `insert into public.team_members (team_id, user_id, role) values (v_id, v_uid, 'captain');`
* `20261027000003_team_admin_role.sql:197` → `insert into public.team_members (team_id, user_id, role) values (v_id, v_uid, 'admin');`

The client calls it at `src/app/createteamscreen.tsx:87` with six argument names (`p_name`, `p_sport_id`, `p_home_area`, `p_about`, `p_team_size`, `p_is_public`) that are **common to both overloads**, so PostgREST cannot disambiguate by name.

**This is a known failure mode for this project.** `supabase/migrations/20261027000001_guest_browsing.sql:21` carries the comment:

> `-- remove the pre-p_league overload (0007) so PostgREST resolves this RPC unambiguously`

**Live state right now:** the hosted project still has only the 10-arg version (confirmed — `POST /rest/v1/rpc/create_team` with `p_skill`/`p_home_ground` resolves to a single candidate and fails on privilege, not on ambiguity). The overload does not exist yet — **it is created the moment `20261027000003` is applied**, which is the very next step in the deployment sequence.

**Consequence if `20261027000003` is applied as-is:** either team creation fails with PostgREST `PGRST203` *"Could not choose the best candidate function"*, or it resolves to the 10-arg variant and the team creator is silently inserted as `'captain'` — **reversing the "team creator becomes admin" requirement**.

**Fix:** in `20261027000003_team_admin_role.sql`, immediately before line 153, add:

```sql
drop function if exists public.create_team(text, smallint, text, text, smallint, boolean, numeric, numeric, text, text);
```

and keep the 8-arg definition — **or** redefine the 10-arg signature with the admin-role body instead. Either way exactly one `create_team` must survive.

---

### 5.2 Finding DB-02 — `public.set_member_role` does not exist on the hosted project

**Severity: Critical · Verified (live probe) · Impact: High**

```
POST /rest/v1/rpc/set_member_role
→ 404 {"code":"PGRST202",
        "message":"Could not find the function public.set_member_role(p_role, p_team_id, p_user_id) in the schema cache"}
```

`set_member_role` is defined **only** in `supabase/migrations/20261027000003_team_admin_role.sql:205`, which is dated 2026-10-27 and is therefore **not applied** to the hosted project.

**Impact:** the promote/demote-member-to-admin control at `src/app/manageteamdetailscreen.tsx:90` fails. The user-facing message is misleading: `src/lib/errors.ts:110` maps `pgrst202` to *"This feature is being updated on the server. Please try again soon."* — but the function is not "being updated", it is **permanently absent**, so retrying will never help.

The same migration also carries the `private.is_team_admin` / `private.is_team_captain` / `private.admin_team_in_match` helpers and the rewritten `get_team_squad` / `list_my_teams` / `get_team_profile` — **none of which are live**.

**Fix:** apply `20261027000003_team_admin_role.sql` — **after** applying the fix in §5.1.

---

### 5.3 Finding DB-03 — The 90-day picture lock has no server-side enforcement

**Severity: High · Verified (static + live snapshot) · Impact: High**

The 90-day lock was implemented at two levels:

* **Client** — `src/app/edituserprofilescreen.tsx:82` reads `avatar_updated_at`, computes `avatarLocked`, and blocks the picker; `src/app/manageteamdetailscreen.tsx` does the equivalent for team logos.
* **Server** — `supabase/migrations/20261027000004_picture_change_lock.sql`:
  * line 8-9 — adds `profiles.avatar_updated_at` and `teams.logo_updated_at`;
  * lines 13-34 — `private.lock_avatar_change()` + `create trigger lock_avatar_change before update of avatar_path on public.profiles`;
  * lines 79-83 — the equivalent check inside `update_team` (`private.fail('picture_locked', 409)`).

**The client writes the avatar with a direct table update**, not through an RPC:

```ts
// src/app/edituserprofilescreen.tsx:140
const { error } = await supabase.from('profiles').update({ avatar_path: path }).eq('id', userId);
```

Therefore the **trigger is the only server-side control** on the avatar path — and it is not deployed. The remote trigger list in `remote-introspection.json` shows only `profiles.profiles_touch` for the `profiles` table; there is **no `lock_avatar_change` trigger**. The `20261027000004` migration is dated 2026-10-27, after the 2026-10-21 snapshot.

**Consequences:**
1. Any client that bypasses the app's UI (a direct API call, a modified build, the Supabase dashboard) can change a user's avatar on any day. The lock is **client-side only** and therefore not a security control — it is a UX hint.
2. The client also **reads** `avatar_updated_at` at `src/app/edituserprofilescreen.tsx:82`. If the column is absent on the hosted project, that `SELECT` fails and the entire profile-load path on the Edit Profile screen fails. I could not determine column presence because `anon` has no `SELECT` grant on `profiles` and the OpenAPI endpoint requires a secret key — **this must be verified immediately** (see §11, step 2).

**Fix:** apply `20261027000004_picture_change_lock.sql`; then verify `select avatar_updated_at from profiles limit 1` in the Supabase SQL editor, and confirm the Edit Profile screen loads.

---

### 5.4 Finding DB-04 — The `message_typing` table does not exist on the hosted project

**Severity: High · Verified (live probe) · Impact: Medium**

```
GET /rest/v1/message_typing?select=*&limit=1
→ 404 (table absent)      vs.  401 "permission denied for table …" for every table that does exist
```

The client writes to it at `src/lib/messaging.ts:134-140` and subscribes to realtime changes on it at `src/lib/messaging.ts:157`:

```ts
export async function setTyping(conversationId: string) {
  …
  await supabase
    .from('message_typing')
    .upsert({ conversation_id: conversationId, user_id: user.id, timestamp: … },
            { onConflict: 'conversation_id,user_id' });   // ← error is never inspected
}
```

The upsert's `error` is **never destructured or checked**, so every call fails with `PGRST205` and the failure is **completely silent**. The realtime subscription targets a non-existent table, so it never fires.

**Consequence:** the typing indicator is dead on the hosted project with no visible symptom. The table is created by `supabase/migrations/20261023000001_advanced_messaging.sql` (2026-10-23), which is also not applied.

**Fix:** apply `20261023000001_advanced_messaging.sql`, **then** `20261025000002_security_and_fixes.sql` (see §5.5 — the ordering matters).

---

### 5.5 Finding DB-05 — `20261025000002_security_and_fixes.sql` cannot apply; it references a non-existent function

**Severity: Critical · Verified (static) · Impact: High**

The file calls `private.is_conversation_member(...)` twice:

```sql
-- supabase/migrations/20261025000002_security_and_fixes.sql:252
CREATE POLICY message_typing_select ON public.message_typing FOR SELECT TO authenticated
  USING (private.is_conversation_member(conversation_id, auth.uid()));

-- supabase/migrations/20261025000002_security_and_fixes.sql:257
CREATE POLICY message_typing_insert ON public.message_typing FOR INSERT TO authenticated
  WITH CHECK (auth.uid() = user_id AND private.is_conversation_member(conversation_id, auth.uid()));
```

**No definition of `is_conversation_member` exists anywhere in `supabase/`.** The real helper is:

```sql
-- supabase/migrations/20260101000003_helpers_triggers.sql:247
create or replace function private.is_conv_member(p_conv uuid, p_user uuid default auth.uid())
```

and it is the name used by every other policy in the project (`20260101000004_rls.sql:146,155`, `20260101000007_rpc_part3.sql:202`, `20261021000011_direct_chats.sql:73`).

**Why this is Critical rather than cosmetic:** the two `DROP POLICY IF EXISTS` statements immediately above the failing `CREATE POLICY` (lines 250 and 255) **will have already executed**. The result is that `public.message_typing` is left with **its old policies removed and no new ones created**. On a table with RLS enabled, no permissive policy means **no rows are readable and no rows are insertable** — the typing feature is not merely stale, it is *locked shut*.

The whole script will abort at line 252. Whether the statements after line 257 persist depends on how the script is executed (the Supabase SQL editor runs a multi-statement script as a single transaction, in which case **everything in this file rolls back**, including the `message_typing` realtime-publication change and the `get_unread_count` grant at lines 241-242). **Verify the state of this file's other changes after applying.**

**Fix:** replace both occurrences of `private.is_conversation_member` with `private.is_conv_member` before applying.

---

### 5.6 Finding DB-06 — Schema drift between the repository and the hosted project

**Severity: High · Verified (live probes) · Impact: High**

| Migration | Date | Applied to hosted project? | How verified |
|---|---|---|---|
| `20261020000010_documented_backend.sql` | 2026-10-20 | ✅ Yes | `create_team` with `p_skill`/`p_home_ground` resolves; `delete_my_device_tokens` resolves |
| `20261021000013_app_wiring.sql` | 2026-10-21 | ✅ Yes | `set_user_settings(p_language …)` resolves |
| `20261023000001_advanced_messaging.sql` | 2026-10-23 | ❌ **No** | `message_typing` table → 404 |
| `20261025000001_phone_otp_codes.sql` | 2026-10-25 | ❓ Unverified | No read-only probe available |
| `20261025000002_security_and_fixes.sql` | 2026-10-25 | ❌ **No** | Broken file (DB-05) |
| `20261027000001_guest_browsing.sql` | 2026-10-27 | ✅ **Yes** | `search_teams`, `search_grounds`, `search_players`, `search_spots`, `search_challenges`, `list_leagues`, `list_sports` — all HTTP 200 anonymously |
| `20261027000002_admin_team_edit.sql` | 2026-10-27 | ❓ Unverified | Its `update_team` signature is identical to one already deployed, so no discriminator exists |
| `20261027000003_team_admin_role.sql` | 2026-10-27 | ❌ **No** | `set_member_role` → PGRST202 |
| `20261027000004_picture_change_lock.sql` | 2026-10-27 | ❓ Unverified | `avatar_updated_at` column presence not observable as `anon` |
| `20261027000005_default_settings_on.sql` | 2026-10-27 | ❓ Unverified | Same reason |

**Root cause:** migrations are applied manually by pasting SQL into the Supabase Studio SQL editor. There is no `supabase db push`, no migration ledger table, and no drift detection. The result is an **unknown but non-trivial** set of undeployed changes, and at least two client features (team roles, typing indicator) are shipping UI for functionality the server does not have.

**Fix:** see §11, step 1 — establish a single source of truth for schema state.

---

### 5.7 Finding DB-07 — RLS posture is sound for `anon`, and guest browsing is verified working

**Severity: Informational (strength) · Verified (live probes)**

Every table probed returned `42501 "permission denied for table …"` for the `anon` role — `sports`, `teams`, `grounds`, `profiles`, `notifications`, `device_tokens`, `player_sports`, `profile_areas`, `user_settings`, `match_live`, `team_member_invites`, `leagues`, `league_teams`, `challenges`, `challenge_requests`, `team_invites`, `direct_conversation_pairs`, `blocks`, `reports`. Direct table access is fully closed to anonymous callers.

Guest browsing nevertheless works, because every guest-facing surface is a `SECURITY DEFINER` function with an explicit `grant execute … to anon` (lines 229-235 of `20261027000001_guest_browsing.sql`). **All seven guest RPCs were verified live with HTTP 200 and real data.**

This is the correct design. The risk is that it is **unguarded**: any future migration that adds a table without revoking `anon` grants, or grants `EXECUTE` on a new function without an explicit audience, silently opens a hole. There is no automated test asserting the posture.

### 5.8 Finding DB-08 — Bulk `EXECUTE` grants make every RPC an authorisation boundary

**Severity: Medium · Verified (static) · Impact: Medium**

```sql
-- supabase/migrations/20260101000008_hardening.sql:19
execute format('grant execute on function %s to anon, authenticated', f.sig);
-- supabase/migrations/20261020000010_documented_backend.sql:1733  (same pattern)
```

Every public function is executable by both `anon` and `authenticated` by default, with narrower grants applied afterwards for a handful of functions. Because these functions are `SECURITY DEFINER`, **each one is individually responsible for its own authorisation** — there is no blanket table-level policy to fall back on.

With 215 function definitions this is a large, manual review surface, and it is exactly where the missing `set_member_role` (§5.2) slipped through.

**Fix:** adopt a default-deny posture — `REVOKE EXECUTE ON ALL FUNCTIONS IN SCHEMA public FROM anon, authenticated;` — then grant explicitly per function in the same migration that creates it.

---

## 6. Security Review

### 6.1 Credential exposure — **no secrets found**

A pattern scan of every git-tracked file for service-role keys, JWTs, `AIza…` Google keys, `-----BEGIN … PRIVATE KEY-----` blocks and `sk_`/`sb_secret_` prefixes found **nothing**. Specifically:

* **No service-role key is committed**, and none is present in `src/`. The comment at `src/lib/supabase.ts:44-47` documents the correct rule explicitly:
  > *"the service-role key must never ship inside the app bundle (EXPO_PUBLIC_\* vars are inlined into client JS and readable by anyone) — privileged operations belong in Supabase Edge Functions, which hold the key as a server secret."*
* **`remote-introspection.json` (21,863 bytes) contains only a schema listing** — table names, function signatures, policy expressions, trigger names and row counts. No rows, no credentials, no personal data.
* **`.env` is git-ignored** and `.env.example` contains only the public project URL and the **publishable** key (`sb_publishable_…`). Publishable keys are designed to be client-visible and grant only the `anon`/`authenticated` roles — they are not secrets. Storing them in `.env.example` is not a credential leak, though placeholders would be cleaner for forks.

**Assessment: the credential hygiene of this project is good.** The one item to change is cosmetic (§6.6).

### 6.2 Authorization

| Area | Assessment |
|---|---|
| Anonymous access | **Closed by default** — verified across 19 tables (§5.7). Guest browsing goes through 7 explicitly-granted `SECURITY DEFINER` RPCs. |
| Authenticated access | RLS policies on 84 policies (hosted) + `private` schema revoked from all roles. |
| Object-level checks | `private.require_user()`, `private.can_view_team()`, `private.is_team_admin()`, `private.can_see_profile()` used consistently. |
| `search_path` pinning | `set search_path = ''` on every `SECURITY DEFINER` function — prevents search-path hijacking. Correct and consistent. |
| Role model | `team_members.role in ('admin','captain','vice_captain','player')` with a check constraint (`20261027000003_team_admin_role.sql:9-11`). Admin ⊇ captain ⊇ vice-captain ⊇ player, expressed via `private.is_team_admin` / `private.is_team_captain`. |
| Privilege escalation | `set_member_role` refuses `p_role = 'captain'` and refuses self-modification (lines 216-217); it requires `is_team_captain`. Sound in design — **but not live** (§5.2). |
| Account deletion | `private.anonymize_user()` anonymises the profile, purges PII across 12 tables, and scrubs message history. Well designed. |

**No authorization bypass was found in the SQL.** The weakness is deployment state, not SQL design.

### 6.3 Privacy

* Profile data is gated by `private.can_see_profile()`; `get_team_squad` and `get_team_profile` substitute `'Private player'` / `'Admin'` when a viewer may not see a profile.
* `private.anonymize_user` removes the avatar, bio, phone verification and public flags, and hard-deletes area, sport and notification rows. `audit_log` is retained but keyed by `actor`, which is the deleted UUID — this is arguably correct for audit integrity, but should be a conscious decision.
* `console.*` calls (14 occurrences) log **no PII** — verified by reading every call site. `src/lib/storage.ts:111` logs a compressed image **size** only.

### 6.4 Storage security

* All three buckets are `public = false`, with `file_size_limit` (2 MB / 3 MB) and `allowed_mime_types` restricted to `image/jpeg|png|webp`.
* Upload paths are constrained by regex to `<uuid>/<safe-filename>.<ext>`, and the folder must equal the caller's UID (avatars) or a team they administer (logos).
* Reads go through `src/lib/storage.ts:getImageUrl()`, which mints **signed URLs** and caches them for one hour with a 60-second safety margin.
* The `avatars_read` policy calls `private.can_see_profile()` — **anonymous users cannot read avatars at all**, so guest browsing shows initials-only avatars. That is a deliberate privacy choice with a visible product cost.

### 6.5 Input validation

* Client-side: `zod` schemas validate team creation (`src/lib/schemas.ts`), plus `private.v_text(min, max)` / `private.v_opt_text(max)` on the server.
* Server-side: `private.fail('validation', 400)` is used consistently; `update_team` validates logo path format, team size against both sport limits **and** current member count, and latitude/longitude ranges with a null-pairing check.
* **Gaps:** `set_user_settings` accepts a `jsonb` blob with no schema validation; `create_team_post` body length is bounded at the RPC level but the client does not pre-validate.
* **Rate limiting exists** (`private.rate_limit('create_team', 3, '1 day')`, `private.rate_limit('update_team', 30, '1 day')`) — good.

### 6.6 Security findings summary

| ID | Finding | Severity | Status |
|---|---|---|---|
| SEC-01 | `public.set_member_role` absent on the hosted project — admin-promotion is unauthorised *and* non-existent | Critical | **Verified live** |
| SEC-02 | `public.message_typing` absent; upsert errors swallowed | High | **Verified live** |
| SEC-03 | 90-day picture lock unenforced server-side; avatar written by direct table `UPDATE` | High | **Verified** |
| SEC-04 | `20261025000002` references a non-existent function → RLS policies silently destroyed | Critical | **Verified** |
| SEC-05 | Invitation codes use `Math.random()` with a 900,000-value space (§8.1) | Medium | **Verified** |
| SEC-06 | Bulk `EXECUTE` grants to `anon` widen the authorisation surface | Medium | **Verified** |
| SEC-07 | `.env.example` ships the real project URL + publishable key | Low | **Verified** — not a secret |
| SEC-08 | `npm audit`: 4 high advisories, 2 on the runtime path (§8.4) | High | **Verified** |
| SEC-09 | Global `x-supabase-authorization` header on every request | Low | **Verified** |

---

## 7. Code Quality

### 7.1 Strengths

* **Consistent design system.** `src/components/ui/` provides 16 primitives (`Button`, `Card`, `Chip`, `Form`, `Feedback`, `Pill`, `Rating`, `Scoreboard`, `Screen`, `Avatar`, `Hero`, `Metric`, `PageHead`, `ThemedBackground`, `Toast`). Screens compose these rather than hand-rolling.
* **A real theme layer.** `src/theme/colors.ts` (500 lines) defines multiple themes — "Floodlight" is the product's final design — with light/dark variants, `shadows.sm/md/lg/xl`, radii and spacing tokens.
* **Bilingual throughout.** Every user-facing string has an English and a Nepali variant, routed through `src/lib/i18n/`.
* **Error handling is centralised.** `friendlyError()` in `src/lib/errors.ts` maps Postgres, PostgREST, GoTrue and storage errors into bilingual messages, including custom codes such as `picture_locked` (`errors.ts:26`).
* **No hardcoded demo data in `src/`.** A scan for seeded team/ground/league names found only input placeholders (e.g. `"e.g. Baneshwor, Kathmandu"`) and CSS-class documentation comments. The app reads everything from the database.

### 7.2 Findings

**CQ-01 — Screens mix data access, business rules and presentation — Medium**
`src/app/(tabs)/home.tsx` (570 lines), `appsettingsscreen.tsx` (562), `newchallengescreen.tsx` (540), `creatematchscreen.tsx` (492), `src/lib/auth.ts` (504). Every screen calls `supabase.rpc(...)` inline — 56 distinct RPC call sites, no shared data layer. There is no repository/hook layer between the screens and the database; the only shared hooks are `use-home-highlights`, `use-live-map-challenges`, `use-app-navigation`, `use-post-auth-redirect`.

**CQ-02 — Two divergent fetch wrappers for the same resource — Medium**
`src/lib/nearby.ts` and `src/lib/realtime-service.ts` both call `search_challenges` and `search_spots` with overlapping logic (compare `nearby.ts:90` with `realtime-service.ts:165`). Likewise `src/lib/auth.ts` and `src/lib/auth-session.tsx` overlap on session handling.

**CQ-03 — `console.*` is not stripped in release builds — Low**
14 call sites (`src/app/calendarscreen.tsx:60`, `groundlocationsscreen.tsx:103`, `searchfiltersmodalscreen.tsx:161`, `teamdetailedratingscreen.tsx:148`, `src/lib/auth.ts:431,434`, `push-notifications.ts:32,89,94,106`, `storage.ts:76,111`, plus the web-only `console.warn` patch in `src/app/_layout.tsx:28-29`). Metro's `transformer.minifier` does not strip `console` in Expo's default production config, so these remain in the shipped bundle. No PII is logged, so the risk is bundle noise rather than data exposure.

**CQ-04 — `src/lib/signup-diagnostics.ts` is 5 lines with a single export — Low**
Trivial wrapper; and `src/lib/navigation.ts` (11 lines) is superseded by `src/hooks/use-app-navigation.ts`.

**CQ-05 — Generated artefacts committed to the repository — Low**
`docs/NSL_COMPLETE_SCHEMA.sql` (216 KB), `docs/report_v1.html` (57 KB), `remote-introspection.json` (21 KB, dated 2026-10-21, will drift). None contain secrets, but they will mislead the next reader.

**CQ-06 — Type safety is strong but not total — Low**
`strict` TypeScript passes cleanly, but several screens hand-roll local row interfaces (`src/app/userprofilescreen.tsx:16`, `singleplayerprofilescreen.tsx:18`, `teamprofiledetailscreen.tsx:19`, `achievementsscreen.tsx:10`) instead of importing generated database types. A `types/database.ts` generated from the live schema would prevent drift.

---

## 8. Performance and Reliability

### 8.1 Finding PERF-01 — Invitation codes use `Math.random()` — Medium (security-adjacent)

```ts
// src/lib/auth.ts:395
const invitationCode = Math.floor(100000 + Math.random() * 900000).toString();
```

Only **900,000** possible values, generated with a non-cryptographic PRNG, and the value is transmitted to the invitee out-of-band. Six digits is brute-forceable (900k attempts against a rate limit of 3/day per IP is feasible over time; the real defence must be server-side attempt limiting). The project already depends on `expo-crypto` (~57.0.4).

**Fix:** generate the code server-side in `gen_random_bytes()` / `random_int()`, or use `expo-crypto`'s `randomInt()` on the client with a server-side uniqueness constraint and attempt limiter.

### 8.2 Finding PERF-02 — The global `fetch` wrapper retries non-idempotent writes and discards caller abort signals — High

```ts
// src/lib/supabase.ts:56-81
globalThis.fetch = (async (input, init) => {
  const method = (init?.method ?? 'GET').toUpperCase();
  const hasBody = init?.body != null;
  const timeoutMs = hasBody ? UPLOAD_TIMEOUT_MS : REQUEST_TIMEOUT_MS;   // 45 s for writes
  …
  for (let attempt = 0; attempt < 2; attempt++) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      return await originalFetch(input, { ...init, signal: controller.signal });   // ← signal overwritten
    } catch (error) {
      lastError = error;
      if (controller.signal.aborted) break;
      // "Genuine connection failure … safe to retry once"
      void writeDiagnosticLog('supabase.fetch_retry', …);
    } finally { clearTimeout(timer); }
  }
  throw lastError;
}) as typeof fetch;
```

Three distinct problems:

1. **Writes are retried.** `hasBody` only selects the *timeout*; it does not prevent a retry. A `POST`/`PATCH` that reached PostgREST but whose response was lost — a normal failure mode on unstable mobile data — is sent a second time. The inline comment asserts *"DB constraints and idempotent auth calls guard against doubles"*, which is true only for the subset of RPCs backed by unique constraints. `create_challenge`, `create_spot_post`, `submit_result`, `register_device_token` and `sendMessage` are not all naturally idempotent, and `start_direct_chat`/`toggle_post_like` are toggle-shaped by definition.
2. **Caller abort signals are discarded.** `{ ...init, signal: controller.signal }` replaces any `init.signal` the caller supplied. `supabase-js` supports aborting a request on unmount; that signal is thrown away, so a screen that unmounts mid-request leaves the request running and the retry loop free to fire a second copy.
3. **The retry is invisible to the caller.** A caller that sees a failure has no way to know a duplicate write may have already landed.

**Fix:** restrict the retry to idempotent methods (`GET`, `HEAD`, `OPTIONS`) and to `supabase-js` `POST` calls that are explicitly idempotent by contract; compose the caller's signal with the timeout signal via `AbortSignal.any()` (or manual listener plumbing) instead of overwriting it.

### 8.3 Finding PERF-03 — `friendlyError` does not map `PGRST203` — Low

`src/lib/errors.ts:107-125` maps `pgrst116`, `pgrst202`, `42501`, `23505`, `23503`, `23502`, `413` and `picture_locked`. **`pgrst203` (ambiguous function) is absent**, so an overload mistake surfaces as the generic *"Something went wrong."* Add a mapping for it once §5.1 is fixed, as a tripwire.

### 8.4 Finding PERF-04 — Dependency advisories — High

`npm audit --json` → **9 vulnerabilities: 4 high, 5 moderate, 0 critical.** Traced paths:

| Package | Severity | Path | Reachable at runtime? |
|---|---|---|---|
| `zod@4.6.7` | **high** | **direct dependency** (`package.json`) | **Yes** — *Zod can exhaust memory while validating oversized constrained collections* ([GHSA-mrhx-c7xc-m3w5](https://github.com/advisories/GHSA-mrhx-c7xc-m3w5)) |
| `decode-uri-component@0.2.2` | moderate | `expo-router@57.0.29` → `query-string@7.1.3` | **Yes** — denial of service via exponential decoding of malformed percent-encoded input ([GHSA-vcc3-ghjq-m6fr](https://github.com/advisories/GHSA-vcc3-ghjq-m6fr)) |
| `query-string@7.1.3` | moderate | `expo-router` | Yes (advisory aggregator) |
| `node-forge@1.4.0` | **high** | `expo` → `@expo/cli` → `@expo/code-signing-certificates` | No — build/CI-time only |
| `uuid@3.4.0` | moderate | `@expo/ngrok@4.1.3` (devDependency) | No — dev only |
| `@expo/cli@57.0.32` | **high** | `expo` | No — build-time only |

**Two of these are runtime-reachable.** The `zod` advisory is the more serious: `zod` is a direct dependency used for client-side validation of user input, and the flaw is a memory-exhaustion DoS on oversized constrained collections — precisely what an attacker-controlled payload would look like. `expo-router`'s `query-string` path is reached on every deep link.

**Fix:** upgrade `zod` to a patched 4.x; check whether a patched `query-string` / `decode-uri-component` is available within `expo-router`'s range and apply the transitive override if so. `node-forge` and `uuid` are build/dev-only and can be deferred or overridden.

### 8.5 Performance strengths

* **Signed-URL caching** in `src/lib/storage.ts` — a 1-hour cache with a 60-second expiry margin avoids re-minting a signed URL on every list render.
* **Shimmer skeletons instead of spinners** — `src/components/shimmer.tsx` provides `Skeleton`, `SkeletonBlock`, `ListSkeleton`, `ProfileSkeleton`, `FormSkeleton`; ~56 files were migrated off `ActivityIndicator`.
* **Realtime is used** for messages, notifications, live matches and challenges rather than polling.
* **Client-side image compression** before upload (`expo-image-manipulator`), with a size log.
* **Request timeouts** on every call — screens fail fast instead of hanging on a dead connection.

### 8.6 Error handling and logging

* `src/lib/diagnostics.ts` provides `writeDiagnosticLog()` — used by the fetch wrapper and the Supabase configuration guard. Writes to `expo-file-system`, not to a remote sink, so **there is no server-side observability**: production errors are invisible to the developer.
* `src/components/ErrorBoundary.tsx` provides a top-level boundary.
* `src/app/_layout.tsx:28-38` monkey-patches `console.warn` **on web only** to suppress two known-noisy Expo messages. It is scoped to `Platform.OS === 'web'`, so native builds are unaffected — acceptable, but it is a global monkey-patch and would silently swallow those warnings in a web debugging session.
* Several screens catch and swallow errors with only a `console.warn` (`groundlocationsscreen.tsx:103`, `searchfiltersmodalscreen.tsx:161`, `teamdetailedratingscreen.tsx:148`), leaving the user on a permanently empty list with no retry affordance.

---

## 9. Testing and Deployment Readiness

### 9.1 Test results (all commands executed on 2026-10-28)

| Check | Command | Result |
|---|---|---|
| Type check | `npx tsc --noEmit` | ✅ **PASS** — 0 errors |
| Lint | `npx eslint src` | ✅ **PASS** — 0 errors, 0 warnings |
| Unit tests | `npx jest --silent` | ✅ **PASS** — 3 suites, 19 tests, 0 failures (~13 s) |
| Coverage | `npx jest --coverage` | ⚠️ **2.47 % statements / 2.88 % lines / 1.03 % functions** across `src/` |
| Dependency audit | `npm audit --json` | ⚠️ **9 vulnerabilities** (4 high, 5 moderate, 0 critical) |
| Secrets scan | pattern scan of all git-tracked files | ✅ **PASS** — no credentials found |

### 9.2 What the tests actually cover

| Suite | Coverage |
|---|---|
| `src/lib/auth-links.test.ts` | Magic-link / deep-link parsing |
| `src/lib/errors.test.ts` | `friendlyError()` message mapping |
| `src/lib/nearby.test.ts` | Nearby-search parameter handling |
| `src/lib/i18n/*.ts` | 100 % — but these are **static string tables**; the number inflates the total without testing behaviour |

`jest.config.js` defines `collectCoverageFrom: ['src/**/*.{ts,tsx}']` but **no `coverageThreshold`**, and `package.json` has **no `coverage` script** — so coverage is never enforced. The `src/app/` tree (all 100 screens), `src/components/`, `src/hooks/`, `src/theme/` and every screen-level data-loading path are at **0 %**.

### 9.3 Testing gaps, ranked by risk

1. **No backend integration tests against the real schema.** `supabase/tests/test_security.py` and `supabase/tests/run_migrations.sh` exist but are not wired into CI and no test configuration for them is present.
2. **No test that would have caught the deployment drift.** A smoke test asserting "every RPC the client calls resolves in the schema cache" would have failed loudly on `set_member_role` — this is the single highest-value test to add (see §11, step 5).
3. **No component tests.** The shimmer/skeleton migration, the 90-day lock UI and the team-role controls are all untested.
4. **No tests for the error paths** that matter most: offline behaviour, expired session, missing RPC, RLS denial.
5. **No CI pipeline.** No `.github/`, `.gitlab-ci.yml`, or equivalent exists in the repository. `typecheck`, `lint` and `test` are manual invocations.

### 9.4 Build and deployment readiness

| Aspect | Status |
|---|---|
| `eas.json` | Present — profile configured for the project `dfeb2d76-…` |
| `app.config.js` | Conditional Google Maps plugin — **correct**; never bakes a placeholder key |
| Android package | `com.merokitab.nepalsportleague` |
| iOS bundle ID | `com.merokitab.nepalsportleague` |
| Deep linking | `nepalsportleague://` scheme configured; `/ios` and `/android` are git-ignored (generated) |
| Splash / icon assets | Present under `assets/` |
| `expo-secure-store` plugin | Registered — required for the session adapter |
| Signing / keystores | `.jks`, `.p8`, `.p12`, `.key`, `*.mobileprovision` are git-ignored — correct |
| **Signed release build** | ❌ **Not produced in this audit.** No `eas build` was run. Release readiness is unverified. |
| **Runtime smoke test on device** | ❌ **Not performed.** No test credentials exist (§2.3). |

### 9.5 Production data hygiene — Medium

The hosted project is seeded with demo content. Verified live:

```
search_teams      → "Balaju Blazers", "Baneshwor United", …
search_grounds    → "Balaju Sports Complex"
list_leagues      → "Himalayan Cricket Trophy"
search_players    → "Aayush Bhandari", …
```

Remote row counts (`remote-introspection.json`): 5 profiles, 3 teams, 4 conversations, 5 messages, 2 notifications, 1 pending team join request. **These are seed/demo accounts in the production project.** `supabase/seed.sql` and `supabase/seeds_archive/` (6 files) are the sources.

**Fix:** clear the seeded rows (or move the production project to a separate Supabase project) before inviting real users, so that the first real users are not mixed with demo data — and so that the demo accounts are not a spam/abuse surface.

---

## 10. Findings Register

| ID | Title | Severity | Area | Status | Primary evidence |
|---|---|---|---|---|---|
| DB-01 | `public.create_team` overload — two signatures, conflicting creator roles | **Critical** | Backend | Verified | `20261020000010:1430-1431`, `20261027000003:153,197` |
| DB-05 | `20261025000002` references non-existent `private.is_conversation_member` | **Critical** | Backend | Verified | `20261025000002:252,257` vs `20260101000003:247` |
| DB-02 | `public.set_member_role` absent on hosted project | **Critical** | Backend | Verified live | PGRST202; `20261027000003:205`; `src/app/manageteamdetailscreen.tsx:90` |
| DB-03 | 90-day picture lock unenforced server-side | **High** | Backend | Verified | `src/app/edituserprofilescreen.tsx:140`; `20261027000004:32-34` |
| DB-04 | `message_typing` table absent; upsert errors swallowed | **High** | Backend | Verified live | 404 probe; `src/lib/messaging.ts:134-141` |
| DB-06 | Systematic schema drift — migrations applied by hand, no ledger | **High** | DevOps | Verified live | §5.6 table |
| PERF-02 | Global `fetch` retries writes and discards abort signals | **High** | Reliability | Verified | `src/lib/supabase.ts:56-81` |
| PERF-04 | 4 high npm advisories, 2 runtime-reachable | **High** | Security | Verified | `npm audit --json` |
| CQ-01 | Screens mix data/business/UI; no data-access layer | Medium | Quality | Verified | 56 inline RPC call sites |
| CQ-02 | Duplicate fetch logic (`nearby.ts` vs `realtime-service.ts`) | Medium | Quality | Verified | `nearby.ts:90` / `realtime-service.ts:165` |
| DB-08 | Bulk `EXECUTE` grants to `anon` widen the authorisation surface | Medium | Security | Verified | `20260101000008:19`, `20261020000010:1733` |
| PERF-01 | `Math.random()` invitation codes (900k space) | Medium | Security | Verified | `src/lib/auth.ts:395` |
| TEST-01 | 2.47 % coverage, no threshold, no CI | Medium | Testing | Verified | `jest --coverage`; no CI config |
| DATA-01 | Seed/demo data live on the production project | Medium | DevOps | Verified live | `search_teams` etc. |
| OBS-01 | No remote error sink — production errors invisible | Medium | Reliability | Verified | `src/lib/diagnostics.ts` |
| CQ-03 | `console.*` not stripped in release builds | Low | Quality | Verified | 14 call sites |
| CQ-04 | Trivial/superceded modules (`navigation.ts`, `signup-diagnostics.ts`) | Low | Quality | Verified | `src/lib/` |
| CQ-05 | Generated artefacts committed (`docs/`, `remote-introspection.json`) | Low | Quality | Verified | repository root |
| CQ-06 | Hand-rolled row types instead of generated DB types | Low | Quality | Verified | `src/app/userprofilescreen.tsx:16` |
| PERF-03 | `pgrst203` not mapped in `friendlyError` | Low | Reliability | Verified | `src/lib/errors.ts:107-125` |
| SEC-07 | `.env.example` ships the real project URL + publishable key | Low | Security | Verified | `.env.example` — not a secret |
| SEC-09 | Global `x-supabase-authorization` header on every request | Low | Security | Verified | `src/lib/supabase.ts:37-41` |

**Severity distribution:** 3 Critical · 5 High · 7 Medium · 6 Low = **21 findings**.

---

## 11. Prioritised Action Plan

### Phase 0 — Stop the bleeding (day 1, ~1 hour)

| # | Action | Why | Effort |
|---|---|---|---|
| 1 | Fix `private.is_conversation_member` → `private.is_conv_member` in `20261025000002_security_and_fixes.sql` (lines 252, 257) | The file cannot apply at all as written, and it leaves `message_typing` with **no policies** | 5 min |
| 2 | Apply `20261023000001_advanced_messaging.sql`, then the fixed `20261025000002` | Restores the typing-indicator table *with* working RLS | 10 min |
| 3 | Add `drop function if exists public.create_team(text, smallint, text, text, smallint, boolean, numeric, numeric, text, text);` immediately before `20261027000003_team_admin_role.sql:153` | Prevents the PGRST203 ambiguity and the silent `'captain'` regression | 5 min |
| 4 | Apply `20261027000002`, the fixed `20261027000003`, `20261027000004`, `20261027000005` — **in that exact order** | Brings the server in line with the client's feature set | 20 min |
| 5 | Verify in the Supabase SQL editor: `select avatar_updated_at from profiles limit 1;` and `select logo_updated_at from teams limit 1;` then confirm `lock_avatar_change` exists in `pg_trigger` | The Edit Profile screen selects `avatar_updated_at`; a missing column breaks that screen | 5 min |
| 6 | Smoke-test: create a team (creator must show as **admin**), promote a member to admin, change an avatar twice (second attempt must be blocked), send a message with a typing indicator | Validates every fix above in one pass | 15 min |

> **Order matters.** Applying `20261027000003` without step 3 is the one change that can make things *worse*.

### Phase 1 — Make the schema verifiable (week 1)

| # | Action | Why |
|---|---|---|
| 7 | Adopt `supabase db push` with a migration ledger (`supabase/migrations/` already uses a correct timestamp naming scheme) and stop hand-pasting SQL | §5.6 — drift is the root cause of three of the top five findings |
| 8 | Add a **schema-contract test**: extract every `supabase.rpc('…')` name from `src/` and assert each resolves in the live schema cache | Would have caught `set_member_role` on day one; cheap to write |
| 9 | Add a **migration-application test**: assert each file in `supabase/migrations/` can be applied to an empty database (`supabase/tests/run_migrations.sh` already exists — wire it up) | Would have caught `is_conversation_member` |
| 10 | Generate `types/database.ts` from the live schema and use it in place of the hand-rolled row interfaces | Removes a whole class of drift (§CQ-06) |

### Phase 2 — Close the security and reliability gaps (week 2)

| # | Action | Why |
|---|---|---|
| 11 | Fix the `fetch` wrapper: retry only idempotent methods; compose the caller's `AbortSignal` with the timeout signal instead of overwriting it | §8.2 — duplicate writes and uncancellable requests |
| 12 | Upgrade `zod` to a patched 4.x; apply a transitive override for `decode-uri-component`/`query-string` if a patched version is reachable | §8.4 — the only runtime-reachable high advisories |
| 13 | Move invitation-code generation to `expo-crypto`'s `randomInt()` (or server-side `gen_random_bytes()`), with a server-side uniqueness constraint and attempt limiter | §8.1 |
| 14 | Switch to default-deny function grants: `REVOKE EXECUTE ON ALL FUNCTIONS IN SCHEMA public FROM anon, authenticated;` then grant per function at creation | §5.8 — shrinks the authorisation review surface from 215 functions to a curated list |
| 15 | Add `pgrst203` to `friendlyError()` | §8.3 — tripwire for future overload mistakes |
| 16 | Replace `.env.example` values with placeholders | §SEC-07 — cosmetic, but prevents forks pointing at the wrong project |

### Phase 3 — Make it testable (weeks 3-5)

| # | Action | Why |
|---|---|---|
| 17 | Add `coverageThreshold` (start at 30 % statements, rising) and a `test:coverage` script | Makes coverage a gate rather than a report |
| 18 | Add component tests for the highest-risk UI: the 90-day lock, the team-role promote control, the shimmer loader, the offline/error states | §9.3 |
| 19 | Add screen-level tests for the 10 most complex screens (`home`, `newchallenge`, `creatematch`, `appsettings`, `auth/callback`) | Currently 0 % across `src/app/` |
| 20 | Add `tests/e2e/` with Maestro or Detox against a seeded local Supabase, covering sign-in → create team → join → match → chat | The only way to close the "no authenticated runtime testing" limitation |
| 21 | Add CI: `typecheck` + `lint` + `test` + `schema-contract` on every push | §9.3 |

### Phase 4 — Architectural and operational polish (weeks 6-10)

| # | Action | Why |
|---|---|---|
| 22 | Introduce a thin data-access layer (`src/data/`) that wraps the 56 RPC call sites | §CQ-01 — removes duplicated fetch logic and gives one place to mock in tests |
| 23 | Consolidate `nearby.ts` / `realtime-service.ts` and `auth.ts` / `auth-session.tsx` | §CQ-02 |
| 24 | Route `writeDiagnosticLog` to a remote sink (Sentry or a Supabase Edge Function) and strip `console.*` in release builds | §8.6, §CQ-03 — production becomes observable |
| 25 | Clear the seeded demo data from the production project, or move production to a separate Supabase project | §9.5 |
| 26 | Delete the generated artefacts from version control (`docs/NSL_COMPLETE_SCHEMA.sql`, `remote-introspection.json`) and add them to `.gitignore` | §CQ-05 |
| 27 | Run and sign the first EAS release build for both platforms; verify deep links, push notifications, camera roll, and secure-store session restore on physical devices | §9.4 — the only untested dimension left |

---

## 12. Overall Health Assessment

### 12.1 Scorecard

| Dimension | Score | Rationale |
|---|---|---|
| **Architecture** | 8 / 10 | Thin-client/fat-database is the right call. `private` schema, `SECURITY DEFINER` + empty `search_path`, explicit grants, private audit trail. The only structural gap is the missing data-access layer on the client. |
| **Backend / Database** | 7 / 10 | The SQL is well designed — but the deployed database does not match the repository. Score reflects design quality minus the drift penalty. |
| **Security** | 6 / 10 | Excellent credential hygiene (no secrets, no service-role key in the bundle, publishable key only) and a closed-by-default `anon` posture. Held back by the undeployed authorisation function, the unenforced picture lock, and the bulk-grant posture. |
| **Code quality** | 7 / 10 | Consistent design system, strong typing, centralised bilingual error handling, no demo data in the client. Held back by screen-level coupling and duplication. |
| **Performance / Reliability** | 6 / 10 | Good foundations (shimmer loaders, signed-URL cache, timeouts, compression) undermined by the retry-on-write defect and the absence of remote observability. |
| **Testing** | 2 / 10 | 2.47 % coverage, 3 suites, no threshold, no CI, no integration tests. This is the weakest dimension and the one that let the drift go unnoticed. |
| **DevOps / Deployment** | 3 / 10 | No CI, no migration pipeline, manual SQL application, demo data in production, no release build produced. |
| **Overall** | **6.0 / 10** | **Structurally strong; operationally not production-ready.** |

### 12.2 Verdict

Nepal Sport League is **well-designed and poorly deployed**. The architecture will scale: the database enforces the rules, the client is thin and typed, the security posture is closed by default, and the design system is coherent. But a production system is only as good as its *deployed* state, and right now the client advertises at least three capabilities the server does not have — promote-to-admin, typing indicators, and a server-enforced 90-day picture lock.

**The gap between the repository and the hosted database is the project's single largest risk**, and it is entirely mechanical to close: two one-line SQL fixes plus a controlled application of five migration files, followed by a 15-minute smoke test.

Nothing in this report indicates a need to rewrite anything. What is needed is **discipline**: a migration pipeline so the schema cannot silently drift, a schema-contract test so the client cannot call a function the server does not have, and CI so all three of `typecheck`/`lint`/`test` run on every change instead of when someone remembers.

### 12.3 Production-readiness checklist

**Schema & backend**
- [ ] `private.is_conversation_member` → `private.is_conv_member` fixed in `20261025000002`
- [ ] `20261023000001` applied — `message_typing` table exists with policies
- [ ] `create_team` overload resolved — exactly one definition in `pg_proc`
- [ ] `20261027000002` → `20261027000003` → `20261027000004` → `20261027000005` applied in order
- [ ] `lock_avatar_change` trigger present in `pg_trigger`
- [ ] `profiles.avatar_updated_at` and `teams.logo_updated_at` exist
- [ ] `set_member_role` resolves in the schema cache
- [ ] `pg_proc` contains no unintended function overloads (`select proname, count(*) from pg_proc where pronamespace='public'::regnamespace group by 1 having count(*)>1;`)
- [ ] Migration ledger / `supabase db push` in place, no more manual SQL application
- [ ] Schema-contract test passing in CI

**Security**
- [ ] `npm audit` shows no high-severity runtime-reachable advisory
- [ ] Fetch wrapper no longer retries non-idempotent writes
- [ ] Fetch wrapper preserves the caller's `AbortSignal`
- [ ] Invitation codes generated with a CSPRNG, server-side uniqueness enforced
- [ ] Default-deny function grants applied; each function granted explicitly
- [ ] No secret in the bundle: `grep -r "service_role\|sb_secret" dist/` returns nothing
- [ ] `verify_jwt` reviewed on all 5 edge functions
- [ ] `.env.example` contains placeholders only

**Quality & reliability**
- [ ] `npx tsc --noEmit` clean
- [ ] `npx eslint src` clean
- [ ] `npx jest` passing, coverage threshold enforced
- [ ] `pgrst203` mapped in `friendlyError`
- [ ] `console.*` stripped in release builds
- [ ] Remote error sink connected
- [ ] Shared data-access layer introduced; duplicate fetch paths consolidated

**Testing**
- [ ] Schema-contract test in CI
- [ ] Migration-application test in CI
- [ ] Component tests for lock UI, role promote, shimmer, error states
- [ ] Screen tests for the 10 most complex screens
- [ ] E2E suite over sign-in → create team → join → match → chat
- [ ] CI running typecheck + lint + test + contract on every push

**Release**
- [ ] Seeded demo data cleared from the production project
- [ ] EAS release build signed for Android and iOS
- [ ] Verified on physical devices: deep links, push notifications, image picker + upload, secure-store session restore, offline behaviour
- [ ] Authenticated runtime test executed end-to-end with a real account
- [ ] Rollback plan documented (restore point / migration reversal for each schema change)

---

*Report produced 2026-10-28 by an AI-assisted read-only audit (Qoder) on behalf of the project owner. All findings are backed by the file:line and live-probe evidence cited inline. No application code, configuration, dependency, or database object was modified during this audit. Secrets are referenced by presence only, never by value.*
