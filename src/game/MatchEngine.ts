import {
  ARENA,
  TEAMS,
  type AlleyOopTarget,
  type CheatCodeId,
  type GameMode,
  type InputFrame,
  type MatchEvent,
  type MatchPhase,
  type MatchSnapshot,
  type MatchStats,
  type PlayerAnimState,
  type TeamIndex,
} from '../types';
import { computeAiInput, type AiPlayerState } from './AiController';

export interface MatchConfig {
  mode: GameMode;
  teamAIndex: number;
  teamBIndex: number;
  cheats: ReadonlySet<CheatCodeId>;
}

interface InternalPlayer extends AiPlayerState {
  name: string;
  jerseyNumber: number;
  vy: number;
  animState: PlayerAnimState;
  animTimer: number;
  turboCooldown: number;
  pickupCooldown: number;
  tackleVelX: number;
  tackleVelZ: number;
  tacklePower: number;
  isDiveTackle: boolean;
  goals: number;
  knockdowns: number;
  streakGoals: number;
  streakKnockdowns: number;
}

interface InternalBall {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  spinX: number;
  spinZ: number;
  curveForce: number;
  ownerId: number | null;
  onFire: boolean;
  isAlleyOop: boolean;
  isPowerShot: boolean;
  lastTouchTeam: TeamIndex | null;
  lastTouchPlayerId: number | null;
}

const FIXED_DT = 1 / 60;
const GRAVITY = 26;
const HYPER_GRAVITY = 15.5;

export class MatchEngine {
  private config: MatchConfig;
  private phase: MatchPhase = 'PRE_GAME';
  private paused = false;
  private half: 1 | 2 | 3 = 1;
  private clockSec: number = ARENA.halfDurationSec;
  private lateHitTimer = 0;
  private kickoffTimer = 0;
  private halftimeTimer = 0;
  private accumulator = 0;

  private scores: [number, number] = [0, 0];
  private teamGoalStreak: [number, number] = [0, 0];
  private teamFire: [boolean, boolean] = [false, false];
  private burningGoal: [number, number] = [0, 0];
  private controlledIds: [number, number | null] = [0, null];
  private hitStopRemaining = 0;
  private slowMoRemaining = 0;
  private lastScorerName: string | null = null;
  private lastScoringTeam: TeamIndex | null = null;
  private alleyOopTarget: AlleyOopTarget | null = null;

  private players: InternalPlayer[] = [];
  private ball: InternalBall = this.createFreshBall();
  private stats: MatchStats = this.createFreshStats();
  private pendingEdges: [
    { passPressed: boolean; shootPressed: boolean; shootReleased: boolean; specialPressed: boolean; alleyOopPressed: boolean; pausePressed: boolean },
    { passPressed: boolean; shootPressed: boolean; shootReleased: boolean; specialPressed: boolean; alleyOopPressed: boolean; pausePressed: boolean },
  ] = [
    { passPressed: false, shootPressed: false, shootReleased: false, specialPressed: false, alleyOopPressed: false, pausePressed: false },
    { passPressed: false, shootPressed: false, shootReleased: false, specialPressed: false, alleyOopPressed: false, pausePressed: false },
  ];

  constructor(config: MatchConfig) {
    this.config = {
      ...config,
      cheats: new Set(config.cheats),
    };
    this.initRoster();
    this.positionForKickoff(0);
  }

  private createFreshBall(): InternalBall {
    return {
      x: 0,
      y: ARENA.ballRadius,
      z: 0,
      vx: 0,
      vy: 0,
      vz: 0,
      spinX: 0,
      spinZ: 0,
      curveForce: 0,
      ownerId: null,
      onFire: this.config?.cheats.has('PERMA_FIRE') ?? false,
      isAlleyOop: false,
      isPowerShot: false,
      lastTouchTeam: null,
      lastTouchPlayerId: null,
    };
  }

  private createFreshStats(): MatchStats {
    return {
      goals: [0, 0],
      knockdowns: [0, 0],
      alleyOops: [0, 0],
      powerShots: [0, 0],
      fireActivations: [0, 0],
    };
  }

  private hasCheat(id: CheatCodeId): boolean {
    return this.config.cheats.has(id);
  }

  private initRoster(): void {
    const teamA = TEAMS[this.config.teamAIndex] ?? TEAMS[0];
    const teamB = TEAMS[this.config.teamBIndex] ?? TEAMS[1];
    const noKeepers = this.hasCheat('NO_KEEPERS');
    const permaFire = this.hasCheat('PERMA_FIRE');

    const jerseyNums = [7, 9, 1];
    const defs: [typeof teamA, TeamIndex][] = [
      [teamA, 0],
      [teamB, 1],
    ];

    this.players = [];
    let idCounter = 0;
    for (const [teamDef, teamIdx] of defs) {
      for (let slot = 0; slot < 3; slot++) {
        const isKeeper = slot === 2 && !noKeepers;
        this.players.push({
          id: idCounter++,
          team: teamIdx,
          slotIndex: slot,
          name: teamDef.players[slot],
          jerseyNumber: jerseyNums[slot],
          isKeeper,
          x: 0,
          y: 0,
          z: 0,
          vx: 0,
          vy: 0,
          vz: 0,
          facing: teamIdx === 0 ? 0 : Math.PI,
          turbo: 100,
          onFire: permaFire,
          animState: 'IDLE',
          animTimer: 0,
          stunTimer: 0,
          spinTimer: 0,
          tackleTimer: 0,
          shotCharge: 0,
          hasBall: false,
          turboCooldown: 0,
          pickupCooldown: 0,
          tackleVelX: 0,
          tackleVelZ: 0,
          tacklePower: 1,
          isDiveTackle: false,
          aiCooldown: 0,
          goals: 0,
          knockdowns: 0,
          streakGoals: 0,
          streakKnockdowns: 0,
        });
      }
    }

    this.assignDefaultControllers();
  }

  private assignDefaultControllers(): void {
    if (this.config.mode === '1P_CPU') {
      this.controlledIds = [0, null];
    } else if (this.config.mode === '2P_VS') {
      this.controlledIds = [0, 3];
    } else {
      // 2P_COOP: both humans on Team 0!
      this.controlledIds = [0, 1];
    }
  }

  private positionForKickoff(kickoffTeam: TeamIndex): void {
    const noKeepers = this.hasCheat('NO_KEEPERS');
    const layouts: Record<TeamIndex, [number, number][]> = {
      0: [
        [kickoffTeam === 0 ? -2.2 : -5.2, -3.2],
        [-7.5, 4.0],
        noKeepers ? [-12.0, 0] : [-ARENA.halfLength + 2.4, 0],
      ],
      1: [
        [kickoffTeam === 1 ? 2.2 : 5.2, 3.2],
        [7.5, -4.0],
        noKeepers ? [12.0, 0] : [ARENA.halfLength - 2.4, 0],
      ],
    };

    for (const p of this.players) {
      const [px, pz] = layouts[p.team][p.slotIndex];
      p.x = px;
      p.y = 0;
      p.z = pz;
      p.vx = 0;
      p.vy = 0;
      p.vz = 0;
      p.facing = p.team === 0 ? 0 : Math.PI;
      p.stunTimer = 0;
      p.spinTimer = 0;
      p.tackleTimer = 0;
      p.shotCharge = 0;
      p.pickupCooldown = 0;
      p.hasBall = false;
      p.animState = 'IDLE';
      p.animTimer = 0;
      p.turbo = Math.max(p.turbo, 80);
    }

    this.ball = this.createFreshBall();
    this.ball.onFire = this.hasCheat('PERMA_FIRE');
    this.alleyOopTarget = null;
  }

  startMatch(): void {
    this.resetMatch(this.config);
    this.phase = 'KICKOFF';
    this.kickoffTimer = 0.85;
  }

  resetMatch(nextConfig?: MatchConfig): void {
    if (nextConfig) {
      this.config = {
        ...nextConfig,
        cheats: new Set(nextConfig.cheats),
      };
    }
    this.paused = false;
    this.half = 1;
    this.clockSec = ARENA.halfDurationSec;
    this.lateHitTimer = 0;
    this.kickoffTimer = 0.85;
    this.halftimeTimer = 0;
    this.accumulator = 0;
    this.scores = [0, 0];
    this.teamGoalStreak = [0, 0];
    this.teamFire = [this.hasCheat('PERMA_FIRE'), this.hasCheat('PERMA_FIRE')];
    this.burningGoal = [0, 0];
    this.hitStopRemaining = 0;
    this.slowMoRemaining = 0;
    this.lastScorerName = null;
    this.lastScoringTeam = null;
    this.alleyOopTarget = null;
    this.stats = this.createFreshStats();
    this.pendingEdges = [
      { passPressed: false, shootPressed: false, shootReleased: false, specialPressed: false, alleyOopPressed: false, pausePressed: false },
      { passPressed: false, shootPressed: false, shootReleased: false, specialPressed: false, alleyOopPressed: false, pausePressed: false },
    ];
    this.initRoster();
    this.positionForKickoff(0);
    this.phase = 'KICKOFF';
  }

  setPaused(paused: boolean): void {
    this.paused = paused;
  }

  isPaused(): boolean {
    return this.paused;
  }

  private isTerminalPhase(): boolean {
    return this.phase === 'PRE_GAME' || this.phase === 'POST_MATCH';
  }

  step(dtSec: number, p1Input: InputFrame, p2Input: InputFrame): MatchEvent[] {
    if (this.paused || this.isTerminalPhase()) {
      return [];
    }

    const clampedDt = Math.min(Math.max(dtSec, 0), 0.1);
    const events: MatchEvent[] = [];

    // Latch edge-triggered button presses so sub-16.67ms (>60Hz) frames never drop inputs
    const latch = (slot: 0 | 1, inp: InputFrame) => {
      const e = this.pendingEdges[slot];
      e.passPressed = e.passPressed || inp.passPressed;
      e.shootPressed = e.shootPressed || inp.shootPressed;
      e.shootReleased = e.shootReleased || inp.shootReleased;
      e.specialPressed = e.specialPressed || inp.specialPressed;
      e.alleyOopPressed = e.alleyOopPressed || inp.alleyOopPressed;
      e.pausePressed = e.pausePressed || inp.pausePressed;
    };
    latch(0, p1Input);
    latch(1, p2Input);

    this.accumulator += clampedDt;
    let steps = 0;
    while (this.accumulator >= FIXED_DT && steps < 5) {
      if (this.isTerminalPhase()) {
        break;
      }
      this.accumulator -= FIXED_DT;
      steps++;

      const e0 = this.pendingEdges[0];
      const e1 = this.pendingEdges[1];
      const p1Frame: InputFrame = {
        ...p1Input,
        passPressed: e0.passPressed,
        shootPressed: e0.shootPressed,
        shootReleased: e0.shootReleased,
        specialPressed: e0.specialPressed,
        alleyOopPressed: e0.alleyOopPressed,
        pausePressed: e0.pausePressed,
      };
      const p2Frame: InputFrame = {
        ...p2Input,
        passPressed: e1.passPressed,
        shootPressed: e1.shootPressed,
        shootReleased: e1.shootReleased,
        specialPressed: e1.specialPressed,
        alleyOopPressed: e1.alleyOopPressed,
        pausePressed: e1.pausePressed,
      };

      // Clear latched edges once consumed by a fixedStep
      e0.passPressed = e0.shootPressed = e0.shootReleased = e0.specialPressed = e0.alleyOopPressed = e0.pausePressed = false;
      e1.passPressed = e1.shootPressed = e1.shootReleased = e1.specialPressed = e1.alleyOopPressed = e1.pausePressed = false;

      this.fixedStep(FIXED_DT, p1Frame, p2Frame, events);
    }

    return events;
  }

  private fixedStep(
    rawDt: number,
    p1Input: InputFrame,
    p2Input: InputFrame,
    events: MatchEvent[],
  ): void {
    if (this.phase === 'POST_MATCH' || this.phase === 'PRE_GAME') {
      return;
    }

    // Burn-down goal net flames regardless of hit-stop
    this.burningGoal[0] = Math.max(0, this.burningGoal[0] - rawDt);
    this.burningGoal[1] = Math.max(0, this.burningGoal[1] - rawDt);

    // Hit-stop freeze frame (Blitz impact feel!)
    if (this.hitStopRemaining > 0) {
      this.hitStopRemaining = Math.max(0, this.hitStopRemaining - rawDt);
      return;
    }

    // Slow-mo punch-in for Alley-Oop Bicycle Kicks
    let dt = rawDt;
    if (this.slowMoRemaining > 0) {
      this.slowMoRemaining = Math.max(0, this.slowMoRemaining - rawDt);
      dt = rawDt * 0.35;
    }

    if (this.phase === 'KICKOFF') {
      this.kickoffTimer -= rawDt;
      if (this.kickoffTimer <= 0) {
        this.phase = this.half === 3 ? 'OVERTIME' : 'PLAYING';
        events.push({ type: 'WHISTLE', kind: 'kickoff' });
      }
      return;
    }

    if (this.phase === 'HALFTIME') {
      this.halftimeTimer -= rawDt;
      if (this.halftimeTimer <= 0) {
        this.half = 2;
        this.clockSec = ARENA.halfDurationSec;
        this.positionForKickoff(1);
        this.phase = 'KICKOFF';
        this.kickoffTimer = 0.85;
      }
      return;
    }

    if (this.phase === 'LATE_HIT') {
      this.lateHitTimer -= rawDt;
      this.stepSimulation(dt, p1Input, p2Input, events, true);
      if (this.lateHitTimer <= 0) {
        const concedingTeam: TeamIndex = this.lastScoringTeam === 0 ? 1 : 0;
        this.positionForKickoff(concedingTeam);
        this.phase = 'KICKOFF';
        this.kickoffTimer = 0.85;
      }
      return;
    }

    // Active play (PLAYING or OVERTIME)
    if (this.phase === 'PLAYING') {
      this.clockSec = Math.max(0, this.clockSec - rawDt);
      if (this.clockSec <= 0) {
        if (this.half === 1) {
          this.phase = 'HALFTIME';
          this.halftimeTimer = 2.2;
          events.push({ type: 'HALFTIME' });
          events.push({ type: 'WHISTLE', kind: 'halftime' });
          return;
        }
        // End of Half 2
        if (this.scores[0] === this.scores[1]) {
          this.half = 3;
          this.phase = 'OVERTIME';
          this.positionForKickoff(0);
          events.push({ type: 'OVERTIME' });
          return;
        }
        const winner: TeamIndex = this.scores[0] > this.scores[1] ? 0 : 1;
        this.phase = 'POST_MATCH';
        events.push({ type: 'WHISTLE', kind: 'fulltime' });
        events.push({ type: 'MATCH_END', winner });
        return;
      }
    }

    this.stepSimulation(dt, p1Input, p2Input, events, false);
  }

  private stepSimulation(
    dt: number,
    p1Input: InputFrame,
    p2Input: InputFrame,
    events: MatchEvent[],
    isLateHitWindow: boolean,
  ): void {
    const scoreDiffTeam1 = this.scores[0] - this.scores[1];
    // Subtle arcade rubber-banding for CPU teams
    const team0Rubber = Math.max(0.88, Math.min(1.14, 1 - scoreDiffTeam1 * 0.04));
    const team1Rubber = Math.max(0.88, Math.min(1.14, 1 + scoreDiffTeam1 * 0.04));

    const aiView = {
      players: this.players,
      ball: this.ball,
      alleyOopTarget: this.alleyOopTarget,
      phase: this.phase,
    };

    const inputs: InputFrame[] = this.players.map((p, idx) => {
      if (p.id === this.controlledIds[0]) return p1Input;
      if (this.controlledIds[1] !== null && p.id === this.controlledIds[1]) return p2Input;
      return computeAiInput(idx, aiView, p.team === 0 ? team0Rubber : team1Rubber);
    });

    // Update each player
    for (let i = 0; i < this.players.length; i++) {
      this.updatePlayer(this.players[i], inputs[i], dt, events, isLateHitWindow);
    }

    // Resolve active Blitz tackle collisions
    this.resolveTackles(events, isLateHitWindow);

    // Update ball physics & rebounds
    this.updateBall(dt, events, isLateHitWindow);

    // Update alley-oop catch readiness
    this.updateAlleyOopStatus();

    // Sync ball fire state
    if (this.hasCheat('PERMA_FIRE')) {
      this.ball.onFire = true;
    } else if (this.ball.ownerId !== null) {
      const owner = this.players[this.ball.ownerId];
      this.ball.onFire = owner.onFire || this.teamFire[owner.team];
    }
  }

  private getTeamDef(team: TeamIndex) {
    const idx = team === 0 ? this.config.teamAIndex : this.config.teamBIndex;
    return TEAMS[idx] ?? TEAMS[0];
  }

  private getHumanSlotForPlayer(playerId: number): 0 | 1 | null {
    if (this.controlledIds[0] === playerId) return 0;
    if (this.controlledIds[1] === playerId) return 1;
    return null;
  }

  private switchControlledPlayer(humanSlot: 0 | 1, team: TeamIndex, preferId?: number): void {
    const otherHumanId = this.controlledIds[humanSlot === 0 ? 1 : 0];
    const candidates = this.players.filter(
      (p) => p.team === team && !p.isKeeper && p.id !== otherHumanId,
    );
    if (candidates.length === 0) return;

    if (preferId !== undefined && candidates.some((c) => c.id === preferId)) {
      this.controlledIds[humanSlot] = preferId;
      return;
    }

    const currentId = this.controlledIds[humanSlot];
    const otherCandidates = candidates.filter((c) => c.id !== currentId);
    if (otherCandidates.length === 0) return;

    // Pick closest candidate to the ball
    otherCandidates.sort(
      (a, b) =>
        Math.hypot(a.x - this.ball.x, a.z - this.ball.z) -
        Math.hypot(b.x - this.ball.x, b.z - this.ball.z),
    );
    this.controlledIds[humanSlot] = otherCandidates[0].id;
  }

  private updatePlayer(
    p: InternalPlayer,
    input: InputFrame,
    dt: number,
    events: MatchEvent[],
    isLateHitWindow: boolean,
  ): void {
    const teamDef = this.getTeamDef(p.team);
    const infTurbo = this.hasCheat('INF_TURBO') || p.onFire || this.teamFire[p.team];
    const hyperBlitz = this.hasCheat('HYPER_BLITZ');
    const grav = hyperBlitz ? HYPER_GRAVITY : GRAVITY;

    p.animTimer += dt;
    p.pickupCooldown = Math.max(0, p.pickupCooldown - dt);
    p.aiCooldown = Math.max(0, p.aiCooldown - dt);
    p.turboCooldown = Math.max(0, p.turboCooldown - dt);

    if (p.spinTimer > 0) {
      p.spinTimer = Math.max(0, p.spinTimer - dt);
    }

    // Knocked down tumble physics
    if (p.stunTimer > 0) {
      p.stunTimer = Math.max(0, p.stunTimer - dt);
      p.x += p.vx * dt;
      p.z += p.vz * dt;
      p.y += p.vy * dt;
      if (p.y > 0) {
        p.vy -= grav * dt;
      } else {
        p.y = 0;
        p.vy = 0;
        p.vx *= Math.pow(0.08, dt);
        p.vz *= Math.pow(0.08, dt);
      }
      this.clampPlayerToArena(p);
      p.animState = 'KNOCKED_DOWN';
      p.shotCharge = 0;
      if (p.stunTimer <= 0) {
        p.animState = 'IDLE';
      }
      return;
    }

    // Active Blitz Tackle / Flying Dive lunge
    if (p.tackleTimer > 0) {
      p.tackleTimer = Math.max(0, p.tackleTimer - dt);
      p.x += p.tackleVelX * dt;
      p.z += p.tackleVelZ * dt;
      p.vx = p.tackleVelX;
      p.vz = p.tackleVelZ;
      p.tackleVelX *= Math.pow(0.18, dt);
      p.tackleVelZ *= Math.pow(0.18, dt);
      this.clampPlayerToArena(p);
      p.animState = p.isDiveTackle ? 'DIVE' : 'TACKLE';
      return;
    }

    // Bicycle kick airborne animation follow-through
    if (p.animState === 'BICYCLE' && p.animTimer < 0.55) {
      p.x += p.vx * dt * 0.5;
      p.z += p.vz * dt * 0.5;
      p.y = Math.max(0, Math.sin((p.animTimer / 0.55) * Math.PI) * 1.45);
      this.clampPlayerToArena(p);
      return;
    } else if (p.y > 0) {
      p.y = Math.max(0, p.y - 8 * dt);
    }

    // Movement & Turbo
    const speedStat = 0.88 + (teamDef.stats.speed / 10) * 0.22;
    const baseSpeed = (p.isKeeper ? 9.6 : 10.6) * speedStat;
    const moveMag = Math.hypot(input.moveX, input.moveY);
    const wantsTurbo = input.turbo && moveMag > 0.1 && (infTurbo || p.turbo > 2);

    let speed = baseSpeed;
    if (wantsTurbo) {
      speed *= 1.48;
      if (!infTurbo) {
        const drain = 34 - teamDef.stats.turbo * 0.9;
        p.turbo = Math.max(0, p.turbo - drain * dt);
        p.turboCooldown = 0.35;
      }
    } else if (p.turboCooldown <= 0) {
      const regen = 24 + teamDef.stats.turbo * 0.8;
      p.turbo = Math.min(100, p.turbo + regen * dt);
    }
    if (infTurbo) {
      p.turbo = 100;
    }
    if (p.onFire || this.teamFire[p.team]) {
      speed *= 1.18;
    }
    if (p.hasBall) {
      speed *= 0.94;
    }
    if (p.spinTimer > 0) {
      speed *= 1.25;
    }

    p.vx = input.moveX * speed;
    p.vz = input.moveY * speed;
    p.x += p.vx * dt;
    p.z += p.vz * dt;
    this.clampPlayerToArena(p);

    if (moveMag > 0.15) {
      p.facing = Math.atan2(input.moveY, input.moveX);
    }

    if (p.spinTimer > 0) {
      p.animState = 'SPIN';
    } else if (moveMag > 0.15) {
      p.animState = wantsTurbo ? 'TURBO_RUN' : 'RUN';
    } else {
      p.animState = isLateHitWindow && this.lastScoringTeam === p.team ? 'CELEBRATE' : 'IDLE';
    }

    // Actions while possessing ball (disabled during LATE_HIT so late-hit tackles work freely!)
    if (p.hasBall && !isLateHitWindow) {
      // Spin Juke (Offense Special)
      if (input.specialPressed && (infTurbo || p.turbo >= 24)) {
        if (!infTurbo) {
          p.turbo = Math.max(0, p.turbo - 24);
          p.turboCooldown = 0.4;
        }
        p.spinTimer = 0.42;
        p.animState = 'SPIN';
        p.animTimer = 0;
        p.aiCooldown = 0.65;
        events.push({ type: 'SPIN_JUKE', team: p.team, x: p.x, y: 0.9, z: p.z });
      }

      // Alley-Oop Lob (dedicated button OR Turbo + Pass)
      if (input.alleyOopPressed || (input.turbo && input.passPressed)) {
        this.executeAlleyOopLob(p, events);
        return;
      }

      // Ground Pass
      if (input.passPressed) {
        this.executePass(p, events);
        return;
      }

      // Charge / Fire Shot
      if (input.shoot) {
        const chargeRate = p.onFire || this.teamFire[p.team] ? 2.4 : 1.85;
        p.shotCharge = Math.min(1, p.shotCharge + chargeRate * dt);
        if (p.shotCharge >= 1) {
          this.executeShot(p, input, events);
        }
      } else if (input.shootReleased && p.shotCharge > 0) {
        this.executeShot(p, input, events);
      } else if (input.shootPressed) {
        p.shotCharge = 0.18;
      }
      return;
    }

    // Off-ball / Defense actions
    p.shotCharge = 0;

    // Aerial Alley-Oop Bicycle Volley check!
    if (!isLateHitWindow && input.shootPressed && this.canExecuteAlleyOopVolley(p)) {
      this.executeAlleyOopVolley(p, input, events);
      return;
    }

    // Player Switch on Defense/Loose Ball
    if (input.passPressed) {
      const slot = this.getHumanSlotForPlayer(p.id);
      if (slot !== null && this.config.mode !== '2P_COOP') {
        this.switchControlledPlayer(slot, p.team);
      }
    }

    // Blitz Tackle (X / Square) or Flying Dive Tackle (B / Circle)
    if (input.shootPressed || input.specialPressed) {
      const isDive = input.specialPressed;
      const lungeSpeed = (isDive ? 23.5 : 19.0) * (wantsTurbo ? 1.18 : 1.0);
      const dirX = moveMag > 0.15 ? input.moveX / moveMag : Math.cos(p.facing);
      const dirZ = moveMag > 0.15 ? input.moveY / moveMag : Math.sin(p.facing);
      p.facing = Math.atan2(dirZ, dirX);
      p.tackleVelX = dirX * lungeSpeed;
      p.tackleVelZ = dirZ * lungeSpeed;
      p.tackleTimer = isDive ? 0.42 : 0.30;
      p.isDiveTackle = isDive;
      p.tacklePower = (isDive ? 1.35 : 1.0) * (wantsTurbo ? 1.2 : 1.0) * (0.85 + teamDef.stats.tackle * 0.03);
      p.animState = isDive ? 'DIVE' : 'TACKLE';
      p.animTimer = 0;
      p.aiCooldown = 0.75;
    }
  }

  private canExecuteAlleyOopVolley(p: InternalPlayer): boolean {
    if (this.ball.ownerId !== null) return false;
    if (this.ball.y <= 0.9) return false;
    const dist = Math.hypot(this.ball.x - p.x, this.ball.z - p.z);
    return dist <= 4.0;
  }

  private executePass(p: InternalPlayer, events: MatchEvent[]): void {
    const teammates = this.players.filter(
      (t) => t.team === p.team && t.id !== p.id && !t.isKeeper && t.stunTimer <= 0,
    );

    let dirX = Math.cos(p.facing);
    let dirZ = Math.sin(p.facing);
    let target: InternalPlayer | null = null;

    if (teammates.length > 0) {
      teammates.sort(
        (a, b) =>
          Math.hypot(a.x - p.x, a.z - p.z) - Math.hypot(b.x - p.x, b.z - p.z),
      );
      target = teammates[0];
      const leadX = target.x + target.vx * 0.25;
      const leadZ = target.z + target.vz * 0.25;
      const dx = leadX - p.x;
      const dz = leadZ - p.z;
      const len = Math.hypot(dx, dz) || 1;
      dirX = dx / len;
      dirZ = dz / len;
    }

    p.hasBall = false;
    p.pickupCooldown = 0.24;
    p.shotCharge = 0;
    p.aiCooldown = 0.45;
    this.ball.ownerId = null;
    this.ball.vx = dirX * 22.5;
    this.ball.vy = 1.6;
    this.ball.vz = dirZ * 22.5;
    this.ball.isAlleyOop = false;
    this.ball.isPowerShot = false;
    this.ball.curveForce = 0;
    this.ball.lastTouchTeam = p.team;
    this.ball.lastTouchPlayerId = p.id;

    const slot = this.getHumanSlotForPlayer(p.id);
    if (slot !== null && target && this.config.mode !== '2P_COOP') {
      this.switchControlledPlayer(slot, p.team, target.id);
    }

    events.push({ type: 'PASS', team: p.team, x: p.x, y: 0.6, z: p.z });
  }

  private executeAlleyOopLob(p: InternalPlayer, events: MatchEvent[]): void {
    const attackDir = p.team === 0 ? 1 : -1;
    const teammates = this.players.filter(
      (t) => t.team === p.team && t.id !== p.id && !t.isKeeper && t.stunTimer <= 0,
    );

    let targetX = Math.max(-ARENA.halfLength + 3, Math.min(ARENA.halfLength - 3, p.x + attackDir * 10));
    let targetZ = p.z * 0.5;
    let receiver: InternalPlayer | null = null;

    if (teammates.length > 0) {
      teammates.sort(
        (a, b) =>
          (b.x - p.x) * attackDir - (a.x - p.x) * attackDir,
      );
      receiver = teammates[0];
      targetX = Math.max(
        -ARENA.halfLength + 3.5,
        Math.min(ARENA.halfLength - 3.5, receiver.x + attackDir * 3.5 + receiver.vx * 0.35),
      );
      targetZ = Math.max(
        -ARENA.halfWidth + 2.5,
        Math.min(ARENA.halfWidth - 2.5, receiver.z + receiver.vz * 0.35),
      );
    }

    const flightTime = 0.88;
    const dx = targetX - this.ball.x;
    const dz = targetZ - this.ball.z;
    const grav = this.hasCheat('HYPER_BLITZ') ? HYPER_GRAVITY : GRAVITY;

    p.hasBall = false;
    p.pickupCooldown = 0.3;
    p.shotCharge = 0;
    p.aiCooldown = 0.7;

    this.ball.ownerId = null;
    this.ball.vx = dx / flightTime;
    this.ball.vz = dz / flightTime;
    this.ball.vy = Math.max(9.5, 0.5 * grav * flightTime + 0.6);
    this.ball.isAlleyOop = true;
    this.ball.isPowerShot = false;
    this.ball.curveForce = 0;
    this.ball.lastTouchTeam = p.team;
    this.ball.lastTouchPlayerId = p.id;

    if (receiver) {
      this.alleyOopTarget = {
        x: targetX,
        z: targetZ,
        receiverId: receiver.id,
        team: p.team,
        readyToShoot: false,
      };
      const slot = this.getHumanSlotForPlayer(p.id);
      if (slot !== null && this.config.mode !== '2P_COOP') {
        this.switchControlledPlayer(slot, p.team, receiver.id);
      }
    } else {
      this.alleyOopTarget = null;
    }

    events.push({ type: 'ALLEY_OOP_LAUNCH', team: p.team, x: p.x, y: 1.0, z: p.z });
  }

  private executeAlleyOopVolley(p: InternalPlayer, input: InputFrame, events: MatchEvent[]): void {
    const attackDir = p.team === 0 ? 1 : -1;
    const goalX = attackDir * ARENA.halfLength;
    const aimZ =
      Math.abs(input.moveY) > 0.15
        ? input.moveY * (ARENA.goalHalfWidth - 0.5)
        : (p.z >= 0 ? -1.9 : 1.9);

    const dx = goalX - this.ball.x;
    const dz = aimZ - this.ball.z;
    const len = Math.hypot(dx, dz) || 1;
    const power = 43.0;

    p.animState = 'BICYCLE';
    p.animTimer = 0;
    p.facing = Math.atan2(dz, dx);
    p.pickupCooldown = 0.35;

    this.ball.ownerId = null;
    this.ball.vx = (dx / len) * power;
    this.ball.vz = (dz / len) * power;
    this.ball.vy = Math.max(1.2, (2.1 - this.ball.y) * 2.5);
    this.ball.onFire = true;
    this.ball.isAlleyOop = true;
    this.ball.isPowerShot = true;
    this.ball.curveForce = (p.z >= 0 ? -1 : 1) * 7.5;
    this.ball.lastTouchTeam = p.team;
    this.ball.lastTouchPlayerId = p.id;
    this.alleyOopTarget = null;
    this.slowMoRemaining = 0.28;
    this.stats.alleyOops[p.team]++;

    events.push({
      type: 'ALLEY_OOP_VOLLEY',
      team: p.team,
      x: this.ball.x,
      y: this.ball.y,
      z: this.ball.z,
    });
  }

  private executeShot(p: InternalPlayer, input: InputFrame, events: MatchEvent[]): void {
    const teamDef = this.getTeamDef(p.team);
    const attackDir = p.team === 0 ? 1 : -1;
    const goalX = attackDir * ARENA.halfLength;
    const aimZ =
      Math.abs(input.moveY) > 0.15
        ? input.moveY * (ARENA.goalHalfWidth - 0.35)
        : Math.max(-2.6, Math.min(2.6, -p.z * 0.35));

    const dx = goalX - p.x;
    const dz = aimZ - p.z;
    const len = Math.hypot(dx, dz) || 1;
    const charge = Math.max(0.15, Math.min(1, p.shotCharge));
    const isFire = p.onFire || this.teamFire[p.team] || this.hasCheat('PERMA_FIRE');
    const isPower = charge >= 0.42 || input.turbo || isFire;

    const powerStat = 0.9 + (teamDef.stats.power / 10) * 0.24;
    const speed = (24 + charge * 15) * powerStat * (isFire ? 1.2 : 1.0);

    p.hasBall = false;
    p.pickupCooldown = 0.28;
    p.shotCharge = 0;
    p.facing = Math.atan2(dz, dx);

    this.ball.ownerId = null;
    this.ball.vx = (dx / len) * speed;
    this.ball.vz = (dz / len) * speed;
    this.ball.vy = 2.8 + charge * 3.4;
    this.ball.isAlleyOop = false;
    this.ball.isPowerShot = isPower;
    this.ball.onFire = isFire;
    this.ball.curveForce = isPower ? input.moveY * 6.5 : 0;
    this.ball.lastTouchTeam = p.team;
    this.ball.lastTouchPlayerId = p.id;

    if (isPower) {
      this.stats.powerShots[p.team]++;
      events.push({
        type: 'POWER_SHOT',
        team: p.team,
        x: this.ball.x,
        y: this.ball.y,
        z: this.ball.z,
        isOnFire: isFire,
      });
    } else {
      events.push({ type: 'PASS', team: p.team, x: this.ball.x, y: 0.6, z: this.ball.z });
    }
  }

  private resolveTackles(events: MatchEvent[], isLateHitWindow: boolean): void {
    const hyper = this.hasCheat('HYPER_BLITZ');
    const hitRadius = 1.65;

    for (const attacker of this.players) {
      if (attacker.tackleTimer <= 0 || attacker.stunTimer > 0) continue;

      for (const victim of this.players) {
        if (victim.team === attacker.team) continue;
        if (victim.stunTimer > 0) continue;
        // Spin juke invulnerability!
        if (victim.spinTimer > 0) continue;

        const dist = Math.hypot(victim.x - attacker.x, victim.z - attacker.z);
        if (dist <= hitRadius) {
          const dx = victim.x - attacker.x;
          const dz = victim.z - attacker.z;
          const len = Math.hypot(dx, dz) || 1;
          const launchMult = (hyper ? 2.0 : 1.0) * attacker.tacklePower;

          victim.stunTimer = victim.isKeeper ? 1.15 : 1.38;
          victim.animState = 'KNOCKED_DOWN';
          victim.animTimer = 0;
          victim.vx = (dx / len) * 12.5 * launchMult;
          victim.vz = (dz / len) * 12.5 * launchMult;
          victim.vy = (hyper ? 11.2 : 6.4) * Math.min(1.4, attacker.tacklePower);
          victim.shotCharge = 0;

          if (victim.hasBall) {
            victim.hasBall = false;
            victim.pickupCooldown = 0.6;
            this.ball.ownerId = null;
            this.ball.vx = (dx / len) * 7.5 + (Math.random() - 0.5) * 3;
            this.ball.vz = (dz / len) * 7.5 + (Math.random() - 0.5) * 3;
            this.ball.vy = 5.4;
            this.ball.isPowerShot = false;
            this.ball.isAlleyOop = false;
          }

          attacker.tackleTimer = 0;
          attacker.knockdowns++;
          attacker.streakKnockdowns++;
          this.stats.knockdowns[attacker.team]++;
          this.hitStopRemaining = ARENA.hitStopSec;

          // 1 goal + 2 knockdowns without conceding ignites Player On Fire!
          if (
            !isLateHitWindow &&
            !attacker.onFire &&
            attacker.streakGoals >= 1 &&
            attacker.streakKnockdowns >= 2
          ) {
            attacker.onFire = true;
            this.stats.fireActivations[attacker.team]++;
            events.push({
              type: 'ON_FIRE',
              team: attacker.team,
              playerName: attacker.name,
            });
          }

          events.push({
            type: isLateHitWindow ? 'LATE_HIT' : 'TACKLE_HIT',
            attackerTeam: attacker.team,
            victimId: victim.id,
            x: (attacker.x + victim.x) * 0.5,
            y: 1.0,
            z: (attacker.z + victim.z) * 0.5,
            power: launchMult,
          });
          break;
        }
      }
    }
  }

  private updateBall(dt: number, events: MatchEvent[], isLateHitWindow: boolean): void {
    const grav = this.hasCheat('HYPER_BLITZ') ? HYPER_GRAVITY : GRAVITY;

    if (this.ball.ownerId !== null) {
      const owner = this.players[this.ball.ownerId];
      if (!owner || owner.stunTimer > 0) {
        if (owner) owner.hasBall = false;
        this.ball.ownerId = null;
      } else {
        const dribbleOffset = 0.92;
        this.ball.x = owner.x + Math.cos(owner.facing) * dribbleOffset;
        this.ball.z = owner.z + Math.sin(owner.facing) * dribbleOffset;
        this.ball.y = ARENA.ballRadius + Math.abs(Math.sin(owner.animTimer * 12)) * 0.14;
        this.ball.vx = owner.vx;
        this.ball.vy = 0;
        this.ball.vz = owner.vz;
        this.ball.spinX = owner.vz * 1.4;
        this.ball.spinZ = -owner.vx * 1.4;

        // Dribbling directly across the goal line scores a goal
        const inGoalMouthZ =
          Math.abs(this.ball.z) < ARENA.goalHalfWidth - ARENA.ballRadius * 0.4;
        if (!isLateHitWindow && inGoalMouthZ && Math.abs(this.ball.x) >= ARENA.halfLength) {
          const scoringTeam: TeamIndex = this.ball.x > 0 ? 0 : 1;
          owner.hasBall = false;
          this.ball.ownerId = null;
          this.ball.lastTouchTeam = owner.team;
          this.ball.lastTouchPlayerId = owner.id;
          this.handleGoalScored(scoringTeam, events);
        }
        return;
      }
    }

    // Free ball motion with lateral curve on power shots
    if (this.ball.curveForce !== 0) {
      this.ball.vz += this.ball.curveForce * dt;
      this.ball.curveForce *= Math.pow(0.25, dt);
    }

    this.ball.x += this.ball.vx * dt;
    this.ball.y += this.ball.vy * dt;
    this.ball.z += this.ball.vz * dt;
    this.ball.vy -= grav * dt;

    // Ground bounce
    if (this.ball.y < ARENA.ballRadius) {
      this.ball.y = ARENA.ballRadius;
      if (Math.abs(this.ball.vy) > 2.2) {
        this.ball.vy = -this.ball.vy * 0.62;
      } else {
        this.ball.vy = 0;
        this.ball.isAlleyOop = false;
        this.alleyOopTarget = null;
      }
      const friction = this.hasCheat('SUPER_RAIN') ? 0.42 : 0.25;
      this.ball.vx *= Math.pow(friction, dt);
      this.ball.vz *= Math.pow(friction, dt);
      this.ball.isPowerShot = Math.hypot(this.ball.vx, this.ball.vz) > 24;
    }

    this.ball.spinX = this.ball.vz * 1.2;
    this.ball.spinZ = -this.ball.vx * 1.2;

    // Sideline dasher-board rebounds
    const maxZ = ARENA.halfWidth - ARENA.ballRadius;
    if (this.ball.z > maxZ) {
      this.ball.z = maxZ;
      this.ball.vz = -Math.abs(this.ball.vz) * 0.82;
    } else if (this.ball.z < -maxZ) {
      this.ball.z = -maxZ;
      this.ball.vz = Math.abs(this.ball.vz) * 0.82;
    }

    // End walls & Goals
    const inGoalMouthZ = Math.abs(this.ball.z) < ARENA.goalHalfWidth - ARENA.ballRadius * 0.4;
    const underCrossbar = this.ball.y < ARENA.goalHeight - ARENA.ballRadius * 0.3;

    // Check goalpost metallic clang!
    const nearGoalLine = Math.abs(Math.abs(this.ball.x) - ARENA.halfLength) < 0.7;
    if (
      nearGoalLine &&
      Math.abs(Math.abs(this.ball.z) - ARENA.goalHalfWidth) < 0.45 &&
      this.ball.y <= ARENA.goalHeight + 0.35
    ) {
      this.ball.vx = -this.ball.vx * 0.78;
      this.ball.vz += (this.ball.z >= 0 ? 1 : -1) * 4.5;
      events.push({ type: 'POST_HIT', x: this.ball.x, y: this.ball.y, z: this.ball.z });
    }

    if (this.ball.x > ARENA.halfLength) {
      if (inGoalMouthZ && underCrossbar) {
        if (!isLateHitWindow) {
          this.handleGoalScored(0, events);
        }
        // Keep ball inside net depth
        this.ball.x = Math.min(this.ball.x, ARENA.halfLength + ARENA.goalDepth - ARENA.ballRadius);
        this.ball.vx *= 0.65;
        this.ball.vz *= 0.7;
      } else {
        this.ball.x = ARENA.halfLength - ARENA.ballRadius;
        this.ball.vx = -Math.abs(this.ball.vx) * 0.82;
      }
    } else if (this.ball.x < -ARENA.halfLength) {
      if (inGoalMouthZ && underCrossbar) {
        if (!isLateHitWindow) {
          this.handleGoalScored(1, events);
        }
        this.ball.x = Math.max(this.ball.x, -ARENA.halfLength - ARENA.goalDepth + ARENA.ballRadius);
        this.ball.vx *= 0.65;
        this.ball.vz *= 0.7;
      } else {
        this.ball.x = -ARENA.halfLength + ARENA.ballRadius;
        this.ball.vx = Math.abs(this.ball.vx) * 0.82;
      }
    }

    // Loose-ball pickup & Goalkeeper saves (only outside LATE_HIT)
    if (isLateHitWindow) return;

    for (const p of this.players) {
      if (p.stunTimer > 0 || p.pickupCooldown > 0) continue;
      const dist = Math.hypot(this.ball.x - p.x, this.ball.z - p.z);
      const reachY = p.isKeeper ? 2.45 : 1.35;
      const reachXZ = p.isKeeper ? 1.55 : 1.12;

      if (dist <= reachXZ && this.ball.y <= reachY) {
        const ballSpeed = Math.hypot(this.ball.vx, this.ball.vz);

        // Keeper deflect/save logic on blazing shots
        if (p.isKeeper && ballSpeed > 22 && this.ball.lastTouchTeam !== p.team) {
          if (this.ball.onFire && ballSpeed > 33) {
            // Flaming super rocket knocks the keeper backward!
            p.stunTimer = 0.8;
            p.animState = 'KNOCKED_DOWN';
            p.vx = Math.sign(this.ball.vx) * 9;
            this.ball.vx *= 0.78;
            continue;
          }
          // Keeper makes a save!
          const clearDir = p.team === 0 ? 1 : -1;
          this.ball.vx = clearDir * 14;
          this.ball.vz = (this.ball.z >= 0 ? 1 : -1) * 7;
          this.ball.vy = 4.2;
          this.ball.isPowerShot = false;
          this.ball.isAlleyOop = false;
          this.ball.lastTouchTeam = p.team;
          this.ball.lastTouchPlayerId = p.id;
          p.pickupCooldown = 0.35;
          events.push({ type: 'SAVE', team: p.team, x: p.x, y: 1.2, z: p.z });
          return;
        }

        // Don't auto-grab a high alley-oop pass so the receiver can bicycle-kick it!
        if (this.ball.isAlleyOop && this.ball.y > 0.95) {
          continue;
        }

        this.ball.ownerId = p.id;
        this.ball.isPowerShot = false;
        this.ball.isAlleyOop = false;
        this.ball.curveForce = 0;
        this.ball.lastTouchTeam = p.team;
        this.ball.lastTouchPlayerId = p.id;
        this.alleyOopTarget = null;
        p.hasBall = true;
        p.aiCooldown = 0.35;

        // Auto-switch human control in 1P / 2P_VS when a teammate picks up the ball
        if (!p.isKeeper && this.config.mode !== '2P_COOP') {
          if (p.team === 0) {
            this.controlledIds[0] = p.id;
          } else if (this.config.mode === '2P_VS') {
            this.controlledIds[1] = p.id;
          }
        }
        return;
      }
    }
  }

  private updateAlleyOopStatus(): void {
    if (!this.alleyOopTarget) return;
    if (this.ball.ownerId !== null || !this.ball.isAlleyOop) {
      this.alleyOopTarget = null;
      return;
    }
    const receiver = this.players[this.alleyOopTarget.receiverId];
    if (!receiver || receiver.stunTimer > 0) {
      this.alleyOopTarget = null;
      return;
    }
    const dist = Math.hypot(this.ball.x - receiver.x, this.ball.z - receiver.z);
    this.alleyOopTarget = {
      ...this.alleyOopTarget,
      readyToShoot: this.ball.y > 0.9 && dist <= 4.0,
    };
  }

  private handleGoalScored(scoringTeam: TeamIndex, events: MatchEvent[]): void {
    const defendingTeam: TeamIndex = scoringTeam === 0 ? 1 : 0;
    const isAlleyOopGoal = this.ball.isAlleyOop;
    const scorer =
      this.ball.lastTouchPlayerId !== null &&
      this.players[this.ball.lastTouchPlayerId]?.team === scoringTeam
        ? this.players[this.ball.lastTouchPlayerId]
        : this.players.find((p) => p.team === scoringTeam && !p.isKeeper) ?? this.players[0];

    this.scores[scoringTeam]++;
    this.stats.goals[scoringTeam]++;
    scorer.goals++;
    scorer.streakGoals++;
    this.teamGoalStreak[scoringTeam]++;
    this.teamGoalStreak[defendingTeam] = 0;

    // Extinguish opposing team's fire (unless PERMA_FIRE)
    if (!this.hasCheat('PERMA_FIRE')) {
      this.teamFire[defendingTeam] = false;
      for (const p of this.players) {
        if (p.team === defendingTeam) {
          p.onFire = false;
          p.streakGoals = 0;
          p.streakKnockdowns = 0;
        }
      }
    }

    const wasOnFire = scorer.onFire || this.teamFire[scoringTeam] || this.ball.onFire;
    if (wasOnFire) {
      this.burningGoal[defendingTeam] = 4.2;
    }

    this.lastScorerName = scorer.name;
    this.lastScoringTeam = scoringTeam;
    this.alleyOopTarget = null;

    events.push({
      type: 'GOAL',
      team: scoringTeam,
      scorerName: scorer.name,
      isOnFire: wasOnFire,
      isAlleyOop: isAlleyOopGoal,
      x: this.ball.x,
      y: this.ball.y,
      z: this.ball.z,
    });

    // Check ON FIRE (2 consecutive goals by same player) & TEAM FIRE (3 consecutive team goals)
    if (!scorer.onFire && scorer.streakGoals >= 2) {
      scorer.onFire = true;
      this.stats.fireActivations[scoringTeam]++;
      events.push({ type: 'ON_FIRE', team: scoringTeam, playerName: scorer.name });
    }
    if (!this.teamFire[scoringTeam] && this.teamGoalStreak[scoringTeam] >= 3) {
      this.teamFire[scoringTeam] = true;
      for (const p of this.players) {
        if (p.team === scoringTeam && !p.isKeeper) {
          p.onFire = true;
        }
      }
      this.stats.fireActivations[scoringTeam]++;
      events.push({
        type: 'TEAM_FIRE',
        team: scoringTeam,
        teamName: this.getTeamDef(scoringTeam).name,
      });
    }

    // Golden Goal Overtime ends immediately on goal!
    if (this.phase === 'OVERTIME') {
      this.phase = 'POST_MATCH';
      events.push({ type: 'MATCH_END', winner: scoringTeam });
      return;
    }

    // Enter 2.5s LATE HIT window!
    this.phase = 'LATE_HIT';
    this.lateHitTimer = ARENA.lateHitSec;
  }

  private clampPlayerToArena(p: InternalPlayer): void {
    const limX = ARENA.halfLength - ARENA.playerRadius;
    const limZ = ARENA.halfWidth - ARENA.playerRadius;
    if (p.x > limX) p.x = limX;
    if (p.x < -limX) p.x = -limX;
    if (p.z > limZ) p.z = limZ;
    if (p.z < -limZ) p.z = -limZ;
  }

  getSnapshot(): MatchSnapshot {
    return {
      mode: this.config.mode,
      phase: this.phase,
      half: this.half,
      clockSec: this.clockSec,
      lateHitTimer: this.lateHitTimer,
      kickoffTimer: this.kickoffTimer,
      halftimeTimer: this.halftimeTimer,
      scores: [this.scores[0], this.scores[1]],
      teamIndices: [this.config.teamAIndex, this.config.teamBIndex],
      teamFire: [this.teamFire[0], this.teamFire[1]],
      burningGoal: [this.burningGoal[0], this.burningGoal[1]],
      controlledIds: [this.controlledIds[0], this.controlledIds[1]],
      players: this.players.map((p) => ({
        id: p.id,
        team: p.team,
        slotIndex: p.slotIndex,
        name: p.name,
        jerseyNumber: p.jerseyNumber,
        isKeeper: p.isKeeper,
        x: p.x,
        y: p.y,
        z: p.z,
        vx: p.vx,
        vy: p.vy,
        vz: p.vz,
        facing: p.facing,
        turbo: p.turbo,
        onFire: p.onFire,
        animState: p.animState,
        animTimer: p.animTimer,
        stunTimer: p.stunTimer,
        spinTimer: p.spinTimer,
        shotCharge: p.shotCharge,
        hasBall: p.hasBall,
        goals: p.goals,
        knockdowns: p.knockdowns,
      })),
      ball: {
        x: this.ball.x,
        y: this.ball.y,
        z: this.ball.z,
        vx: this.ball.vx,
        vy: this.ball.vy,
        vz: this.ball.vz,
        spinX: this.ball.spinX,
        spinZ: this.ball.spinZ,
        ownerId: this.ball.ownerId,
        onFire: this.ball.onFire,
        isAlleyOop: this.ball.isAlleyOop,
        isPowerShot: this.ball.isPowerShot,
        lastTouchTeam: this.ball.lastTouchTeam,
      },
      alleyOopTarget: this.alleyOopTarget ? { ...this.alleyOopTarget } : null,
      activeCheats: [...this.config.cheats],
      hitStopRemaining: this.hitStopRemaining,
      slowMoRemaining: this.slowMoRemaining,
      lastScorerName: this.lastScorerName,
      lastScoringTeam: this.lastScoringTeam,
      stats: {
        goals: [...this.stats.goals] as [number, number],
        knockdowns: [...this.stats.knockdowns] as [number, number],
        alleyOops: [...this.stats.alleyOops] as [number, number],
        powerShots: [...this.stats.powerShots] as [number, number],
        fireActivations: [...this.stats.fireActivations] as [number, number],
      },
    };
  }

  // Test helpers for deterministic simulation assertions
  _debugSetBall(partial: Partial<InternalBall>): void {
    if (this.ball.ownerId !== null && partial.ownerId !== this.ball.ownerId) {
      const prev = this.players[this.ball.ownerId];
      if (prev) prev.hasBall = false;
    }
    Object.assign(this.ball, partial);
    if (this.ball.ownerId !== null) {
      const next = this.players[this.ball.ownerId];
      if (next) next.hasBall = true;
    }
  }

  _debugSetPlayer(id: number, partial: Partial<InternalPlayer>): void {
    const p = this.players[id];
    if (p) Object.assign(p, partial);
  }

  _debugSetControlled(slot: 0 | 1, id: number): void {
    this.controlledIds[slot] = id;
  }

  _debugSetClock(clockSec: number, half: 1 | 2 | 3): void {
    this.clockSec = clockSec;
    this.half = half;
  }
}
