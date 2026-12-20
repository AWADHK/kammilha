-- =============================================================
-- كمّلها! — game logic
-- every game action is one of the public.km_* functions below. they run
-- as security definer, check who is calling and what phase the room is
-- in, and are the only way to change anything. empty search_path and
-- fully qualified names everywhere.
-- =============================================================

-- ---------- small helpers ----------

create or replace function km_private.uid()
returns uuid language plpgsql stable set search_path = '' as $$
declare u uuid := auth.uid();
begin
  if u is null then raise exception 'NOT_AUTHENTICATED'; end if;
  return u;
end $$;

create or replace function km_private.all_categories()
returns text[] language sql immutable set search_path = '' as $$
  select array['daily','family','study','work','food','travel','tech','friends','sports','whatif'];
$$;

-- turns whatever the browser sent into valid settings
create or replace function km_private.clean_settings(p jsonb)
returns jsonb language plpgsql immutable set search_path = '' as $$
declare
  s    jsonb := coalesce(p, '{}'::jsonb);
  cats text[];
  v_max int;
begin
  if jsonb_typeof(s) <> 'object' then s := '{}'::jsonb; end if;
  if jsonb_typeof(s->'categories') = 'array' then
    select coalesce(array_agg(distinct c order by c), '{}') into cats
      from jsonb_array_elements_text(s->'categories') c
     where c = any(km_private.all_categories());
  end if;
  if cats is null or cardinality(cats) = 0 then cats := km_private.all_categories(); end if;
  v_max := case when coalesce(s->>'max_players', '') ~ '^\d{1,3}$'
                then least(greatest((s->>'max_players')::int, 3), 12) else 12 end;
  return jsonb_build_object(
    'rounds',      case when s->>'rounds' in ('5','8','10') then (s->>'rounds')::int else 8 end,
    'write_time',  case when s->>'write_time' in ('45','60','90') then (s->>'write_time')::int else 60 end,
    'vote_time',   case when s->>'vote_time' in ('20','30','45') then (s->>'vote_time')::int else 30 end,
    'max_players', v_max,
    'categories',  to_jsonb(cats)
  );
end $$;

create or replace function km_private.clean_name(p text)
returns text language plpgsql immutable set search_path = '' as $$
declare n text := btrim(regexp_replace(coalesce(p, ''), '\s+', ' ', 'g'));
begin
  if char_length(n) < 1 or char_length(n) > 20 then raise exception 'INVALID_NAME'; end if;
  return n;
end $$;

create or replace function km_private.clean_avatar(p text)
returns text language plpgsql immutable set search_path = '' as $$
begin
  if p is null or char_length(p) < 3 or char_length(p) > 24 or position('|' in p) = 0 then
    raise exception 'INVALID_AVATAR';
  end if;
  return p;
end $$;

create or replace function km_private.new_code()
returns text language plpgsql volatile set search_path = '' as $$
declare
  alphabet constant text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  c text;
begin
  loop
    c := '';
    for i in 1..6 loop
      c := c || substr(alphabet, 1 + floor(random() * length(alphabet))::int, 1);
    end loop;
    exit when not exists (select 1 from public.km_rooms where code = c);
  end loop;
  return c;
end $$;

create or replace function km_private.assert_member(p_room uuid, p_user uuid)
returns public.km_players language plpgsql stable set search_path = '' as $$
declare p public.km_players;
begin
  select * into p from public.km_players where room_id = p_room and user_id = p_user;
  if not found then raise exception 'NOT_IN_ROOM'; end if;
  if p.kicked then raise exception 'KICKED'; end if;
  return p;
end $$;

create or replace function km_private.assert_owner(p_room uuid, p_user uuid)
returns public.km_rooms language plpgsql volatile set search_path = '' as $$
declare r public.km_rooms;
begin
  select * into r from public.km_rooms where id = p_room for update;
  if not found then raise exception 'ROOM_NOT_FOUND'; end if;
  if r.owner_id <> p_user then raise exception 'NOT_OWNER'; end if;
  return r;
end $$;

create or replace function km_private.active_count(p_room uuid)
returns int language sql stable set search_path = '' as $$
  select count(*)::int from public.km_players where room_id = p_room and not kicked and not has_left;
$$;

create or replace function km_private.set_phase(p_room uuid, p_phase text, p_seconds int)
returns void language sql volatile set search_path = '' as $$
  update public.km_rooms
     set phase = p_phase,
         phase_started_at = now(),
         phase_ends_at = case when p_seconds is null then null else now() + make_interval(secs => p_seconds) end,
         updated_at = now()
   where id = p_room;
$$;

-- ---------- rounds ----------

create or replace function km_private.start_round(p_room uuid)
returns void language plpgsql volatile set search_path = '' as $$
declare
  r    public.km_rooms;
  cats text[];
  pr   km_private.prompts;
  v_round uuid;
begin
  select * into r from public.km_rooms where id = p_room for update;
  if km_private.active_count(p_room) < 3 then
    perform km_private.end_game(p_room);
    return;
  end if;
  select array_agg(c) into cats from jsonb_array_elements_text(r.settings->'categories') c;

  select * into pr from km_private.prompts
   where category = any(cats) and not (id = any(r.used_prompts))
   order by random() limit 1;
  if not found then
    -- every sentence in these categories was played: start the pool again
    update public.km_rooms set used_prompts = '{}' where id = p_room;
    select * into pr from km_private.prompts where category = any(cats) order by random() limit 1;
  end if;
  if not found then
    select * into pr from km_private.prompts order by random() limit 1;
  end if;
  if not found then raise exception 'NO_PROMPTS'; end if;
  update public.km_rooms set used_prompts = array_append(used_prompts, pr.id) where id = p_room;

  insert into km_private.rounds(room_id, game_no, round_no, prompt_id, prompt, category)
  values (p_room, r.game_no, r.round_no + 1, pr.id, pr.body, pr.category)
  returning id into v_round;

  update public.km_players
     set in_round = (not kicked and not has_left),
         played_game = played_game or (not kicked and not has_left),
         submitted = false,
         voted = false
   where room_id = p_room;

  update public.km_rooms set round_no = r.round_no + 1, current_round_id = v_round where id = p_room;
  perform km_private.set_phase(p_room, 'writing', (r.settings->>'write_time')::int);
end $$;

-- counts the votes and gives points: +1 for every vote your answer got,
-- +1 more for the funniest answer of the round (all of them on a tie)
create or replace function km_private.score_round(p_room uuid)
returns void language plpgsql volatile set search_path = '' as $$
declare
  r     public.km_rooms;
  rd    km_private.rounds;
  v_max int;
  v_total int;
begin
  select * into r from public.km_rooms where id = p_room;
  select * into rd from km_private.rounds where id = r.current_round_id for update;
  if not found or rd.scored then return; end if;

  update km_private.answers a
     set votes = (select count(*) from km_private.votes v where v.answer_id = a.id)::int
   where a.round_id = rd.id;
  select coalesce(max(votes), 0), coalesce(sum(votes), 0) into v_max, v_total
    from km_private.answers where round_id = rd.id;
  update km_private.answers
     set is_top = (v_max > 0 and votes = v_max),
         points = votes + case when v_max > 0 and votes = v_max then 1 else 0 end
   where round_id = rd.id;

  update public.km_players p
     set score = p.score + a.points
    from km_private.answers a
   where a.round_id = rd.id and p.room_id = p_room and p.user_id = a.user_id;

  update km_private.rounds set scored = true, total_votes = v_total where id = rd.id;
end $$;

create or replace function km_private.end_game(p_room uuid)
returns void language plpgsql volatile set search_path = '' as $$
begin
  perform 1 from public.km_rooms where id = p_room for update;
  update public.km_players set in_round = false, submitted = false, voted = false where room_id = p_room;
  perform km_private.set_phase(p_room, 'final', null);
end $$;

-- has everyone still playing written something?
create or replace function km_private.writing_complete(p_room uuid)
returns boolean language sql stable set search_path = '' as $$
  select not exists (select 1 from public.km_players
                      where room_id = p_room and in_round and not kicked and not has_left and not submitted);
$$;

create or replace function km_private.voting_complete(p_room uuid)
returns boolean language sql stable set search_path = '' as $$
  select not exists (select 1 from public.km_players
                      where room_id = p_room and in_round and not kicked and not has_left and not voted);
$$;

-- answers that can still be voted on (players who got removed don't count)
create or replace function km_private.live_answers(p_round uuid)
returns int language sql stable set search_path = '' as $$
  select count(*)::int from km_private.answers a
    join public.km_players p on p.room_id = a.room_id and p.user_id = a.user_id
   where a.round_id = p_round and not p.kicked;
$$;

create or replace function km_private.results_seconds(p_round uuid)
returns int language sql stable set search_path = '' as $$
  select least(30, 10 + 2 * (select count(*)::int from km_private.answers where round_id = p_round));
$$;

create or replace function km_private.go_next(p_room uuid)
returns void language plpgsql volatile set search_path = '' as $$
declare r public.km_rooms;
begin
  select * into r from public.km_rooms where id = p_room for update;
  case r.phase
    when 'writing' then
      if km_private.live_answers(r.current_round_id) >= 2 then
        perform km_private.set_phase(p_room, 'voting', (r.settings->>'vote_time')::int);
      else
        -- fewer than 2 answers: nothing to vote on, go straight to the results
        perform km_private.score_round(p_room);
        perform km_private.set_phase(p_room, 'results', 8);
      end if;
    when 'voting' then
      perform km_private.score_round(p_room);
      perform km_private.set_phase(p_room, 'results', km_private.results_seconds(r.current_round_id));
    when 'results' then
      if r.round_no >= coalesce((r.settings->>'rounds')::int, 8) then
        perform km_private.end_game(p_room);
      else
        perform km_private.start_round(p_room);
      end if;
    else null;
  end case;
end $$;

-- after someone leaves or is removed
create or replace function km_private.after_player_removed(p_room uuid)
returns void language plpgsql volatile set search_path = '' as $$
declare r public.km_rooms;
begin
  select * into r from public.km_rooms where id = p_room for update;
  if not exists (select 1 from public.km_players
                  where room_id = p_room and user_id = r.owner_id and not kicked and not has_left) then
    update public.km_rooms set owner_id = coalesce((
      select user_id from public.km_players
       where room_id = p_room and not kicked and not has_left order by joined_at limit 1), owner_id)
     where id = p_room;
  end if;
  if r.phase in ('lobby', 'final') then return; end if;
  if km_private.active_count(p_room) < 3 then
    perform km_private.end_game(p_room);
  elsif (r.phase = 'writing' and km_private.writing_complete(p_room))
     or (r.phase = 'voting' and km_private.voting_complete(p_room)) then
    perform km_private.go_next(p_room);
  end if;
end $$;

-- =============================================================
-- PUBLIC API (supabase.rpc)
-- =============================================================

create or replace function public.km_create_room(p_name text, p_avatar text, p_settings jsonb default '{}'::jsonb)
returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare
  me uuid := km_private.uid();
  n  text := km_private.clean_name(p_name);
  a  text := km_private.clean_avatar(p_avatar);
  r  public.km_rooms;
begin
  if (select count(*) from public.km_rooms where owner_id = me and created_at > now() - interval '10 minutes') >= 5 then
    raise exception 'RATE_LIMIT';
  end if;
  -- tidy up: rooms nobody touched for a week
  delete from public.km_rooms where id in (
    select id from public.km_rooms where updated_at < now() - interval '7 days' limit 50);
  insert into public.km_rooms(code, owner_id, settings)
  values (km_private.new_code(), me, km_private.clean_settings(p_settings))
  returning * into r;
  insert into public.km_players(room_id, user_id, name, avatar) values (r.id, me, n, a);
  insert into km_private.room_presence(room_id, user_id) values (r.id, me);
  return jsonb_build_object('room_id', r.id, 'code', r.code);
end $$;

create or replace function public.km_join_room(p_code text, p_name text, p_avatar text)
returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare
  me uuid := km_private.uid();
  n  text := km_private.clean_name(p_name);
  a  text := km_private.clean_avatar(p_avatar);
  r  public.km_rooms;
  p  public.km_players;
begin
  select * into r from public.km_rooms where code = upper(btrim(coalesce(p_code, ''))) for update;
  if not found then raise exception 'ROOM_NOT_FOUND'; end if;

  select * into p from public.km_players where room_id = r.id and user_id = me;
  if found then
    if p.kicked then raise exception 'KICKED'; end if;
    -- coming back after a refresh or a dropped connection: same seat, same score
    update public.km_players set has_left = false, name = n, avatar = a where room_id = r.id and user_id = me;
  else
    if km_private.active_count(r.id) >= (r.settings->>'max_players')::int then
      raise exception 'ROOM_FULL';
    end if;
    -- joining mid-game: watch this round, play from the next one
    insert into public.km_players(room_id, user_id, name, avatar) values (r.id, me, n, a);
  end if;

  insert into km_private.room_presence(room_id, user_id) values (r.id, me)
  on conflict (room_id, user_id) do update set last_seen = now();

  if not exists (select 1 from public.km_players
                  where room_id = r.id and user_id = r.owner_id and not kicked and not has_left) then
    update public.km_rooms set owner_id = me where id = r.id;
  end if;
  return jsonb_build_object('room_id', r.id, 'code', r.code);
end $$;

create or replace function public.km_leave_room(p_room uuid)
returns void language plpgsql volatile security definer set search_path = '' as $$
declare me uuid := km_private.uid();
begin
  perform km_private.assert_member(p_room, me);
  perform 1 from public.km_rooms where id = p_room for update;
  update public.km_players set has_left = true where room_id = p_room and user_id = me;
  perform km_private.after_player_removed(p_room);
end $$;

create or replace function public.km_kick_player(p_room uuid, p_target uuid)
returns void language plpgsql volatile security definer set search_path = '' as $$
declare me uuid := km_private.uid();
begin
  perform km_private.assert_owner(p_room, me);
  if p_target = me then raise exception 'CANNOT_KICK_SELF'; end if;
  update public.km_players set kicked = true where room_id = p_room and user_id = p_target and not kicked;
  if not found then raise exception 'NOT_IN_ROOM'; end if;
  perform km_private.after_player_removed(p_room);
end $$;

create or replace function public.km_transfer_host(p_room uuid, p_target uuid)
returns void language plpgsql volatile security definer set search_path = '' as $$
declare me uuid := km_private.uid();
begin
  perform km_private.assert_owner(p_room, me);
  if not exists (select 1 from public.km_players where room_id = p_room and user_id = p_target and not kicked and not has_left) then
    raise exception 'NOT_IN_ROOM';
  end if;
  update public.km_rooms set owner_id = p_target, updated_at = now() where id = p_room;
end $$;

create or replace function public.km_update_settings(p_room uuid, p_settings jsonb)
returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare me uuid := km_private.uid(); r public.km_rooms; s jsonb; n int;
begin
  r := km_private.assert_owner(p_room, me);
  if r.phase not in ('lobby', 'final') then raise exception 'GAME_IN_PROGRESS'; end if;
  s := km_private.clean_settings(p_settings);
  n := km_private.active_count(p_room);
  if (s->>'max_players')::int < n then
    s := jsonb_set(s, '{max_players}', to_jsonb(least(12, n)));
  end if;
  update public.km_rooms set settings = s, updated_at = now() where id = p_room;
  return s;
end $$;

create or replace function public.km_start_game(p_room uuid)
returns void language plpgsql volatile security definer set search_path = '' as $$
declare me uuid := km_private.uid(); r public.km_rooms;
begin
  r := km_private.assert_owner(p_room, me);
  if r.phase not in ('lobby', 'final') then raise exception 'GAME_IN_PROGRESS'; end if;
  if km_private.active_count(p_room) < 3 then raise exception 'NOT_ENOUGH_PLAYERS'; end if;
  update public.km_players set score = 0, played_game = false, in_round = false, submitted = false, voted = false
   where room_id = p_room;
  update public.km_rooms set round_no = 0, game_no = r.game_no + 1, current_round_id = null where id = p_room;
  perform km_private.start_round(p_room);
end $$;

create or replace function public.km_end_game(p_room uuid)
returns void language plpgsql volatile security definer set search_path = '' as $$
declare me uuid := km_private.uid(); r public.km_rooms;
begin
  r := km_private.assert_owner(p_room, me);
  if r.phase in ('lobby', 'final') then return; end if;
  perform km_private.end_game(p_room);
end $$;

create or replace function public.km_back_to_lobby(p_room uuid)
returns void language plpgsql volatile security definer set search_path = '' as $$
declare me uuid := km_private.uid(); r public.km_rooms;
begin
  r := km_private.assert_owner(p_room, me);
  if r.phase <> 'final' then raise exception 'GAME_IN_PROGRESS'; end if;
  update public.km_players set score = 0, in_round = false, submitted = false, voted = false where room_id = p_room;
  update public.km_rooms set round_no = 0, current_round_id = null where id = p_room;
  perform km_private.set_phase(p_room, 'lobby', null);
end $$;

-- write (or rewrite) your ending while the writing time is running
create or replace function public.km_submit_answer(p_room uuid, p_body text)
returns void language plpgsql volatile security definer set search_path = '' as $$
declare
  me uuid := km_private.uid();
  p  public.km_players := km_private.assert_member(p_room, me);
  r  public.km_rooms;
  b  text := btrim(regexp_replace(coalesce(p_body, ''), '\s+', ' ', 'g'));
begin
  select * into r from public.km_rooms where id = p_room for update;
  if r.phase <> 'writing' then raise exception 'WRONG_PHASE'; end if;
  if not p.in_round or p.has_left then raise exception 'NOT_IN_ROUND'; end if;
  if char_length(b) < 1 or char_length(b) > 80 then raise exception 'INVALID_ANSWER'; end if;
  insert into km_private.answers(round_id, room_id, user_id, body) values (r.current_round_id, p_room, me, b)
  on conflict (round_id, user_id) do update set body = excluded.body, created_at = now();
  update public.km_players set submitted = true where room_id = p_room and user_id = me;
  if km_private.writing_complete(p_room) then perform km_private.go_next(p_room); end if;
end $$;

-- one vote per player per round, never for your own answer
create or replace function public.km_cast_vote(p_room uuid, p_answer bigint)
returns void language plpgsql volatile security definer set search_path = '' as $$
declare
  me uuid := km_private.uid();
  p  public.km_players := km_private.assert_member(p_room, me);
  r  public.km_rooms;
  a  km_private.answers;
begin
  select * into r from public.km_rooms where id = p_room for update;
  if r.phase <> 'voting' then raise exception 'WRONG_PHASE'; end if;
  if not p.in_round or p.has_left then raise exception 'NOT_IN_ROUND'; end if;
  select * into a from km_private.answers where id = p_answer and round_id = r.current_round_id;
  if not found or a.user_id = me then raise exception 'INVALID_VOTE'; end if;
  if exists (select 1 from public.km_players where room_id = p_room and user_id = a.user_id and kicked) then
    raise exception 'INVALID_VOTE';
  end if;
  insert into km_private.votes(round_id, user_id, answer_id) values (r.current_round_id, me, p_answer)
  on conflict do nothing;
  if not found then raise exception 'ALREADY_VOTED'; end if;
  update public.km_players set voted = true where room_id = p_room and user_id = me;
  if km_private.voting_complete(p_room) then perform km_private.go_next(p_room); end if;
end $$;

-- any client calls this when its timer runs out. the server checks the
-- time itself under a row lock, so many phones calling at once is fine.
create or replace function public.km_advance_phase(p_room uuid, p_phase text, p_round int)
returns boolean language plpgsql volatile security definer set search_path = '' as $$
declare me uuid := km_private.uid(); r public.km_rooms;
begin
  perform km_private.assert_member(p_room, me);
  select * into r from public.km_rooms where id = p_room for update;
  if r.phase <> p_phase or r.round_no <> p_round or r.phase in ('lobby', 'final') then return false; end if;
  if now() >= r.phase_ends_at - interval '1 second'
     or (r.phase = 'writing' and km_private.writing_complete(p_room))
     or (r.phase = 'voting' and km_private.voting_complete(p_room)) then
    perform km_private.go_next(p_room);
    return true;
  end if;
  return false;
end $$;

-- host can skip the results screen
create or replace function public.km_skip_phase(p_room uuid, p_phase text, p_round int)
returns boolean language plpgsql volatile security definer set search_path = '' as $$
declare me uuid := km_private.uid(); r public.km_rooms;
begin
  r := km_private.assert_owner(p_room, me);
  if r.phase <> p_phase or r.round_no <> p_round then return false; end if;
  if r.phase <> 'results' then raise exception 'CANNOT_SKIP'; end if;
  perform km_private.go_next(p_room);
  return true;
end $$;

create or replace function public.km_send_chat(p_room uuid, p_body text)
returns void language plpgsql volatile security definer set search_path = '' as $$
declare
  me uuid := km_private.uid();
  p  public.km_players := km_private.assert_member(p_room, me);
  b  text := btrim(coalesce(p_body, ''));
begin
  if p.has_left then raise exception 'NOT_IN_ROOM'; end if;
  if char_length(b) < 1 or char_length(b) > 200 then raise exception 'INVALID_MESSAGE'; end if;
  if exists (select 1 from public.km_chat
              where room_id = p_room and user_id = me and created_at > now() - interval '700 milliseconds') then
    raise exception 'RATE_LIMIT';
  end if;
  insert into public.km_chat(room_id, user_id, name, avatar, body) values (p_room, me, p.name, p.avatar, b);
end $$;

create or replace function public.km_react(p_room uuid, p_emoji text)
returns void language plpgsql volatile security definer set search_path = '' as $$
declare me uuid := km_private.uid(); p public.km_players := km_private.assert_member(p_room, me);
begin
  if p.has_left then raise exception 'NOT_IN_ROOM'; end if;
  if p_emoji is null or not (p_emoji = any(array['😂','🤣','💀','🔥','👏','😭','🙈','👀','😏','❤️'])) then
    raise exception 'INVALID_MESSAGE';
  end if;
  if exists (select 1 from public.km_reactions
              where room_id = p_room and user_id = me and created_at > now() - interval '250 milliseconds') then
    raise exception 'RATE_LIMIT';
  end if;
  insert into public.km_reactions(room_id, user_id, emoji) values (p_room, me, p_emoji);
  delete from public.km_reactions where room_id = p_room and created_at < now() - interval '2 minutes';
end $$;

create or replace function public.km_heartbeat(p_room uuid)
returns void language plpgsql volatile security definer set search_path = '' as $$
declare me uuid := km_private.uid(); r public.km_rooms;
begin
  perform km_private.assert_member(p_room, me);
  insert into km_private.room_presence(room_id, user_id) values (p_room, me)
  on conflict (room_id, user_id) do update set last_seen = now();
  -- host gone for 60s+: the crown moves to someone who is still here
  select * into r from public.km_rooms where id = p_room;
  if r.owner_id <> me and not exists (
       select 1 from km_private.room_presence
        where room_id = p_room and user_id = r.owner_id and last_seen > now() - interval '60 seconds') then
    update public.km_rooms set owner_id = me where id = p_room and owner_id = r.owner_id;
  end if;
end $$;

-- ---------- reads ----------

create or replace function public.km_get_room_state(p_room uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare me uuid := km_private.uid(); r public.km_rooms;
begin
  perform km_private.assert_member(p_room, me);
  select * into r from public.km_rooms where id = p_room;
  return jsonb_build_object(
    'server_now', now(),
    'me', me,
    'room', jsonb_build_object(
      'id', r.id, 'code', r.code, 'owner_id', r.owner_id, 'phase', r.phase, 'round_no', r.round_no,
      'game_no', r.game_no, 'phase_started_at', r.phase_started_at, 'phase_ends_at', r.phase_ends_at,
      'settings', r.settings),
    'players', coalesce((
      select jsonb_agg(jsonb_build_object(
               'user_id', p.user_id, 'name', p.name, 'avatar', p.avatar, 'score', p.score,
               'in_round', p.in_round, 'submitted', p.submitted, 'voted', p.voted,
               'connected', coalesce(pr.last_seen > now() - interval '35 seconds', false))
             order by p.joined_at, p.user_id)
        from public.km_players p
        left join km_private.room_presence pr on pr.room_id = p.room_id and pr.user_id = p.user_id
       where p.room_id = p_room and not p.kicked and not p.has_left), '[]'::jsonb)
  );
end $$;

-- the current sentence, my own answer, and (while voting) everyone's
-- answers in a shuffled order WITHOUT who wrote them
create or replace function public.km_get_round(p_room uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  me uuid := km_private.uid();
  r  public.km_rooms;
  rd km_private.rounds;
begin
  perform km_private.assert_member(p_room, me);
  select * into r from public.km_rooms where id = p_room;
  if r.current_round_id is null or r.phase = 'lobby' then return null; end if;
  select * into rd from km_private.rounds where id = r.current_round_id;
  return jsonb_build_object(
    'round_no', rd.round_no,
    'prompt', rd.prompt,
    'category', rd.category,
    'participating', exists (select 1 from public.km_players where room_id = p_room and user_id = me and in_round),
    'my_answer', (select body from km_private.answers where round_id = rd.id and user_id = me),
    'my_vote', (select answer_id from km_private.votes where round_id = rd.id and user_id = me),
    'answers', case when r.phase = 'voting' then coalesce((
       select jsonb_agg(jsonb_build_object('id', a.id, 'body', a.body, 'mine', a.user_id = me) order by a.sort_key)
         from km_private.answers a
         join public.km_players p on p.room_id = a.room_id and p.user_id = a.user_id
        where a.round_id = rd.id and not p.kicked), '[]'::jsonb) end
  );
end $$;

-- results of the current round: only once the vote is over
create or replace function public.km_get_results(p_room uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  me uuid := km_private.uid();
  r  public.km_rooms;
  rd km_private.rounds;
begin
  perform km_private.assert_member(p_room, me);
  select * into r from public.km_rooms where id = p_room;
  if r.phase not in ('results', 'final') or r.current_round_id is null then return null; end if;
  select * into rd from km_private.rounds where id = r.current_round_id;
  if not rd.scored then return null; end if;
  return jsonb_build_object(
    'round_no', rd.round_no,
    'prompt', rd.prompt,
    'total_votes', rd.total_votes,
    'my_vote', (select answer_id from km_private.votes where round_id = rd.id and user_id = me),
    'answers', coalesce((
      select jsonb_agg(jsonb_build_object(
               'id', a.id, 'body', a.body, 'user_id', a.user_id,
               'name', p.name, 'avatar', p.avatar,
               'votes', a.votes, 'is_top', a.is_top, 'points', a.points,
               'voters', (select coalesce(jsonb_agg(jsonb_build_object('name', vp.name, 'avatar', vp.avatar)
                                                     order by v.created_at), '[]'::jsonb)
                            from km_private.votes v
                            join public.km_players vp on vp.room_id = p_room and vp.user_id = v.user_id
                           where v.answer_id = a.id))
             order by a.votes desc, a.sort_key)
        from km_private.answers a
        join public.km_players p on p.room_id = a.room_id and p.user_id = a.user_id
       where a.round_id = rd.id), '[]'::jsonb)
  );
end $$;

-- end of the game: the best answer of every round
create or replace function public.km_get_highlights(p_room uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare me uuid := km_private.uid(); r public.km_rooms;
begin
  perform km_private.assert_member(p_room, me);
  select * into r from public.km_rooms where id = p_room;
  if r.phase <> 'final' then return '[]'::jsonb; end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object(
             'round_no', rd.round_no, 'prompt', rd.prompt,
             'best', (select coalesce(jsonb_agg(jsonb_build_object('body', a.body, 'name', p.name,
                                                                    'avatar', p.avatar, 'votes', a.votes)
                                                 order by a.sort_key), '[]'::jsonb)
                        from km_private.answers a
                        join public.km_players p on p.room_id = a.room_id and p.user_id = a.user_id
                       where a.round_id = rd.id and a.is_top))
           order by rd.round_no)
      from km_private.rounds rd
     where rd.room_id = p_room and rd.game_no = r.game_no and rd.scored), '[]'::jsonb);
end $$;

-- -------------------------------------------------------------
-- permissions: only signed-in players (anonymous sign-in counts) can
-- call the public API; nobody can call the private helpers.
-- -------------------------------------------------------------
do $$
declare f record;
begin
  for f in
    select p.oid::regprocedure as sig from pg_proc p join pg_namespace n on n.oid = p.pronamespace
     where n.nspname = 'public' and p.proname like 'km\_%'
  loop
    execute format('revoke all on function %s from public, anon', f.sig);
    execute format('grant execute on function %s to authenticated', f.sig);
  end loop;
  for f in
    select p.oid::regprocedure as sig from pg_proc p join pg_namespace n on n.oid = p.pronamespace
     where n.nspname = 'km_private' and p.proname <> 'is_member'
  loop
    execute format('revoke all on function %s from public, anon, authenticated', f.sig);
  end loop;
end $$;
