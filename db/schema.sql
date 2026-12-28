-- Mosher Games: players and scores. Run once in a new, separate Supabase project
-- (never the brain's project). Visitors use the public anon key, so the rules
-- below let anyone read, add a player, and add a score, and nothing else:
-- no edits, no deletes, and values are checked by the database itself.

create table public.profiles (
  id uuid primary key,
  name text not null check (name ~ '^[A-Za-z0-9 _''.-]{1,16}$'),
  avatar text not null check (char_length(avatar) between 1 and 8),
  created_at timestamptz not null default now()
);
create unique index profiles_name_unique on public.profiles (lower(name));

create table public.scores (
  id uuid primary key,
  profile_id uuid not null references public.profiles (id),
  game text not null check (game in ('starfall', 'armor-warrior', 'super-armor-warrior', 'widowmaker', 'super-marquettevania', 'cornell-survivors', 'delta-drive', 'olympics')),
  score integer not null check (score between 1 and 1000000),
  players smallint not null check (players in (1, 2, 3)),
  created_at timestamptz not null default now()
);
create index scores_game_profile on public.scores (game, profile_id, score desc);

alter table public.profiles enable row level security;
alter table public.scores enable row level security;

create policy "anyone reads players" on public.profiles for select to anon using (true);
create policy "anyone adds a player" on public.profiles for insert to anon with check (true);
create policy "anyone reads scores" on public.scores for select to anon using (true);
create policy "anyone adds a score" on public.scores for insert to anon with check (created_at > now() - interval '1 minute');

grant select, insert on public.profiles, public.scores to anon;

-- each player's best score in each game (what the leaderboards read)
create view public.best_scores with (security_invoker = true) as
  select profile_id, game, max(score) as score
  from public.scores group by profile_id, game;
grant select on public.best_scores to anon;

-- games won, for games that add one row (score 1) per win; friend_wins had 2 or 3 people playing
create view public.win_counts with (security_invoker = true) as
  select profile_id, game, count(*)::int as wins, (count(*) filter (where players > 1))::int as friend_wins
  from public.scores where game in ('widowmaker', 'olympics') group by profile_id, game;
grant select on public.win_counts to anon;
