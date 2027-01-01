import type { CheatCodeId } from '../types';

export interface CheatDefinition {
  id: CheatCodeId;
  digits: readonly [number, number, number];
  name: string;
  description: string;
}

export const CHEAT_CATALOG: readonly CheatDefinition[] = [
  {
    id: 'BIG_HEAD',
    digits: [1, 1, 1],
    name: 'BIG HEAD MODE',
    description: '2.3x oversized arcade heads on every player',
  },
  {
    id: 'PERMA_FIRE',
    digits: [2, 2, 2],
    name: 'PERMANENT ON FIRE',
    description: 'Every player and the ball stay ablaze all match',
  },
  {
    id: 'INF_TURBO',
    digits: [3, 3, 3],
    name: 'INFINITE TURBO',
    description: 'Unlimited sprint, spin jukes, and turbo tackles',
  },
  {
    id: 'HYPER_BLITZ',
    digits: [4, 4, 4],
    name: 'HYPER BLITZ',
    description: '2x tackle launch physics and low-gravity knockdowns',
  },
  {
    id: 'NO_KEEPERS',
    digits: [5, 5, 5],
    name: 'NO GOALKEEPERS',
    description: 'Keepers become 3rd outfield strikers — open-net chaos',
  },
  {
    id: 'SUPER_RAIN',
    digits: [0, 9, 9],
    name: 'SUPER RAINSTORM',
    description: 'Heavy storm rain, slick reflections, and lightning flashes',
  },
] as const;

export function lookupCheat(digits: readonly [number, number, number]): CheatDefinition | null {
  for (const cheat of CHEAT_CATALOG) {
    if (
      cheat.digits[0] === digits[0] &&
      cheat.digits[1] === digits[1] &&
      cheat.digits[2] === digits[2]
    ) {
      return cheat;
    }
  }
  return null;
}

export function applyCheatDigits(
  active: ReadonlySet<CheatCodeId>,
  digits: readonly [number, number, number],
): { next: Set<CheatCodeId>; matched: CheatDefinition | null; action: 'enabled' | 'disabled' | 'invalid' } {
  const next = new Set<CheatCodeId>(active);
  const matched = lookupCheat(digits);
  if (!matched) {
    return { next, matched: null, action: 'invalid' };
  }
  if (next.has(matched.id)) {
    next.delete(matched.id);
    return { next, matched, action: 'disabled' };
  }
  next.add(matched.id);
  return { next, matched, action: 'enabled' };
}
