-- Mosher Games, 2026-12-28: every game on the leaderboard, and Delta Drive in the daily counts.
-- Run once in the "moshergames" Supabase project (never the brain's project), BEFORE the matching site version goes live.
-- No player or score is changed or removed. It only widens what the database accepts.
begin;
alter table public.scores drop constraint scores_game_check;
alter table public.scores add constraint scores_game_check check (game in
  ('starfall', 'armor-warrior', 'super-armor-warrior', 'widowmaker', 'super-marquettevania', 'cornell-survivors', 'delta-drive', 'olympics'));

-- games that add one row per win (Euchre) or per event played (Olympics)
create or replace view public.win_counts with (security_invoker = true) as
  select profile_id, game, count(*)::int as wins, (count(*) filter (where players > 1))::int as friend_wins
  from public.scores where game in ('widowmaker', 'olympics') group by profile_id, game;

create or replace function public.count_add(p_what text, p_n integer default 1) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if p_what is null or p_what !~ '^(visit|(play|player):(cornell-survivors|super-marquettevania|super-armor-warrior|starfall|widowmaker|olympics|delta-drive))$' then
    raise exception 'unknown count';
  end if;
  insert into public.counts as c (day, what, n)
  values ((now() at time zone 'America/Chicago')::date, p_what, least(greatest(coalesce(p_n, 1), 1), 20))
  on conflict (day, what) do update set n = c.n + excluded.n;
end $$;
commit;
