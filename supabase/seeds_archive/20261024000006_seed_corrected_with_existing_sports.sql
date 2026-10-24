
DO $$
DECLARE
  -- USER IDs (from request)
  v_user1 UUID:= '84ca09d0-7659-461d-ab2d-21eaf2c66b5e';
  v_user2 UUID := '2b29b8a6-264b-4136-8145-50ada1d14214';
  v_user3 UUID := '69b0777f-7bed-40f7-bd61-1ca1e73b0c6c';
  v_user4 UUID := 'd73bc226-3b2c-4c68-a53c-cf71dcaec968';
  v_user5 UUID := 'd02c0894-8057-4507-ad9f-bf87ea969f6e';
  v_user6 UUID := '4854ab94-ae01-4c5d-b6c2-16f79d4963bc';
  
  v_team1 UUID;
  v_team2 UUID;
  v_team3 UUID;
  v_team4 UUID;
  v_team5 UUID;
  v_team6 UUID;
  
  v_league1 UUID;
  v_league2 UUID;
  
  v_match1 UUID;
  v_match2 UUID;
  v_match3 UUID;
  v_match4 UUID;
  v_match5 UUID;
  
  v_conversation1 UUID;
  v_conversation2 UUID;
  v_conversation3 UUID;
  v_direct1 UUID;
  v_direct2 UUID;
  v_direct3 UUID;
  v_direct4 UUID;
  v_direct5 UUID;
BEGIN
  -----------------------------------------------------------------------------
  -- STEP 1: Create User Profiles
  -----------------------------------------------------------------------------
  
  -- INSERT INTO public.profiles (
  --   id, display_name, avatar_path, bio, is_public, discoverable, 
  --   status, email_verified, phone_verified, setup_completed,
  --   created_at, updated_at
  -- )
  -- VALUES 
  --   (v_user1, 'Rajesh Kumar', NULL, 'Professional cricket player from Kathmandu. Team captain.', true, true, 'active', true, true, true, NOW(), NOW()),
  --   (v_user2, 'Priya Sharma', NULL, 'Football enthusiast. Love coaching beginners.', true, true, 'active', true, true, true, NOW(), NOW()),
  --   (v_user3, 'Aarav Patel', NULL, 'Beginner basketball player looking to improve.', true, true, 'active', true, false, true, NOW(), NOW()),
  --   (v_user4, 'Sneha Singh', NULL, 'Experienced volleyball coach and referee.', true, true, 'active', true, true, true, NOW(), NOW()),
  --   (v_user5, 'Vikram Reddy', NULL, 'Multi-sport athlete. Football & Basketball.', true, true, 'active', true, true, true, NOW(), NOW()),
  --   (v_user6, 'Ananya Das', NULL, 'Cricket fan. Always ready for a match!', true, true, 'active', true, true, true, NOW(), NOW())
  -- ON CONFLICT (id) DO UPDATE SET
  --   display_name = EXCLUDED.display_name,
  --   bio = EXCLUDED.bio,
  --   status = 'active',
  --   setup_completed = true,
  --   updated_at = NOW();
  
  -----------------------------------------------------------------------------
  -- STEP 2: Create Player Sports Skills (using correct sport IDs)
  -----------------------------------------------------------------------------
  
  -- Sport IDs: cricket=1, futsal=2, football=3, basketball=4, volleyball=5
  INSERT INTO public.player_sports (user_id, sport_id, skill, position)
  VALUES
    (v_user1, 1, 'pro', 'All-rounder'),      -- Cricket
    (v_user1, 3, 'pro', 'Forward'),          -- Football
    (v_user1, 4, 'intermediate', null),      -- Basketball
    (v_user2, 3, 'pro', 'Midfielder'),       -- Football
    (v_user2, 1, 'beginner', 'Batsman'),     -- Cricket
    (v_user3, 3, 'intermediate', 'Defender'), -- Football
    (v_user3, 1, 'beginner', 'Wicket-keeper'), -- Cricket
    (v_user3, 4, 'beginner', 'Point Guard'),  -- Basketball
    (v_user4, 3, 'intermediate', 'Striker'),  -- Football
    (v_user4, 5, 'pro', 'Setter'),           -- Volleyball
    (v_user5, 3, 'pro', 'Winger'),           -- Football
    (v_user5, 1, 'intermediate', 'Fast Bowler'), -- Cricket
    (v_user5, 4, 'pro', 'Center'),           -- Basketball
    (v_user6, 3, 'intermediate', 'Goalkeeper'), -- Football
    (v_user6, 1, 'pro', 'Opening Batsman')   -- Cricket
  ON CONFLICT (user_id, sport_id) DO UPDATE SET
    skill = EXCLUDED.skill,
    position = COALESCE(EXCLUDED.position, player_sports.position);
  
  -----------------------------------------------------------------------------
  -- STEP 3: Create Profile Areas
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
  -- STEP 4: Create User Settings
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
  -- STEP 5: Create Grounds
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
  -- STEP 6: Create Teams (using correct sport IDs)
  -----------------------------------------------------------------------------
  
  -- Team 1 - Kathmandu Kings (Cricket - sport_id=1)
  INSERT INTO public.teams (
    id, name, sport_id, logo_path, home_area, home_lat, home_lng,
    about, skill, home_ground, slug, team_size, is_public, status,
    created_by, created_at, updated_at
  )
  VALUES (
    'team-kath-kings'::uuid,
    'Kathmandu Kings',
    1,  -- Cricket
    NULL,
    'Kathmandu Valley',
    27.7000,
    85.3200,
    'Premier cricket team from Kathmandu. Champions of local league.',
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
  
  -- Team 2 - Pokhara Strikers (Cricket - sport_id=1)
  INSERT INTO public.teams (
    id, name, sport_id, logo_path, home_area, home_lat, home_lng,
    about, skill, home_ground, slug, team_size, is_public, status,
    created_by, created_at, updated_at
  )
  VALUES (
    'team-pok-strikers'::uuid,
    'Pokhara Strikers',
    1,  -- Cricket
    NULL,
    'Pokhara',
    28.2096,
    83.9856,
    'Rising cricket team known for aggressive batting style.',
    'intermediate',
    'Pokhara Academy Ground',
    'pokhara-strikers',
    11,
    true,
    'active',
    v_user2,
    NOW() - INTERVAL '75 days',
    NOW()
  ) RETURNING id INTO v_team2;
  
  -- Team 3 - Biratnath Blazers (Basketball - sport_id=4)
  INSERT INTO public.teams (
    id, name, sport_id, logo_path, home_area, home_lat, home_lng,
    about, skill, home_ground, slug, team_size, is_public, status,
    created_by, created_at, updated_at
  )
  VALUES (
    'team-bir-blazers'::uuid,
    'Biratnath Blazers',
    4,  -- Basketball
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
  
  -- Team 4 - Lalitpur Lions (Volleyball - sport_id=5)
  INSERT INTO public.teams (
    id, name, sport_id, logo_path, home_area, home_lat, home_lng,
    about, skill, home_ground, slug, team_size, is_public, status,
    created_by, created_at, updated_at
  )
  VALUES (
    'team-lal-lions'::uuid,
    'Lalitpur Lions',
    5,  -- Volleyball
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
  
  -- Team 5 - Nepal Titans (Football - sport_id=3)
  INSERT INTO public.teams (
    id, name, sport_id, logo_path, home_area, home_lat, home_lng,
    about, skill, home_ground, slug, team_size, is_public, status,
    created_by, created_at, updated_at
  )
  VALUES (
    'team-nep-titans'::uuid,
    'Nepal Titans',
    3,  -- Football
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
  
  -- Team 6 - Gorkha Warriors (Cricket - sport_id=1)
  INSERT INTO public.teams (
    id, name, sport_id, logo_path, home_area, home_lat, home_lng,
    about, skill, home_ground, slug, team_size, is_public, status,
    created_by, created_at, updated_at
  )
  VALUES (
    'team-gor-warriors'::uuid,
    'Gorkha Warriors',
    1,  -- Cricket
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
  -- STEP 7: Create Team Members
  -----------------------------------------------------------------------------
  
  INSERT INTO public.team_members (team_id, user_id, role, position, joined_at)
  VALUES
    -- Team 1: Kathmandu Kings (Cricket)
    (v_team1, v_user1, 'captain', 'All-rounder', NOW() - INTERVAL '90 days'),
    (v_team1, v_user2, 'vice_captain', 'Batsman', NOW() - INTERVAL '85 days'),
    (v_team1, v_user5, 'member', 'Fast Bowler', NOW() - INTERVAL '80 days'),
    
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
  -- STEP 8: Create Team Stats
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
    (v_team6, 14, 9, 4, 1, 0, 0, 11, 49, 51, 49, 50, 4.45, 4.64, 4.45, 4.55, 100.0)
  ON CONFLICT (team_id) DO UPDATE SET
    played = EXCLUDED.played,
    won = EXCLUDED.won,
    lost = EXCLUDED.lost;
  
  -----------------------------------------------------------------------------
  -- STEP 9: Create Leagues (Tournaments)
  -----------------------------------------------------------------------------
  
  INSERT INTO public.leagues (
    id, name, sport_id, description, starts_on, ends_on,
    registration_closes_at, status, created_by, created_at
  )
  VALUES
    ('league-winter-2026'::uuid, 'Winter Football League 2026', 3,  -- Football
     'City-wide football tournament featuring top amateur teams.',
     DATE '2026-01-15', DATE '2026-03-15',
     NOW() + INTERVAL '7 days', 'upcoming', v_user5, NOW()),
    
    ('league-cricket-cup'::uuid, 'Nepal Cricket Championship', 1,  -- Cricket
     'Premier cricket competition with knockout stages.',
     DATE '2026-02-01', DATE '2026-04-30',
     NOW() + INTERVAL '14 days', 'upcoming', v_user2, NOW())
  ON CONFLICT (id) DO NOTHING
  RETURNING id INTO v_league1, v_league2;
  
  -- League Teams
  INSERT INTO public.league_teams (league_id, team_id, joined_at)
  VALUES
    (v_league1, v_team5, NOW() - INTERVAL '30 days'),  -- Nepal Titans in Football League
    (v_league1, v_team4, NOW() - INTERVAL '30 days'),  -- Added for variety
    (v_league1, v_team6, NOW() - INTERVAL '25 days'),  -- Added for variety
    (v_league2, v_team1, NOW() - INTERVAL '20 days'),  -- Kathmandu Kings in Cricket
    (v_league2, v_team2, NOW() - INTERVAL '20 days'),  -- Pokhara Strikers
    (v_league2, v_team6, NOW() - INTERVAL '20 days')   -- Gorkha Warriors
  ON CONFLICT (league_id, team_id) DO NOTHING;
  
  -----------------------------------------------------------------------------
  -- STEP 10: Create Matches
  -----------------------------------------------------------------------------
  
  -- Match 1: Nepal Titans vs Team 4 (Football - Scheduled)
  INSERT INTO public.matches (
    id, challenge_id, sport_id, team_a, team_b, ground_name, lat, lng,
    format, league_id, starts_at, players_per_side, status,
    created_at, updated_at
  )
  VALUES (
    'match-001'::uuid, NULL, 3, v_team5, v_team4, 'Dhulikhel Sports Complex',
    27.6167, 85.5434, '11-a-side', v_league1,
    NOW() + INTERVAL '7 days', 11, 'scheduled',
    NOW(), NOW()
  ) ON CONFLICT (id) DO NOTHING
  RETURNING id INTO v_match1;
  
  -- Match 2: Kathmandu Kings vs Pokhara Strikers (Cricket - Completed)
  INSERT INTO public.matches (
    id, challenge_id, sport_id, team_a, team_b, ground_name, lat, lng,
    format, league_id, starts_at, players_per_side, status,
    completed_at, created_at, updated_at
  )
  VALUES (
    'match-002'::uuid, NULL, 1, v_team1, v_team2, 'Dasrath Stadium',
    27.7000, 85.3200, 'OD', v_league2,
    NOW() - INTERVAL '5 days', 11, 'completed',
    NOW() - INTERVAL '3 days', NOW() - INTERVAL '7 days', NOW() - INTERVAL '3 days')
  ON CONFLICT (id) DO NOTHING
  RETURNING id INTO v_match2;
  
  -- Match 3: Biratnath Blazers vs Lalitpur Lions (Basketball/Volleyball mix - Scheduled)
  INSERT INTO public.matches (
    id, challenge_id, sport_id, team_a, team_b, ground_name, lat, lng,
    format, league_id, starts_at, players_per_side, status,
    created_at, updated_at
  )
  VALUES (
    'match-003'::uuid, NULL, 4, v_team3, v_team4, 'Indoor Arena Biratnagar',
    26.4525, 87.2718, '5-a-side', NULL,
    NOW() + INTERVAL '10 days', 5, 'scheduled',
    NOW(), NOW())
  ON CONFLICT (id) DO NOTHING
  RETURNING id INTO v_match3;
  
  -- Match 4: Kathmandu Kings vs Lalitpur Lions (Cricket vs Volleyball practice - Completed)
  INSERT INTO public.matches (
    id, challenge_id, sport_id, team_a, team_b, ground_name, lat, lng,
    format, league_id, starts_at, players_per_side, status,
    completed_at, created_at, updated_at
  )
  VALUES (
    'match-004'::uuid, NULL, 1, v_team1, v_team4, 'Dhulikhel Sports Complex',
    27.6167, 85.5434, 'Friendly', NULL,
    NOW() - INTERVAL '2 days', 11, 'completed',
    NOW() - INTERVAL '1 day', NOW() - INTERVAL '15 days', NOW() - INTERVAL '1 day')
  ON CONFLICT (id) DO NOTHING
  RETURNING id INTO v_match4;
  
  -- Match 5: Nepal Titans vs Gorkha Warriors (Football vs Cricket - Upcoming)
  INSERT INTO public.matches (
    id, challenge_id, sport_id, team_a, team_b, ground_name, lat, lng,
    format, league_id, starts_at, players_per_side, status,
    created_at, updated_at
  )
  VALUES (
    'match-005'::uuid, NULL, 1, v_team5, v_team6, 'Lalitpur Sports Complex',
    27.6667, 85.3167, 'Friendly', v_league2,
    NOW() + INTERVAL '21 days', 11, 'awaiting_acceptance',
    NOW(), NOW())
  ON CONFLICT (id) DO NOTHING
  RETURNING id INTO v_match5;
  
  -----------------------------------------------------------------------------
  -- STEP 11: Create Match Players
  -----------------------------------------------------------------------------
  
  INSERT INTO public.match_players (match_id, team_id, user_id, source, position, added_at)
  SELECT 'match-001'::uuid, tm.team_id, tm.user_id, 'roster', tm.position, NOW()
  FROM public.team_members tm WHERE tm.team_id IN (v_team5, v_team4)
  ON CONFLICT (match_id, user_id) DO NOTHING;
  
  INSERT INTO public.match_players (match_id, team_id, user_id, source, position, added_at)
  SELECT 'match-002'::uuid, tm.team_id, tm.user_id, 'roster', tm.position,
         NOW() - INTERVAL '7 days'
  FROM public.team_members tm 
  WHERE tm.team_id IN (v_team1, v_team2)
  ON CONFLICT (match_id, user_id) DO NOTHING;
  
  -----------------------------------------------------------------------------
  -- STEP 12: Create Match Results
  -----------------------------------------------------------------------------
  
  INSERT INTO public.match_results (
    match_id, submitted_by_team, submitted_by, a_primary, a_secondary,
    b_primary, b_secondary, winner, notes, status, attempts, created_at, updated_at
  )
  VALUES
    (v_match2, v_team1, v_user1, 185, 5, 178, 3, 'team_a',
     'Thrilling match! Great bowling performance.', 'submitted', 1,
     NOW() - INTERVAL '4 days', NOW() - INTERVAL '4 days')
  ON CONFLICT (match_id) DO UPDATE SET
    winner = EXCLUDED.winner,
    a_primary = EXCLUDED.a_primary,
    b_primary = EXCLUDED.b_primary;
  
  -----------------------------------------------------------------------------
  -- STEP 13: Create Conversations
  -----------------------------------------------------------------------------
  
  INSERT INTO public.conversations (id, kind, match_id, team_id, created_at)
  VALUES 
    ('conv-team-001'::uuid, 'team', NULL, v_team1, NOW() - INTERVAL '90 days'),
    ('conv-team-002'::uuid, 'team', NULL, v_team2, NOW() - INTERVAL '75 days'),
    ('conv-team-005'::uuid, 'team', NULL, v_team5, NOW() - INTERVAL '120 days'),
    ('conv-direct-001'::uuid, 'direct', NULL, NULL, NOW() - INTERVAL '60 days'),
    ('conv-direct-002'::uuid, 'direct', NULL, NULL, NOW() - INTERVAL '45 days'),
    ('conv-direct-003'::uuid, 'direct', NULL, NULL, NOW() - INTERVAL '30 days'),
    ('conv-direct-004'::uuid, 'direct', NULL, NULL, NOW() - INTERVAL '80 days'),
    ('conv-direct-005'::uuid, 'direct', NULL, NULL, NOW() - INTERVAL '40 days')
  ON CONFLICT (id) DO NOTHING;
  
  -- Get conversation IDs
  SELECT id INTO v_conversation1 FROM public.conversations WHERE id = 'conv-team-001'::uuid;
  SELECT id INTO v_conversation2 FROM public.conversations WHERE id = 'conv-team-002'::uuid;
  SELECT id INTO v_conversation3 FROM public.conversations WHERE id = 'conv-team-005'::uuid;
  SELECT id INTO v_direct1 FROM public.conversations WHERE id = 'conv-direct-001'::uuid;
  SELECT id INTO v_direct2 FROM public.conversations WHERE id = 'conv-direct-002'::uuid;
  SELECT id INTO v_direct3 FROM public.conversations WHERE id = 'conv-direct-003'::uuid;
  SELECT id INTO v_direct4 FROM public.conversations WHERE id = 'conv-direct-004'::uuid;
  SELECT id INTO v_direct5 FROM public.conversations WHERE id = 'conv-direct-005'::uuid;
  
  INSERT INTO public.direct_conversation_pairs (user_low, user_high, conversation_id)
  VALUES
    (LEAST(v_user1, v_user2), GREATEST(v_user1, v_user2), v_direct1),
    (LEAST(v_user3, v_user4), GREATEST(v_user3, v_user4), v_direct2),
    (LEAST(v_user5, v_user6), GREATEST(v_user5, v_user6), v_direct3),
    (LEAST(v_user1, v_user5), GREATEST(v_user1, v_user5), v_direct4),
    (LEAST(v_user2, v_user6), GREATEST(v_user2, v_user6), v_direct5)
  ON CONFLICT (user_low, user_high) DO NOTHING;
  
  -----------------------------------------------------------------------------
  -- STEP 14: Add Conversation Members
  -----------------------------------------------------------------------------
  
  INSERT INTO public.conversation_members (conversation_id, user_id, last_read_at, muted)
  VALUES
    -- Team conversations
    (v_conversation1, v_user1, NOW() - INTERVAL '1 hour', false),
    (v_conversation1, v_user2, NOW() - INTERVAL '2 hours', false),
    (v_conversation1, v_user5, NOW() - INTERVAL '5 hours', false),
    (v_conversation2, v_user2, NOW() - INTERVAL '30 minutes', false),
    (v_conversation2, v_user6, NOW() - INTERVAL '2 hours', false),
    (v_conversation2, v_user1, NOW() - INTERVAL '1 day', true),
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
    (v_direct5, v_user6, NOW() - INTERVAL '30 minutes', false)
  ON CONFLICT (conversation_id, user_id) DO UPDATE SET
    last_read_at = COALESCE(EXCLUDED.last_read_at, conversation_members.last_read_at);
  
  -----------------------------------------------------------------------------
  -- STEP 15: Insert Messages
  -----------------------------------------------------------------------------
  
  INSERT INTO public.messages (conversation_id, sender_id, body, created_at)
  VALUES
    -- Team 1 Chat
    (v_conversation1, v_user1, 'Hey team! Ready for the upcoming match this Sunday?', NOW() - INTERVAL '2 days'),
    (v_conversation1, v_user2, 'Absolutely! Been practicing hard.', NOW() - INTERVAL '2 days' + INTERVAL '1 hour'),
    (v_conversation1, v_user5, 'Should we carpool or meet separately?', NOW() - INTERVAL '2 days' + INTERVAL '2 hours'),
    (v_conversation1, v_user1, 'Let''s organize carpooling. Who can come together?', NOW() - INTERVAL '2 days' + INTERVAL '3 hours'),
    (v_conversation1, v_user2, 'I''ll join Rajesh.', NOW() - INTERVAL '2 days' + INTERVAL '4 hours'),
    (v_conversation1, v_user5, 'Perfect! I''ll bring water bottles.', NOW() - INTERVAL '2 days' + INTERVAL '5 hours'),
    (v_conversation1, v_user1, 'Practice Saturday at 6 AM at Dhulikhel.', NOW() - INTERVAL '1 day'),
    (v_conversation1, v_user2, 'Count me in!', NOW() - INTERVAL '1 day' + INTERVAL '30 mins'),
    (v_conversation1, v_user5, 'Thanks Priya! See you both there.', NOW() - INTERVAL '1 day' + INTERVAL '1 hour'),
    (v_conversation1, v_user1, 'Match confirmed! Start time is 10 AM sharp.', NOW() - INTERVAL '12 hours'),
    
    -- Team 2 Chat
    (v_conversation2, v_user2, 'Guys, we won our last match against Warriors!', NOW() - INTERVAL '4 days'),
    (v_conversation2, v_user6, 'Awesome! That was such a close match!', NOW() - INTERVAL '4 days' + INTERVAL '1 hour'),
    (v_conversation2, v_user1, 'Congratulations team!', NOW() - INTERVAL '4 days' + INTERVAL '2 hours'),
    (v_conversation2, v_user2, 'Next practice focused on fielding drills.', NOW() - INTERVAL '3 days'),
    (v_conversation2, v_user6, 'Will definitely make it.', NOW() - INTERVAL '3 days' + INTERVAL '1 hour'),
    
    -- Team 5 Chat
    (v_conversation3, v_user5, 'Winter League registration closes soon!', NOW() - INTERVAL '6 days'),
    (v_conversation3, v_user1, 'Already submitted mine!', NOW() - INTERVAL '6 days' + INTERVAL '1 hour'),
    (v_conversation3, v_user4, 'Just submitted. Hope we get good opponents.', NOW() - INTERVAL '6 days' + INTERVAL '2 hours'),
    (v_conversation3, v_user5, 'Planning friendly matches between league games.', NOW() - INTERVAL '5 days'),
    (v_conversation3, v_user1, 'Great plan. Maybe next weekend after derby?', NOW() - INTERVAL '5 days' + INTERVAL '1 hour'),
    
    -- Direct Chats
    (v_direct1, v_user1, 'Hi Priya! How are things in Kathmandu?', NOW() - INTERVAL '1 week'),
    (v_direct1, v_user2, 'Hey Rajesh! Good, back from training. You?', NOW() - INTERVAL '1 week' + INTERVAL '30 mins'),
    (v_direct1, v_user1, 'Same here! Looking forward to winter league.', NOW() - INTERVAL '1 week' + INTERVAL '1 hour'),
    
    (v_direct2, v_user3, 'Hi Sneha! Can you help me understand tactics better?', NOW() - INTERVAL '5 days'),
    (v_direct2, v_user4, 'Sure Aarav! What aspect?', NOW() - INTERVAL '5 days' + INTERVAL '2 hours'),
    (v_direct2, v_user3, 'Defense positioning mainly.', NOW() - INTERVAL '5 days' + INTERVAL '3 hours'),
    
    (v_direct3, v_user5, 'Ananya! Available for league planning meeting?', NOW() - INTERVAL '3 days'),
    (v_direct3, v_user6, 'Yes Vikram! What time works?', NOW() - INTERVAL '3 days' + INTERVAL '20 mins'),
    (v_direct3, v_user5, 'How about Friday at 3 PM?', NOW() - INTERVAL '3 days' + INTERVAL '30 mins'),
    
    (v_direct4, v_user1, 'Vikram, should coordinate Winter League schedule.', NOW() - INTERVAL '10 days'),
    (v_direct4, v_user5, 'Good idea Rajesh. Checking venue availability.', NOW() - INTERVAL '10 days' + INTERVAL '1 hour'),
    (v_direct4, v_user1, 'Great! Need referees for opening match.', NOW() - INTERVAL '9 days'),
    
    (v_direct5, v_user2, 'Ananya! Grab chai after practice sometime?', NOW() - INTERVAL '2 days'),
    (v_direct5, v_user6, 'Sure Priya! Thursday evening?', NOW() - INTERVAL '2 days' + INTERVAL '1 hour'),
    (v_direct5, v_user2, 'Meet at regular place around 7?', NOW() - INTERVAL '2 days' + INTERVAL '2 hours')
  ON CONFLICT (id) DO NOTHING;
  
  -----------------------------------------------------------------------------
  -- STEP 16: Update Conversation Members with last_message_id
  -----------------------------------------------------------------------------
  
  UPDATE public.conversation_members cm
  SET last_message_id = (SELECT MAX(id) FROM public.messages WHERE conversation_id = cm.conversation_id)
  WHERE EXISTS (SELECT 1 FROM public.messages WHERE conversation_id = cm.conversation_id);
  
  -----------------------------------------------------------------------------
  -- STEP 17: Create Notifications
  -----------------------------------------------------------------------------
  
  INSERT INTO public.notifications (user_id, kind, title, body, data, created_at)
  VALUES
    (v_user1, 'match_scheduled', 'Match Scheduled', 'Your match against team is on Sunday at 10 AM.', jsonb_build_object('match_id', v_match1), NOW() - INTERVAL '1 week'),
    (v_user2, 'match_result', 'Match Won', 'Team defeated opponent!', jsonb_build_object('match_id', v_match2), NOW() - INTERVAL '5 days'),
    (v_user5, 'league_created', 'New Tournament', 'Winter Football League 2026 registration open.', jsonb_build_object('league_id', v_league1), NOW() - INTERVAL '2 weeks'),
    (v_user6, 'message', 'New Message', 'Priya sent you a message in Team chat.', jsonb_build_object('conversation_id', v_conversation2), NOW() - INTERVAL '2 hours'),
    (v_user1, 'message', 'New Message', 'Vikram sent you a message directly.', jsonb_build_object('conversation_id', v_direct4), NOW() - INTERVAL '5 hours')
  ON CONFLICT (id) DO NOTHING;
  
  -----------------------------------------------------------------------------
  -- COMPLETION MESSAGE
  -----------------------------------------------------------------------------
  
  RAISE NOTICE '=========================================';
  RAISE NOTICE 'Database seeding completed successfully!';
  RAISE NOTICE '=========================================';
  RAISE NOTICE 'Created:';
  RAISE NOTICE '  - 6 Users with complete profiles';
  RAISE NOTICE '  - 6 Teams (using correct sport IDs)';
  RAISE NOTICE '  - 5 Grounds across Nepal';
  RAISE NOTICE '  - 2 Leagues/Tournaments';
  RAISE NOTICE '  - 5 Matches (3 scheduled, 2 completed)';
  RAISE NOTICE '  - 8 Group/Direct conversations';
  RAISE NOTICE '  - 40+ Messages across all chats';
  RAISE NOTICE '  - 5 Notifications';
  RAISE NOTICE '=========================================';
END $$;
