-- Mosher Games, 2026-12-23: anonymous daily counts, and save codes for Cornell Survivors.
-- Run once in the "moshergames" Supabase project (never the brain's project).
-- Only adds things: players, scores and the leaderboards are not touched.

-- ---------- 1. daily counts ----------
-- One row per day and kind, holding only a number. Nothing about who or where.
create table public.counts (
  day date not null,
  what text not null,
  n integer not null default 0,
  primary key (day, what)
);
alter table public.counts enable row level security;
revoke all on public.counts from anon, authenticated;
create policy "anyone reads counts" on public.counts for select to anon using (true);
grant select on public.counts to anon;

-- the only way to add to a count: known kinds, at most 20 at a time
create function public.count_add(p_what text, p_n integer default 1) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if p_what is null or p_what !~ '^(visit|(play|player):(cornell-survivors|super-marquettevania|super-armor-warrior|starfall|widowmaker|olympics))$' then
    raise exception 'unknown count';
  end if;
  insert into public.counts as c (day, what, n)
  values ((now() at time zone 'America/Chicago')::date, p_what, least(greatest(coalesce(p_n, 1), 1), 20))
  on conflict (day, what) do update set n = c.n + excluded.n;
end $$;
revoke all on function public.count_add(text, integer) from public, anon, authenticated;
grant execute on function public.count_add(text, integer) to anon;

-- ---------- 2. save codes ----------
-- A save is a two-word code, like SLIPPERY PASTY (easy to remember, not meant to be secret), and the game's own numbers (cans, buffs, heroes, outfits, best times).
-- Visitors cannot read or list this table; they must know a code and go through the functions.
create table public.saves (
  code text primary key check (code ~ '^[A-Z]{3,10} [A-Z]{3,10}$'),
  data jsonb not null check (jsonb_typeof(data) = 'object' and length(data::text) <= 4000),
  rev integer not null default 1,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index saves_created on public.saves (created_at);
alter table public.saves enable row level security;
revoke all on public.saves from anon, authenticated;

-- wrong guesses, counted per minute for everyone together: after 30 in a minute, lookups stop until the next one
create table public.save_misses (minute timestamptz primary key, n integer not null);
alter table public.save_misses enable row level security;
revoke all on public.save_misses from anon, authenticated;

create function public.save_guard() returns void
language plpgsql security definer set search_path = '' as $$
begin
  if exists (select 1 from public.save_misses where minute = date_trunc('minute', now()) and n >= 30) then
    raise exception 'too many wrong codes, try again in a minute';
  end if;
end $$;
create function public.save_miss() returns void
language plpgsql security definer set search_path = '' as $$
begin
  delete from public.save_misses where minute < now() - interval '1 hour';
  insert into public.save_misses as m (minute, n) values (date_trunc('minute', now()), 1)
  on conflict (minute) do update set n = m.n + 1;
end $$;

-- a new code; false if that code is already in use. At most 500 new codes a day.
create function public.save_new(p_code text, p_data jsonb) returns boolean
language plpgsql security definer set search_path = '' as $$
begin
  if (select count(*) from public.saves where created_at > now() - interval '1 day') >= 500 then
    raise exception 'too many new codes today';
  end if;
  insert into public.saves (code, data) values (p_code, p_data) on conflict (code) do nothing;
  return found;
end $$;

-- the save behind a code, or null
create function public.save_get(p_code text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare r jsonb;
begin
  perform public.save_guard();
  select jsonb_build_object('data', s.data, 'rev', s.rev) into r from public.saves s where s.code = p_code;
  if r is null then perform public.save_miss(); end if;
  return r;
end $$;

-- update a save, only if nobody changed it since p_rev. Returns the new rev, or null.
create function public.save_put(p_code text, p_data jsonb, p_rev integer) returns integer
language plpgsql security definer set search_path = '' as $$
declare r integer;
begin
  perform public.save_guard();
  update public.saves s set data = p_data, rev = s.rev + 1, updated_at = now()
  where s.code = p_code and s.rev = p_rev returning s.rev into r;
  if r is null and not exists (select 1 from public.saves where code = p_code) then perform public.save_miss(); end if;
  return r;
end $$;

revoke all on function public.save_guard(), public.save_miss(), public.save_new(text, jsonb),
  public.save_get(text), public.save_put(text, jsonb, integer) from public, anon, authenticated;
grant execute on function public.save_new(text, jsonb), public.save_get(text), public.save_put(text, jsonb, integer) to anon;
