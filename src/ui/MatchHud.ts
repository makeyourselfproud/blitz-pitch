import { TEAMS, type MatchSnapshot } from '../types';
import type { CalloutBanner } from '../audio/AudioEngine';
import type { SlotStatus } from '../input/InputManager';

function formatClock(sec: number): string {
  const s = Math.max(0, Math.ceil(sec));
  const mins = Math.floor(s / 60);
  const rem = s % 60;
  return `${mins}:${rem < 10 ? '0' : ''}${rem}`;
}

export class MatchHud {
  private readonly container: HTMLElement;
  private readonly onPauseClick: () => void;
  private activeBanner: CalloutBanner | null = null;
  private bannerExpiry = 0;

  private p1NameEl!: HTMLElement;
  private p1FireEl!: HTMLElement;
  private p1TurboEl!: HTMLElement;
  private p1PanelEl!: HTMLElement;

  private p2NameEl!: HTMLElement;
  private p2FireEl!: HTMLElement;
  private p2TurboEl!: HTMLElement;
  private p2PanelEl!: HTMLElement;

  private teamAAbbrEl!: HTMLElement;
  private teamBAbbrEl!: HTMLElement;
  private scoreAEl!: HTMLElement;
  private scoreBEl!: HTMLElement;
  private halfEl!: HTMLElement;
  private clockEl!: HTMLElement;

  private bannerSlotEl!: HTMLElement;
  private oopPromptEl!: HTMLElement;
  private lateHitEl!: HTMLElement;
  private legendEl!: HTMLElement;
  private lastBannerId = -1;

  constructor(container: HTMLElement, onPauseClick: () => void) {
    this.container = container;
    this.onPauseClick = onPauseClick;
  }

  mount(statuses: [SlotStatus, SlotStatus]): void {
    this.activeBanner = null;
    this.lastBannerId = -1;

    this.container.innerHTML = `
      <div class="match-hud">
        <div class="hud-top-row">
          <div class="hud-player-panel" id="hud-p1-panel">
            <div class="hud-player-meta">
              <span id="hud-p1-name">P1</span>
              <span id="hud-p1-fire" class="fire-pill" hidden>ON FIRE</span>
            </div>
            <div class="turbo-track"><div class="turbo-fill" id="hud-p1-turbo" style="width: 100%"></div></div>
          </div>

          <div class="scorebug" aria-label="Match Scoreboard">
            <div class="score-team">
              <span class="score-abbr" id="hud-abbr-a">WLV</span>
              <span class="score-num" id="hud-score-a">0</span>
            </div>
            <div class="score-clock-box">
              <span class="score-half" id="hud-half">HALF 1</span>
              <span class="score-clock" id="hud-clock">1:30</span>
            </div>
            <div class="score-team">
              <span class="score-num" id="hud-score-b">0</span>
              <span class="score-abbr" id="hud-abbr-b">TTN</span>
            </div>
          </div>

          <div class="hud-player-panel hud-player-panel--right" id="hud-p2-panel">
            <div class="hud-player-meta">
              <span id="hud-p2-fire" class="fire-pill" hidden>ON FIRE</span>
              <span id="hud-p2-name">CPU</span>
            </div>
            <div class="turbo-track"><div class="turbo-fill" id="hud-p2-turbo" style="width: 100%"></div></div>
          </div>
        </div>

        <div class="hud-center-stage">
          <div id="hud-banner-slot"></div>
          <div id="hud-oop-prompt" class="oop-prompt" hidden>★ PRESS SHOOT FOR ALLEY-OOP BICYCLE! ★</div>
          <div id="hud-late-hit" class="late-hit-pill" hidden>LATE HIT WINDOW LIVE — TACKLE ANYONE!</div>
        </div>

        <div class="hud-bottom-bar">
          <div class="hud-legend" id="hud-legend"></div>
          <button type="button" class="arcade-btn arcade-btn--sm hud-pause-btn" id="hud-pause-btn">PAUSE (ESC / START)</button>
        </div>
      </div>
    `;

    this.p1PanelEl = this.container.querySelector('#hud-p1-panel')!;
    this.p1NameEl = this.container.querySelector('#hud-p1-name')!;
    this.p1FireEl = this.container.querySelector('#hud-p1-fire')!;
    this.p1TurboEl = this.container.querySelector('#hud-p1-turbo')!;

    this.p2PanelEl = this.container.querySelector('#hud-p2-panel')!;
    this.p2NameEl = this.container.querySelector('#hud-p2-name')!;
    this.p2FireEl = this.container.querySelector('#hud-p2-fire')!;
    this.p2TurboEl = this.container.querySelector('#hud-p2-turbo')!;

    this.teamAAbbrEl = this.container.querySelector('#hud-abbr-a')!;
    this.teamBAbbrEl = this.container.querySelector('#hud-abbr-b')!;
    this.scoreAEl = this.container.querySelector('#hud-score-a')!;
    this.scoreBEl = this.container.querySelector('#hud-score-b')!;
    this.halfEl = this.container.querySelector('#hud-half')!;
    this.clockEl = this.container.querySelector('#hud-clock')!;

    this.bannerSlotEl = this.container.querySelector('#hud-banner-slot')!;
    this.oopPromptEl = this.container.querySelector('#hud-oop-prompt')!;
    this.lateHitEl = this.container.querySelector('#hud-late-hit')!;
    this.legendEl = this.container.querySelector('#hud-legend')!;

    this.container.querySelector('#hud-pause-btn')?.addEventListener('click', this.onPauseClick);
    this.updateDeviceLegend(statuses);
  }

  updateDeviceLegend(statuses: [SlotStatus, SlotStatus]): void {
    if (!this.legendEl) return;
    if (statuses[0].device === 'gamepad') {
      this.legendEl.innerHTML =
        '<span><strong>RT</strong> Turbo</span><span><strong>A</strong> Pass / Switch</span><span><strong>X</strong> Shoot / Blitz Tackle</span><span><strong>B</strong> Spin Juke / Dive</span><span><strong>Y</strong> Alley-Oop Lob</span>';
    } else {
      this.legendEl.innerHTML =
        '<span><strong>WASD</strong> Move</span><span><strong>SHIFT</strong> Turbo</span><span><strong>SPACE</strong> Pass / Switch</span><span><strong>J</strong> Shoot / Blitz Tackle</span><span><strong>K</strong> Spin / Dive</span><span><strong>E</strong> Alley-Oop</span>';
    }
  }

  showCallout(banner: CalloutBanner): void {
    this.activeBanner = banner;
    this.bannerExpiry = performance.now() + 2100;
  }

  update(snapshot: MatchSnapshot): void {
    const teamA = TEAMS[snapshot.teamIndices[0]] ?? TEAMS[0];
    const teamB = TEAMS[snapshot.teamIndices[1]] ?? TEAMS[1];

    this.teamAAbbrEl.textContent = teamA.shortName;
    this.teamAAbbrEl.style.color = teamA.cssAccent;
    this.teamBAbbrEl.textContent = teamB.shortName;
    this.teamBAbbrEl.style.color = teamB.cssAccent;
    this.scoreAEl.textContent = String(snapshot.scores[0]);
    this.scoreBEl.textContent = String(snapshot.scores[1]);

    this.halfEl.textContent =
      snapshot.phase === 'OVERTIME' || snapshot.half === 3
        ? 'GOLDEN GOAL OT'
        : snapshot.phase === 'HALFTIME'
          ? 'HALFTIME'
          : `HALF ${snapshot.half}`;
    this.clockEl.textContent =
      snapshot.half === 3 ? 'OT' : formatClock(snapshot.clockSec);

    // P1 Panel
    const p1 = snapshot.players[snapshot.controlledIds[0]] ?? snapshot.players[0];
    this.p1NameEl.textContent = `P1 • ${p1.name}`;
    this.p1TurboEl.style.width = `${Math.round(p1.turbo)}%`;
    const p1Fire = p1.onFire || snapshot.teamFire[p1.team];
    this.p1FireEl.hidden = !p1Fire;
    this.p1FireEl.textContent = snapshot.teamFire[p1.team] ? 'TEAM FIRE!' : 'ON FIRE!';
    this.p1PanelEl.classList.toggle('hud-player-panel--fire', p1Fire);

    // P2 or CPU Panel
    const p2Id = snapshot.controlledIds[1] ?? 3;
    const p2 = snapshot.players[p2Id] ?? snapshot.players[3];
    const p2Prefix = snapshot.controlledIds[1] !== null ? 'P2' : 'CPU';
    this.p2NameEl.textContent = `${p2Prefix} • ${p2.name}`;
    this.p2TurboEl.style.width = `${Math.round(p2.turbo)}%`;
    const p2Fire = p2.onFire || snapshot.teamFire[p2.team];
    this.p2FireEl.hidden = !p2Fire;
    this.p2FireEl.textContent = snapshot.teamFire[p2.team] ? 'TEAM FIRE!' : 'ON FIRE!';
    this.p2PanelEl.classList.toggle('hud-player-panel--fire', p2Fire);

    // Alley-Oop ready prompt & Late Hit pill
    this.oopPromptEl.hidden = !(snapshot.alleyOopTarget?.readyToShoot ?? false);
    this.lateHitEl.hidden = snapshot.phase !== 'LATE_HIT';

    // Midway Announcer Callout Banner
    const now = performance.now();
    if (this.activeBanner && now < this.bannerExpiry) {
      if (this.lastBannerId !== this.activeBanner.id) {
        this.lastBannerId = this.activeBanner.id;
        this.bannerSlotEl.innerHTML = `
          <div class="callout-banner callout-banner--${this.activeBanner.tone}">
            <div class="callout-text">${this.activeBanner.text}</div>
            ${this.activeBanner.subtext ? `<div class="callout-sub">${this.activeBanner.subtext}</div>` : ''}
          </div>
        `;
      }
    } else if (this.bannerSlotEl.innerHTML !== '') {
      this.bannerSlotEl.innerHTML = '';
      this.activeBanner = null;
    }
  }
}
