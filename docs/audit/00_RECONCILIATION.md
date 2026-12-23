# Phase 0 — Inventory Reconciliation (READ-ONLY)

**Audit date:** 2026-12-22 · **HEAD:** `69e1589` · **Method:** re-derived from `src/app` tree + `supabase/migrations` + live gates. Inventory docs are partly stale; code is authoritative.

## True counts (measured this turn)

| Object | Inventory claim | Verified truth | Evidence |
|---|---|---|---|
| `.tsx` files in `src/app` | — | **101** | `Get-ChildItem src/app -Recurse -Include *.tsx` |
| Routed screens (excl. 2 layouts + `+not-found`) | 94 (SCREEN_INVENTORY) / 98 (banner) | **98** | 101 − `_layout.tsx` − `(tabs)/_layout.tsx` − `+not-found.tsx` |
| Tab routes | 5 vs 6 | **5** | `(tabs)/home, explore, chats, post, profile` — `_layout` is not a tab |
| SCR-078 | "absent" | **Confirmed absent** | register jumps SCR-077 → SCR-079; no file |
| Migrations | 78 | **80** | `Get-ChildItem supabase/migrations` (2 added since banner) |
| Edge functions | 11 | **11** (+`_shared` lib) | `send-whatsapp-otp, verify-whatsapp-otp, send-invitation-code, send-referral-invitation, send-push-notification, process-push-outbox, welcome-email, delete-account, export-account-data, sign-cloudinary-upload, verify-ground-payment` |
| `CREATE TABLE` (public+private, unique) | 34→38 | **65 unique table-creation matches** (≈38 public + private/audit + helper tables) | grep across migrations |
| `ENABLE ROW LEVEL SECURITY` | — | **39** | grep across migrations |
| Client `.rpc()` names (unique) | 144 | **142** by regex / **143** by `check-schema.mjs` | `Select-String .rpc(` + `node scripts/check-schema.mjs` |
| Storage buckets | 2 | **2** (`avatars`, `team-logos`) | `insert into storage.buckets` ×2 |
| Realtime | 5 tables | messages, notifications, matches, match_results, challenge_requests (+gaps closed `20261218000012`) | 29 publication refs |

## Known conflicts — resolved

- **94 vs 98 screens:** 98 is correct (code). SCREEN_INVENTORY.md header (94) is stale; its own list actually contains 98 rows (SCR-001–099 minus SCR-078).
- **5 vs 6 tabs:** **5 tabs**. FEATURE_INVENTORY header says "6 tabs" but lists 5; `(tabs)/_layout.tsx` is the navigator, not a tab.
- **7 vs 8 vs 11 edge functions:** **11** code dirs (+`_shared`). FEATURE_INVENTORY body lists 8; banner says 11 — 11 is truth (`process-push-outbox`, `sign-cloudinary-upload`, `verify-ground-payment` were added later).
- **34 vs 37 vs 38+ tables:** ~38 public tables is the working figure; 65 unique CREATE matches include private schema, audit/rate tables and later additions.
- **`smsverifyscreen` referenced but not routed:** FEATURE_INVENTORY §A lists `smsverifyscreen` for "Phone OTP". **No such file exists** in `src/app`. Phone OTP is handled by `auth/verify-whatsapp.tsx` + `verificationcodescreen.tsx`. → **Stale reference, not a missing screen.**
- **Badminton dangling reference:** **1 hit** in SQL (a fixtures `CASE` id 6), no seed row. → **Defect (flag, low impact).**
- **Other sports (Tennis/Kabaddi/Esports/…):** grep matches in `src/` are all the generic `useSports`/`sportName` helpers, **not** hardcoded sport UI. No other-sport UI exists. → **Confirmed only 5 sports.**

## Verification gates (run this turn, real output)

| Gate | Command | Result |
|---|---|---|
| TypeScript | `npx tsc --noEmit` | **PASS** exit 0 |
| Lint | `npx eslint .` | **0 errors, 67 warnings** (all `react-hooks/exhaustive-deps` on i18n `tx`; benign) |
| Unit tests | `npx jest --silent` | **PASS** — 38 suites, **467/467** |
| Schema contract (static) | `node scripts/check-schema.mjs` | **PASS** — 143 RPCs + 32 tables referenced by `src/` exist in migrations |
| Placeholder sweep | grep `TODO/FIXME/coming soon` in `src/` | **0** |
| Empty catch | grep `catch(...){}` | **0** |
| "mock/hardcoded/sample" | grep (non-test) | **~1** real (`whatsapp-auth-client.ts`); rest are `*.test.ts` mock clients |

## Implication for scoring

Because the app **type-checks, lints clean, and every client RPC resolves in migrations**, "BROKEN (wrong RPC name / type error)" is rare and must be proven per-file. The dominant reason no screen reaches **Final 100%** is **Check 8 (runtime/screenshot evidence) = 0** — there was **no device/emulator run this cycle**, so every screen is capped at Code% for the "final" figure and labelled *runtime not verified*.
