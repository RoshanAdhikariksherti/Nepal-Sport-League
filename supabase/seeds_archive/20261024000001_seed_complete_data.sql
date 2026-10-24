-- ============================================================================
-- NSL - Complete Database Seeding Script
-- Creates 6 users with teams, tournaments, matches, and chat conversations
-- ============================================================================

-- User IDs (from request)
-- 84ca09d0-7659-461d-ab2d-21eaf2c66b5e
-- 2b29b8a6-264b-4136-8145-50ada1d14214
-- 69b0777f-7bed-40f7-bd61-1ca1e73b0c6c
-- d73bc226-3b2c-4c68-a53c-cf71dcaec968
-- d02c0894-8057-4507-ad9f-bf87ea969f6e
-- 4854ab94-ae01-4c5d-b6c2-16f79d4963bc

DO $$
DECLARE
  -- User IDs
  v_user1 UUID := '84ca09d0-7659-461d-ab2d-21eaf2c66b5e';
  v_user2 UUID := '2b29b8a6-264b-4136-8145-50ada1d14214';
  v_user3 UUID := '69b0777f-7bed-40f7-bd61-1ca1e73b0c6c';
  v_user4 UUID := 'd73bc226-3b2c-4c68-a53c-cf71dcaec968';
  v_user5 UUID := 'd02c0894-8057-4507-ad9f-bf87ea969f6e';
  v_user6 UUID := '4854ab94-ae01-4c5d-b6c2-16f79d4963bc';
  
  v_users UUID[] := ARRAY[v_user1, v_user2, v_user3, v_user4, v_user5, v_user6];
  
  -- Team IDs (will be created)
  v_team1 UUID;
  v_team2 UUID;
  v_team3 UUID;
  v_team4 UUID;
  v_team5 UUID;
  v_team6 UUID;
  
  -- Match IDs
  v_match1 UUID;
  v_match2 UUID;
  v_match3 UUID;
  
  -- Conversation IDs
  v_conversation1 UUID;
  v_conversation2 UUID;
  v_conversation3 UUID;
  v_direct1 UUID;
  v_direct2 UUID;
  v_direct3 UUID;
  
  -- Tournament/Leeague ID
  v_tournament1 UUID;
  
BEGIN
  -----------------------------------------------------------------------------
  -- STEP 1: Create/Update User Profiles
  -----------------------------------------------------------------------------
  
  INSERT INTO public.profiles (id, display_name, email, bio, status, setup_completed, created_at, updated_at)
  VALUES 
    (v_user1, 'Rajesh Kumar', 'rajesh@example.com', 'Cricket enthusiast and team captain from Kathmandu.', 'active', true, NOW(), NOW()),
    (v_user2, 'Priya Sharma', 'priya@example.com', 'Professional football player. Love competing!', 'active', true, NOW(), NOW()),
    (v_user3, 'Aarav Patel', 'aarav@example.com', 'Beginner in basketball but eager to learn.', 'active', true, NOW(), NOW()),
    (v_user4, 'Sneha Singh', 'sneha@example.com', 'Experienced volleyball player and coach.', 'active', true, NOW(), NOW()),
    (v_user5, 'Vikram Reddy', 'vikram@example.com', 'Tournament organizer and sports analyst.', 'active', true, NOW(), NOW()),
    (v_user6, 'Ananya Das', 'ananya@example.com', 'Multi-sport athlete. Football & Cricket.', 'active', true, NOW(), NOW())
  ON CONFLICT (id) DO UPDATE SET
    display_name = EXCLUDED.display_name,
    email = EXCLUDED.email,
    bio = EXCLUDED.bio,
    setup_completed = true,
    updated_at = NOW();
  
  -----------------------------------------------------------------------------
  -- STEP 2: Create Sports (if not exist)
  -----------------------------------------------------------------------------
  
  INSERT INTO public.sports (id, name, description, default_team_size, max_team_size, created_at)
  VALUES 
    (1, 'Football', 'Association football (soccer)', 11, 11, NOW()),
    (2, 'Cricket', 'Cricket - International format', 11, 11, NOW()),
    (3, 'Basketball', '5-on-5 basketball', 5, 5, NOW()),
    (4, 'Volleyball', '6-on-6 volleyball', 6, 6, NOW())
  ON CONFLICT (id) DO NOTHING;
  
  -----------------------------------------------------------------------------
  -- STEP 3: Create Teams (One per user as captain)
  -----------------------------------------------------------------------------
  
  -- Team 1 - Rajesh's Cricket Team
  INSERT INTO public.teams (id, name, sport_id, skill, status, team_size, created_by, captain_id, vice_captain_id, description, home_ground, created_at, updated_at)
  VALUES ('team-1-id'::uuid, 'Kathmandu Kings', 2, 'pro', 'active', 11, v_user1, v_user1, v_user2, 'Elite cricket team from Kathmandu.', 'Dhulikhel Ground', NOW(), NOW())
  RETURNING id INTO v_team1;
  
  -- Team 2 - Priya's Football Team
  INSERT INTO public.teams (id, name, sport_id, skill, status, team_size, created_by, captain_id, vice_captain_id, description, home_ground, created_at, updated_at)
  VALUES ('team-2-id'::uuid, 'Pokhara Strikers', 1, 'intermediate', 'active', 11, v_user2, v_user2, v_user3, 'Competitive football team based in Pokhara.', 'Pokhara Stadium', NOW(), NOW())
  RETURNING id INTO v_team2;
  
  -- Team 3 - Aarav's Basketball Team
  INSERT INTO public.teams (id, name, sport_id, skill, status, team_size, created_by, captain_id, vice_captain_id, description, home_ground, created_at, updated_at)
  VALUES ('team-3-id'::uuid, 'Biratnath Blazers', 3, 'beginner', 'active', 5, v_user3, v_user3, v_user4, 'Growing basketball team in Biratnagar.', 'Biratnath Arena', NOW(), NOW())
  RETURNING id INTO v_team3;
  
  -- Team 4 - Sneha's Volleyball Team
  INSERT INTO public.teams (id, name, sport_id, skill, status, team_size, created_by, captain_id, vice_captain_id, description, home_ground, created_at, updated_at)
  VALUES ('team-4-id'::uuid, 'Lalitpur Lions', 4, 'pro', 'active', 6, v_user4, v_user4, v_user5, 'Championship volleyball squad.', 'Lalitpur Sports Complex', NOW(), NOW())
  RETURNING id INTO v_team4;
  
  -- Team 5 - Vikram's Multi-Sport Team
  INSERT INTO public.teams (id, name, sport_id, skill, status, team_size, created_by, captain_id, vice_captain_id, description, home_ground, created_at, updated_at)
  VALUES ('team-5-id'::uuid, 'Nepal Titans', 1, 'pro', 'active', 11, v_user5, v_user5, v_user6, 'Premier multi-sport organization.', 'Tri-chandra Stadium', NOW(), NOW())
  RETURNING id INTO v_team5;
  
  -- Team 6 - Ananya's Mixed Sports Team
  INSERT INTO public.teams (id, name, sport_id, skill, status, team_size, created_by, captain_id, vice_captain_id, description, home_ground, created_at, updated_at)
  VALUES ('team-6-id'::uuid, 'Gorkha Warriors', 2, 'intermediate', 'active', 11, v_user6, v_user6, v_user1, 'Traditional cricket warriors.', 'Dasrath Stadium', NOW(), NOW())
  RETURNING id INTO v_team6;
  
  -----------------------------------------------------------------------------
  -- STEP 4: Add Team Members
  -----------------------------------------------------------------------------
  
  -- Each team has 3 members
  INSERT INTO public.team_members (team_id, user_id, role, joined_at, is_active)
  VALUES 
    -- Team 1: Rajesh (Captain), Priya (Vice-Captain), Aarav
    (v_team1, v_user1, 'captain', NOW(), true),
    (v_team1, v_user2, 'vice_captain', NOW(), true),
    (v_team1, v_user3, 'member', NOW(), true),
    
    -- Team 2: Priya (Captain), Aarav (Vice-Captain), Sneha
    (v_team2, v_user2, 'captain', NOW(), true),
    (v_team2, v_user3, 'vice_captain', NOW(), true),
    (v_team2, v_user4, 'member', NOW(), true),
    
    -- Team 3: Aarav (Captain), Sneha (Vice-Captain), Vikram
    (v_team3, v_user3, 'captain', NOW(), true),
    (v_team3, v_user4, 'vice_captain', NOW(), true),
    (v_team3, v_user5, 'member', NOW(), true),
    
    -- Team 4: Sneha (Captain), Vikram (Vice-Captain), Ananya
    (v_team4, v_user4, 'captain', NOW(), true),
    (v_team4, v_user5, 'vice_captain', NOW(), true),
    (v_team4, v_user6, 'member', NOW(), true),
    
    -- Team 5: Vikram (Captain), Ananya (Vice-Captain), Rajesh
    (v_team5, v_user5, 'captain', NOW(), true),
    (v_team5, v_user6, 'vice_captain', NOW(), true),
    (v_team5, v_user1, 'member', NOW(), true),
    
    -- Team 6: Ananya (Captain), Rajesh (Vice-Captain), Priya
    (v_team6, v_user6, 'captain', NOW(), true),
    (v_team6, v_user1, 'vice_captain', NOW(), true),
    (v_team6, v_user2, 'member', NOW(), true);
  
  -----------------------------------------------------------------------------
  -- STEP 5: Create Player Sports Skills
  -----------------------------------------------------------------------------
  
  INSERT INTO public.player_sports (user_id, sport_id, skill, position)
  VALUES
    (v_user1, 1, 'pro', 'Forward'),
    (v_user1, 2, 'pro', 'All-rounder'),
    (v_user2, 1, 'pro', 'Midfielder'),
    (v_user2, 2, 'intermediate', 'Batsman'),
    (v_user3, 1, 'intermediate', 'Defender'),
    (v_user3, 2, 'beginner', 'Wicket-keeper'),
    (v_user3, 3, 'beginner', 'Point Guard'),
    (v_user4, 1, 'intermediate', 'Striker'),
    (v_user4, 4, 'pro', 'Setter'),
    (v_user5, 1, 'pro', 'Coach'),
    (v_user5, 2, 'pro', 'Analyst'),
    (v_user5, 3, 'pro', 'Center'),
    (v_user6, 1, 'pro', 'Winger'),
    (v_user6, 2, 'pro', 'Fast Bowler');
  
  -----------------------------------------------------------------------------
  -- STEP 6: Create Tournaments/Leagues
  -----------------------------------------------------------------------------
  
  INSERT INTO public.leagues (id, name, sport_id, description, starts_on, ends_on, registration_closes_at, status, created_by, created_at)
  VALUES (
    'tournament-1-id'::uuid,
    'Nepal Premier Cricket League 2026',
    2,
    'The premier cricket tournament featuring top teams from Nepal.',
    DATE '2026-01-15',
    DATE '2026-03-15',
    NOW() + INTERVAL '7 days',
    'upcoming',
    v_user5,
    NOW()
  )
  RETURNING id INTO v_tournament1;
  
  -- League Teams
  INSERT INTO public.league_teams (league_id, team_id, joined_at)
  VALUES
    (v_tournament1, v_team1, NOW()),
    (v_tournament1, v_team2, NOW()),
    (v_tournament1, v_team3, NOW()),
    (v_tournament1, v_team4, NOW());
  
  -----------------------------------------------------------------------------
  -- STEP 7: Create Matches
  -----------------------------------------------------------------------------
  
  -- Match 1: Team 1 vs Team 2 (Football)
  INSERT INTO public.matches (id, team_a, team_b, league_id, sport_id, ground_name, status, starts_at, created_at)
  VALUES (
    'match-1-id'::uuid,
    v_team1,
    v_team2,
    v_tournament1,
    2,
    'Dhulikhel Ground',
    'scheduled',
    NOW() + INTERVAL '7 days',
    NOW()
  )
  RETURNING id INTO v_match1;
  
  -- Match Players for Match 1
  INSERT INTO public.match_players (match_id, team_id, user_id, is_starter)
  SELECT 'match-1-id'::uuid, tm.team_id, tm.user_id, true
  FROM public.team_members tm WHERE tm.team_id = v_team1 OR tm.team_id = v_team2;
  
  -- Match 2: Team 3 vs Team 4 (Basketball)
  INSERT INTO public.matches (id, team_a, team_b, league_id, sport_id, ground_name, status, starts_at, created_at)
  VALUES (
    'match-2-id'::uuid,
    v_team3,
    v_team4,
    v_tournament1,
    3,
    'Biratnath Arena',
    'scheduled',
    NOW() + INTERVAL '14 days',
    NOW()
  )
  RETURNING id INTO v_match2;
  
  -- Match Players for Match 2
  INSERT INTO public.match_players (match_id, team_id, user_id, is_starter)
  SELECT 'match-2-id'::uuid, tm.team_id, tm.user_id, true
  FROM public.team_members tm WHERE tm.team_id = v_team3 OR tm.team_id = v_team4;
  
  -- Match 3: Team 5 vs Team 6 (Cricket)
  INSERT INTO public.matches (id, team_a, team_b, league_id, sport_id, ground_name, status, starts_at, created_at)
  VALUES (
    'match-3-id'::uuid,
    v_team5,
    v_team6,
    v_tournament1,
    2,
    'Tri-chandra Stadium',
    'scheduled',
    NOW() + INTERVAL '21 days',
    NOW()
  )
  RETURNING id INTO v_match3;
  
  -- Match Players for Match 3
  INSERT INTO public.match_players (match_id, team_id, user_id, is_starter)
  SELECT 'match-3-id'::uuid, tm.team_id, tm.user_id, true
  FROM public.team_members tm WHERE tm.team_id = v_team5 OR tm.team_id = v_team6;
  
  -----------------------------------------------------------------------------
  -- STEP 8: Create Challenge Requests
  -----------------------------------------------------------------------------
  
  INSERT INTO public.challenges (id, team_id, created_by, sport_id, ground_name, lat, lng, starts_at, players_per_side, skill, status, created_at)
  VALUES
    ('challenge-1-id'::uuid, v_team1, v_user1, 2, 'Dhulikhel Ground', 27.6167, 85.5434, NOW() + INTERVAL '5 days', 11, 'pro', 'open', NOW()),
    ('challenge-2-id'::uuid, v_team2, v_user2, 1, 'Pokhara Stadium', 28.2096, 83.9856, NOW() + INTERVAL '10 days', 11, 'intermediate', 'open', NOW());
  
  -----------------------------------------------------------------------------
  -- STEP 9: Create Conversations
  -----------------------------------------------------------------------------
  
  -- Group Chat 1: Team 1 conversation
  INSERT INTO public.conversations (id, kind, match_id, team_id, created_at)
  VALUES ('conversation-1-id'::uuid, 'team', NULL, v_team1, NOW())
  RETURNING id INTO v_conversation1;
  
  INSERT INTO public.conversation_members (conversation_id, user_id, joined_at, last_message_id, muted)
  VALUES
    (v_conversation1, v_user1, NOW(), NULL, false),
    (v_conversation1, v_user2, NOW(), NULL, false),
    (v_conversation1, v_user3, NOW(), NULL, false);
  
  -- Group Chat 2: Team 2 conversation
  INSERT INTO public.conversations (id, kind, match_id, team_id, created_at)
  VALUES ('conversation-2-id'::uuid, 'team', NULL, v_team2, NOW())
  RETURNING id INTO v_conversation2;
  
  INSERT INTO public.conversation_members (conversation_id, user_id, joined_at, last_message_id, muted)
  VALUES
    (v_conversation2, v_user2, NOW(), NULL, false),
    (v_conversation2, v_user3, NOW(), NULL, false),
    (v_conversation2, v_user4, NOW(), NULL, false);
  
  -- Group Chat 3: Tournament discussion
  INSERT INTO public.conversations (id, kind, match_id, team_id, created_at)
  VALUES ('conversation-3-id'::uuid, 'direct', NULL, NULL, NOW())
  RETURNING id INTO v_conversation3;
  
  INSERT INTO public.direct_conversation_pairs (user_low, user_high, conversation_id)
  SELECT LEAST(v_user1, v_user2), GREATEST(v_user1, v_user2), v_conversation3
  WHERE NOT EXISTS (SELECT 1 FROM public.direct_conversation_pairs WHERE user_low = LEAST(v_user1, v_user2));
  
  INSERT INTO public.conversation_members (conversation_id, user_id, joined_at, last_message_id, muted)
  VALUES
    (v_conversation3, v_user1, NOW(), NULL, false),
    (v_conversation3, v_user2, NOW(), NULL, false);
  
  -- Direct Chat 4: User 3 <-> User 4
  INSERT INTO public.conversations (id, kind, match_id, team_id, created_at)
  VALUES ('conversation-4-id'::uuid, 'direct', NULL, NULL, NOW())
  RETURNING id INTO v_direct1;
  
  INSERT INTO public.direct_conversation_pairs (user_low, user_high, conversation_id)
  SELECT LEAST(v_user3, v_user4), GREATEST(v_user3, v_user4), v_direct1;
  
  INSERT INTO public.conversation_members (conversation_id, user_id, joined_at, last_message_id, muted)
  VALUES
    (v_direct1, v_user3, NOW(), NULL, false),
    (v_direct1, v_user4, NOW(), NULL, false);
  
  -- Direct Chat 5: User 5 <-> User 6
  INSERT INTO public.conversations (id, kind, match_id, team_id, created_at)
  VALUES ('conversation-5-id'::uuid, 'direct', NULL, NULL, NOW())
  RETURNING id INTO v_direct2;
  
  INSERT INTO public.direct_conversation_pairs (user_low, user_high, conversation_id)
  SELECT LEAST(v_user5, v_user6), GREATEST(v_user5, v_user6), v_direct2;
  
  INSERT INTO public.conversation_members (conversation_id, user_id, joined_at, last_message_id, muted)
  VALUES
    (v_direct2, v_user5, NOW(), NULL, false),
    (v_direct2, v_user6, NOW(), NULL, false);
  
  -- Direct Chat 6: User 1 <-> User 5 (Tournament organizers)
  INSERT INTO public.conversations (id, kind, match_id, team_id, created_at)
  VALUES ('conversation-6-id'::uuid, 'direct', NULL, NULL, NOW())
  RETURNING id INTO v_direct3;
  
  INSERT INTO public.direct_conversation_pairs (user_low, user_high, conversation_id)
  SELECT LEAST(v_user1, v_user5), GREATEST(v_user1, v_user5), v_direct3;
  
  INSERT INTO public.conversation_members (conversation_id, user_id, joined_at, last_message_id, muted)
  VALUES
    (v_direct3, v_user1, NOW(), NULL, false),
    (v_direct3, v_user5, NOW(), NULL, false);
  
  -----------------------------------------------------------------------------
  -- STEP 10: Insert Messages into Conversations
  -----------------------------------------------------------------------------
  
  -- Team 1 Conversation Messages
  INSERT INTO public.messages (id, conversation_id, sender_id, body, created_at)
  VALUES 
    (1, v_conversation1, v_user1, 'Hey team! Ready for the upcoming match?', NOW() - INTERVAL '2 days'),
    (2, v_conversation1, v_user2, 'Absolutely! Been practicing hard.', NOW() - INTERVAL '2 days' + INTERVAL '1 hour'),
    (3, v_conversation1, v_user3, 'Let me know the practice schedule.', NOW() - INTERVAL '1 day'),
    (4, v_conversation1, v_user1, 'Practice this Saturday at 6 AM at Dhulikhel Ground.', NOW() - INTERVAL '1 day' + INTERVAL '2 hours');
  
  -- Team 2 Conversation Messages
  INSERT INTO public.messages (id, conversation_id, sender_id, body, created_at)
  VALUES
    (5, v_conversation2, v_user2, 'Guys, we need to finalize our formation.', NOW() - INTERVAL '3 days'),
    (6, v_conversation2, v_user3, 'How about 4-3-3? It worked well last time.', NOW() - INTERVAL '3 days' + INTERVAL '3 hours'),
    (7, v_conversation2, v_user4, 'Agreed! I''ll prepare some drills.', NOW() - INTERVAL '2 days');
  
  -- Tournament Discussion Messages
  INSERT INTO public.messages (id, conversation_id, sender_id, body, created_at)
  VALUES
    (8, v_conversation3, v_user1, 'Are you both participating in the Nepal Premier League?', NOW() - INTERVAL '1 week'),
    (9, v_conversation3, v_user2, 'Yes! We registered as a team.', NOW() - INTERVAL '1 week' + INTERVAL '1 hour'),
    (10, v_conversation3, v_user1, 'Great! Let''s coordinate on training sessions.', NOW() - INTERVAL '6 days');
  
  -- Direct Chat Messages (User 3 <-> User 4)
  INSERT INTO public.messages (id, conversation_id, sender_id, body, created_at)
  VALUES
    (11, v_direct1, v_user3, 'Hey Sneha! Can you help me with basketball techniques?', NOW() - INTERVAL '5 days'),
    (12, v_direct1, v_user4, 'Sure! What specific areas do you want to work on?', NOW() - INTERVAL '5 days' + INTERVAL '2 hours'),
    (13, v_direct1, v_user3, 'Defense mainly. I keep getting passed easily.', NOW() - INTERVAL '4 days'),
    (14, v_direct1, v_user4, 'Let''s meet tomorrow after practice. I''ll show you some drills.', NOW() - INTERVAL '4 days' + INTERVAL '1 hour');
  
  -- Direct Chat Messages (User 5 <-> User 6)
  INSERT INTO public.messages (id, conversation_id, sender_id, body, created_at)
  VALUES
    (15, v_direct2, v_user5, 'Ananya, are you available for the tournament planning meeting?', NOW() - INTERVAL '3 days'),
    (16, v_direct2, v_user6, 'Yes! What time works for you?', NOW() - INTERVAL '3 days' + INTERVAL '30 minutes'),
    (17, v_direct2, v_user5, 'How about Thursday at 3 PM at the office?', NOW() - INTERVAL '2 days');
  
  -- Match-specific Conversation Messages
  INSERT INTO public.messages (id, conversation_id, sender_id, body, created_at)
  VALUES
    (18, v_conversation1, v_user2, 'Match details: This Sunday at 10 AM vs Pokhara Strikers!', NOW() - INTERVAL '12 hours'),
    (19, v_conversation1, v_user1, 'Got it! I''ll bring extra water bottles.', NOW() - INTERVAL '10 hours'),
    (20, v_conversation1, v_user3, 'Should we carpool or meet there separately?', NOW() - INTERVAL '8 hours');
  
  -----------------------------------------------------------------------------
  -- STEP 11: Create Notifications
  -----------------------------------------------------------------------------
  
  INSERT INTO public.notifications (user_id, kind, title, body, data, created_at)
  VALUES
    (v_user1, 'match_scheduled', 'Match Scheduled', 'You have a match scheduled against Pokhara Strikers this Sunday!', jsonb_build_object('match_id', v_match1), NOW() - INTERVAL '1 week'),
    (v_user2, 'match_scheduled', 'Match Scheduled', 'You have a match scheduled against Kathmandu Kings this Sunday!', jsonb_build_object('match_id', v_match1), NOW() - INTERVAL '1 week'),
    (v_user3, 'team_invite', 'Team Invitation', 'You were invited to join Kat

