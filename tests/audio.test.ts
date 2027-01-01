import { describe, expect, it } from 'vitest';
import { AudioEngine, type CalloutBanner } from '../src/audio/AudioEngine';
import type { MatchEvent } from '../src/types';

describe('AudioEngine SFX & Midway Announcer', () => {
  it('emits themed Midway CalloutBanners for signature match events in headless environments', () => {
    const banners: CalloutBanner[] = [];
    const audio = new AudioEngine({ onCallout: (b) => banners.push(b) });

    const events: MatchEvent[] = [
      { type: 'TACKLE_HIT', attackerTeam: 0, victimId: 3, x: 0, y: 1, z: 0, power: 1.5 },
      { type: 'ALLEY_OOP_VOLLEY', team: 0, x: 8, y: 2, z: 1 },
      { type: 'GOAL', team: 0, scorerName: 'VOLT', isOnFire: true, isAlleyOop: true, x: 22, y: 1, z: 0 },
      { type: 'ON_FIRE', team: 0, playerName: 'VOLT' },
      { type: 'TEAM_FIRE', team: 0, teamName: 'IRON WOLVES' },
      { type: 'LATE_HIT', attackerTeam: 1, victimId: 0, x: 2, y: 1, z: 0, power: 1.2 },
    ];

    expect(() => audio.processEvents(events)).not.toThrow();
    expect(banners.length).toBeGreaterThanOrEqual(5);
    expect(banners.some((b) => b.tone === 'blitz')).toBe(true);
    expect(banners.some((b) => b.tone === 'oop')).toBe(true);
    expect(banners.some((b) => b.tone === 'goal')).toBe(true);
    expect(banners.some((b) => b.tone === 'fire')).toBe(true);
  });

  it('supports muting cleanly while still emitting visual CalloutBanners', () => {
    const banners: CalloutBanner[] = [];
    const audio = new AudioEngine({ onCallout: (b) => banners.push(b) });
    audio.setMuted(true);
    expect(audio.isMuted()).toBe(true);

    expect(() => {
      audio.playUiTick();
      audio.playCodeAccepted(true);
      audio.playCodeInvalid();
      audio.processEvents([{ type: 'OVERTIME' }]);
    }).not.toThrow();

    expect(banners.some((b) => b.text.includes('OVERTIME'))).toBe(true);
  });
});
