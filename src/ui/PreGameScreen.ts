import {
  TEAMS,
  type CheatCodeId,
  type GameMode,
  type GraphicsQuality,
} from '../types';
import { CHEAT_CATALOG, applyCheatDigits } from '../game/cheats';
import type { MenuNavEvent, SlotStatus } from '../input/InputManager';

export interface PreGameSelection {
  mode: GameMode;
  teamAIndex: number;
  teamBIndex: number;
  cheats: Set<CheatCodeId>;
  quality: GraphicsQuality;
  muted: boolean;
}

export interface PreGameCallbacks {
  onStartMatch: (selection: PreGameSelection) => void;
  onSelectionPreview: (selection: PreGameSelection) => void;
  onQualityChange: (quality: GraphicsQuality) => void;
  onMuteToggle: (muted: boolean) => void;
  onUiTick: () => void;
  onCodeResult: (action: 'enabled' | 'disabled' | 'invalid') => void;
}

const DIAL_ICONS = ['⚽', '🔥', '⚡', '💥', '🧤', '⛈️', '👑', '🎯', '🚀', '💀'];

export class PreGameScreen {
  private readonly container: HTMLElement;
  private readonly callbacks: PreGameCallbacks;
  private selection: PreGameSelection;
  private digits: [number, number, number] = [0, 0, 0];
  private codeFeedback = 'CYCLE THE 3 BOXES OR OPEN SECRET CODES';
  private codeError = false;
  private statuses: [SlotStatus, SlotStatus];

  constructor(
    container: HTMLElement,
    initial: PreGameSelection,
    statuses: [SlotStatus, SlotStatus],
    callbacks: PreGameCallbacks,
  ) {
    this.container = container;
    this.selection = {
      ...initial,
      cheats: new Set(initial.cheats),
    };
    this.statuses = statuses;
    this.callbacks = callbacks;
  }

  getSelection(): PreGameSelection {
    return {
      ...this.selection,
      cheats: new Set(this.selection.cheats),
    };
  }

  updateStatuses(statuses: [SlotStatus, SlotStatus]): void {
    this.statuses = statuses;
    this.render();
  }

  handleGamepadNav(nav0: MenuNavEvent, nav1: MenuNavEvent): void {
    // P1 D-pad Left/Right cycles Team 1; P2 D-pad Left/Right cycles Team 2
    if (nav0.dirX !== 0) {
      this.selection.teamAIndex =
        (this.selection.teamAIndex + nav0.dirX + TEAMS.length) % TEAMS.length;
      this.callbacks.onUiTick();
      this.callbacks.onSelectionPreview(this.getSelection());
      this.render();
    }
    if (nav1.dirX !== 0) {
      this.selection.teamBIndex =
        (this.selection.teamBIndex + nav1.dirX + TEAMS.length) % TEAMS.length;
      this.callbacks.onUiTick();
      this.callbacks.onSelectionPreview(this.getSelection());
      this.render();
    }

    // Classic Midway 3-button code box cycling (X, A, B -> boxes 0, 1, 2; Y -> apply!)
    let cycled = false;
    for (let i = 0; i < 3; i++) {
      if (nav0.slotCycle[i]) {
        this.digits[i] = (this.digits[i] + 1) % 10;
        cycled = true;
      }
    }
    if (cycled) {
      this.callbacks.onUiTick();
      this.render();
    }
    if (nav0.applyCode) {
      this.submitDigits();
    }
    if (nav0.start || nav1.start) {
      this.callbacks.onStartMatch(this.getSelection());
    }
  }

  private submitDigits(): void {
    const res = applyCheatDigits(this.selection.cheats, this.digits);
    this.selection.cheats = res.next;
    this.callbacks.onCodeResult(res.action);
    if (res.action === 'enabled' && res.matched) {
      this.codeFeedback = `ACTIVATED: ${res.matched.name}!`;
      this.codeError = false;
    } else if (res.action === 'disabled' && res.matched) {
      this.codeFeedback = `DISABLED: ${res.matched.name}`;
      this.codeError = false;
    } else {
      this.codeFeedback = `INVALID CODE (${this.digits.join('-')}) — TRY 1-1-1 OR 2-2-2`;
      this.codeError = true;
    }
    this.callbacks.onSelectionPreview(this.getSelection());
    this.render();
  }

  private toggleCheat(id: CheatCodeId): void {
    const def = CHEAT_CATALOG.find((c) => c.id === id);
    if (!def) return;
    this.digits = [def.digits[0], def.digits[1], def.digits[2]];
    this.submitDigits();
  }

  private renderTeamCard(side: 0 | 1): string {
    const teamIdx = side === 0 ? this.selection.teamAIndex : this.selection.teamBIndex;
    const team = TEAMS[teamIdx] ?? TEAMS[0];
    const roleLabel =
      side === 0
        ? this.selection.mode === '2P_COOP'
          ? 'P1 + P2 CO-OP SQUAD'
          : 'HOME • PLAYER 1'
        : this.selection.mode === '2P_VS'
          ? 'AWAY • PLAYER 2'
          : 'AWAY • CPU SQUAD';

    const stats: [string, number][] = [
      ['SPEED', team.stats.speed],
      ['POWER', team.stats.power],
      ['TACKLE', team.stats.tackle],
      ['TURBO', team.stats.turbo],
    ];

    return `
      <section class="arcade-card" style="--team-primary: ${team.cssPrimary}; --team-accent: ${team.cssAccent};">
        <div class="team-slot-label">
          <span>${roleLabel}</span>
          <span>${team.shortName}</span>
        </div>
        <div class="team-hero">
          <h2 class="team-hero-name">${team.name}</h2>
          <div class="team-hero-tagline">${team.tagline}</div>
          <div class="team-roster">
            <span class="roster-chip">#7 ${team.players[0]}</span>
            <span class="roster-chip">#9 ${team.players[1]}</span>
            <span class="roster-chip">#1 ${team.players[2]}${this.selection.cheats.has('NO_KEEPERS') ? ' (ST)' : ' (GK)'}</span>
          </div>
        </div>
        <div class="stat-rows">
          ${stats
            .map(
              ([label, val]) => `
            <div class="stat-row">
              <span>${label}</span>
              <div class="stat-bar-track"><div class="stat-bar-fill" style="width: ${val * 10}%"></div></div>
              <span>${val}</span>
            </div>
          `,
            )
            .join('')}
        </div>
        <div class="team-picker-grid">
          ${TEAMS.map(
            (t, idx) => `
            <button type="button" class="team-pick-btn ${idx === teamIdx ? 'team-pick-btn--selected' : ''}" data-pick-side="${side}" data-team-idx="${idx}">
              <span class="team-swatch" style="background: linear-gradient(135deg, ${t.cssPrimary}, ${t.cssAccent})"></span>
              <span>${t.shortName}</span>
            </button>
          `,
          ).join('')}
        </div>
      </section>
    `;
  }

  render(): void {
    const activeCheatChips = [...this.selection.cheats]
      .map((id) => CHEAT_CATALOG.find((c) => c.id === id))
      .filter((c): c is NonNullable<typeof c> => Boolean(c));

    const padBadge = (st: SlotStatus) => `
      <span class="pad-badge ${st.device === 'gamepad' ? 'pad-badge--gamepad' : ''}">
        <span class="pad-dot" aria-hidden="true"></span>
        P${st.slot + 1}: ${st.label}
      </span>
    `;

    this.container.innerHTML = `
      <div class="pregame-screen">
        <header class="pregame-header">
          <div class="brand-lockup">
            <h1 class="brand-title">BLITZ PITCH</h1>
            <span class="brand-sub">NO FOULS • ALLEY-OOPS • ON FIRE 3V3</span>
          </div>

          <div class="mode-bar" role="group" aria-label="Game Mode">
            <button type="button" class="mode-pill ${this.selection.mode === '1P_CPU' ? 'mode-pill--active' : ''}" data-mode="1P_CPU">1P VS CPU</button>
            <button type="button" class="mode-pill ${this.selection.mode === '2P_VS' ? 'mode-pill--active' : ''}" data-mode="2P_VS">2P VERSUS</button>
            <button type="button" class="mode-pill ${this.selection.mode === '2P_COOP' ? 'mode-pill--active' : ''}" data-mode="2P_COOP">2P CO-OP</button>
          </div>

          <div class="header-tools">
            ${padBadge(this.statuses[0])}
            ${padBadge(this.statuses[1])}
            <button type="button" class="arcade-btn arcade-btn--sm" data-action="quality">
              GFX: ${this.selection.quality === 'ultra' ? 'ULTRA' : 'PERF'}
            </button>
            <button type="button" class="arcade-btn arcade-btn--sm" data-action="mute">
              ${this.selection.muted ? 'AUDIO: OFF' : 'AUDIO: ON'}
            </button>
          </div>
        </header>

        <div class="pregame-grid">
          ${this.renderTeamCard(0)}

          <section class="arcade-card midway-console" aria-label="Tonight's Matchup Secret Codes">
            <h2 class="midway-title">TONIGHT'S MATCHUP</h2>
            <p class="midway-subtitle">ENTER 3-DIGIT ARCADE CODES (PAD: X / A / B + Y)</p>

            <div class="code-dials">
              ${this.digits
                .map(
                  (d, idx) => `
                <button type="button" class="code-dial-btn" data-dial="${idx}" aria-label="Code digit ${idx + 1}, value ${d}">
                  <span aria-hidden="true">${DIAL_ICONS[d]}</span>
                  <span class="code-dial-digit">${d}</span>
                  <span class="code-dial-hint">${idx === 0 ? 'X / CLICK' : idx === 1 ? 'A / CLICK' : 'B / CLICK'}</span>
                </button>
              `,
                )
                .join('')}
            </div>

            <div class="code-action-row">
              <button type="button" class="arcade-btn arcade-btn--primary" style="flex: 1" data-action="apply-code">APPLY CODE (Y)</button>
              <button type="button" class="arcade-btn arcade-btn--sm" data-action="clear-codes">CLEAR</button>
            </div>

            <div class="code-feedback ${this.codeError ? 'code-feedback--error' : ''}">${this.codeFeedback}</div>

            ${
              activeCheatChips.length > 0
                ? `<div class="active-cheats-list">${activeCheatChips.map((c) => `<span class="cheat-chip">★ ${c.name}</span>`).join('')}</div>`
                : ''
            }

            <details class="codes-drawer">
              <summary>SECRET CODES DIRECTORY (${CHEAT_CATALOG.length})</summary>
              <div class="codes-sheet">
                ${CHEAT_CATALOG.map((c) => {
                  const isOn = this.selection.cheats.has(c.id);
                  return `
                    <button type="button" class="code-sheet-row ${isOn ? 'code-sheet-row--on' : ''}" data-toggle-cheat="${c.id}">
                      <span><strong>${c.name}</strong> — ${c.description}</span>
                      <span class="code-digits-tag">${c.digits.join('-')}</span>
                    </button>
                  `;
                }).join('')}
              </div>
            </details>
          </section>

          ${this.renderTeamCard(1)}
        </div>

        <footer class="pregame-footer">
          <div class="controls-strip">
            <span><strong>GAMEPAD:</strong> Stick Move · RT Turbo · A Pass/Switch · X Shoot/Tackle · B Spin/Dive · Y Alley-Oop</span>
            <span><strong>P1 KEYS:</strong> WASD · Shift Turbo · Space Pass · J Shoot/Tackle · K Spin/Dive · E Alley-Oop</span>
          </div>
          <button type="button" class="arcade-btn arcade-btn--primary arcade-btn--kickoff" data-action="kickoff">
            KICK OFF! ▶
          </button>
        </footer>
      </div>
    `;

    this.bindEvents();
  }

  private bindEvents(): void {
    this.container.querySelectorAll<HTMLButtonElement>('[data-mode]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const mode = btn.dataset.mode as GameMode;
        this.selection.mode = mode;
        this.callbacks.onUiTick();
        this.callbacks.onSelectionPreview(this.getSelection());
        this.render();
      });
    });

    this.container.querySelectorAll<HTMLButtonElement>('[data-pick-side]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const side = Number(btn.dataset.pickSide);
        const idx = Number(btn.dataset.teamIdx);
        if (side === 0) this.selection.teamAIndex = idx;
        else this.selection.teamBIndex = idx;
        this.callbacks.onUiTick();
        this.callbacks.onSelectionPreview(this.getSelection());
        this.render();
      });
    });

    this.container.querySelectorAll<HTMLButtonElement>('[data-dial]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const idx = Number(btn.dataset.dial);
        this.digits[idx] = (this.digits[idx] + 1) % 10;
        this.callbacks.onUiTick();
        this.render();
      });
    });

    this.container.querySelectorAll<HTMLButtonElement>('[data-toggle-cheat]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const id = btn.dataset.toggleCheat as CheatCodeId;
        this.toggleCheat(id);
      });
    });

    this.container.querySelector('[data-action="apply-code"]')?.addEventListener('click', () => {
      this.submitDigits();
    });

    this.container.querySelector('[data-action="clear-codes"]')?.addEventListener('click', () => {
      this.selection.cheats.clear();
      this.digits = [0, 0, 0];
      this.codeFeedback = 'ALL CODES CLEARED';
      this.codeError = false;
      this.callbacks.onUiTick();
      this.callbacks.onSelectionPreview(this.getSelection());
      this.render();
    });

    this.container.querySelector('[data-action="quality"]')?.addEventListener('click', () => {
      this.selection.quality = this.selection.quality === 'ultra' ? 'performance' : 'ultra';
      this.callbacks.onUiTick();
      this.callbacks.onQualityChange(this.selection.quality);
      this.render();
    });

    this.container.querySelector('[data-action="mute"]')?.addEventListener('click', () => {
      this.selection.muted = !this.selection.muted;
      this.callbacks.onMuteToggle(this.selection.muted);
      this.render();
    });

    this.container.querySelector('[data-action="kickoff"]')?.addEventListener('click', () => {
      this.callbacks.onUiTick();
      this.callbacks.onStartMatch(this.getSelection());
    });
  }
}
