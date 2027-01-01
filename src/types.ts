export type GameMode = '1P_CPU' | '2P_VS' | '2P_COOP';
export type GraphicsQuality = 'ultra' | 'performance';
export type TeamIndex = 0 | 1;

export type CheatCodeId =
  | 'BIG_HEAD'
  | 'PERMA_FIRE'
  | 'INF_TURBO'
  | 'HYPER_BLITZ'
  | 'NO_KEEPERS'
  | 'SUPER_RAIN';

export type MatchPhase =
  | 'PRE_GAME'
  | 'KICKOFF'
  | 'PLAYING'
  | 'LATE_HIT'
  | 'HALFTIME'
  | 'OVERTIME'
  | 'POST_MATCH';

export type PlayerAnimState =
  | 'IDLE'
  | 'RUN'
  | 'TURBO_RUN'
  | 'SPIN'
  | 'TACKLE'
  | 'DIVE'
  | 'BICYCLE'
  | 'KNOCKED_DOWN'
  | 'CELEBRATE';

export interface TeamDef {
  id: string;
  name: string;
  shortName: string;
  tagline: string;
  primaryHex: number;
  accentHex: number;
  keeperHex: number;
  cssPrimary: string;
  cssAccent: string;
  stats: {
    speed: number;
    power: number;
    tackle: number;
    turbo: number;
  };
  players: [string, string, string];
}

export const TEAMS: readonly TeamDef[] = [
  {
    id: 'iron-wolves',
    name: 'IRON WOLVES',
    shortName: 'WLV',
    tagline: 'RELENTLESS STEEL & VOLT',
    primaryHex: 0x1d4ed8,
    accentHex: 0xfacc15,
    keeperHex: 0x0f766e,
    cssPrimary: '#2563eb',
    cssAccent: '#facc15',
    stats: { speed: 8, power: 9, tackle: 9, turbo: 8 },
    players: ['VOLT', 'SLEDGE', 'IRONCLAD'],
  },
  {
    id: 'neon-vipers',
    name: 'NEON VIPERS',
    shortName: 'VPR',
    tagline: 'VENOMOUS TURBO SPEED',
    primaryHex: 0x059669,
    accentHex: 0x34d399,
    keeperHex: 0xca8a04,
    cssPrimary: '#10b981',
    cssAccent: '#a7f3d0',
    stats: { speed: 10, power: 7, tackle: 7, turbo: 10 },
    players: ['STRIKE', 'VIPER', 'FANG'],
  },
  {
    id: 'crimson-titans',
    name: 'CRIMSON TITANS',
    shortName: 'TTN',
    tagline: 'BONE-CRUSHING POWERHOUSE',
    primaryHex: 0xdc2626,
    accentHex: 0xf97316,
    keeperHex: 0x334155,
    cssPrimary: '#ef4444',
    cssAccent: '#fb923c',
    stats: { speed: 7, power: 10, tackle: 10, turbo: 7 },
    players: ['CRUSHER', 'BLAZE', 'ANVIL'],
  },
  {
    id: 'midnight-phantoms',
    name: 'MIDNIGHT PHANTOMS',
    shortName: 'PHT',
    tagline: 'AERIAL ALLEY-OOP ASSASSINS',
    primaryHex: 0x7c3aed,
    accentHex: 0x22d3ee,
    keeperHex: 0xdb2777,
    cssPrimary: '#8b5cf6',
    cssAccent: '#22d3ee',
    stats: { speed: 9, power: 8, tackle: 8, turbo: 9 },
    players: ['SPECTER', 'CYBER', 'SHADE'],
  },
] as const;

export const ARENA = {
  halfLength: 22,
  halfWidth: 13,
  goalHalfWidth: 3.6,
  goalHeight: 3.2,
  goalDepth: 2.6,
  ballRadius: 0.44,
  playerRadius: 0.72,
  halfDurationSec: 90,
  lateHitSec: 2.5,
  hitStopSec: 0.07,
} as const;

export interface InputFrame {
  moveX: number;
  moveY: number;
  turbo: boolean;
  pass: boolean;
  passPressed: boolean;
  shoot: boolean;
  shootPressed: boolean;
  shootReleased: boolean;
  specialPressed: boolean;
  alleyOopPressed: boolean;
  pausePressed: boolean;
}

export function emptyInputFrame(): InputFrame {
  return {
    moveX: 0,
    moveY: 0,
    turbo: false,
    pass: false,
    passPressed: false,
    shoot: false,
    shootPressed: false,
    shootReleased: false,
    specialPressed: false,
    alleyOopPressed: false,
    pausePressed: false,
  };
}

export interface Vec3 {
  x: number;
  y: number;
  z: number;
}

export interface PlayerSnapshot {
  id: number;
  team: TeamIndex;
  slotIndex: number; // 0, 1 outfield; 2 keeper (or 3rd striker when NO_KEEPERS)
  name: string;
  jerseyNumber: number;
  isKeeper: boolean;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  facing: number; // radians, 0 = +X
  turbo: number; // 0..100
  onFire: boolean;
  animState: PlayerAnimState;
  animTimer: number;
  stunTimer: number;
  spinTimer: number;
  shotCharge: number; // 0..1
  hasBall: boolean;
  goals: number;
  knockdowns: number;
}

export interface BallSnapshot {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  spinX: number;
  spinZ: number;
  ownerId: number | null;
  onFire: boolean;
  isAlleyOop: boolean;
  isPowerShot: boolean;
  lastTouchTeam: TeamIndex | null;
}

export interface AlleyOopTarget {
  x: number;
  z: number;
  receiverId: number;
  team: TeamIndex;
  readyToShoot: boolean;
}

export interface MatchStats {
  goals: [number, number];
  knockdowns: [number, number];
  alleyOops: [number, number];
  powerShots: [number, number];
  fireActivations: [number, number];
}

export interface MatchSnapshot {
  mode: GameMode;
  phase: MatchPhase;
  half: 1 | 2 | 3; // 3 = Overtime
  clockSec: number;
  lateHitTimer: number;
  kickoffTimer: number;
  halftimeTimer: number;
  scores: [number, number];
  teamIndices: [number, number];
  teamFire: [boolean, boolean];
  burningGoal: [number, number]; // timer remaining for goal net flames
  controlledIds: [number, number | null]; // [P1 playerId, P2 playerId or null]
  players: PlayerSnapshot[];
  ball: BallSnapshot;
  alleyOopTarget: AlleyOopTarget | null;
  activeCheats: CheatCodeId[];
  hitStopRemaining: number;
  slowMoRemaining: number;
  lastScorerName: string | null;
  lastScoringTeam: TeamIndex | null;
  stats: MatchStats;
}

export type MatchEvent =
  | { type: 'GOAL'; team: TeamIndex; scorerName: string; isOnFire: boolean; isAlleyOop: boolean; x: number; y: number; z: number }
  | { type: 'TACKLE_HIT'; attackerTeam: TeamIndex; victimId: number; x: number; y: number; z: number; power: number }
  | { type: 'LATE_HIT'; attackerTeam: TeamIndex; victimId: number; x: number; y: number; z: number; power: number }
  | { type: 'POWER_SHOT'; team: TeamIndex; x: number; y: number; z: number; isOnFire: boolean }
  | { type: 'ALLEY_OOP_LAUNCH'; team: TeamIndex; x: number; y: number; z: number }
  | { type: 'ALLEY_OOP_VOLLEY'; team: TeamIndex; x: number; y: number; z: number }
  | { type: 'SPIN_JUKE'; team: TeamIndex; x: number; y: number; z: number }
  | { type: 'ON_FIRE'; team: TeamIndex; playerName: string }
  | { type: 'TEAM_FIRE'; team: TeamIndex; teamName: string }
  | { type: 'POST_HIT'; x: number; y: number; z: number }
  | { type: 'PASS'; team: TeamIndex; x: number; y: number; z: number }
  | { type: 'SAVE'; team: TeamIndex; x: number; y: number; z: number }
  | { type: 'HALFTIME' }
  | { type: 'OVERTIME' }
  | { type: 'MATCH_END'; winner: TeamIndex }
  | { type: 'WHISTLE'; kind: 'kickoff' | 'halftime' | 'fulltime' };
