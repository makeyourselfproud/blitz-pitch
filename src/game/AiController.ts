import { ARENA, emptyInputFrame, type InputFrame, type TeamIndex } from '../types';

export interface AiPlayerState {
  id: number;
  team: TeamIndex;
  slotIndex: number;
  isKeeper: boolean;
  x: number;
  y: number;
  z: number;
  vx: number;
  vz: number;
  facing: number;
  turbo: number;
  onFire: boolean;
  stunTimer: number;
  spinTimer: number;
  tackleTimer: number;
  shotCharge: number;
  hasBall: boolean;
  aiCooldown: number;
}

export interface AiMatchView {
  players: readonly AiPlayerState[];
  ball: {
    x: number;
    y: number;
    z: number;
    vx: number;
    vy: number;
    vz: number;
    ownerId: number | null;
    isAlleyOop: boolean;
  };
  alleyOopTarget: {
    x: number;
    z: number;
    receiverId: number;
    team: TeamIndex;
    readyToShoot: boolean;
  } | null;
  phase: string;
}

function clampAxis(v: number): number {
  return Math.max(-1, Math.min(1, v));
}

function steerToward(px: number, pz: number, tx: number, tz: number): [number, number] {
  const dx = tx - px;
  const dz = tz - pz;
  const d = Math.hypot(dx, dz);
  if (d < 0.25) return [0, 0];
  return [clampAxis(dx / d), clampAxis(dz / d)];
}

export function computeAiInput(
  playerIndex: number,
  state: AiMatchView,
  rubberBandFactor: number,
): InputFrame {
  const out = emptyInputFrame();
  const me = state.players[playerIndex];
  if (!me || me.stunTimer > 0) return out;

  const attackDir = me.team === 0 ? 1 : -1;
  const oppGoalX = attackDir * ARENA.halfLength;
  const ownGoalX = -attackDir * ARENA.halfLength;
  const ball = state.ball;

  // Goalkeeper AI
  if (me.isKeeper) {
    if (me.hasBall) {
      // Quickly clear/pass to an open outfield teammate
      out.moveX = attackDir;
      if (me.aiCooldown <= 0) {
        out.pass = true;
        out.passPressed = true;
      }
      return out;
    }

    const creaseX = ownGoalX + attackDir * 2.4;
    const distToBall = Math.hypot(ball.x - me.x, ball.z - me.z);
    const ballInBox = Math.abs(ball.x - ownGoalX) < 7.5 && Math.abs(ball.z) < 6.2;

    if (ball.ownerId === null && ballInBox && distToBall < 6.5 && ball.y < 1.8) {
      const [mx, mz] = steerToward(me.x, me.z, ball.x, ball.z);
      out.moveX = mx;
      out.moveY = mz;
      out.turbo = true;
      return out;
    }

    // Track ball angle along the goal line
    const targetZ = Math.max(-ARENA.goalHalfWidth + 0.5, Math.min(ARENA.goalHalfWidth - 0.5, ball.z * 0.72));
    const [mx, mz] = steerToward(me.x, me.z, creaseX, targetZ);
    out.moveX = mx;
    out.moveY = mz;
    out.turbo = Math.abs(targetZ - me.z) > 1.4;
    return out;
  }

  // During Late Hit celebration, AI playfully chases nearest opponent for late hits
  if (state.phase === 'LATE_HIT') {
    let nearestOpp: AiPlayerState | null = null;
    let bestD = Infinity;
    for (const p of state.players) {
      if (p.team !== me.team && p.stunTimer <= 0) {
        const d = Math.hypot(p.x - me.x, p.z - me.z);
        if (d < bestD) {
          bestD = d;
          nearestOpp = p;
        }
      }
    }
    if (nearestOpp) {
      const [mx, mz] = steerToward(me.x, me.z, nearestOpp.x, nearestOpp.z);
      out.moveX = mx;
      out.moveY = mz;
      out.turbo = true;
      if (bestD < 2.8 && me.aiCooldown <= 0) {
        out.shoot = true;
        out.shootPressed = true;
      }
    }
    return out;
  }

  // Receiving an alley-oop!
  if (
    state.alleyOopTarget &&
    state.alleyOopTarget.receiverId === me.id &&
    ball.ownerId === null
  ) {
    const [mx, mz] = steerToward(me.x, me.z, state.alleyOopTarget.x, state.alleyOopTarget.z);
    out.moveX = mx;
    out.moveY = mz;
    out.turbo = true;
    if (state.alleyOopTarget.readyToShoot) {
      out.shoot = true;
      out.shootPressed = true;
    }
    return out;
  }

  const teamHasBall =
    ball.ownerId !== null && state.players[ball.ownerId]?.team === me.team;

  // Offense with ball
  if (me.hasBall) {
    const distToGoal = Math.hypot(oppGoalX - me.x, -me.z);
    const goalZTarget = me.z >= 0 ? -1.8 : 1.8;
    const [mx, mz] = steerToward(me.x, me.z, oppGoalX, goalZTarget);
    out.moveX = mx;
    out.moveY = mz;
    out.turbo = me.turbo > 25 && (distToGoal > 10 || rubberBandFactor > 1.0);

    // Check closest defender pressure for Spin Juke or Alley-Oop
    let nearestDefDist = Infinity;
    for (const p of state.players) {
      if (p.team !== me.team && !p.isKeeper && p.stunTimer <= 0) {
        const d = Math.hypot(p.x - me.x, p.z - me.z);
        if (d < nearestDefDist) nearestDefDist = d;
      }
    }

    if (nearestDefDist < 2.6 && me.turbo >= 26 && me.aiCooldown <= 0) {
      out.specialPressed = true;
      return out;
    }

    // Shoot when in range
    const shootRange = me.onFire ? 19 : 14.5;
    if (distToGoal < shootRange) {
      if (me.shotCharge < 0.35) {
        out.shoot = true;
        out.shootPressed = me.shotCharge === 0;
      } else {
        out.shoot = false;
        out.shootReleased = true;
      }
      return out;
    }

    // Look for an open forward teammate for an Alley-Oop!
    if (me.aiCooldown <= 0) {
      const teammate = state.players.find(
        (p) =>
          p.team === me.team &&
          p.id !== me.id &&
          !p.isKeeper &&
          p.stunTimer <= 0 &&
          (p.x - me.x) * attackDir > 4.5,
      );
      if (teammate && nearestDefDist < 5.5) {
        out.alleyOopPressed = true;
        return out;
      }
    }

    return out;
  }

  // Off-ball teammate on offense: make dynamic alley-oop attack run!
  if (teamHasBall) {
    const carrier = state.players[ball.ownerId!];
    const targetX = Math.max(
      -ARENA.halfLength + 4,
      Math.min(ARENA.halfLength - 4, carrier.x + attackDir * 9.5),
    );
    const laneZ = carrier.z >= 0 ? -5.8 : 5.8;
    const [mx, mz] = steerToward(me.x, me.z, targetX, laneZ);
    out.moveX = mx;
    out.moveY = mz;
    out.turbo = Math.hypot(targetX - me.x, laneZ - me.z) > 4.5 && me.turbo > 30;
    return out;
  }

  // Loose ball or Defense: determine if I'm the closest outfielder to the ball
  let closestOutfielderId = me.id;
  let closestDist = Math.hypot(ball.x - me.x, ball.z - me.z);
  for (const p of state.players) {
    if (p.team === me.team && !p.isKeeper && p.stunTimer <= 0) {
      const d = Math.hypot(ball.x - p.x, ball.z - p.z);
      if (d < closestDist) {
        closestDist = d;
        closestOutfielderId = p.id;
      }
    }
  }

  if (closestOutfielderId === me.id) {
    const leadX = ball.x + ball.vx * 0.14;
    const leadZ = ball.z + ball.vz * 0.14;
    const [mx, mz] = steerToward(me.x, me.z, leadX, leadZ);
    out.moveX = mx;
    out.moveY = mz;
    out.turbo = closestDist > 3.0 && me.turbo > 18;

    // Attempt Blitz tackle if opponent owns ball and we're in lunge range!
    if (ball.ownerId !== null && state.players[ball.ownerId]?.team !== me.team) {
      const carrier = state.players[ball.ownerId];
      const dCarrier = Math.hypot(carrier.x - me.x, carrier.z - me.z);
      const tackleThreshold = 3.1 * rubberBandFactor;
      if (dCarrier < tackleThreshold && me.aiCooldown <= 0) {
        out.shoot = true;
        out.shootPressed = true;
      }
    }
    return out;
  }

  // Secondary defender: hold mid-defense & guard opponent's open runner
  const defendX = (ball.x + ownGoalX) * 0.52;
  const defendZ = -ball.z * 0.45;
  const [mx, mz] = steerToward(me.x, me.z, defendX, defendZ);
  out.moveX = mx;
  out.moveY = mz;
  out.turbo = Math.hypot(defendX - me.x, defendZ - me.z) > 6 && me.turbo > 40;
  return out;
}
