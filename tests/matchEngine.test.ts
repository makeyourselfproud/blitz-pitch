import { describe, expect, it } from 'vitest';
import { ARENA, emptyInputFrame, type CheatCodeId, type InputFrame, type MatchEvent } from '../src/types';
import { MatchEngine, type MatchConfig } from '../src/game/MatchEngine';

function makeConfig(overrides: Partial<MatchConfig> = {}): MatchConfig {
  return {
    mode: overrides.mode ?? '2P_VS',
    teamAIndex: overrides.teamAIndex ?? 0,
    teamBIndex: overrides.teamBIndex ?? 2,
    cheats: overrides.cheats ?? new Set<CheatCodeId>(),
  };
}

function stepSeconds(
  engine: MatchEngine,
  seconds: number,
  p1: InputFrame = emptyInputFrame(),
  p2: InputFrame = emptyInputFrame(),
): MatchEvent[] {
  const all: MatchEvent[] = [];
  const frames = Math.round(seconds * 60);
  for (let i = 0; i < frames; i++) {
    all.push(...engine.step(1 / 60, i === 0 ? p1 : { ...p1, passPressed: false, shootPressed: false, shootReleased: false, specialPressed: false, alleyOopPressed: false, pausePressed: false }, i === 0 ? p2 : { ...p2, passPressed: false, shootPressed: false, shootReleased: false, specialPressed: false, alleyOopPressed: false, pausePressed: false }));
  }
  return all;
}

describe('MatchEngine arcade soccer simulation', () => {
  it('rebounds the ball cleanly off enclosed sideline boards without stopping play', () => {
    const engine = new MatchEngine(makeConfig());
    engine.startMatch();
    stepSeconds(engine, 1.2); // clear kickoff countdown
    expect(engine.getSnapshot().phase).toBe('PLAYING');

    engine._debugSetBall({ x: 0, y: 0.6, z: ARENA.halfWidth - 0.3, vx: 0, vy: 0, vz: 20, ownerId: null });
    stepSeconds(engine, 0.12);

    const snap = engine.getSnapshot();
    expect(snap.phase).toBe('PLAYING');
    expect(snap.ball.z).toBeLessThan(ARENA.halfWidth);
    expect(snap.ball.vz).toBeLessThan(-10);
  });

  it('triggers Blitz Tackle with 70ms hit-stop, knockdown stun, loose ball pop, and HYPER_BLITZ 2x launch', () => {
    const normalEngine = new MatchEngine(makeConfig());
    normalEngine.startMatch();
    stepSeconds(normalEngine, 1.2);

    normalEngine._debugSetPlayer(0, { x: 0, z: 0, facing: 0 });
    normalEngine._debugSetPlayer(3, { x: 2.0, z: 0, facing: Math.PI });
    normalEngine._debugSetBall({ x: 0.5, y: 0.44, z: 0, vx: 0, vy: 0, vz: 0, ownerId: 0 });

    const p2Tackle: InputFrame = { ...emptyInputFrame(), moveX: -1, turbo: true, shoot: true, shootPressed: true };
    const events = stepSeconds(normalEngine, 0.12, emptyInputFrame(), p2Tackle);

    const tackleEvent = events.find((e) => e.type === 'TACKLE_HIT');
    expect(tackleEvent).toBeDefined();
    const snap = normalEngine.getSnapshot();
    expect(snap.players[0].animState).toBe('KNOCKED_DOWN');
    expect(snap.players[0].stunTimer).toBeGreaterThan(1.0);
    expect(snap.ball.ownerId).not.toBe(0);

    // HYPER_BLITZ doubles launch speed
    const hyperEngine = new MatchEngine(makeConfig({ cheats: new Set(['HYPER_BLITZ']) }));
    hyperEngine.startMatch();
    stepSeconds(hyperEngine, 1.2);
    hyperEngine._debugSetPlayer(0, { x: 0, z: 0, facing: 0 });
    hyperEngine._debugSetPlayer(3, { x: 2.0, z: 0, facing: Math.PI });
    hyperEngine._debugSetBall({ x: 0.5, y: 0.44, z: 0, vx: 0, vy: 0, vz: 0, ownerId: 0 });
    hyperEngine.step(1 / 60, emptyInputFrame(), p2Tackle);
    hyperEngine.step(1 / 60, emptyInputFrame(), emptyInputFrame());
    const normalSpeed = Math.hypot(snap.players[0].vx, snap.players[0].vz);
    const hyperSnap = hyperEngine.getSnapshot();
    const hyperSpeed = Math.hypot(hyperSnap.players[0].vx, hyperSnap.players[0].vz);
    expect(hyperSpeed).toBeGreaterThan(normalSpeed * 1.4);
  });

  it('lets Spin Juke evade an overlapping Blitz Tackle without losing possession', () => {
    const engine = new MatchEngine(makeConfig());
    engine.startMatch();
    stepSeconds(engine, 1.2);

    engine._debugSetPlayer(0, { x: 0, z: 0, facing: 0, turbo: 100 });
    engine._debugSetPlayer(3, { x: 1.8, z: 0, facing: Math.PI });
    engine._debugSetBall({ x: 0.5, y: 0.44, z: 0, vx: 0, vy: 0, vz: 0, ownerId: 0 });

    const p1Spin: InputFrame = { ...emptyInputFrame(), moveX: 1, specialPressed: true };
    const p2Tackle: InputFrame = { ...emptyInputFrame(), moveX: -1, shoot: true, shootPressed: true };
    const events = stepSeconds(engine, 0.15, p1Spin, p2Tackle);

    expect(events.some((e) => e.type === 'SPIN_JUKE')).toBe(true);
    expect(events.some((e) => e.type === 'TACKLE_HIT')).toBe(false);
    expect(engine.getSnapshot().players[0].animState).not.toBe('KNOCKED_DOWN');
  });

  it('executes Alley-Oop lob + aerial bicycle volley and safely falls back when receiver is knocked down', () => {
    const engine = new MatchEngine(makeConfig());
    engine.startMatch();
    stepSeconds(engine, 1.2);

    engine._debugSetPlayer(0, { x: 2, z: -4, facing: 0 });
    engine._debugSetPlayer(1, { x: 10, z: 3, facing: 0 });
    engine._debugSetBall({ x: 2.5, y: 0.44, z: -4, vx: 0, vy: 0, vz: 0, ownerId: 0 });

    const lobEvents = engine.step(1 / 60, { ...emptyInputFrame(), alleyOopPressed: true }, emptyInputFrame());
    expect(lobEvents.some((e) => e.type === 'ALLEY_OOP_LAUNCH')).toBe(true);
    let snap = engine.getSnapshot();
    expect(snap.ball.vy).toBeGreaterThan(7);
    expect(snap.alleyOopTarget).not.toBeNull();
    expect(snap.controlledIds[0]).toBe(1);

    // Position ball in catch window above receiver and fire aerial bicycle volley
    engine._debugSetBall({ x: 10.6, y: 2.1, z: 3, vx: 3, vy: -1, vz: 0, ownerId: null, isAlleyOop: true });
    const volleyEvents = engine.step(1 / 60, { ...emptyInputFrame(), shoot: true, shootPressed: true }, emptyInputFrame());
    expect(volleyEvents.some((e) => e.type === 'ALLEY_OOP_VOLLEY')).toBe(true);
    snap = engine.getSnapshot();
    expect(snap.players[1].animState).toBe('BICYCLE');
    expect(snap.slowMoRemaining).toBeGreaterThan(0);

    // Fallback: teammate knocked down -> lob still works without NaN or locked state
    engine._debugSetPlayer(1, { x: 10, z: 3, stunTimer: 1.5, animState: 'KNOCKED_DOWN' });
    engine._debugSetBall({ x: 2.5, y: 0.44, z: -4, vx: 0, vy: 0, vz: 0, ownerId: 0 });
    engine._debugSetControlled(0, 0);
    engine.step(1 / 60, { ...emptyInputFrame(), alleyOopPressed: true }, emptyInputFrame());
    snap = engine.getSnapshot();
    expect(Number.isNaN(snap.ball.vx)).toBe(false);
    expect(Number.isNaN(snap.ball.vy)).toBe(false);
  });

  it('activates ON FIRE on 2 consecutive goals, TEAM FIRE on 3, and extinguishes on opponent goal', () => {
    const engine = new MatchEngine(makeConfig());
    engine.startMatch();
    stepSeconds(engine, 1.2);

    const scoreForTeamA = () => {
      engine._debugSetPlayer(0, { x: ARENA.halfLength - 3, z: 0 });
      engine._debugSetBall({ x: ARENA.halfLength + 0.6, y: 1.0, z: 0, vx: 15, vy: 0, vz: 0, ownerId: null, lastTouchTeam: 0, lastTouchPlayerId: 0 });
      const evs = engine.step(1 / 60, emptyInputFrame(), emptyInputFrame());
      // Finish late hit + kickoff
      stepSeconds(engine, ARENA.lateHitSec + 1.2);
      return evs;
    };

    scoreForTeamA();
    expect(engine.getSnapshot().scores).toEqual([1, 0]);
    expect(engine.getSnapshot().players[0].onFire).toBe(false);

    const goal2 = scoreForTeamA();
    expect(goal2.some((e) => e.type === 'ON_FIRE')).toBe(true);
    expect(engine.getSnapshot().players[0].onFire).toBe(true);

    const goal3 = scoreForTeamA();
    expect(goal3.some((e) => e.type === 'TEAM_FIRE')).toBe(true);
    expect(engine.getSnapshot().teamFire[0]).toBe(true);

    // Team B scores -> extinguishes Team A fire
    engine._debugSetBall({ x: -ARENA.halfLength - 0.6, y: 1.0, z: 0, vx: -15, vy: 0, vz: 0, ownerId: null, lastTouchTeam: 1, lastTouchPlayerId: 3 });
    engine.step(1 / 60, emptyInputFrame(), emptyInputFrame());
    expect(engine.getSnapshot().teamFire[0]).toBe(false);
    expect(engine.getSnapshot().players[0].onFire).toBe(false);
  });

  it('prevents goal double-counting during LATE_HIT while still allowing Blitz late hits', () => {
    const engine = new MatchEngine(makeConfig());
    engine.startMatch();
    stepSeconds(engine, 1.2);

    const clockBefore = engine.getSnapshot().clockSec;
    engine._debugSetBall({ x: ARENA.halfLength + 0.8, y: 1.0, z: 0, vx: 10, vy: 0, vz: 0, ownerId: null, lastTouchTeam: 0, lastTouchPlayerId: 0 });
    const gEvents = engine.step(1 / 60, emptyInputFrame(), emptyInputFrame());
    expect(gEvents.some((e) => e.type === 'GOAL')).toBe(true);
    expect(engine.getSnapshot().phase).toBe('LATE_HIT');
    expect(engine.getSnapshot().scores).toEqual([1, 0]);

    // Leave ball inside goal and land a late hit during LATE_HIT window
    engine._debugSetPlayer(0, { x: 0, z: 0, facing: 0 });
    engine._debugSetPlayer(3, { x: 1.8, z: 0, facing: Math.PI });
    const lateEvents = stepSeconds(
      engine,
      0.5,
      { ...emptyInputFrame(), moveX: 1, turbo: true, shoot: true, shootPressed: true },
      emptyInputFrame(),
    );

    expect(lateEvents.some((e) => e.type === 'LATE_HIT')).toBe(true);
    expect(engine.getSnapshot().scores).toEqual([1, 0]); // never double-counted!
    expect(engine.getSnapshot().clockSec).toBeCloseTo(clockBefore, 1); // clock frozen during LATE_HIT
  });

  it('converts keepers to 3rd outfield strikers under NO_KEEPERS (5-5-5) and switches cleanly', () => {
    const engine = new MatchEngine(makeConfig({ mode: '1P_CPU', cheats: new Set(['NO_KEEPERS']) }));
    engine.startMatch();
    stepSeconds(engine, 1.2);

    const snap = engine.getSnapshot();
    expect(snap.players.every((p) => !p.isKeeper)).toBe(true);

    // Cycle switch multiple times without out-of-bounds
    const seen = new Set<number>();
    for (let i = 0; i < 6; i++) {
      engine.step(1 / 60, { ...emptyInputFrame(), passPressed: true }, emptyInputFrame());
      const cid = engine.getSnapshot().controlledIds[0];
      expect(cid).toBeGreaterThanOrEqual(0);
      expect(cid).toBeLessThanOrEqual(2);
      seen.add(cid);
    }
    expect(seen.size).toBeGreaterThanOrEqual(2);
  });

  it('freezes clock when paused, runs Halftime -> Golden Goal Overtime -> POST_MATCH, and resets cleanly', () => {
    const engine = new MatchEngine(makeConfig());
    engine.startMatch();
    stepSeconds(engine, 1.2);

    engine.setPaused(true);
    const pausedClock = engine.getSnapshot().clockSec;
    stepSeconds(engine, 1.0);
    expect(engine.getSnapshot().clockSec).toBe(pausedClock);
    engine.setPaused(false);

    // Advance to end of Half 1 -> HALFTIME
    engine._debugSetClock(0.05, 1);
    const htEvents = stepSeconds(engine, 0.1);
    expect(htEvents.some((e) => e.type === 'HALFTIME')).toBe(true);
    expect(engine.getSnapshot().phase).toBe('HALFTIME');

    // Finish Halftime (2.2s) + Half 2 Kickoff (0.85s) -> Half 2 PLAYING
    stepSeconds(engine, 3.2);
    expect(engine.getSnapshot().half).toBe(2);
    expect(engine.getSnapshot().phase).toBe('PLAYING');

    // Tie at end of Half 2 -> Golden Goal OVERTIME
    engine._debugSetClock(0.05, 2);
    const otEvents = stepSeconds(engine, 0.1);
    expect(otEvents.some((e) => e.type === 'OVERTIME')).toBe(true);
    expect(engine.getSnapshot().phase).toBe('OVERTIME');
    expect(engine.getSnapshot().half).toBe(3);

    // First goal in OT ends the match immediately
    engine._debugSetBall({ x: ARENA.halfLength + 0.8, y: 1.0, z: 0, vx: 12, vy: 0, vz: 0, ownerId: null, lastTouchTeam: 0, lastTouchPlayerId: 0 });
    const endEvents = engine.step(1 / 60, emptyInputFrame(), emptyInputFrame());
    expect(endEvents.some((e) => e.type === 'MATCH_END')).toBe(true);
    expect(engine.getSnapshot().phase).toBe('POST_MATCH');

    // Rematch resets everything cleanly
    engine.resetMatch();
    const fresh = engine.getSnapshot();
    expect(fresh.scores).toEqual([0, 0]);
    expect(fresh.half).toBe(1);
    expect(fresh.clockSec).toBe(ARENA.halfDurationSec);
    expect(fresh.teamFire).toEqual([false, false]);
  });

  it('never double-counts a Golden Goal or re-enters LATE_HIT on a multi-step frame', () => {
    const engine = new MatchEngine(makeConfig());
    engine.startMatch();
    stepSeconds(engine, 1.2);

    // Move straight into tied Overtime
    engine._debugSetClock(0.05, 2);
    stepSeconds(engine, 0.1);
    expect(engine.getSnapshot().phase).toBe('OVERTIME');

    // Place ball in goal and step a large 50ms frame (3 fixed sub-steps)
    engine._debugSetBall({
      x: ARENA.halfLength + 0.8,
      y: 1.0,
      z: 0,
      vx: 10,
      vy: 0,
      vz: 0,
      ownerId: null,
      lastTouchTeam: 0,
      lastTouchPlayerId: 0,
    });
    const events = engine.step(0.05, emptyInputFrame(), emptyInputFrame());

    expect(events.filter((e) => e.type === 'GOAL')).toHaveLength(1);
    expect(engine.getSnapshot().scores).toEqual([1, 0]);
    expect(engine.getSnapshot().phase).toBe('POST_MATCH');
  });

  it('latches edge-triggered button presses across sub-16.67ms (>60Hz) frames', () => {
    const engine = new MatchEngine(makeConfig());
    engine.startMatch();
    stepSeconds(engine, 1.2);

    engine._debugSetPlayer(0, { x: 0, z: 0, facing: 0 });
    engine._debugSetPlayer(3, { x: 1.8, z: 0, facing: Math.PI });
    engine._debugSetBall({ x: 0.5, y: 0.44, z: 0, vx: 0, vy: 0, vz: 0, ownerId: 0 });

    // Frame 1: 6ms (< 16.67ms) with shootPressed true -> no fixedStep runs yet
    const p2Press: InputFrame = { ...emptyInputFrame(), moveX: -1, shoot: true, shootPressed: true };
    const ev1 = engine.step(0.006, emptyInputFrame(), p2Press);
    expect(ev1).toHaveLength(0);

    // Frame 2: 12ms with shootPressed cleared -> accumulator crosses 1/60s and must consume latched press!
    engine.step(0.012, emptyInputFrame(), { ...emptyInputFrame(), moveX: -1, shoot: true });
    expect(engine.getSnapshot().players[3].animState).toBe('TACKLE');
  });

  it('scores a goal when dribbling an owned ball across the goal line', () => {
    const engine = new MatchEngine(makeConfig({ cheats: new Set(['NO_KEEPERS']) }));
    engine.startMatch();
    stepSeconds(engine, 1.2);

    // Carrier standing right at the goal line facing +X (ball offset +0.92 puts ball past halfLength=22)
    engine._debugSetPlayer(0, { x: ARENA.halfLength - 0.72, z: 0, facing: 0 });
    engine._debugSetBall({ x: ARENA.halfLength + 0.2, y: 0.44, z: 0, vx: 0, vy: 0, vz: 0, ownerId: 0, lastTouchTeam: 0, lastTouchPlayerId: 0 });

    const events = engine.step(1 / 60, { ...emptyInputFrame(), moveX: 1 }, emptyInputFrame());
    expect(events.some((e) => e.type === 'GOAL')).toBe(true);
    expect(engine.getSnapshot().scores).toEqual([1, 0]);
    expect(engine.getSnapshot().ball.ownerId).toBeNull();
  });
});
