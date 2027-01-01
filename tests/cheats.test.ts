import { describe, expect, it } from 'vitest';
import { TEAMS, ARENA, type CheatCodeId } from '../src/types';
import { CHEAT_CATALOG, lookupCheat, applyCheatDigits } from '../src/game/cheats';

describe('TEAMS and ARENA constants', () => {
  it('defines exactly 4 distinct arcade teams with 3 named players each', () => {
    expect(TEAMS).toHaveLength(4);
    const ids = new Set(TEAMS.map((t) => t.id));
    expect(ids.size).toBe(4);
    for (const team of TEAMS) {
      expect(team.players).toHaveLength(3);
      expect(team.name.length).toBeGreaterThan(0);
    }
  });

  it('pins arena dimensions and timers from the spec', () => {
    expect(ARENA.halfLength).toBe(22);
    expect(ARENA.halfWidth).toBe(13);
    expect(ARENA.goalHalfWidth).toBe(3.6);
    expect(ARENA.goalHeight).toBe(3.2);
    expect(ARENA.halfDurationSec).toBe(90);
    expect(ARENA.lateHitSec).toBe(2.5);
    expect(ARENA.hitStopSec).toBe(0.07);
  });
});

describe('Midway secret cheat codes', () => {
  it('resolves all 6 documented 3-digit codes', () => {
    expect(CHEAT_CATALOG).toHaveLength(6);
    expect(lookupCheat([1, 1, 1])?.id).toBe('BIG_HEAD');
    expect(lookupCheat([2, 2, 2])?.id).toBe('PERMA_FIRE');
    expect(lookupCheat([3, 3, 3])?.id).toBe('INF_TURBO');
    expect(lookupCheat([4, 4, 4])?.id).toBe('HYPER_BLITZ');
    expect(lookupCheat([5, 5, 5])?.id).toBe('NO_KEEPERS');
    expect(lookupCheat([0, 9, 9])?.id).toBe('SUPER_RAIN');
  });

  it('rejects invalid 3-digit codes without mutating active set', () => {
    const initial = new Set<CheatCodeId>(['BIG_HEAD']);
    const result = applyCheatDigits(initial, [9, 8, 7]);
    expect(result.action).toBe('invalid');
    expect(result.matched).toBeNull();
    expect([...result.next]).toEqual(['BIG_HEAD']);
    expect([...initial]).toEqual(['BIG_HEAD']);
  });

  it('toggles an active code off when entered a second time and allows stacking', () => {
    const r1 = applyCheatDigits(new Set(), [1, 1, 1]);
    expect(r1.action).toBe('enabled');
    expect(r1.next.has('BIG_HEAD')).toBe(true);

    const r2 = applyCheatDigits(r1.next, [3, 3, 3]);
    expect(r2.action).toBe('enabled');
    expect(r2.next.has('BIG_HEAD')).toBe(true);
    expect(r2.next.has('INF_TURBO')).toBe(true);

    const r3 = applyCheatDigits(r2.next, [0, 9, 9]);
    expect(r3.action).toBe('enabled');
    expect(r3.next.size).toBe(3);

    const r4 = applyCheatDigits(r3.next, [1, 1, 1]);
    expect(r4.action).toBe('disabled');
    expect(r4.next.has('BIG_HEAD')).toBe(false);
    expect(r4.next.has('INF_TURBO')).toBe(true);
    expect(r4.next.has('SUPER_RAIN')).toBe(true);
  });
});
