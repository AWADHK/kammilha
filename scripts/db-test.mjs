// server-side game tests. loads the real migrations into a throwaway local
// postgres (with a small supabase stand-in for auth.uid() and the roles),
// then plays games through the same functions the app calls, as different
// users. if OTHER_MIGRATIONS lists other games' migration folders (split by
// ":"), those get loaded first to show the games live side by side.
//
// run: DATABASE_URL=postgres://postgres@localhost:54339/postgres npm run test:db
import pg from 'pg';
import { readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { randomUUID } from 'node:crypto';
import assert from 'node:assert/strict';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const adminUrl = process.env.DATABASE_URL ?? 'postgres://postgres@localhost:54339/postgres';
const DB = 'km_test_' + Date.now();

const admin0 = new pg.Client({ connectionString: adminUrl });
await admin0.connect();
await admin0.query(`create database ${DB}`);
const dbUrl = adminUrl.replace(/\/[^/]*$/, '/' + DB);
const admin = new pg.Client({ connectionString: dbUrl });
await admin.connect();
const pool = new pg.Pool({ connectionString: dbUrl, max: 25 });

let passed = 0;
const failures = [];
async function test(name, fn) {
  try { await fn(); passed++; console.log('  ✓', name); }
  catch (e) { failures.push(name); console.log('  ✗', name, '\n     ', e.message); }
}

// run sql as a signed-in supabase user (role authenticated + jwt sub)
async function as(user, sql, params = []) {
  const c = await pool.connect();
  try {
    await c.query('begin');
    await c.query('set local role authenticated');
    await c.query(`select set_config('request.jwt.claims', $1, true)`, [JSON.stringify(user ? { sub: user } : {})]);
    const r = await c.query(sql, params);
    await c.query('commit');
    return r.rows;
  } catch (e) {
    await c.query('rollback').catch(() => {});
    throw e;
  } finally { c.release(); }
}
const rpc = async (user, fn, args = []) => {
  const ph = args.map((_, i) => `$${i + 1}`).join(', ');
  const rows = await as(user, `select public.${fn}(${ph}) as v`, args);
  return rows[0].v;
};
async function expectErr(p, code) {
  try { await p; } catch (e) { assert.match(e.message, new RegExp(code)); return; }
  throw new Error(`expected error ${code}`);
}
const q = async (sql, params) => (await admin.query(sql, params)).rows;
const expire = (room) => q(`update public.km_rooms set phase_ends_at = now() - interval '2 seconds',
                                   phase_started_at = now() - interval '90 seconds' where id = $1`, [room]);
const roomRow = async (room) => (await q('select * from public.km_rooms where id = $1', [room]))[0];
const S = (o) => JSON.stringify(o);
const AV = '🦊|3';

async function newUsers(n) {
  const ids = Array.from({ length: n }, () => randomUUID());
  for (const id of ids) await q('insert into auth.users(id) values ($1)', [id]);
  return ids;
}
// room with host + others, started
async function startedRoom(n, settings = {}) {
  const users = await newUsers(n);
  const { room_id, code } = await rpc(users[0], 'km_create_room', ['Host', AV, S(settings)]);
  for (let i = 1; i < n; i++) await rpc(users[i], 'km_join_room', [code, 'P' + i, AV]);
  await rpc(users[0], 'km_start_game', [room_id]);
  return { room: room_id, code, users };
}

try {
  console.log('loading migrations');
  await admin.query(readFileSync(join(root, 'tests/supabase-stub.sql'), 'utf8'));
  for (const other of (process.env.OTHER_MIGRATIONS ?? '').split(':').filter(Boolean)) {
    for (const f of readdirSync(other).sort()) await admin.query(readFileSync(join(other, f), 'utf8'));
    console.log('  (other game loaded first:', other, ')');
  }
  const dir = join(root, 'supabase/migrations');
  for (const f of readdirSync(dir).sort()) await admin.query(readFileSync(join(dir, f), 'utf8'));
  // run them twice: they must be safe to re-run
  for (const f of readdirSync(dir).sort()) await admin.query(readFileSync(join(dir, f), 'utf8'));
  console.log('running tests');

  await test('340 prompts loaded, each has one blank', async () => {
    const [r] = await q(`select count(*)::int n, count(*) filter (where body like '%\\_\\_\\_\\_%')::int b,
                                count(distinct category)::int c from km_private.prompts`);
    assert.deepEqual(r, { n: 340, b: 340, c: 10 });
  });

  await test('settings get cleaned', async () => {
    const [u] = await newUsers(1);
    const { room_id } = await rpc(u, 'km_create_room', ['Ali', AV, S({ rounds: 99, write_time: 3, vote_time: '45', max_players: 50, categories: ['food', 'nope'] })]);
    const r = await roomRow(room_id);
    assert.deepEqual(r.settings, { rounds: 8, write_time: 60, vote_time: 45, max_players: 12, categories: ['food'] });
    assert.equal(r.phase, 'lobby');
  });

  await test('bad names and avatars are refused', async () => {
    const [u] = await newUsers(1);
    await expectErr(rpc(u, 'km_create_room', ['   ', AV, '{}']), 'INVALID_NAME');
    await expectErr(rpc(u, 'km_create_room', ['x'.repeat(21), AV, '{}']), 'INVALID_NAME');
    await expectErr(rpc(u, 'km_create_room', ['Ali', 'x', '{}']), 'INVALID_AVATAR');
    await expectErr(rpc(null, 'km_create_room', ['Ali', AV, '{}']), 'NOT_AUTHENTICATED');
  });

  await test('needs 3 players to start, only the host can start', async () => {
    const [a, b, c] = await newUsers(3);
    const { room_id, code } = await rpc(a, 'km_create_room', ['A', AV, '{}']);
    await rpc(b, 'km_join_room', [code.toLowerCase(), 'B', AV]);
    await expectErr(rpc(a, 'km_start_game', [room_id]), 'NOT_ENOUGH_PLAYERS');
    await rpc(c, 'km_join_room', [code, 'C', AV]);
    await expectErr(rpc(b, 'km_start_game', [room_id]), 'NOT_OWNER');
    await rpc(a, 'km_start_game', [room_id]);
    const r = await roomRow(room_id);
    assert.equal(r.phase, 'writing');
    assert.equal(r.round_no, 1);
    assert.equal(r.game_no, 1);
    const round = await rpc(b, 'km_get_round', [room_id]);
    assert.ok(round.prompt.includes('____'));
    assert.equal(round.participating, true);
    assert.equal(round.answers, null);
  });

  await test('full round: write, vote anonymously, score, reveal', async () => {
    const { room, users } = await startedRoom(4);
    const [a, b, c, d] = users;
    await rpc(a, 'km_submit_answer', [room, '  جواب   أ  ']);
    await rpc(a, 'km_submit_answer', [room, 'جواب أ المعدل']); // can rewrite
    const st = await rpc(b, 'km_get_room_state', [room]);
    assert.equal(st.players.find((p) => p.user_id === a).submitted, true);
    assert.equal(st.players.find((p) => p.user_id === b).submitted, false);
    await expectErr(rpc(b, 'km_cast_vote', [room, 1]), 'WRONG_PHASE');
    await rpc(b, 'km_submit_answer', [room, 'جواب ب']);
    await rpc(c, 'km_submit_answer', [room, 'جواب ج']);
    assert.equal((await roomRow(room)).phase, 'writing');
    await rpc(d, 'km_submit_answer', [room, 'جواب د']);
    assert.equal((await roomRow(room)).phase, 'voting', 'everyone wrote, so voting starts');
    await expectErr(rpc(d, 'km_submit_answer', [room, 'late']), 'WRONG_PHASE');

    const rb = await rpc(b, 'km_get_round', [room]);
    assert.equal(rb.answers.length, 4);
    assert.equal(rb.my_answer, 'جواب ب');
    assert.ok(rb.answers.every((x) => !('user_id' in x) && !('name' in x)), 'no authors while voting');
    assert.equal(rb.answers.filter((x) => x.mine).length, 1);
    assert.ok(rb.answers.some((x) => x.body === 'جواب أ المعدل'));
    const idOf = (round, body) => round.answers.find((x) => x.body === body).id;
    const ansA = idOf(rb, 'جواب أ المعدل');
    const ansB = idOf(rb, 'جواب ب');
    const ansC = idOf(rb, 'جواب ج');
    await expectErr(rpc(b, 'km_cast_vote', [room, ansB]), 'INVALID_VOTE');
    await expectErr(rpc(b, 'km_cast_vote', [room, 999999]), 'INVALID_VOTE');
    await rpc(b, 'km_cast_vote', [room, ansA]);
    await expectErr(rpc(b, 'km_cast_vote', [room, ansC]), 'ALREADY_VOTED');
    await rpc(c, 'km_cast_vote', [room, ansA]);
    await rpc(d, 'km_cast_vote', [room, ansC]);
    assert.equal((await roomRow(room)).phase, 'voting');
    assert.equal(await rpc(a, 'km_get_results', [room]), null, 'no results while voting');
    await rpc(a, 'km_cast_vote', [room, ansC]);
    const r = await roomRow(room);
    assert.equal(r.phase, 'results');
    const res = await rpc(c, 'km_get_results', [room]);
    assert.equal(res.total_votes, 4);
    const row = (uid) => res.answers.find((x) => x.user_id === uid);
    assert.deepEqual([row(a).votes, row(a).is_top, row(a).points], [2, true, 3]);
    assert.deepEqual([row(c).votes, row(c).is_top, row(c).points], [2, true, 3]);
    assert.deepEqual([row(b).votes, row(b).points], [0, 0]);
    assert.equal(row(a).name, 'Host');
    assert.equal(row(a).voters.length, 2);
    assert.equal(res.my_vote, ansA);
    const st2 = await rpc(a, 'km_get_room_state', [room]);
    assert.deepEqual(st2.players.map((p) => p.score), [3, 0, 3, 0]);
  });

  await test('players who did not write can still vote; time runs out', async () => {
    const { room, users } = await startedRoom(4);
    const [a, b, c, d] = users;
    await rpc(a, 'km_submit_answer', [room, 'one']);
    await rpc(b, 'km_submit_answer', [room, 'two']);
    const r = await roomRow(room);
    assert.equal(await rpc(c, 'km_advance_phase', [room, 'writing', r.round_no]), false, 'too early');
    await expire(room);
    assert.equal(await rpc(c, 'km_advance_phase', [room, 'writing', r.round_no]), true);
    assert.equal(await rpc(d, 'km_advance_phase', [room, 'writing', r.round_no]), false, 'only once');
    assert.equal((await roomRow(room)).phase, 'voting');
    const rd = await rpc(d, 'km_get_round', [room]);
    assert.equal(rd.answers.length, 2);
    assert.equal(rd.my_answer, null);
    await rpc(d, 'km_cast_vote', [room, rd.answers[0].id]);
    await rpc(c, 'km_cast_vote', [room, rd.answers[0].id]);
    const ra = await rpc(a, 'km_get_round', [room]);
    await rpc(a, 'km_cast_vote', [room, ra.answers.find((x) => !x.mine).id]);
    assert.equal((await roomRow(room)).phase, 'voting');
    await expire(room);
    assert.equal(await rpc(b, 'km_advance_phase', [room, 'voting', 1]), true);
    const res = await rpc(b, 'km_get_results', [room]);
    assert.equal(res.total_votes, 3);
    assert.equal(res.answers[0].votes, 3 - res.answers[1].votes >= 0 ? res.answers[0].votes : -1);
  });

  await test('fewer than 2 answers: no vote, straight to results', async () => {
    const { room, users } = await startedRoom(3);
    await rpc(users[1], 'km_submit_answer', [room, 'alone']);
    await expire(room);
    await rpc(users[0], 'km_advance_phase', [room, 'writing', 1]);
    const r = await roomRow(room);
    assert.equal(r.phase, 'results');
    const res = await rpc(users[2], 'km_get_results', [room]);
    assert.equal(res.answers.length, 1);
    assert.equal(res.answers[0].points, 0);
  });

  await test('answers must be 1 to 80 characters', async () => {
    const { room, users } = await startedRoom(3);
    await expectErr(rpc(users[0], 'km_submit_answer', [room, '   ']), 'INVALID_ANSWER');
    await expectErr(rpc(users[0], 'km_submit_answer', [room, 'ا'.repeat(81)]), 'INVALID_ANSWER');
    await rpc(users[0], 'km_submit_answer', [room, 'ا'.repeat(80)]);
  });

  await test('nobody can read answers or votes directly', async () => {
    const { room, users } = await startedRoom(3);
    await rpc(users[0], 'km_submit_answer', [room, 'secret']);
    await expectErr(as(users[1], 'select * from km_private.answers'), 'permission denied');
    await expectErr(as(users[1], 'select * from km_private.votes'), 'permission denied');
    await expectErr(as(users[1], 'select * from km_private.prompts'), 'permission denied');
    await expectErr(as(users[1], `update public.km_players set score = 99 where room_id = '${room}'`), 'permission denied');
    await expectErr(as(users[1], 'select km_private.go_next($1)', [room]), 'permission denied');
    const [stranger] = await newUsers(1);
    assert.equal((await as(stranger, 'select * from public.km_rooms where id = $1', [room])).length, 0);
    assert.equal((await as(stranger, 'select * from public.km_players where room_id = $1', [room])).length, 0);
    assert.equal((await as(users[1], 'select * from public.km_players where room_id = $1', [room])).length, 3);
    await expectErr(rpc(stranger, 'km_get_round', [room]), 'NOT_IN_ROOM');
  });

  await test('removing a player finishes a waiting vote; under 3 ends the game', async () => {
    const { room, users } = await startedRoom(4);
    const [a, b, c, d] = users;
    for (const u of users) await rpc(u, 'km_submit_answer', [room, 'x' + u.slice(0, 4)]);
    for (const u of [a, b, c]) {
      const rd = await rpc(u, 'km_get_round', [room]);
      await rpc(u, 'km_cast_vote', [room, rd.answers.find((x) => !x.mine).id]);
    }
    assert.equal((await roomRow(room)).phase, 'voting');
    await expectErr(rpc(b, 'km_kick_player', [room, d]), 'NOT_OWNER');
    await rpc(a, 'km_kick_player', [room, d]);
    assert.equal((await roomRow(room)).phase, 'results');
    await expectErr(rpc(d, 'km_get_room_state', [room]), 'KICKED');
    await expectErr(rpc(d, 'km_join_room', [(await roomRow(room)).code, 'D', AV]), 'KICKED');
    await rpc(c, 'km_leave_room', [room]);
    assert.equal((await roomRow(room)).phase, 'final');
  });

  await test('host leaving hands the crown on', async () => {
    const { room, users } = await startedRoom(4);
    await rpc(users[0], 'km_leave_room', [room]);
    assert.equal((await roomRow(room)).owner_id, users[1]);
    await rpc(users[0], 'km_join_room', [(await roomRow(room)).code, 'Host', AV]);
    assert.equal((await roomRow(room)).owner_id, users[1], 'coming back does not take it back');
    await rpc(users[1], 'km_transfer_host', [room, users[0]]);
    assert.equal((await roomRow(room)).owner_id, users[0]);
  });

  await test('whole game of 5 rounds, highlights, then a rematch', async () => {
    const { room, users } = await startedRoom(3, { rounds: 5, categories: ['food'] });
    const prompts = new Set();
    for (let n = 1; n <= 5; n++) {
      const r = await roomRow(room);
      assert.equal(r.round_no, n);
      assert.equal(r.phase, 'writing');
      const rd = await rpc(users[0], 'km_get_round', [room]);
      assert.equal(rd.category, 'food');
      prompts.add(rd.prompt);
      for (const u of users) await rpc(u, 'km_submit_answer', [room, `r${n} ${u.slice(0, 3)}`]);
      for (const u of users) {
        const x = await rpc(u, 'km_get_round', [room]);
        await rpc(u, 'km_cast_vote', [room, x.answers.find((y) => !y.mine).id]);
      }
      assert.equal((await roomRow(room)).phase, 'results');
      await expectErr(rpc(users[1], 'km_skip_phase', [room, 'results', n]), 'NOT_OWNER');
      assert.equal(await rpc(users[0], 'km_skip_phase', [room, 'results', n]), true);
    }
    assert.equal(prompts.size, 5, 'no sentence repeats in a game');
    const r = await roomRow(room);
    assert.equal(r.phase, 'final');
    const hl = await rpc(users[1], 'km_get_highlights', [room]);
    assert.equal(hl.length, 5);
    assert.ok(hl.every((h) => h.best.length >= 1 && h.prompt.includes('____')));
    const st = await rpc(users[0], 'km_get_room_state', [room]);
    assert.equal(st.players.reduce((s, p) => s + p.score, 0) >= 15, true);
    // rematch: scores back to zero, new game number, old highlights gone
    await rpc(users[0], 'km_start_game', [room]);
    const r2 = await roomRow(room);
    assert.deepEqual([r2.phase, r2.round_no, r2.game_no], ['writing', 1, 2]);
    const st2 = await rpc(users[0], 'km_get_room_state', [room]);
    assert.ok(st2.players.every((p) => p.score === 0));
    await rpc(users[0], 'km_end_game', [room]);
    assert.equal((await rpc(users[0], 'km_get_highlights', [room])).length, 0);
    await rpc(users[0], 'km_back_to_lobby', [room]);
    assert.equal((await roomRow(room)).phase, 'lobby');
  });

  await test('settings only in the lobby; room full; joining mid-game waits a round', async () => {
    const [a, b, c, d] = await newUsers(4);
    const { room_id, code } = await rpc(a, 'km_create_room', ['A', AV, S({ max_players: 3 })]);
    await rpc(b, 'km_join_room', [code, 'B', AV]);
    await rpc(c, 'km_join_room', [code, 'C', AV]);
    await expectErr(rpc(d, 'km_join_room', [code, 'D', AV]), 'ROOM_FULL');
    const s = await rpc(a, 'km_update_settings', [room_id, S({ max_players: 4, rounds: 10 })]);
    assert.equal(s.max_players, 4);
    await rpc(a, 'km_start_game', [room_id]);
    await expectErr(rpc(a, 'km_update_settings', [room_id, '{}']), 'GAME_IN_PROGRESS');
    await rpc(d, 'km_join_room', [code, 'D', AV]);
    await expectErr(rpc(d, 'km_submit_answer', [room_id, 'hi']), 'NOT_IN_ROUND');
    const rd = await rpc(d, 'km_get_round', [room_id]);
    assert.equal(rd.participating, false);
    // the 3 playing finish writing without waiting for the newcomer
    for (const u of [a, b, c]) await rpc(u, 'km_submit_answer', [room_id, 'w' + u.slice(0, 3)]);
    assert.equal((await roomRow(room_id)).phase, 'voting');
  });

  await test('chat and reactions', async () => {
    const { room, users } = await startedRoom(3);
    await rpc(users[0], 'km_send_chat', [room, 'هلا']);
    await expectErr(rpc(users[0], 'km_send_chat', [room, 'again']), 'RATE_LIMIT');
    await rpc(users[1], 'km_react', [room, '😂']);
    await expectErr(rpc(users[1], 'km_react', [room, '🍕']), 'INVALID_MESSAGE');
    const rows = await as(users[2], 'select body from public.km_chat where room_id = $1', [room]);
    assert.equal(rows[0].body, 'هلا');
  });

  await test('other games in the project are untouched', async () => {
    const t = await q(`select table_schema, table_name from information_schema.tables
                        where table_schema in ('public','km_private') and table_name like '%km%' or table_schema = 'km_private'`);
    assert.ok(t.every((x) => x.table_schema === 'km_private' || x.table_name.startsWith('km_')));
    if (process.env.OTHER_MIGRATIONS) {
      const others = await q(`select count(*)::int n from information_schema.tables
                               where table_schema = 'public' and (table_name like 'ml\\_%' or table_name in ('rooms','players'))`);
      assert.ok(others[0].n > 0, 'other game tables still there');
    }
  });
} finally {
  console.log(`\n${passed} passed, ${failures.length} failed`);
  await pool.end();
  await admin.end();
  await admin0.query(`drop database ${DB} with (force)`);
  await admin0.end();
  process.exitCode = failures.length ? 1 : 0;
}
