-- Default privacy settings: public profile, show area and appear in player
-- list are all ON by default for new players.
-- profiles.is_public and profile_areas.show_area already default to true;
-- only discoverable needed flipping.
alter table public.profiles alter column discoverable set default true;
