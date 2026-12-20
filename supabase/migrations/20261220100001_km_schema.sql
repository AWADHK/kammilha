-- =============================================================
-- كمّلها! — tables, RLS, realtime
-- everything is prefixed km_ (private stuff lives in schema km_private)
-- so this game can sit in the same Supabase project as the other games
-- without touching their tables.
-- =============================================================

create schema if not exists km_private;
revoke all on schema km_private from public;
alter default privileges in schema km_private revoke execute on functions from public;

-- -------------------------------------------------------------
-- public tables (read only for players, through RLS)
-- -------------------------------------------------------------
create table if not exists public.km_rooms (
  id               uuid primary key default gen_random_uuid(),
  code             text not null unique check (code ~ '^[A-Z2-9]{6}$'),
  owner_id         uuid not null references auth.users(id) on delete cascade,
  phase            text not null default 'lobby'
                   check (phase in ('lobby','writing','voting','results','final')),
  round_no         int  not null default 0,
  game_no          int  not null default 0,
  phase_started_at timestamptz,
  phase_ends_at    timestamptz,
  settings         jsonb not null default '{}'::jsonb,
  current_round_id uuid,
  used_prompts     int[] not null default '{}',
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now()
);
create index if not exists km_rooms_owner_idx on public.km_rooms(owner_id);

create table if not exists public.km_players (
  room_id     uuid not null references public.km_rooms(id) on delete cascade,
  user_id     uuid not null references auth.users(id) on delete cascade,
  name        text not null,
  avatar      text not null,
  score       int  not null default 0,
  joined_at   timestamptz not null default clock_timestamp(),
  kicked      boolean not null default false,
  has_left    boolean not null default false,
  in_round    boolean not null default false,  -- plays the current round
  played_game boolean not null default false,
  submitted   boolean not null default false,  -- only THAT they wrote something, never what
  voted       boolean not null default false,  -- only THAT they voted, never for what
  primary key (room_id, user_id)
);
create index if not exists km_players_user_idx on public.km_players(user_id);

create table if not exists public.km_chat (
  id         bigint generated always as identity primary key,
  room_id    uuid not null references public.km_rooms(id) on delete cascade,
  user_id    uuid not null references auth.users(id) on delete cascade,
  name       text not null,
  avatar     text not null,
  body       text not null check (char_length(body) between 1 and 200),
  created_at timestamptz not null default now()
);
create index if not exists km_chat_room_idx on public.km_chat(room_id, created_at desc);
create index if not exists km_chat_user_idx on public.km_chat(user_id);

create table if not exists public.km_reactions (
  id         bigint generated always as identity primary key,
  room_id    uuid not null references public.km_rooms(id) on delete cascade,
  user_id    uuid not null references auth.users(id) on delete cascade,
  emoji      text not null,
  created_at timestamptz not null default now()
);
create index if not exists km_reactions_room_idx on public.km_reactions(room_id, created_at desc);
create index if not exists km_reactions_user_idx on public.km_reactions(user_id);

-- -------------------------------------------------------------
-- private tables (answers stay hidden until the vote is over)
-- -------------------------------------------------------------
create table if not exists km_private.prompts (
  id       int primary key,
  category text not null check (category in ('daily','family','study','work','food',
                                              'travel','tech','friends','sports','whatif')),
  body     text not null check (position('____' in body) > 0)
);

create table if not exists km_private.rounds (
  id          uuid primary key default gen_random_uuid(),
  room_id     uuid not null references public.km_rooms(id) on delete cascade,
  game_no     int  not null,
  round_no    int  not null,
  prompt_id   int,
  prompt      text not null,
  category    text,
  scored      boolean not null default false,
  total_votes int not null default 0,
  created_at  timestamptz not null default now()
);
create index if not exists km_rounds_room_idx on km_private.rounds(room_id, game_no);

create table if not exists km_private.answers (
  id        bigint generated always as identity primary key,
  round_id  uuid not null references km_private.rounds(id) on delete cascade,
  room_id   uuid not null,
  user_id   uuid not null,
  body      text not null,
  sort_key  double precision not null default random(), -- shuffled order on the voting screen
  votes     int not null default 0,
  is_top    boolean not null default false,
  points    int not null default 0,
  created_at timestamptz not null default now(),
  unique (round_id, user_id)
);

create table if not exists km_private.votes (
  round_id  uuid not null references km_private.rounds(id) on delete cascade,
  user_id   uuid not null,
  answer_id bigint not null references km_private.answers(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (round_id, user_id)
);
create index if not exists km_votes_answer_idx on km_private.votes(answer_id);

create table if not exists km_private.room_presence (
  room_id   uuid not null references public.km_rooms(id) on delete cascade,
  user_id   uuid not null,
  last_seen timestamptz not null default now(),
  primary key (room_id, user_id)
);

-- -------------------------------------------------------------
-- RLS
-- -------------------------------------------------------------
alter table public.km_rooms     enable row level security;
alter table public.km_players   enable row level security;
alter table public.km_chat      enable row level security;
alter table public.km_reactions enable row level security;
alter table km_private.prompts       enable row level security;
alter table km_private.rounds        enable row level security;
alter table km_private.answers       enable row level security;
alter table km_private.votes         enable row level security;
alter table km_private.room_presence enable row level security;

-- used by the policies (security definer so it can read km_players)
create or replace function km_private.is_member(p_room uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.km_players
    where room_id = p_room and user_id = (select auth.uid()) and not kicked
  );
$$;
grant usage on schema km_private to authenticated;
grant execute on function km_private.is_member(uuid) to authenticated;

drop policy if exists "km members read room" on public.km_rooms;
create policy "km members read room" on public.km_rooms for select to authenticated using (km_private.is_member(id));

drop policy if exists "km members read players" on public.km_players;
create policy "km members read players" on public.km_players for select to authenticated using (km_private.is_member(room_id));

drop policy if exists "km members read chat" on public.km_chat;
create policy "km members read chat" on public.km_chat for select to authenticated using (km_private.is_member(room_id));

drop policy if exists "km members read reactions" on public.km_reactions;
create policy "km members read reactions" on public.km_reactions for select to authenticated using (km_private.is_member(room_id));

-- nobody writes straight to the tables: every change goes through the
-- security definer functions, which check the rules first
revoke insert, update, delete, truncate on public.km_rooms, public.km_players, public.km_chat, public.km_reactions
  from anon, authenticated;
revoke all on public.km_rooms, public.km_players, public.km_chat, public.km_reactions from anon;
grant select on public.km_rooms, public.km_players, public.km_chat, public.km_reactions to authenticated;
revoke all on all tables in schema km_private from anon, authenticated;

-- -------------------------------------------------------------
-- realtime (RLS still decides what each player receives)
-- -------------------------------------------------------------
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    begin alter publication supabase_realtime add table public.km_rooms;     exception when duplicate_object then null; end;
    begin alter publication supabase_realtime add table public.km_players;   exception when duplicate_object then null; end;
    begin alter publication supabase_realtime add table public.km_chat;      exception when duplicate_object then null; end;
    begin alter publication supabase_realtime add table public.km_reactions; exception when duplicate_object then null; end;
  end if;
end $$;
