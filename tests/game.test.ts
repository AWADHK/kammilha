import { describe, expect, it } from 'vitest';
import { cleanAnswer, codeFromHash, countLabel, isValidCode, normalizeCode, phaseProgress, rankPlayers, secondsLeft, splitPrompt } from '../src/lib/game';
import prompts from '../supabase/prompts/prompts.json';

describe('codes', () => {
  it('normalizes what people type', () => {
    expect(normalizeCode(' abc-234 ')).toBe('ABC234');
    expect(normalizeCode('a0o1ixyz98')).toBe('AXYZ98');
    expect(isValidCode('ABC234')).toBe(true);
    expect(isValidCode('ABC23')).toBe(false);
    expect(isValidCode('ABCI23')).toBe(false);
  });
  it('reads the room code from the link', () => {
    expect(codeFromHash('#/r/abc234')).toBe('ABC234');
    expect(codeFromHash('#/x/abc234')).toBe(null);
  });
});

describe('timer', () => {
  it('counts on the server clock', () => {
    const now = Date.parse('2026-01-01T00:00:00Z');
    expect(secondsLeft('2026-01-01T00:00:10Z', 0, now)).toBe(10);
    expect(secondsLeft('2026-01-01T00:00:10Z', 4000, now)).toBe(6);
    expect(secondsLeft('2026-01-01T00:00:10Z', 0, now + 20000)).toBe(0);
    expect(phaseProgress('2026-01-01T00:00:00Z', '2026-01-01T00:00:10Z', 0, now + 5000)).toBeCloseTo(0.5);
  });
});

describe('sentences', () => {
  it('splits around the blank', () => {
    expect(splitPrompt('أول شي: ____')).toEqual(['أول شي: ', '']);
    expect(splitPrompt('شارع ____ رسميًا')).toEqual(['شارع ', ' رسميًا']);
  });
  it('every sentence start has exactly one blank and no repeats', () => {
    const list = prompts as { c: string; t: string }[];
    expect(list.length).toBe(340);
    for (const p of list) expect(p.t.split('____').length).toBe(2);
    expect(new Set(list.map((p) => p.t)).size).toBe(list.length);
  });
  it('cleans answers like the server', () => {
    expect(cleanAnswer('  هلا   والله \n')).toBe('هلا والله');
  });
});

describe('scores', () => {
  it('shares ranks on ties', () => {
    const r = rankPlayers([{ name: 'b', score: 3 }, { name: 'a', score: 5 }, { name: 'c', score: 3 }, { name: 'd', score: 1 }]);
    expect(r.map((x) => [x.name, x.rank])).toEqual([['a', 1], ['b', 2], ['c', 2], ['d', 4]]);
  });
  it('arabic counts', () => {
    expect(countLabel(1, 'صوت', 'صوتين', 'أصوات', 'صوت')).toBe('صوت');
    expect(countLabel(2, 'صوت', 'صوتين', 'أصوات', 'صوت')).toBe('صوتين');
    expect(countLabel(5, 'صوت', 'صوتين', 'أصوات', 'صوت')).toBe('5 أصوات');
    expect(countLabel(0, 'صوت', 'صوتين', 'أصوات', 'صوت')).toBe('0 صوت');
  });
});
