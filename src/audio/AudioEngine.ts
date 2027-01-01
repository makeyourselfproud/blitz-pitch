import type { MatchEvent } from '../types';

export interface CalloutBanner {
  id: number;
  text: string;
  subtext?: string;
  tone: 'fire' | 'blitz' | 'goal' | 'oop' | 'info';
}

const TACKLE_LINES = [
  'CRUSHING HIT!!',
  'BOOM! NO FOULS!!',
  'FLATTENED!!',
  'BLITZED INTO ORBIT!!',
  'OH WHAT A SMASH!!',
];

const LATE_HIT_LINES = [
  'LATE HIT!! NO MERCY!!',
  'AFTER THE WHISTLE!!',
  'EXTRA PAIN!!',
];

export class AudioEngine {
  private ctx: AudioContext | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private muted = false;
  private bannerId = 0;
  private tackleLineIdx = 0;
  private lateLineIdx = 0;
  private lastSpeechTime = 0;
  private readonly onCallout?: (banner: CalloutBanner) => void;

  constructor(options?: { onCallout?: (banner: CalloutBanner) => void }) {
    this.onCallout = options?.onCallout;
  }

  unlock(): void {
    if (this.muted) return;
    const AudioCtx =
      typeof window !== 'undefined'
        ? window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
        : undefined;
    if (!AudioCtx) return;

    if (!this.ctx) {
      try {
        this.ctx = new AudioCtx();
        this.noiseBuffer = this.buildNoiseBuffer(this.ctx);
      } catch {
        this.ctx = null;
      }
    }
    if (this.ctx && this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
  }

  private buildNoiseBuffer(ctx: AudioContext): AudioBuffer {
    const length = ctx.sampleRate * 1.2;
    const buf = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < length; i++) {
      data[i] = Math.random() * 2 - 1;
    }
    return buf;
  }

  setMuted(muted: boolean): void {
    this.muted = muted;
    if (muted && typeof window !== 'undefined' && 'speechSynthesis' in window) {
      try {
        window.speechSynthesis.cancel();
      } catch {
        // Ignore
      }
    }
  }

  isMuted(): boolean {
    return this.muted;
  }

  private emitCallout(
    text: string,
    tone: CalloutBanner['tone'],
    subtext?: string,
    speakLine?: string,
  ): void {
    this.bannerId++;
    this.onCallout?.({ id: this.bannerId, text, subtext, tone });

    if (this.muted || !speakLine) return;
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
    const now = performance.now();
    if (now - this.lastSpeechTime < 900) return;
    this.lastSpeechTime = now;

    try {
      window.speechSynthesis.cancel();
      const utter = new SpeechSynthesisUtterance(speakLine);
      utter.rate = 1.22;
      utter.pitch = 0.85;
      utter.volume = 0.85;
      window.speechSynthesis.speak(utter);
    } catch {
      // Ignore blocked speech API
    }
  }

  private playTone(
    freqStart: number,
    freqEnd: number,
    duration: number,
    type: OscillatorType,
    volume: number,
  ): void {
    if (this.muted || !this.ctx) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freqStart, now);
    osc.frequency.exponentialRampToValueAtTime(Math.max(20, freqEnd), now + duration);
    gain.gain.setValueAtTime(volume, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + duration);
    osc.connect(gain);
    gain.connect(this.ctx.destination);
    osc.start(now);
    osc.stop(now + duration + 0.02);
  }

  private playNoiseBurst(
    duration: number,
    filterFreq: number,
    volume: number,
    filterType: BiquadFilterType = 'bandpass',
  ): void {
    if (this.muted || !this.ctx || !this.noiseBuffer) return;
    const now = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;

    const filter = this.ctx.createBiquadFilter();
    filter.type = filterType;
    filter.frequency.setValueAtTime(filterFreq, now);

    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(volume, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + duration);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.ctx.destination);
    src.start(now);
    src.stop(now + duration + 0.02);
  }

  playUiTick(): void {
    this.unlock();
    this.playTone(580, 760, 0.055, 'triangle', 0.12);
  }

  playCodeAccepted(enabled: boolean): void {
    this.unlock();
    if (enabled) {
      this.playTone(440, 880, 0.12, 'sawtooth', 0.14);
      setTimeout(() => this.playTone(660, 1320, 0.16, 'triangle', 0.14), 85);
    } else {
      this.playTone(520, 260, 0.14, 'triangle', 0.12);
    }
  }

  playCodeInvalid(): void {
    this.unlock();
    this.playTone(180, 110, 0.18, 'sawtooth', 0.15);
  }

  private playTackleCrunch(): void {
    this.playTone(135, 36, 0.24, 'sawtooth', 0.32);
    this.playTone(85, 28, 0.3, 'sine', 0.36);
    this.playNoiseBurst(0.22, 650, 0.28, 'lowpass');
  }

  private playGoalHornAndCrowd(): void {
    // Classic booming arena brass horn chord + crowd roar
    this.playTone(146.8, 144, 0.95, 'sawtooth', 0.2);
    this.playTone(220, 218, 0.95, 'sawtooth', 0.16);
    this.playTone(293.6, 290, 0.95, 'square', 0.1);
    this.playNoiseBurst(1.15, 950, 0.24, 'bandpass');
  }

  processEvents(events: readonly MatchEvent[]): void {
    for (const ev of events) {
      switch (ev.type) {
        case 'PASS':
          this.playTone(220, 95, 0.08, 'triangle', 0.15);
          break;
        case 'SPIN_JUKE':
          this.playNoiseBurst(0.18, 1400, 0.18, 'bandpass');
          this.playTone(320, 680, 0.16, 'sine', 0.12);
          break;
        case 'POWER_SHOT':
          this.playTone(190, 48, 0.26, 'sawtooth', 0.26);
          this.playNoiseBurst(0.2, 1200, 0.22, 'highpass');
          if (ev.isOnFire) {
            this.emitCallout('FROM DOWNTOWN!!', 'fire', 'BLITZ ROCKET', 'From downtown!');
          }
          break;
        case 'ALLEY_OOP_LAUNCH':
          this.playTone(420, 920, 0.24, 'triangle', 0.18);
          this.emitCallout('ALLEY-OOP UP!!', 'oop', 'HIT SHOOT TO VOLLEY!');
          break;
        case 'ALLEY_OOP_VOLLEY':
          this.playTone(260, 60, 0.34, 'sawtooth', 0.3);
          this.playTone(620, 1240, 0.22, 'triangle', 0.18);
          this.emitCallout(
            'ALLEY-OOP BICYCLE!!',
            'oop',
            'BOOMSHAKALAKA!!',
            'Boomshakalaka! Alley-oop bicycle!',
          );
          break;
        case 'TACKLE_HIT': {
          this.playTackleCrunch();
          const line = TACKLE_LINES[this.tackleLineIdx++ % TACKLE_LINES.length];
          this.emitCallout(line, 'blitz', 'BLITZ TACKLE', line);
          break;
        }
        case 'LATE_HIT': {
          this.playTackleCrunch();
          const line = LATE_HIT_LINES[this.lateLineIdx++ % LATE_HIT_LINES.length];
          this.emitCallout(line, 'blitz', 'LATE HIT BONUS', 'Late hit!');
          break;
        }
        case 'POST_HIT':
          this.playTone(1180, 820, 0.32, 'square', 0.18);
          this.emitCallout('CLANG!! OFF THE POST!', 'info');
          break;
        case 'SAVE':
          this.playTone(280, 140, 0.16, 'triangle', 0.22);
          this.emitCallout('MONSTER SAVE!!', 'info', 'REJECTED!', 'Rejected!');
          break;
        case 'GOAL':
          this.playGoalHornAndCrowd();
          this.emitCallout(
            ev.isAlleyOop ? 'ALLEY-OOP GOAL!!' : ev.isOnFire ? 'FLAMING GOAL!!' : 'GOOOAAAL!!',
            'goal',
            `${ev.scorerName}  •  LATE HITS LIVE!`,
            ev.isOnFire ? 'Goal! He is on fire!' : 'Goal!',
          );
          break;
        case 'ON_FIRE':
          this.playTone(340, 1020, 0.35, 'sawtooth', 0.22);
          this.emitCallout(
            `${ev.playerName} IS ON FIRE!!`,
            'fire',
            'UNLIMITED TURBO • BLAZING SHOTS',
            "He's on fire!",
          );
          break;
        case 'TEAM_FIRE':
          this.playTone(220, 880, 0.48, 'sawtooth', 0.26);
          this.emitCallout(
            'TEAM FIRE!!',
            'fire',
            `${ev.teamName} ARE UNSTOPPABLE!`,
            'Team fire!',
          );
          break;
        case 'HALFTIME':
          this.playTone(440, 220, 0.4, 'square', 0.18);
          this.emitCallout('HALFTIME!!', 'info', 'GET READY FOR HALF 2', 'Halftime!');
          break;
        case 'OVERTIME':
          this.playTone(330, 660, 0.5, 'sawtooth', 0.22);
          this.emitCallout(
            'GOLDEN GOAL OVERTIME!!',
            'fire',
            'NEXT GOAL WINS!',
            'Golden goal overtime!',
          );
          break;
        case 'WHISTLE':
          this.playTone(2400, 1950, 0.16, 'sine', 0.12);
          break;
        case 'MATCH_END':
          this.playGoalHornAndCrowd();
          this.emitCallout('FINAL BUZZER!!', 'goal', 'MATCH COMPLETE', 'Game over!');
          break;
        default:
          break;
      }
    }
  }
}
