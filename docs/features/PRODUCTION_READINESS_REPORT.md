# Production Readiness Report

**Verdict: not production-ready.** The application code is in materially better shape after this pass (30 defects fixed, 6 dead screens removed, a schema-contract guard installed), but **three of the four release-blocking conditions are outside the codebase**: the deployed database lags the repository, no authenticated run has ever been recorded, and no signed build exists.

## 1. Scorecard

| Dimension | Score | Basis |
|---|---|---|
| Architecture | 8/10 | Thin client + authoritative database; `SECURITY DEFINER` RPCs with empty `search_path`; private schema revoked; private storage buckets; audit trail. Weakness: no data-access layer on the client. |
| Backend / database design | 7/10 | Well-modelled, well-guarded SQL. Penalised because the deployed schema ≠ the repository (8 migrations unapplied). |
| Client correctness | 6/10 → **8/10** | Was: six screens querying non-existent tables, a dozen field-name mismatches, three dead navigation targets, six screens silently swallowed errors. All fixed and re-verified statically. |
| Security | 6/10 | No secrets in the bundle, publishable key only, closed-by-default anon posture, verified-phone registry, 90-day lock designed. Held back by: two unapplied migrations that guard authorisation and RLS, an unenforced picture lock, and the expo-router advisory. |
| Reliability | 6/10 → 7/10 | Timeout + idempotent-only retry, offline gate, error boundaries. Still no remote error sink. |
| Performance | 6/10 | Signed-URL cache, skeletons, realtime instead of polling, client-side image compression. Unbounded list queries (`limit(50/100)`) and no pagination. |
| Testing | 2/10 → **3/10** | 4 suites / 25 tests, ~3 % coverage, no component/screen/E2E coverage, no CI. |
| DevOps | 3/10 | Migration-by-hand, no ledger, no CI, demo data in the production project, no release build. |
| **Overall** | **6.5/10** | Better code, unchanged operational risk. |

## 2. Release blockers (in order)

1. **Database drift.** 8 migrations are unapplied. `set_member_role` (team admin promotion), `message_typing` (typing indicator), the phone-verification tables, the avatar-lock trigger and the RLS hardening in `20261025000002` are all missing in production. Until they are applied, features ship in the UI that the server cannot serve.
   *Evidence:* `npm run check:schema:live` exits 1 and names the RPCs; `GET /rest/v1/message_typing` returns 404; `POST /rpc/set_member_role` returns PGRST202.
2. **No authenticated runtime verification.** No signed-in screen has ever been proven to work end to end in this environment. Passing typecheck and lint is not evidence that a workflow completes.
3. **No signed release build.** `eas build` has not run; push, maps, deep links, camera roll and secure-store restore are unverified on real devices.
4. **Edge functions undeployed.** Account deletion, invitation delivery and WhatsApp OTP depend on them.

## 3. Pre-launch checklist

**Schema & backend**
- [ ] Apply the 8 migrations in the documented order (`BLOCKED_AND_MANUAL_TASKS.md` `2)
- [ ] `npm run check:schema:live` exits 0
- [ ] `select proname, count(*) … having count(*) > 1` returns no rows (no RPC overloads)
- [ ] `lock_avatar_change` trigger present; `profiles.avatar_updated_at` and `teams.logo_updated_at` exist
- [ ] Backups/point-in-time recovery enabled on the project
- [ ] Rollback plan written per migration

**Security**
- [ ] No `service_role` string anywhere in `dist/` (grep before every release)
- [ ] `npm audit` has no runtime-reachable high (currently: expo-router chain — needs SDK 58)
- [ ] Edge functions deployed with secrets; `verify_jwt` reviewed
- [ ] RLS smoke test as a non-member user (cannot read another team's private rows)
- [ ] Rate limits present on every mutating RPC (they are, via `private.rate_limit`)
- [ ] Data export path exists (currently missing — M-07)

**Functionality**
- [ ] The `BLOCKED_AND_MANUAL_TASKS.md` `1 walkthrough passes on two accounts
- [ ] Lineup editor saves and reloads
- [ ] Result submit → confirm → ratings → leaderboard reflects it
- [ ] Ground booking cannot double-book the same slot (needs M-02)
- [ ] Admin console shows "admins only" for a normal account

**Quality**
- [ ] `npm run typecheck` / `lint` / `test` green in CI
- [ ] Coverage threshold enforced (none today)
- [ ] Remote error sink connected
- [ ] Demo/seed rows removed from the production project

**Release**
- [ ] Signed builds for both platforms
- [ ] Deep links, push, maps, camera roll, session restore verified on devices
- [ ] Store listings, privacy policy, data-safety form
- [ ] Incident contact + rollback owner named

## 4. What changed the risk profile this session

* Six screens that could never show data were rebuilt or consolidated — the app no longer advertises features it cannot serve (except where a migration is pending, which is now explicitly reported).
* Three navigation flows that silently dropped their parameters now carry the id the target needs, so match results, lineups, team ratings and league tables are reachable.
* Admin mutations moved off denied table writes onto audited RPCs, and the admin console is gated.
* A schema-contract checker now fails the build when client and database diverge — the failure mode that produced most of these bugs is now detectable in seconds.

## 5. Honest assessment

The data layer was already good; the client was the weak link, and most client defects shared one signature: **a screen written against an imagined schema, with its query error discarded**. That pattern is now removed from the reachable surface and guarded by a check.

What remains is not a coding problem. It is **deployment discipline and evidence**: apply the migrations, get real accounts on a real device, build once, and keep the pipeline green. Until those four things happen, the app should be treated as a high-quality beta, not a production product.
