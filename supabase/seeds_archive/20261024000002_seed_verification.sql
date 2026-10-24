-- ============================================================================
-- NSL - Complete Database Seeding Script (PART 2)
-- Continuation with notifications, ratings, stats, and more
-- ============================================================================

DO $$
DECLARE
  -- User IDs
  v_user1 UUID := '84ca09d0-7659-461d-ab2d-21eaf2c66b5e';
  v_user2 UUID := '2b29b8a6-264b-4136-8145-50ada1d14214';
  v_user3 UUID := '69b0777f-7bed-40f7-bd61-1ca1e73b0c6c';
  v_user4 UUID := 'd73bc226-3b2c-4c68-a53c-cf71dcaec968';
  v_user5 UUID := 'd02c0894-8057-4507-ad9f-bf87ea969f6e';
  v_user6 UUID := '4854ab94-ae01-4c5d-b6c2-16f79d4963bc';
  
  -- Team IDs
  v_team1 UUID := 'team-1-id'::uuid;
  v_team2 UUID := 'team-2-id'::uuid;
  v_team3 UUID := 'team-3-id'::uuid;
  v_team4 UUID := 'team-4-id'::uuid;
  v_team5 UUID := 'team-5-id'::uuid;
  v_team6 UUID := 'team-6-id'::uuid;
  
  -- Match IDs
  v_match1 UUID := 'match-1-id'::uuid;
  v_match2 UUID := 'match-2-id'::uuid;
  v_match3 UUID := 'match-3-id'::uuid;
  
  -- Conversation IDs
  v_conversation1 UUID := 'conversation-1-id'::uuid;
  v_conversation2 UUID := 'conversation-2-id'::uuid;
  v_direct1 UUID := 'conversation-4-id'::uuid;
  v_direct2 UUID := 'conversation-5-id'::uuid;
BEGIN
  -----------------------------------------------------------------------------
  -- STEP 11 (CONTINUED): Create Notifications
  -----------------------------------------------------------------------------
  
  INSERT INTO public.notifications (user_id, kind, title, body, data, created_at)
  VALUES
    (v_user1, 'match_scheduled', 'Match Scheduled', 'You have a match scheduled against Pokhara Strikers this Sunday!', jsonb_build_object('match_id', v_match1), NOW() - INTERVAL '1 week'),
    (v_user2, 'match_scheduled', 'Match Scheduled', 'You have a match scheduled against Kathmandu Kings this Sunday!', jsonb_build_object('match_id', v_match1), NOW() - INTERVAL '1 week'),
    (v_user3, 'team_invite', 'Team Invitation', 'You were invited to join Katmanndu Kings team!', jsonb_build_object('team_id', v_team1, 'invited_by', v_user1), NOW() - INTERVAL '10 days'),
    (v_user4, 'challenge_received', 'New Challenge', 'Biratnath Blazers challenged you to a basketball match!', jsonb_build_object('challenge_id', 'challenge-2-id'::uuid), NOW() - INTERVAL '5 days'),
    (v_user5, 'tournament_created', 'Tournament Created', 'Nepal Premier Cricket League 2026 is now open for registration!', jsonb_build_object('tournament_id', 'tournament-1-id'::uuid), NOW() - INTERVAL '2 weeks'),
    (v_user6, 'match_result', 'Match Completed', 'Your team won the last match!', jsonb_build_object('match_id', v_match3), NOW() - INTERVAL '3 days'),
    (v_user1, 'message', 'New Message', 'Priya sent you a message in Team chat', jsonb_build_object('conversation_id', v_conversation1), NOW() - INTERVAL '2 hours'),
    (v_user2, 'spot_request', 'Spot Request', 'Someone wants to join your open spot', jsonb_build_object('request_id', 'spot-1-id'::uuid), NOW() - INTERVAL '1 day');
  
  -----------------------------------------------------------------------------
  -- STEP 12: Create Match Results (for completed matches)
  -----------------------------------------------------------------------------
  
  -- Let's say match 3 was already completed
  INSERT INTO public.match_results (match_id, winner, score_a, score_b, created_at)
  VALUES 
    (v_match3, 'team_a', 185, 178, NOW() - INTERVAL '3 days')
  ON CONFLICT (match_id) DO UPDATE SET
    winner = EXCLUDED.winner,
    score_a = EXCLUDED.score_a,
    score_b = EXCLUDED.score_b,
    updated_at = NOW();
  
  -----------------------------------------------------------------------------
  -- STEP 13: Update Team Stats based on matches
  -----------------------------------------------------------------------------
  
  UPDATE public.team_stats SET 
    played = 1, won = 1, lost = 0, draw = 0, points = 3, goals_for = 185, goals_against = 178,
    sportsmanship_sum = 15, punctuality_sum = 15, skill_sum = 15, r_count = 1,
    sportsmanship_avg = 5.0, punctuality_avg = 5.0, skill_avg = 5.0, reliability_pct = 100.0,
    no_shows = 0, late_cancels = 0
  WHERE team_id = v_team5;
  
  UPDATE public.team_stats SET 
    played = 1, won = 0, lost = 1, draw = 0, points = 0, goals_for = 178, goals_against = 185,
    sportsmanship_sum = 12, punctuality_sum = 14, skill_sum = 13, r_count = 1,
    sportsmanship_avg = 4.0, punctuality_avg = 4.67, skill_avg = 4.33, reliability_pct = 100.0,
    no_shows = 0, late_cancels = 0
  WHERE team_id = v_team6;
  
  -----------------------------------------------------------------------------
  -- STEP 14: Update Player Stats
  -----------------------------------------------------------------------------
  
  UPDATE public.player_stats SET
    matches_played = 1, wins = 1, losses = 0, draws = 0, goals_scored = 5, assists = 2
  WHERE user_id = v_user5;
  
  UPDATE public.player_stats SET
    matches_played = 1, wins = 0, losses = 1, draws = 0, goals_scored = 3, assists = 1
  WHERE user_id = v_user6;
  
  -----------------------------------------------------------------------------
  -- STEP 15: Create Grounds
  -----------------------------------------------------------------------------
  
  INSERT INTO public.grounds (id, name, area_label, lat, lng, verified, created_by, created_at)
  VALUES
    ('ground-1-id'::uuid, 'Dhulikhel Ground', 'Kathmandu', 27.6167, 85.5434, true, v_user1, NOW()),
    ('ground-2-id'::uuid, 'Pokhara Stadium', 'Pokhara', 28.2096, 83.9856, true, v_user2, NOW()),
    ('ground-3-id'::uuid, 'Biratnath Arena', 'Biratnagar', 26.4525, 87.2718, true, v_user3, NOW()),
    ('ground-4-id'::uuid, 'Lalitpur Sports Complex', 'Lalitpur', 27.6667, 85.3167, true, v_user4, NOW()),
    ('ground-5-id'::uuid, 'Tri-chandra Stadium', 'Kathmandu', 27.7000, 85.3200, true, v_user5, NOW());
  
  -----------------------------------------------------------------------------
  -- STEP 16: Create Team Posts
  -----------------------------------------------------------------------------
  
  INSERT INTO public.team_posts (id, team_id, content, image_path, created_by, created_at)
  VALUES
    ('post-1-id'::uuid, v_team1, 'Excited for our upcoming tournament! Let''s go Kings! 🏏', NULL, v_user1, NOW() - INTERVAL '5 days'),
    ('post-2-id'::uuid, v_team2, 'Great practice session today. Team is looking sharp! ⚽', NULL, v_user2, NOW() - INTERVAL '3 days'),
    ('post-3-id'::uuid, v_team5, 'Tournament registration is now open. All teams please register before deadline.', NULL, v_user5, NOW() - INTERVAL '2 weeks');
  
  -----------------------------------------------------------------------------
  -- STEP 17: Create Spot Posts and Requests
  -----------------------------------------------------------------------------
  
  INSERT INTO public.spot_posts (id, match_id, team_id, sport_id, starts_at, ground_name, positions, spots, note, status, created_by, created_at)
  VALUES
    ('spot-1-id'::uuid, v_match2, v_team3, 3, NOW() + INTERVAL '14 days', 'Biratnath Arena', ARRAY['Point Guard', 'Shooting Guard'], 2, 'Looking for experienced guards', 'open', v_user3, NOW() - INTERVAL '2 days');
  
  INSERT INTO public.spot_requests (id, spot_post_id, user_id, position, message, status, created_at)
  VALUES
    ('request-1-id'::uuid, 'spot-1-id'::uuid, v_user6, 'Point Guard', 'I have 5 years of experience playing point guard. Available for this match!', 'pending', NOW() - INTERVAL '1 day');
  
  -----------------------------------------------------------------------------
  -- STEP 18: Create Team Ratings
  -----------------------------------------------------------------------------
  
  INSERT INTO public.team_ratings (id, from_team_id, to_team_id, match_id, overall_rating, sportsmanship, punctuality, skill, arrival, level_match, notes, created_at)
  VALUES
    ('rating-1-id'::uuid, v_team5, v_team6, v_match3, 4.5, 5, 4, 4, 'on_time', 'about_right', 'Great match! Team showed excellent sportsmanship.', NOW() - INTERVAL '2 days');
  
  -----------------------------------------------------------------------------
  -- STEP 19: Create User Settings
  -----------------------------------------------------------------------------
  
  INSERT INTO public.user_settings (user_id, language, notify_push, notify_reminders, notify_team_requests, notify_chat, created_at, updated_at)
  VALUES
    (v_user1, 'en', true, true, true, true, NOW(), NOW()),
    (v_user2, 'en', true, true, true, true, NOW(), NOW()),
    (v_user3, 'en', true, false, true, true, NOW(), NOW()),
    (v_user4, 'en', true, true, true, true, NOW(), NOW()),
    (v_user5, 'en', true, true, true, true, NOW(), NOW()),
    (v_user6, 'en', true, true, true, true, NOW(), NOW());
  
  -----------------------------------------------------------------------------
  -- STEP 20: Create Profile Areas
  -----------------------------------------------------------------------------
  
  INSERT INTO public.profile_areas (user_id, area_label, created_at)
  VALUES
    (v_user1, 'Kathmandu', NOW()),
    (v_user2, 'Pokhara', NOW()),
    (v_user3, 'Biratnagar', NOW()),
    (v_user4, 'Lalitpur', NOW()),
    (v_user5, 'Kathmandu', NOW()),
    (v_user6, 'Gorkha', NOW());
  
  -----------------------------------------------------------------------------
  -- STEP 21: Insert Additional Messages for More Realistic Data
  -----------------------------------------------------------------------------
  
  -- More messages in Team 1 conversation
  INSERT INTO public.messages (conversation_id, sender_id, body, created_at)
  SELECT 
    v_conversation1,
    (ARRAY[v_user1, v_user2, v_user3])[(generate_series(1, 20)) % 3 + 1],
    CASE (generate_series(1, 20)) % 5
      WHEN 0 THEN 'Great game everyone! Well played.'
      WHEN 1 THEN 'Who wants to train next week?'
      WHEN 2 THEN 'Remember to bring your jerseys.'
      WHEN 3 THEN 'Meeting tomorrow at 5 PM?'
      ELSE 'Let me know if anyone can make it.'
    END,
    NOW() - (generate_series(1, 20)) * INTERVAL '2 hours'
  FROM generate_series(1, 20);
  
  -- More messages in Tournament discussion
  INSERT INTO public.messages (conversation_id, sender_id, body, created_at)
  SELECT 
    v_conversation3,
    (ARRAY[v_user1, v_user2])[(generate_series(1, 10)) % 2 + 1],
    'Tournament discussion #' || generate_series(1, 10)::text,
    NOW() - (generate_series(1, 10)) * INTERVAL '6 hours'
  FROM generate_series(1, 10);
  
  -----------------------------------------------------------------------------
  -- STEP 22: Mark Conversations as Read (update last_message_id)
  -----------------------------------------------------------------------------
  
  UPDATE public.conversation_members cm
  SET last_message_id = (
    SELECT MAX(m.id) FROM public.messages m WHERE m.conversation_id = cm.conversation_id
  )
  WHERE EXISTS (SELECT 1 FROM public.messages m WHERE m.conversation_id = cm.conversation_id);
  
  -----------------------------------------------------------------------------
  -- STEP 23: Create Direct Chat between User 1 and User 6
  -----------------------------------------------------------------------------
  
  INSERT INTO public.conversations (id, kind, match_id, team_id, created_at)
  VALUES ('conversation-7-id'::uuid, 'direct', NULL, NULL, NOW())
  RETURNING id INTO v_direct1;
  
  INSERT INTO public.direct_conversation_pairs (user_low, user_high, conversation_id)
  SELECT LEAST(v_user1, v_user6), GREATEST(v_user1, v_user6), 'conversation-7-id'::uuid;
  
  INSERT INTO public.conversation_members (conversation_id, user_id, joined_at, last_message_id, muted)
  VALUES
    ('conversation-7-id'::uuid, v_user1, NOW(), NULL, false),
    ('conversation-7-id'::uuid, v_user6, NOW(), NULL, false);
  
  INSERT INTO public.messages (conversation_id, sender_id, body, created_at)
  VALUES
    ('conversation-7-id'::uuid, v_user1, 'Hey Ananya! Want to discuss the tournament structure?', NOW() - INTERVAL '1 day'),
    ('conversation-7-id'::uuid, v_user6, 'Sure! When works for you?', NOW() - INTERVAL '1 day' + INTERVAL '30 minutes'),
    ('conversation-7-id'::uuid, v_user1, 'How about today evening?', NOW() - INTERVAL '1 day' + INTERVAL '1 hour');
  
  -----------------------------------------------------------------------------
  -- COMPLETION MESSAGE
  -----------------------------------------------------------------------------
  
  RAISE NOTICE 'Database seeding completed successfully!';
  RAISE NOTICE 'Created 6 users with teams, tournaments, matches, and conversations';
END $$;

-- ============================================================================
-- VERIFICATION QUERIES
-- ============================================================================

-- Verify all users exist
SELECT id, display_name, email, bio, status FROM public.profiles 
WHERE id IN (
  '84ca09d0-7659-461d-ab2d-21eaf2c66b5e',
  '2b29b8a6-264b-4136-8145-50ada1d14214',
  '69b0777f-7bed-40f7-bd61-1ca1e73b0c6c',
  'd73bc226-3b2c-4c68-a53c-cf71dcaec968',
  'd02c0894-8057-4507-ad9f-bf87ea969f6e',
  '4854ab94-ae01-4c5d-b6c2-16f79d4963bc'
) ORDER BY display_name;

-- Verify all teams exist
SELECT t.id, t.name, s.name as sport, t.skill, COUNT(tm.user_id) as members
FROM public.teams t
JOIN public.sports s ON t.sport_id = s.id
LEFT JOIN public.team_members tm ON t.id = tm.team_id
WHERE t.id LIKE 'team-%-id'::uuid
GROUP BY t.id, t.name, s.name, t.skill;

-- Verify matches
SELECT m.id, ta.name as team_a, tb.name as team_b, m.status, m.starts_at, l.name as tournament
FROM public.matches m
JOIN public.teams ta ON m.team_a = ta.id
JOIN public.teams tb ON m.team_b = tb.id
LEFT JOIN public.leagues l ON m.league_id = l.id
WHERE m.id LIKE 'match-%-id'::uuid;

-- Verify conversations
SELECT c.id, c.kind, COUNT(cm.user_id) as member_count, LAST_VALUE(m.body) OVER (PARTITION BY c.id) as last_message
FROM public.conversations c
JOIN public.conversation_members cm ON c.id = cm.conversation_id
LEFT JOIN public.messages m ON cm.last_message_id = m.id
WHERE c.id LIKE 'conversation-%-id'::uuid OR c.id LIKE 'direct-%-id'::uuid
GROUP BY c.id, c.kind;

-- Verify messages count per conversation
SELECT c.id, c.kind, COUNT(m.id) as message_count, MIN(m.created_at) as first_message, MAX(m.created_at) as last_message
FROM public.conversations c
LEFT JOIN public.messages m ON c.id = m.conversation_id
WHERE c.id LIKE 'conversation-%-id'::uuid OR c.id LIKE 'direct-%-id'::uuid
GROUP BY c.id, c.kind;

-- Verify notifications
SELECT user_id, COUNT(*) as notification_count, MAX(created_at) as latest_notification
FROM public.notifications
WHERE user_id IN (
  '84ca09d0-7659-461d-ab2d-21eaf2c66b5e',
  '2b29b8a6-264b-4136-8145-50ada1d14214',
  '69b0777f-7bed-40f7-bd61-1ca1e73b0c6c',
  'd73bc226-3b2c-4c68-a53c-cf71dcaec968',
  'd02c0894-8057-4507-ad9f-bf87ea969f6e',
  '4854ab94-ae01-4c5d-b6c2-16f79d4963bc'
)
GROUP BY user_id;