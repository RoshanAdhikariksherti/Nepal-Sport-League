# Missing Essential Features

"Essential" here means: the product's existing purpose cannot be considered complete without it. Optional enhancements are in `NEW_FEATURE_RECOMMENDATIONS.md` and are deliberately **not** implemented here.

### M-01 · Admin moderation queues (P2) — backend exists, UI missing
`admin_list_reports`, `admin_resolve_report`, `admin_delete_post`, `admin_hide_rating` and `admin_verify_ground` are defined and granted, but **no screen calls them**. Users can report content (MD-01) and nothing can act on it, so reports are a write-only dead end.
*Required:* a "Reports" list inside the admin console (status filter, resolve/decline with a note), plus hide-rating / delete-post actions on the content they concern.
*Dependencies:* none (all RPCs exist). *Complexity:* medium.

### M-02 · Server-side ground booking (P2)
There is no booking RPC. The client inserts into `ground_bookings` directly, so nothing prevents two players booking the same slot in the same second, and nothing validates opening hours.
*Required:* `book_ground(p_ground_id, p_date, p_slot, p_note)` + `cancel_booking(p_id)` with a unique constraint on (ground, date, slot) for confirmed rows, rate limiting, and calendar creation inside the same transaction.
*Complexity:* medium. *Blocked by:* migration deployment.

### M-03 · Lineup visibility for players (P2) — partially present
Admins can now set a lineup (MT-15), but a regular player has no screen showing their own selection for an upcoming match. `match_players` is readable by match members, so only the UI is missing.
*Required:* a read-only lineup section on Match Details for non-admins.
*Complexity:* low.

### M-04 · Match time proposals (P1) — table exists, feature absent
`match_time_proposals` exists with RLS and a one-pending-per-match index, but no RPC or screen uses it. Rescheduling a match is impossible today: the only option is cancel and recreate, which loses history and affects stats.
*Required:* `propose_match_time` / `respond_time_proposal` RPCs and a reschedule sheet on Match Details.
*Complexity:* medium. *Note:* the table and constraints already prove the intent.

### M-05 · League fixture generation (P2)
Tournaments can be created and teams can register, but no fixtures are generated and league standings stay empty until matches are created one challenge at a time by hand.
*Required:* an admin "generate round-robin fixtures" action that creates `matches` rows (and match conversations) for the registered teams inside a transaction.
*Complexity:* high (scheduling, byes, double round-robin option).

### M-06 · Notification deep-link routing (P2)
`notifications` rows carry a `data` payload (`match_id`, `team_id`, `challenge_id`), and the notification screen lists them — but tapping does not open the related entity.
*Required:* map payload → route and navigate on tap; same mapping for push taps.
*Complexity:* low.

### M-07 · Account data export (P2) — privacy completeness
Deletion/anonymisation exists (`private.anonymize_user`), but a user cannot export their data. Nepal's Individual Privacy Act expectations and app-store policy both favour an export path.
*Required:* an edge function that assembles the user's rows into JSON and emails/returns it.
*Complexity:* medium. *Also see N-06.*
