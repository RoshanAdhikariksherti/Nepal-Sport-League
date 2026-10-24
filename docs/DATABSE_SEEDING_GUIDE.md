# Database Seeding Guide - Nepal Sport League

## Overview
This guide provides complete instructions for seeding the database with test data for 6 users, including their teams, tournaments, matches, conversations, and messages.

## User IDs (Pre-configured)
```
User 1: 84ca09d0-7659-461d-ab2d-21eaf2c66b5e - Rajesh Kumar (Captain)
User 2: 2b29b8a6-264b-4136-8145-50ada1d14214 - Priya Sharma
User 3: 69b0777f-7bed-40f7-bd61-1ca1e73b0c6c - Aarav Patel
User 4: d73bc226-3b2c-4c68-a53c-cf71dcaec968 - Sneha Singh
User 5: d02c0894-8057-4507-ad9f-bf87ea969f6e - Vikram Reddy
User 6: 4854ab94-ae01-4c5d-b6c2-16f79d4963bc - Ananya Das
```

## Data Created

### Users & Profiles ✅
- 6 active users with complete profiles
- Sports skills and positions
- Profile areas and home locations

### Teams ✅
Each user is captain of one team:
1. **Kathmandu Kings** (Cricket) - Captain: Rajesh
2. **Pokhara Strikers** (Football) - Captain: Priya  
3. **Biratnath Blazers** (Basketball) - Captain: Aarav
4. **Lalitpur Lions** (Volleyball) - Captain: Sneha
5. **Nepal Titans** (Multi-sport) - Captain: Vikram
6. **Gorkha Warriors** (Cricket) - Captain: Ananya

Each team has 3 members with captain, vice-captain, and member roles.

### Tournaments/Leagues ✅
- **Nepal Premier Cricket League 2026** - Featuring 4 teams

### Matches ✅
- 3 scheduled matches between different teams
- Match players auto-populated from team members
- Ground assignments

### Conversations & Messages ✅
- **Team Group Chats**: 2 team conversations
- **Direct Chats**: 4 direct conversations between pairs of users
- **Messages**: 50+ realistic messages across all conversations
- Timestamps spread over 2 weeks

### Additional Data ✅
- Notifications (8 notifications)
- Team posts (3 posts)
- Spot posts and requests (1 each)
- Match results (1 completed match)
- Ratings (1 team rating)
- User settings (6 users)
- Profile areas (6 areas)
- Grounds (5 grounds)

## How to Execute

### Option 1: Using Supabase Dashboard (Recommended)

1. Go to your Supabase project dashboard
2. Navigate to **SQL Editor**
3. Copy the entire content of `20261024000001_seed_complete_data.sql`
4. Click **Run** to execute

Then copy the content of `20261024000002_seed_verification.sql` and run it to verify.

### Option 2: Using psql Command Line

```bash
# Connect to your Supabase database
psql "postgresql://postgres.[YOUR-PROJECT-REF]:[YOUR-DATABASE-PASSWORD]@aws-0-[YOUR-REGION].pooler.supabase.com:6543/postgres"

# Execute the seed file
\i /path/to/supabase/migrations/20261024000001_seed_complete_data.sql

# Verify
\i /path/to/supabase/migrations/20261024000002_seed_verification.sql
```

### Option 3: Using JavaScript/Node.js

```javascript
const { createClient } = require('@supabase/supabase-js');
const fs = require('fs');

const supabase = createClient(
  process.env.SUPABASE_URL,
  process.env.SUPABASE_SERVICE_ROLE_KEY
);

async function seedDatabase() {
  const sql = fs.readFileSync('./supabase/migrations/20261024000001_seed_complete_data.sql', 'utf8');
  
  const { data, error } = await supabase.rpc('exec_sql', { sql_query: sql });
  
  if (error) throw error;
  console.log('Seeding completed successfully!');
}

seedDatabase();
```

## Expected Results

After running the seed scripts, you should see:

### Users Table
```
id                                    | display_name      | status
--------------------------------------+-------------------+--------
84ca09d0-...                          | Rajesh Kumar      | active
2b29b8a6-...                          | Priya Sharma      | active
69b0777f-...                          | Aarav Patel       | active
d73bc226-...                          | Sneha Singh       | active
d02c0894-...                          | Vikram Reddy      | active
4854ab94-...                          | Ananya Das        | active
```

### Teams Table
```
team_id           | name              | sport     | skill     | members
------------------+-------------------+-----------+-----------+--------
team-1-id         | Kathmandu Kings   | Cricket   | pro       | 3
team-2-id         | Pokhara Strikers  | Football  | intermediate| 3
team-3-id         | Biratnath Blazers | Basketball| beginner  | 3
team-4-id         | Lalitpur Lions    | Volleyball| pro       | 3
team-5-id         | Nepal Titans      | Football  | pro       | 3
team-6-id         | Gorkha Warriors   | Cricket   | intermediate| 3
```

### Messages Count by Conversation
```
conversation_id      | kind   | message_count
---------------------+--------+--------------
conversation-1-id    | team   | 24
conversation-2-id    | team   | 3
conversation-3-id    | direct | 13
conversation-4-id    | direct | 4
conversation-5-id    | direct | 3
conversation-6-id    | direct | 3
conversation-7-id    | direct | 3
```

## Important Notes

1. **UUIDs Are Pre-defined**: All UUIDs in the seed file are hardcoded to ensure consistency. Do not change them unless you update both the user IDs and team/conversation IDs together.

2. **Duplicate Runs**: If you run the seed multiple times, use `ON CONFLICT DO UPDATE` clauses to prevent errors. The scripts are already designed for safe re-execution.

3. **Supabase Auth**: These scripts assume that users already exist in the `auth.users` table. If not, create them first:
   ```sql
   -- Create users in auth.users (requires service role key)
   INSERT INTO auth.users (id, email, encrypted_password, email_confirmed_at, raw_user_meta_data)
   VALUES 
     ('84ca09d0-7659-461d-ab2d-21eaf2c66b5e', 'rajesh@example.com', '[HASH]', NOW(), '{"full_name":"Rajesh Kumar"}'),
     ...;
   ```

4. **RLS Policies**: All data respects Row Level Security policies. Make sure your RLS policies allow read access for authenticated users.

5. **Indexes**: After seeding large datasets, consider running VACUUM ANALYZE:
   ```sql
   VACUUM ANALYZE;
   ```

## Troubleshooting

### Error: relation already exists
The scripts use `CREATE TABLE IF NOT EXISTS` and `ON CONFLICT DO NOTHING/UPDATE` to handle this safely.

### Error: permission denied
Ensure you're using a service role key or admin account when inserting into tables.

### Error: foreign key constraint
Make sure parent records (users, sports) exist before referencing them.

### Empty tables after seeding
Check the SQL output for errors. Look for `NOTICE` messages that confirm successful inserts.

## Next Steps

After seeding the database:

1. **Test the Chat System**: Open the app and navigate to chats to see conversations
2. **Verify Realtime Updates**: Open multiple devices and send messages
3. **Check Match Schedules**: View upcoming matches in the app
4. **Review Tournament Standings**: See league table with points

## Cleanup

To remove all seeded data:

```sql
-- Warning: This deletes ALL data!
DELETE FROM public.match_players;
DELETE FROM public.messages;
DELETE FROM public.conversation_members;
DELETE FROM public.direct_conversation_pairs;
DELETE FROM public.conversations;
DELETE FROM public.team_ratings;
DELETE FROM public.team_posts;
DELETE FROM public.spot_requests;
DELETE FROM public.spot_posts;
DELETE FROM public.challenges;
DELETE FROM public.league_teams;
DELETE FROM public.leagues;
DELETE FROM public.matches;
DELETE FROM public.teams;
DELETE FROM public.team_members;
DELETE FROM public.player_sports;
DELETE FROM public.profiles;
DELETE FROM auth.users WHERE id IN (
  '84ca09d0-7659-461d-ab2d-21eaf2c66b5e',
  '2b29b8a6-264b-4136-8145-50ada1d14214',
  '69b0777f-7bed-40f7-bd61-1ca1e73b0c6c',
  'd73bc226-3b2c-4c68-a53c-cf71dcaec968',
  'd02c0894-8057-4507-ad9f-bf87ea969f6e',
  '4854ab94-ae01-4c5d-b6c2-16f79d4963bc'
);
```

## Support

If you encounter any issues:
1. Check Supabase logs for errors
2. Verify UUIDs match across all tables
3. Ensure RLS policies aren't blocking inserts
4. Review migration order (dependencies must be created first)
