# STATIC_DATA_AUDIT.md — Nepal Sport League

Last updated: 2026-11-03

Scope: every hardcoded/static value class from the master audit checklist, checked against the
current tree. Method: grep sweeps for literal IDs, mock arrays, placeholder strings, and
`const [...] = [...]` data blocks in screens; cross-checked against Supabase query usage in
`src/lib/**` and the schema contract (`scripts/check-schema.mjs`, 62 RPCs / 28 tables validated
against migrations).

## Verdict summary

**No problematic hardcoded data found.** No mock API responses, no fake auth states, no dummy
arrays feeding UI, no hardcoded user/team/match records, no static dashboard statistics, no
placeholder images standing in for real content. All dynamic screens query Supabase; the global
fetch wrapper (`src/lib/supabase.ts`) fails visibly on config errors rather than silently falling
back to local data.

## Static values inspected and ruled LEGITIMATE

| Value | Location | Why static is correct |
|---|---|---|
| Design tokens (colors, splash `#02180E`, adaptive-icon backgrounds) | app.json, theme files | Brand constants, not data |
| UI labels, sport-format strings, empty-state copy | screens | Fixed app content |
| Permission strings (camera, location, notifications) | app config / manifests | Platform requirements |
| Google Maps key gate (`isRealGoogleMapsKey`) | app.config.js | Deliberate guard: refuses to bake placeholder keys into the manifest |
| Upload size caps (3 MB / 2 MB) | src/lib/storage.ts | Product policy constants |
| Poll intervals (45s map, 60s clock) | use-live-map-challenges.ts, newchallengescreen.tsx | Tuning constants |
| Route map literals | src/hooks/use-app-navigation.ts | Central navigation registry (by design) |
| `initials` fallback `'NS'` | use-live-map-challenges.ts | Display fallback when no name exists |

## Findings requiring data but resolved to real sources

| Finding | Resolution |
|---|---|
| WhatsApp OTP mock flag | `MOCK_WHATSAPP` exists in `supabase/functions/_shared/whatsapp.ts` but is gated to non-production (`!isProd`) — correctly refuses to mock in prod. Ops check that the deployed function env has it unset remains (F-07). |
| Dashboard statistics (admindashboardscreen) | Now computed from real queries via the platform-admin probe (uncommitted migration `20261101000001_platform_admin_probe.sql` — commit required, F-03). |

## Changes made in this pass

None required — no hardcoded data was replaced this pass; the F-02 ads removal and F-01/F-06 config
fixes touched no data sources.
