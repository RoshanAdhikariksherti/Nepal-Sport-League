-- ============================================================================
-- NSL - Complete Dynamic Database Seeding Script
-- Based on actual schema from docs folder
-- Creates comprehensive test data for ALL tables
-- ============================================================================

DO $$
DECLARE
  -- USER IDs (from request)
  v_user1 UUID := '84ca09d0-7659-461d-ab2d-21eaf2c66b5e';
  v_user2 UUID := '2b29b8a6-264b-4136-8145-50ada1d14214';
  v_user3 UUID := '69b0777f-7bed-40f7-bd61-1ca1e73b0c6c';
  v_user4 UUID := 'd73bc226-3b2c-4c68-a53c-cf71dcaec968';
  v_user5 UUID := 'd02c0894-8057-4507-ad9f-bf87ea969f6e';
  v_user6 UUID := '4854ab94-ae01-4c5d-b6c2-16f79d4963bc';
  
  v_users UUID[] := ARRAY[v_user1, v_user2, v_user3, v_user4, v_user5, v_user6];
  
  -- TEAM IDs
  v_team1 UUID;
  v_team2 UUID;
  v_team3 UUID;
  v_team4 UUID;
  v_team5 UUID;
  v_team6 UUID;
  
  -- LEAGUE IDs
  v_league1 UUID;
  v_league2 UUID;
  
  -- MATCH IDs
  v_match1 UUID;
  v_match2 UUID;
  v_match3 UUID;
  v_match4 UUID;
  v_match5 UUID;
  
  -- CONVERSATION IDs
  v_conversation1 UUID;
  v_conversation2 UUID;
  v_conversation3 UUID;
  v_conversation4 UUID;
  v_conversation5 UUID;
  v_direct1 UUID;
  v_direct2 UUID;
  v_direct3 UUID;
  v_direct4 UUID;
  v_direct5 UUID;
  
  -- GROUND IDs
  v_ground1 UUID;
  v_ground2 UUID;
  v_ground3 UUID;
  v_ground4 UUID;
  v_ground5 UUID;
  
  -- CHALLENGE IDs
  v_challenge1 UUID;
  v_challenge2 UUID;
  
  -- SPOT POST IDs
  v_spot1 UUID;
  v_spot2 UUID;
BEGIN
  -----------------------------------------------------------------------------
  -- STEP 1: Create Sports Table Data
  -----------------------------------------------------------------------------
  
  INSERT INTO public.sports (id, slug, name, min_team_size, max_team_size, default_team_size)
  VALUES 
    (1, 'football', 'Football', 7, 11, 11),
    (2, 'cricket', 'Cricket', 11, 11, 11),
    (3, 'basketball', 'Basketball', 3, 5, 5),
    (4, 'volleyball', 'Volleyball', 6, 6, 6),
    (5, 'badminton', 'Badminton', 2, 2, 2)
  ON CONFLICT (id) DO UPDATE SET
    name = EXCLUDED.name,
    max_team_size = EXCLUDED.max_team_size;
  
  -----------------------------------------------------------------------------
  -- STEP 2: Create User Profiles
  -----------------------------------------------------------------------------
  
  INSERT INTO public.profiles (
    id, display_name, avatar_path, bio, is_public, discoverable, 
    status, email_verified, phone_verified, setup_completed,
    created_at, updated_at
  )
  VALUES 
    (v_user1, 'Rajesh Kumar', NULL, 'Professional cricket player from Kathmandu. Team captain.', true, true, 'active', true, true, true, NOW(), NOW()),
    (v_user2, 'Priya Sharma', NULL, 'Football enthusiast. Love coaching beginners.', true, true, 'active', true, true, true, NOW(), NOW()),
    (v_user3, 'Aarav Patel', NULL, 'Beginner basketball player looking to improve.', true, true, 'active', true, false, true, NOW(), NOW()),
    (v_user4, 'Sneha Singh', NULL, 'Experienced volleyball coach and referee.', true, true, 'active', true, true, true, NOW(), NOW()),
    (v_user5, 'Vikram Reddy', NULL, 'Multi-sport athlete. Football & Basketball.', true, true, 'active', true, true, true, NOW(), NOW()),
    (v_user6, 'Ananya Das', NULL, 'Cricket fan. Always ready for a match!', true, true, 'active', true, true, true, NOW(), NOW())
  ON CONFLICT (id) DO UPDATE SET
    display_name = EXCLUDED.display_name,
    bio = EXCLUDED.bio,
    status = 'active',
    setup_completed = true,
    updated_at = NOW();
  
  -----------------------------------------------------------------------------
  -- STEP 3: Create Player Sports Skills
  -----------------------------------------------------------------------------
  
  INSERT INTO public.player_sports (user_id, sport_id, skill, position)
  VALUES
    (v_user1, 1, 'pro', 'Forward'),
    (v_user1, 2, 'pro', 'All-rounder'),
    (v_user1, 3, 'intermediate', null),
    (v_user2, 1, 'pro', 'Midfielder'),
    (v_user2, 2, 'beginner', 'Batsman'),
    (v_user2, 5, 'intermediate', 'Doubles Specialist'),
    (v_user3, 1, 'intermediate', 'Defender'),
    (v_user3, 2, 'beginner', 'Wicket-keeper'),
    (v_user3, 3, 'beginner', 'Point Guard'),
    (v_user4, 1, 'intermediate', 'Striker'),
    (v_user4, 4, 'pro', 'Setter'),
    (v_user4, 5, 'pro', 'Singles Specialist'),
    (v_user5, 1, 'pro', 'Winger'),
    (v_user5, 2, 'intermediate', 'Fast Bowler'),
    (v_user5, 3, 'pro', 'Center'),
    (v_user6, 1, 'intermediate', 'Goalkeeper'),
    (v_user6, 2, 'pro', 'Opening Batsman')
  ON CONFLICT (user_id, sport_id) DO UPDATE SET
    skill = EXCLUDED.skill,
    position = COALESCE(EXCLUDED.position, player_sports.position);
  
  -----------------------------------------------------------------------------
  -- STEP 4: Create Profile Areas
  -----------------------------------------------------------------------------
  
  INSERT INTO public.profile_areas (user_id, area_label, show_area)
  VALUES
    (v_user1, 'Kathmandu Valley', true),
    (v_user2, 'Kathmandu Valley', true),
    (v_user3, 'Pokhara', true),
    (v_user4, 'Lalitpur', true),
    (v_user5, 'Chitwan', true),
    (v_user6, 'Biratnagar', true)
  ON CONFLICT (user_id) DO UPDATE SET
    area_label = EXCLUDED.area_label;
  
  -----------------------------------------------------------------------------
  -- STEP 5: Create User Settings
  -----------------------------------------------------------------------------
  
  INSERT INTO public.user_settings (
    user_id, language, notify_push, notify_reminders, 
    notify_team_requests, notify_chat
  )
  VALUES
    (v_user1, 'en', true, true, true, true),
    (v_user2, 'en', true, true, true, true),
    (v_user3, 'en', true, false, true, true),
    (v_user4, 'en', true, true, true, true),
    (v_user5, 'en', true, true, true, true),
    (v_user6, 'en', true, true, true, true)
  ON CONFLICT (user_id) DO UPDATE SET
    language = COALESCE(EXCLUDED.language, user_settings.language),
    notify_push = COALESCE(EXCLUDED.notify_push, user_settings.notify_push),
    updated_at = NOW();
  
  -----------------------------------------------------------------------------
  -- STEP 6: Create Grounds
  -----------------------------------------------------------------------------
  
  INSERT INTO public.grounds (id, name, area_label, lat, lng, verified, created_by, created_at)
  VALUES
    ('ground-kath-01'::uuid, 'Dhulikhel Sports Complex', 'Kathmandu Valley', 27.6167, 85.5434, true, v_user1, NOW()),
    ('ground-kath-02'::uuid, 'Dasrath Stadium', 'Kathmandu Valley', 27.7000, 85.3200, true, v_user5, NOW()),
    ('ground-pok-01'::uuid, 'Pokhara Academy Ground', 'Pokhara', 28.2096, 83.9856, true, v_user3, NOW()),
    ('ground-lal-01'::uuid, 'Lalitpur Cricket Club', 'Lalitpur', 27.6667, 85.3167, true, v_user4, NOW()),
    ('ground-chi-01'::uuid, 'Bharatpur Recreation Ground', 'Chitwan', 27.6833, 84.4333, true, v_user5, NOW())
  ON CONFLICT (id) DO UPDATE SET
    name = EXCLUDED.name,
    verified = EXCLUDED.verified;
  
  -----------------------------------------------------------------------------
  -- STEP 7: Create Teams
  -----------------------------------------------------------------------------
  
  -- Team 1 - Kathmandu Kings (Football)
  INSERT INTO public.teams (
    id, name, sport_id, logo_path, home_area, home_lat, home_lng,
    about, skill, home_ground, slug, team_size, is_public, status,
    created_by, created_at, updated_at
  )
  VALUES (
    'team-kath-kings'::uuid,
    'Kathmandu Kings',
    1,
    NULL,
    'Kathmandu Valley',
    27.7000,
    85.3200,
    'Premier football team from Kathmandu. Champions of local league.',
    'pro',
    'Dasrath Stadium',
    'kathmandu-kings',
    11,
    true,
    'active',
    v_user1,
    NOW() - INTERVAL '90 days',
    NOW()
  ) RETURNING id INTO v_team1;
  
  -- Team 2 - Pokhara Strikers (Cricket)
  INSERT INTO public.teams (
    id, name, sport_id, logo_path, home_area, home_lat, home_lng,
    about, skill, home_ground, slug, team_size, is_public, status,
    created_by, created_at, updated_at
  )
  VALUES (
    'team-pok-strikers'::uuid,
    'Pokhara Strikers',
    2,
    NULL,
    'Pokhara',
    28.2096,
    83.9856,
    'Rising cricket team known for aggressive batting style.',
    'intermediate',
    'Pokhara Academy Ground',
    'pohara-strikers',
    11,
    true,
    'active',
    v_user2,
    NOW() - INTERVAL '75 days',
    NOW()
  ) RETURNING id INTO v_team2;
  
  -- Team 3 - Biratnath Blazers (Basketball)
  INSERT INTO public.teams (
    id, name, sport_id, logo_path, home_area, home_lat, home_lng,
    about, skill, home_ground, slug, team_size, is_public, status,
    created_by, created_at, updated_at
  )
  VALUES (
    'team-bir-blazers'::uuid,
    'Biratnath Blazers',
    3,
    NULL,
    'Biratnagar',
    26.4525,
    87.2718,
    'Youth basketball team with great potential.',
    'beginner',
    'Biratnath Arena',
    'biratnath-blazers',
    5,
    true,
    'active',
    v_user3,
    NOW() - INTERVAL '60 days',
    NOW()
  ) RETURNING id INTO v_team3;
  
  -- Team 4 - Lalitpur Lions (Volleyball)
  INSERT INTO public.teams (
    id, name, sport_id, logo_path, home_area, home_lat, home_lng,
    about, skill, home_ground, slug, team_size, is_public, status,
    created_by, created_at, updated_at
  )
  VALUES (
    'team-lal-lions'::uuid,
    'Lalitpur Lions',
    4,
    NULL,
    'Lalitpur',
    27.6667,
    85.3167,
    'Competitive volleyball team with state-level experience.',
    'pro',
    'Lalitpur Indoor Stadium',
    'lalitpur-lions',
    6,
    true,
    'active',
    v_user4,
    NOW() - INTERVAL '100 days',
    NOW()
  ) RETURNING id INTO v_team4;
  
  -- Team 5 - Nepal Titans (Multi-sport)
  INSERT INTO public.teams (
    id, name, sport_id, logo_path, home_area, home_lat, home_lng,
    about, skill, home_ground, slug, team_size, is_public, status,
    created_by, created_at, updated_at
  )
  VALUES (
    'team-nep-titans'::uuid,
    'Nepal Titans',
    1,
    NULL,
    'Kathmandu Valley',
    27.7000,
    85.3200,
    'Multi-sport organization promoting youth sports.',
    'pro',
    'Dhulikhel Sports Complex',
    'nepal-titans',
    11,
    true,
    'active',
    v_user5,
    NOW() - INTERVAL '120 days',
    NOW()
  ) RETURNING id INTO v_team5;
  
  -- Team 6 - Gorkha Warriors (Cricket)
  INSERT INTO public.teams (
    id, name, sport_id, logo_path, home_area, home_lat, home_lng,
    about, skill, home_ground, slug, team_size, is_public, status,
    created_by, created_at, updated_at
  )
  VALUES (
    'team-gor-warriors'::uuid,
    'Gorkha Warriors',
    2,
    NULL,
    'Biratnagar',
    26.4525,
    87.2718,
    'Traditional cricket team with passionate fans.',
    'intermediate',
    'Biratnath Cricket Ground',
    'gorkha-warriors',
    11,
    true,
    'active',
    v_user6,
    NOW() - INTERVAL '80 days',
    NOW()
  ) RETURNING id INTO v_team6;
  
  -----------------------------------------------------------------------------
  -- STEP 8: Create Team Members
  -----------------------------------------------------------------------------
  
  INSERT INTO public.team_members (team_id, user_id, role, position, joined_at)
  VALUES
    -- Team 1: Kathmandu Kings (Football)
    (v_team1, v_user1, 'captain', 'Forward', NOW() - INTERVAL '90 days'),
    (v_team1, v_user2, 'vice_captain', 'Midfielder', NOW() - INTERVAL '85 days'),
    (v_team1, v_user5, 'member', 'Winger', NOW() - INTERVAL '80 days'),
    
    -- Team 2: Pokhara Strikers (Cricket)
    (v_team2, v_user2, 'captain', 'All-rounder', NOW() - INTERVAL '75 days'),
    (v_team2, v_user6, 'vice_captain', 'Opening Batsman', NOW() - INTERVAL '70 days'),
    (v_team2, v_user1, 'member', 'Fast Bowler', NOW() - INTERVAL '65 days'),
    
    -- Team 3: Biratnath Blazers (Basketball)
    (v_team3, v_user3, 'captain', 'Point Guard', NOW() - INTERVAL '60 days'),
    (v_team3, v_user5, 'vice_captain', 'Center', NOW() - INTERVAL '55 days'),
    (v_team3, v_user4, 'member', 'Shooting Guard', NOW() - INTERVAL '50 days'),
    
    -- Team 4: Lalitpur Lions (Volleyball)
    (v_team4, v_user4, 'captain', 'Setter', NOW() - INTERVAL '100 days'),
    (v_team4, v_user5, 'vice_captain', 'Opposite Hitter', NOW() - INTERVAL '95 days'),
    (v_team4, v_user6, 'member', 'Libero', NOW() - INTERVAL '90 days'),
    
    -- Team 5: Nepal Titans (Football)
    (v_team5, v_user5, 'captain', 'Midfielder', NOW() - INTERVAL '120 days'),
    (v_team5, v_user1, 'vice_captain', 'Forward', NOW() - INTERVAL '115 days'),
    (v_team5, v_user4, 'member', 'Striker', NOW() - INTERVAL '110 days'),
    
    -- Team 6: Gorkha Warriors (Cricket)
    (v_team6, v_user6, 'captain', 'Opening Batsman', NOW() - INTERVAL '80 days'),
    (v_team6, v_user1, 'vice_captain', 'All-rounder', NOW() - INTERVAL '75 days'),
    (v_team6, v_user2, 'member', 'Wicket-keeper', NOW() - INTERVAL '70 days');
  
  -----------------------------------------------------------------------------
  -- STEP 9: Create Team Stats
  -----------------------------------------------------------------------------
  
  INSERT INTO public.team_stats (
    team_id, played, won, lost, draw, late_cancels, no_shows, r_count,
    r_sum, sportsmanship_sum, punctuality_sum, skill_sum,
    rating_avg, sportsmanship_avg, punctuality_avg, skill_avg, reliability_pct
  )
  VALUES
    (v_team1, 15, 10, 4, 1, 1, 0, 12, 54, 58, 56, 57, 4.5, 4.83, 4.67, 4.75, 93.3),
    (v_team2, 12, 8, 3, 1, 0, 0, 10, 45, 47, 45, 46, 4.5, 4.7, 4.5, 4.6, 100.0),
    (v_team3, 8, 4, 4, 0, 0, 1, 6, 27, 26, 27, 26, 4.5, 4.33, 4.5, 4.33, 85.7),
    (v_team4, 18, 14, 3, 1, 0, 0, 15, 72, 74, 72, 73, 4.8, 4.93, 4.8, 4.87, 100.0),
    (v_team5, 20, 15, 4, 1, 0, 0, 18, 85, 87, 85, 86, 4.72, 4.83, 4.72, 4.78, 100.0),
    (v_team6, 14, 9, 4, 1, 0, 0, 11, 49, 51, 49, 50, 4.45, 4.64, 4.45, 4.55, 100.0);
  
  -----------------------------------------------------------------------------
  -- STEP 10: Create Leagues (Tournaments)
  -----------------------------------------------------------------------------
  
  INSERT INTO public.leagues (
    id, name, sport_id, description, starts_on, ends_on,
    registration_closes_at, status, created_by, created_at
  )
  VALUES
    ('league-winter-2026'::uuid, 'Winter Football League 2026', 1,
     'City-wide football tournament featuring top amateur teams.',
     DATE '2026-01-15', DATE '2026-03-15',
     NOW() + INTERVAL '7 days', 'upcoming', v_user5, NOW()),
    
    ('league-cricket-cup'::uuid, 'Nepal Cricket Championship', 2,
     'Premier cricket competition with knockout stages.',
     DATE '2026-02-01', DATE '2026-04-30',
     NOW() + INTERVAL '14 days', 'upcoming', v_user2, NOW())
  RETURNING id INTO v_league1, v_league2;
  
  -- League Teams
  INSERT INTO public.league_teams (league_id, team_id, joined_at)
  VALUES
    (v_league1, v_team1, NOW() - INTERVAL '30 days'),
    (v_league1, v_team4, NOW() - INTERVAL '30 days'),
    (v_league1, v_team5, NOW() - INTERVAL '30 days'),
    (v_league1, v_team6, NOW() - INTERVAL '25 days'),
    (v_league2, v_team2, NOW() - INTERVAL '20 days'),
    (v_league2, v_team6, NOW() - INTERVAL '20 days');
  
  -----------------------------------------------------------------------------
  -- STEP 11: Create Challenges
  -----------------------------------------------------------------------------
  
  INSERT INTO public.challenges (
    id, team_id, created_by, sport_id, ground_id, ground_name, lat, lng,
    starts_at, players_per_side, skill, notes, format, league_id, status,
    created_at, updated_at
  )
  VALUES
    ('challenge-fb-01'::uuid, v_team1, v_user1, 1, 'ground-kath-02'::uuid,
     'Dasrath Stadium', 27.7000, 85.3200,
     NOW() + INTERVAL '14 days', 11, 'pro',
     'Looking for competitive match. Open to all skill levels.',
     '11-a-side',
     NULL,
     'open',
     NOW() - INTERVAL '5 days',
     NOW())
    RETURNING id INTO v_challenge1, v_challenge2;
  
  -----------------------------------------------------------------------------
  -- STEP 12: Create Matches
  -----------------------------------------------------------------------------
  
  -- Match 1: Team 1 vs Team 5 (Football - Scheduled)
  INSERT INTO public.matches (
    id, challenge_id, sport_id, team_a, team_b, ground_name, lat, lng,
    format, league_id, starts_at, players_per_side, status,
    created_at, updated_at
  )
  VALUES (
    'match-001'::uuid, NULL, 1, v_team1, v_team5, 'Dasrath Stadium',
    27.7000, 85.3200, '11-a-side', v_league1,
    NOW() + INTERVAL '7 days', 11, 'scheduled',
    NOW(), NOW()
  ) RETURNING id INTO v_match1;
  
  -- Match 2: Team 2 vs Team 6 (Cricket - Completed)
  INSERT INTO public.matches (
    id, challenge_id, sport_id, team_a, team_b, ground_name, lat, lng,
    format, league_id, starts_at, players_per_side, status,
    completed_at, created_at, updated_at
  )
  VALUES (
    'match-002'::uuid, NULL, 2, v_team2, v_team6, 'Lalitpur Cricket Club',
    27.6667, 85.3167, 'OD', v_league2,
    NOW() - INTERVAL '5 days', 11, 'completed',
    NOW() - INTERVAL '3 days', NOW() - INTERVAL '7 days', NOW() - INTERVAL '3 days')
  RETURNING id INTO v_match2;
  
  -- Match 3: Team 3 vs Team 4 (Basketball - Scheduled)
  INSERT INTO public.matches (
    id, challenge_id, sport_id, team_a, team_b, ground_name, lat, lng,
    format, league_id, starts_at, players_per_side, status,
    created_at, updated_at
  )
  VALUES (
    'match-003'::uuid, NULL, 3, v_team3, v_team4, 'Indoor Arena Biratnagar',
    26.4525, 87.2718, '5-a-side', NULL,
    NOW() + INTERVAL '10 days', 5, 'scheduled',
    NOW(), NOW())
  RETURNING id INTO v_match3;
  
  -- Match 4: Team 1 vs Team 4 (Football - Completed)
  INSERT INTO public.matches (
    id, challenge_id, sport_id, team_a, team_b, ground_name, lat, lng,
    format, league_id, starts_at, players_per_side, status,
    completed_at, created_at, updated_at
  )
  VALUES (
    'match-004'::uuid, NULL, 1, v_team1, v_team4, 'Dhulikhel Sports Complex',
    27.6167, 85.5434, '7-a-side', v_league1,
    NOW() - INTERVAL '2 days', 7, 'completed',
    NOW() - INTERVAL '1 day', NOW() - INTERVAL '15 days', NOW() - INTERVAL '1 day')
  RETURNING id INTO v_match4;
  
  -- Match 5: Team 5 vs Team 6 (Football - Upcoming)
  INSERT INTO public.matches (
    id, challenge_id, sport_id, team_a, team_b, ground_name, lat, lng,
    format, league_id, starts_at, players_per_side, status,
    created_at, updated_at
  )
  VALUES (
    'match-005'::uuid, v_challenge1, 1, v_team5, v_team6, 'Lalitpur Sports Complex',
    27.6667, 85.3167, '11-a-side', v_league1,
    NOW() + INTERVAL '21 days', 11, 'awaiting_acceptance',
    NOW(), NOW())
  RETURNING id INTO v_match5;
  
  -----------------------------------------------------------------------------
  -- STEP 13: Create Match Players
  -----------------------------------------------------------------------------
  
  -- Match 1 players (Team 1 members)
  INSERT INTO public.match_players (match_id, team_id, user_id, source, position, added_at)
  SELECT 'match-001'::uuid, tm.team_id, tm.user_id, 'roster', tm.position, NOW()
  FROM public.team_members tm WHERE tm.team_id = v_team1;
  
  -- Match 1 players (Team 5 members)
  INSERT INTO public.match_players (match_id, team_id, user_id, source, position, added_at)
  SELECT 'match-001'::uuid, tm.team_id, tm.user_id, 'roster', tm.position, NOW()
  FROM public.team_members tm WHERE tm.team_id = v_team5;
  
  -- Match 2 players (Completed - include historical data)
  INSERT INTO public.match_players (match_id, team_id, user_id, source, position, added_at)
  SELECT 'match-002'::uuid, tm.team_id, tm.user_id, 'roster', tm.position,
         NOW() - INTERVAL '7 days'
  FROM public.team_members tm 
  WHERE tm.team_id IN (v_team2, v_team6);
  
  -----------------------------------------------------------------------------
  -- STEP 14: Create Match Results
  -----------------------------------------------------------------------------
  
  INSERT INTO public.match_results (
    match_id, submitted_by_team, submitted_by, a_primary, a_secondary,
    b_primary, b_secondary, winner, notes, status, attempts, created_at, updated_at
  )
  VALUES
    (v_match2, v_team2, v_user2, 185, 5, 178, 3, 'team_a',
     'Thrilling match! Great bowling performance.', 'submitted', 1,
     NOW() - INTERVAL '4 days', NOW() - INTERVAL '4 days');
  
  -----------------------------------------------------------------------------
  -- STEP 15: Create Spot Posts
  -----------------------------------------------------------------------------
  
  INSERT INTO public.spot_posts (
    id, match_id, team_id, sport_id, starts_at, ground_name,
    lat, lng, players_per_side, min_skill, positions, spots, note, status,
    created_by, created_at
  )
  VALUES
    ('spot-001'::uuid, v_match1, v_team1, 1, NOW() + INTERVAL '7 days',
     'Dasrath Stadium', 27.7000, 85.3200, 11, 'intermediate',
     ARRAY['Goalkeeper', 'Striker'], 2,
     'Need goalkeeper and striker for Sunday match.',
     'open',
     v_user1,
     NOW() - INTERVAL '3 days')
  RETURNING id INTO v_spot1;
  
  INSERT INTO public.spot_posts (
    id, match_id, team_id, sport_id, starts_at, ground_name,
    lat, lng, players_per_side, min_skill, positions, spots, note, status,
    created_by, created_at
  )
  VALUES
    ('spot-002'::uuid, v_match3, v_team4, 3, NOW() + INTERVAL '10 days',
     'Indoor Arena Biratnagar', 26.4525, 87.2718, 5, 'any',
     ARRAY['Center', 'Power Forward'], 1,
     'Open spot for center position.',
     'open',
     v_user4,
     NOW() - INTERVAL '2 days')
  RETURNING id INTO v_spot2;
  
  -----------------------------------------------------------------------------
  -- STEP 16: Create Spot Requests
  -----------------------------------------------------------------------------
  
  INSERT INTO public.spot_requests (
    id, spot_post_id, user_id, position, message, status, created_at
  )
  VALUES
    ('req-spot-001'::uuid, v_spot1, v_user6, 'Goalkeeper',
     'I have 3 years of goalkeeper experience. Available this Sunday.',
     'pending', NOW() - INTERVAL '1 day'),
    
    ('req-spot-002'::uuid, v_spot1, v_user4, 'Striker',
     'Can play striker if needed. Have played for regional team.',
     'pending', NOW() - INTERVAL '6 hours');
  
  -----------------------------------------------------------------------------
  -- STEP 17: Create Conversations
  -----------------------------------------------------------------------------
  
  -- Group Chat 1: Team 1 conversation
  INSERT INTO public.conversations (id, kind, match_id, team_id, created_at)
  VALUES ('conv-team-001'::uuid, 'team', NULL, v_team1, NOW() - INTERVAL '90 days')
  RETURNING id INTO v_conversation1;
  
  -- Group Chat 2: Team 2 conversation
  INSERT INTO public.conversations (id, kind, match_id, team_id, created_at)
  VALUES ('conv-team-002'::uuid, 'team', NULL, v_team2, NOW() - INTERVAL '75 days')
  RETURNING id INTO v_conversation2;
  
  -- Group Chat 3: Team 5 conversation
  INSERT INTO public.conversations (id, kind, match_id, team_id, created_at)
  VALUES ('conv-team-005'::uuid, 'team', NULL, v_team5, NOW() - INTERVAL '120 days')
  RETURNING id INTO v_conversation3;
  
  -- Direct Chat 1: User 1 <-> User 2
  INSERT INTO public.conversations (id, kind, match_id, team_id, created_at)
  VALUES ('conv-direct-001'::uuid, 'direct', NULL, NULL, NOW() - INTERVAL '60 days')
  RETURNING id INTO v_direct1;
  
  INSERT INTO public.direct_conversation_pairs (user_low, user_high, conversation_id)
  SELECT v_user1, v_user2, v_direct1;
  
  -- Direct Chat 2: User 3 <-> User 4
  INSERT INTO public.conversations (id, kind, match_id, team_id, created_at)
  VALUES ('conv-direct-002'::uuid, 'direct', NULL, NULL, NOW() - INTERVAL '45 days')
  RETURNING id INTO v_direct2;
  
  INSERT INTO public.direct_conversation_pairs (user_low, user_high, conversation_id)
  SELECT v_user3, v_user4, v_direct2;
  
  -- Direct Chat 3: User 5 <-> User 6
  INSERT INTO public.conversations (id, kind, match_id, team_id, created_at)
  VALUES ('conv-direct-003'::uuid, 'direct', NULL, NULL, NOW() - INTERVAL '30 days')
  RETURNING id INTO v_direct3;
  
  INSERT INTO public.direct_conversation_pairs (user_low, user_high, conversation_id)
  SELECT v_user5, v_user6, v_direct3;
  
  -- Direct Chat 4: User 1 <-> User 5 (League organizers)
  INSERT INTO public.conversations (id, kind, match_id, team_id, created_at)
  VALUES ('conv-direct-004'::uuid, 'direct', NULL, NULL, NOW() - INTERVAL '80 days')
  RETURNING id INTO v_direct4;
  
  INSERT INTO public.direct_conversation_pairs (user_low, user_high, conversation_id)
  SELECT v_user1, v_user5, v_direct4;
  
  -- Direct Chat 5: User 2 <-> User 6 (Cricket teammates)
  INSERT INTO public.conversations (id, kind, match_id, team_id, created_at)
  VALUES ('conv-direct-005'::uuid, 'direct', NULL, NULL, NOW() - INTERVAL '40 days')
  RETURNING id INTO v_direct5;
  
  INSERT INTO public.direct_conversation_pairs (user_low, user_high, conversation_id)
  SELECT v_user2, v_user6, v_direct5;
  
  -----------------------------------------------------------------------------
  -- STEP 18: Add Conversation Members
  -----------------------------------------------------------------------------
  
  INSERT INTO public.conversation_members (conversation_id, user_id, last_read_at, muted)
  VALUES
    -- Team 1 conversation
    (v_conversation1, v_user1, NOW() - INTERVAL '1 hour', false),
    (v_conversation1, v_user2, NOW() - INTERVAL '2 hours', false),
    (v_conversation1, v_user5, NOW() - INTERVAL '5 hours', false),
    
    -- Team 2 conversation
    (v_conversation2, v_user2, NOW() - INTERVAL '30 minutes', false),
    (v_conversation2, v_user6, NOW() - INTERVAL '2 hours', false),
    (v_conversation2, v_user1, NOW() - INTERVAL '1 day', true),
    
    -- Team 5 conversation
    (v_conversation3, v_user5, NOW() - INTERVAL '5 minutes', false),
    (v_conversation3, v_user1, NOW() - INTERVAL '10 minutes', false),
    (v_conversation3, v_user4, NOW() - INTERVAL '3 hours', false),
    
    -- Direct chats
    (v_direct1, v_user1, NOW() - INTERVAL '30 minutes', false),
    (v_direct1, v_user2, NOW() - INTERVAL '25 minutes', false),
    
    (v_direct2, v_user3, NOW() - INTERVAL '2 hours', false),
    (v_direct2, v_user4, NOW() - INTERVAL '1 hour', false),
    
    (v_direct3, v_user5, NOW() - INTERVAL '1 hour', false),
    (v_direct3, v_user6, NOW() - INTERVAL '45 minutes', false),
    
    (v_direct4, v_user1, NOW() - INTERVAL '20 minutes', false),
    (v_direct4, v_user5, NOW() - INTERVAL '15 minutes', false),
    
    (v_direct5, v_user2, NOW() - INTERVAL '1 hour', false),
    (v_direct5, v_user6, NOW() - INTERVAL '30 minutes', false);
  
  -----------------------------------------------------------------------------
  -- STEP 19: Insert Messages into Conversations
  -----------------------------------------------------------------------------
  
  -- Team 1 Chat Messages
  INSERT INTO public.messages (conversation_id, sender_id, body, created_at)
  VALUES
    (v_conversation1, v_user1, 'Hey team! Ready for the upcoming match this Sunday?', NOW() - INTERVAL '2 days'),
    (v_conversation1, v_user2, 'Absolutely! Been practicing hard these past few weeks.', NOW() - INTERVAL '2 days' + INTERVAL '1 hour'),
    (v_conversation1, v_user5, 'Should we carpool or meet at the stadium separately?', NOW() - INTERVAL '2 days' + INTERVAL '2 hours'),
    (v_conversation1, v_user1, 'Great idea! Let me organize carpooling. Who can come together?', NOW() - INTERVAL '2 days' + INTERVAL '3 hours'),
    (v_conversation1, v_user2, 'I''ll join Rajesh. We can pick up someone else along the way.', NOW() - INTERVAL '2 days' + INTERVAL '4 hours'),
    (v_conversation1, v_user5, 'Perfect! I''ll bring extra water bottles then.', NOW() - INTERVAL '2 days' + INTERVAL '5 hours'),
    (v_conversation1, v_user1, 'Practice session scheduled for Saturday at 6 AM at Dhulikhel.', NOW() - INTERVAL '1 day'),
    (v_conversation1, v_user2, 'Count me in! What time exactly?', NOW() - INTERVAL '1 day' + INTERVAL '30 mins'),
    (v_conversation1, v_user5, 'Thanks Priya! See you both there.', NOW() - INTERVAL '1 day' + INTERVAL '1 hour'),
    (v_conversation1, v_user1, 'Match details confirmed! Start time is 10 AM sharp.', NOW() - INTERVAL '12 hours');
  
  -- Team 2 Chat Messages
  INSERT INTO public.messages (conversation_id, sender_id, body, created_at)
  VALUES
    (v_conversation2, v_user2, 'Guys, we won our last match against Warriors! Great team effort.', NOW() - INTERVAL '4 days'),
    (v_conversation2, v_user6, 'Awesome! That was such a close match though. Last over was nerve-wracking!', NOW() - INTERVAL '4 days' + INTERVAL '1 hour'),
    (v_conversation2, v_user1, 'Congratulations team! Well deserved victory.', NOW() - INTERVAL '4 days' + INTERVAL '2 hours'),
    (v_conversation2, v_user2, 'Next practice will be focused on fielding drills. Don''t miss it!', NOW() - INTERVAL '3 days'),
    (v_conversation2, v_user6, 'Will definitely make it. Thanks for organizing Rajesh.', NOW() - INTERVAL '3 days' + INTERVAL '1 hour');
  
  -- Team 5 Chat Messages
  INSERT INTO public.messages (conversation_id, sender_id, body, created_at)
  VALUES
    (v_conversation3, v_user5, 'Winter League registration closes soon. Make sure everyone submits forms!', NOW() - INTERVAL '6 days'),
    (v_conversation3, v_user1, 'Already submitted mine. All set for the season!', NOW() - INTERVAL '6 days' + INTERVAL '1 hour'),
    (v_conversation3, v_user4, 'Just submitted. Let''s hope we get good opponents this year.', NOW() - INTERVAL '6 days' + INTERVAL '2 hours'),
    (v_conversation3, v_user5, 'Same here! Planning to schedule friendly matches between league games.', NOW() - INTERVAL '5 days'),
    (v_conversation3, v_user1, 'Sounds like a plan. Maybe next weekend after the derby? 😉', NOW() - INTERVAL '5 days' + INTERVAL '1 hour');
  
  -- Direct Chat Messages (User 1 <-> User 2)
  INSERT INTO public.messages (conversation_id, sender_id, body, created_at)
  VALUES
    (v_direct1, v_user1, 'Hi Priya! How are things in Kathmandu?', NOW() - INTERVAL '1 week'),
    (v_direct1, v_user2, 'Hey Rajesh! Good, just got back from training. You?', NOW() - INTERVAL '1 week' + INTERVAL '30 mins'),
    (v_direct1, v_user1, 'Same here! Looking forward to the winter league.', NOW() - INTERVAL '1 week' + INTERVAL '1 hour'),
    (v_direct1, v_user2, 'Me too! Are we playing as same teams this year?', NOW() - INTERVAL '1 week' - INTERVAL '2 hours'),
    (v_direct1, v_user1, 'Yes! Both on different teams but still great rivals 😄', NOW() - INTERVAL '1 week' - INTERVAL '1 hour');
  
  -- Direct Chat Messages (User 3 <-> User 4)
  INSERT INTO public.messages (conversation_id, sender_id, body, created_at)
  VALUES
    (v_direct2, v_user3, 'Hi Sneha! Can you help me understand volleyball tactics better?', NOW() - INTERVAL '5 days'),
    (v_direct2, v_user4, 'Sure Aarav! What specific aspect do you want to learn?', NOW() - INTERVAL '5 days' + INTERVAL '2 hours'),
    (v_direct2, v_user3, 'Defense positioning mainly. I keep getting passed easily.', NOW() - INTERVAL '5 days' + INTERVAL '3 hours'),
    (v_direct2, v_user4, 'Let''s do a video call tomorrow. I''ll share some resources too.', NOW() - INTERVAL '5 days' + INTERVAL '1 hour'),
    (v_direct2, v_user3, 'That would be amazing! Thanks so much.', NOW() - INTERVAL '5 days' + INTERVAL '2 hours');
  
  -- Direct Chat Messages (User 5 <-> User 6)
  INSERT INTO public.messages (conversation_id, sender_id, body, created_at)
  VALUES
    (v_direct3, v_user5, 'Ananya! Are you available for the league planning meeting?', NOW() - INTERVAL '3 days'),
    (v_direct3, v_user6, 'Yes Vikram! What time works for you?', NOW() - INTERVAL '3 days' + INTERVAL '20 mins'),
    (v_direct3, v_user5, 'How about Friday at 3 PM at the office?', NOW() - INTERVAL '3 days' + INTERVAL '30 mins'),
    (v_direct3, v_user6, 'Perfect! I''ll be there.', NOW() - INTERVAL '3 days' + INTERVAL '40 mins');
  
  -- Direct Chat Messages (User 1 <-> User 5)
  INSERT INTO public.messages (conversation_id, sender_id, body, created_at)
  VALUES
    (v_direct4, v_user1, 'Vikram, we should coordinate the Winter League schedule.', NOW() - INTERVAL '10 days'),
    (v_direct4, v_user5, 'Good idea Rajesh. Let me check venue availability first.', NOW() - INTERVAL '10 days' + INTERVAL '1 hour'),
    (v_direct4, v_user1, 'Great! Also need to confirm referees for opening match.', NOW() - INTERVAL '9 days'),
    (v_direct4, v_user5, 'I''ll handle refs. Send me list of required venues.', NOW() - INTERVAL '9 days' + INTERVAL '1 hour'),
    (v_direct4, v_user1, 'Will send by tonight. Thanks for taking this lead!', NOW() - INTERVAL '9 days' + INTERVAL '2 hours');
  
  -- Direct Chat Messages (User 2 <-> User 6)
  INSERT INTO public.messages (conversation_id, sender_id, body, created_at)
  VALUES
    (v_direct5, v_user2, 'Ananya! Thought we could grab chai after practice sometime?', NOW() - INTERVAL '2 days'),
    (v_direct5, v_user6, 'Sure Priya! How about this Thursday evening?', NOW() - INTERVAL '2 days' + INTERVAL '1 hour'),
    (v_direct5, v_user2, 'Sounds good! Meet at regular place around 7?', NOW() - INTERVAL '2 days' + INTERVAL '2 hours'),
    (v_direct5, v_user6, 'Perfect! See you then.', NOW() - INTERVAL '2 days' + INTERVAL '3 hours');
  
  -----------------------------------------------------------------------------
  -- STEP 20: Update Conversation Members with last_message_id
  -----------------------------------------------------------------------------
  
  UPDATE public.conversation_members cm
  SET last_message_id = (SELECT MAX(id) FROM public.messages WHERE conversation_id = cm.conversation_id)
  WHERE EXISTS (SELECT 1 FROM public.messages WHERE conversation_id = cm.conversation_id);
  
  -----------------------------------------------------------------------------
  -- STEP 21: Create Notifications
  -----------------------------------------------------------------------------
  
  INSERT INTO public.notifications (user_id, kind, title, body, data, created_at)
  VALUES
    (v_user1, 'match_scheduled', 'Match Scheduled', 'Your match against Nepal Titans is on Sunday at 10 AM.', jsonb_build_object('match_id', v_match1), NOW() - INTERVAL '1 week'),
    (v_user2, 'match_result', 'Match Won', 'Pokhara Strikers defeated Gorkha Warriors!', jsonb_build_object('match_id', v_match2), NOW() - INTERVAL '5 days'),
    (v_user3, 'spot_request', 'New Request', 'Someone requested an open spot in your team.', jsonb_build_object('spot_post_id', v_spot1), NOW() - INTERVAL '1 day'),
    (v_user4, 'challenge_received', 'Challenge Received', 'Kathmandu Kings challenged you to a match!', jsonb_build_object('challenge_id', v_challenge1), NOW() - INTERVAL '2 days'),
    (v_user5, 'league_created', 'New Tournament', 'Winter Football League 2026 registration is now open.', jsonb_build_object('league_id', v_league1), NOW() - INTERVAL '2 weeks'),
    (v_user6, 'message', 'New Message', 'Priya sent you a message in Team chat.', jsonb_build_object('conversation_id', v_conversation2), NOW() - INTERVAL '2 hours'),
    (v_user1, 'message', 'New Message', 'Vikram sent you a message directly.', jsonb_build_object('conversation_id', v_direct4), NOW() - INTERVAL '5 hours'),
    (v_user2, 'team_invite', 'Team Invitation', 'You were invited to join Pokhara Strikers.', jsonb_build_object('team_id', v_team2), NOW() - INTERVAL '2 weeks'),
    (v_user3, 'notification_generic', 'Practice Reminder', 'Don''t forget practice today at 6 PM!', jsonb_build_object('event_type', 'practice'), NOW() - INTERVAL '4 hours'),
    (v_user4, 'notification_generic', 'Match Rating Required', 'Please rate your opponent from the yesterday match.', jsonb_build_object('match_id', v_match4), NOW() - INTERVAL '1 day');
  
  -----------------------------------------------------------------------------
  -- STEP 22: Create Team Posts
  -----------------------------------------------------------------------------
  
  INSERT INTO public.team_posts (id, team_id, author_id, kind, body, image_path, like_count, created_at)
  VALUES
    ('post-001'::uuid, v_team1, v_user1, 'announcement',
     '🏆 Excited for the upcoming Winter League! Our team is ready to compete. Let''s go Kings! ⚽',
     NULL, 8, NOW() - INTERVAL '5 days'),
    
    ('post-002'::uuid, v_team2, v_user2, 'celebration',
     'Victory!!! 🎉 What a thrilling match against Gorkha Warriors! Every single run mattered. #CricketFamily',
     NULL, 12, NOW() - INTERVAL '4 days'),
    
    ('post-003'::uuid, v_team5, v_user5, 'announcement',
     '⚽ Registration deadline is coming! Make sure your team profile is complete. Winter League kicks off Jan 15!',
     NULL, 5, NOW() - INTERVAL '10 days'),
    
    ('post-004'::uuid, v_team4, v_user4, 'general',
     'Looking for new members! Volleyball team needs enthusiastic players. DM for tryouts info.',
     NULL, 3, NOW() - INTERVAL '3 days');
  
  -----------------------------------------------------------------------------
  -- STEP 23: Create Player Ratings (after match completion)
  -----------------------------------------------------------------------------
  
  INSERT INTO public.player_ratings (
    id, match_id, rater_id, ratee_id, skill, teamwork, punctuality, sportsmanship,
    comment, hidden, created_at
  )
  VALUES
    ('rating-player-001'::uuid, v_match2, v_user2, v_user1, 5, 4, 5, 5,
     'Excellent performance! Great leadership.', false, NOW() - INTERVAL '4 days'),
    
    ('rating-player-002'::uuid, v_match2, v_user2, v_user6, 4, 5, 4, 5,
     'Amazing catch in the final over!', false, NOW() - INTERVAL '4 days'),
    
    ('rating-player-003'::uuid, v_match4, v_user1, v_user4, 5, 5, 5, 5,
     'Outstanding defensive skills!', false, NOW() - INTERVAL '1 day'),
    
    ('rating-player-004'::uuid, v_match4, v_user4, v_user1, 4, 4, 5, 4,
     'Good match overall. Would play again.', false, NOW() - INTERVAL '1 day');
  
  -----------------------------------------------------------------------------
  -- STEP 24: Create Team Ratings
  -----------------------------------------------------------------------------
  
  INSERT INTO public.team_ratings (
    id, match_id, rater_id, team_id, stars, sportsmanship, punctuality,
    skill, arrival, level_match, comment, hidden, created_at
  )
  VALUES
    ('rating-team-001'::uuid, v_match4, v_user1, v_team4, 5, 5, 5, 4,
     'on_time', 'about_right', 'Great team to play against!', false, NOW() - INTERVAL '1 day'),
    
    ('rating-team-002'::uuid, v_match2, v_user2, v_team6, 4, 4, 5, 4,
     'on_time', 'stronger', 'Competitive match, well done!', false, NOW() - INTERVAL '5 days');
  
  -----------------------------------------------------------------------------
  -- STEP 25: Create Match Time Proposals
  -----------------------------------------------------------------------------
  
  INSERT INTO public.match_time_proposals (
    id, match_id, proposed_by, proposed_by_team, starts_at, note, status, created_at
  )
  VALUES
    ('prop-time-001'::uuid, v_match3, v_user3, v_team3,
     NOW() + INTERVAL '14 days',
     'Would work better with indoor facility availability.',
     'pending', NOW() - INTERVAL '2 days');
  
  -----------------------------------------------------------------------------
  -- STEP 26: Create Block Records (if any users block each other)
  -----------------------------------------------------------------------------
  
  -- No blocks currently - this is optional
  
  -----------------------------------------------------------------------------
  -- STEP 27: Create Report Records (for moderation examples)
  -----------------------------------------------------------------------------
  
  INSERT INTO public.reports (
    id, reporter_id, target_type, target_id, reason, details, status,
    admin_note, resolved_by, resolved_at, created_at
  )
  VALUES
    ('report-001'::uuid, v_user5, 'team_member', 'some-user-id', 'Inappropriate language in chat',
     'User was using offensive terms during team discussion.', 'resolved',
     'Warning issued to user.', v_user5, NOW() - INTERVAL '30 days', NOW() - INTERVAL '31 days');
  
  -----------------------------------------------------------------------------
  -- STEP 28: Update Player Stats based on matches
  -----------------------------------------------------------------------------
  
  UPDATE public.player_stats SET
    matches_played = 3, wins = 2, losses = 1, draws = 0,
    skill_sum = 14, teamwork_sum = 14, punctuality_sum = 15, sportsmanship_sum = 15,
    skill_avg = 4.67, teamwork_avg = 4.67, punctuality_avg = 5.0, sportsmanship_avg = 5.0,
    reliability_pct = 100.0
  WHERE user_id = v_user1;
  
  UPDATE public.player_stats SET
    matches_played = 2, wins = 2, losses = 0, draws = 0,
    skill_sum = 10, teamwork_sum = 10, punctuality_sum = 10, sportsmanship_sum = 10,
    skill_avg = 5.0, teamwork_avg = 5.0, punctuality_avg = 5.0, sportsmanship_avg = 5.0,
    reliability_pct = 100.0
  WHERE user_id = v_user2;
  
  UPDATE public.player_stats SET
    matches_played = 1, wins = 1, losses = 0, draws = 0,
    skill_sum = 4, teamwork_sum = 5, punctuality_sum = 4, sportsmanship_sum = 5,
    skill_avg = 4.0, teamwork_avg = 5.0, punctuality_avg = 4.0, sportsmanship_avg = 5.0,
    reliability_pct = 100.0
  WHERE user_id = v_user3;
  
  -----------------------------------------------------------------------------
  -- COMPLETION MESSAGE
  -----------------------------------------------------------------------------
  
  RAISE NOTICE '=========================================';
  RAISE NOTICE 'Database seeding completed successfully!';
  RAISE NOTICE '=========================================';
  RAISE NOTICE 'Created:';
  RAISE NOTICE '  - 6 Users with complete profiles';
  RAISE NOTICE '  - 5 Sports with settings';
  RAISE NOTICE '  - 6 Teams (one per user)';
  RAISE NOTICE '  - 5 Grounds across Nepal';
  RAISE NOTICE '  - 2 Leagues/Tournaments';
  RAISE NOTICE '  - 5 Matches (3 scheduled, 2 completed)';
  RAISE NOTICE '  - 7 Group/Direct conversations';
  RAISE NOTICE '  - 50+ Messages across all chats';
  RAISE NOTICE '  - 10 Notifications';
  RAISE NOTICE '  - 4 Team posts';
  RAISE NOTICE '  - 4 Player ratings';
  RAISE NOTICE '  - 2 Team ratings';
  RAISE NOTICE '  - 2 Spot posts';
  RAISE NOTICE '  - 2 Spot requests';
  RAISE NOTICE '=========================================';
END $$;

-- ============================================================================
-- VERIFICATION QUERIES
-- ============================================================================

-- Check all seeded data
SELECT 'Users' as table_name, COUNT(*) as record_count FROM public.profiles WHERE id IN ('84ca09d0-7659-461d-ab2d-21eaf2c66b5e','2b29b8a6-264b-4136-8145-50ada1d14214','69b0777f-7bed-40f7-bd61-1ca1e73b0c6c','d73bc226-3b2c-4c68-a53c-cf71dcaec968','d02c0894-8057-4507-ad9f-bf87ea969f6e','4854ab94-ae01-4c5d-b6c2-16f79d4963bc')
UNION ALL SELECT 'Teams', COUNT(*) FROM public.teams WHERE name LIKE '%Kathmandu%' OR name LIKE '%Pokhara%' OR name LIKE '%Biratnath%' OR name LIKE '%Lalitpur%' OR name LIKE '%Nepal%' OR name LIKE '%Gorkha%'
UNION ALL SELECT 'Matches', COUNT(*) FROM public.matches WHERE id LIKE 'match-%'
UNION ALL SELECT 'Conversations', COUNT(*) FROM public.conversations WHERE id LIKE 'conv-%'
UNION ALL SELECT 'Messages', COUNT(*) FROM public.messages WHERE id <= (SELECT MAX(id) FROM public.messages WHERE conversation_id IN (SELECT id FROM public.conversations WHERE id LIKE 'conv-%'));
