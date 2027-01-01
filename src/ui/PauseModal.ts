import type { GraphicsQuality } from '../types';

export type PauseAction = 'resume' | 'restart' | 'pregame';

export interface PauseModalCallbacks {
  onAction: (action: PauseAction) => void;
  onQualityToggle: () => GraphicsQuality;
  onMuteToggle: () => boolean;
}

export class PauseModal {
  private readonly dialog: HTMLDialogElement;
  private readonly controlsEl: HTMLElement;
  private readonly togglesEl: HTMLElement;
  private readonly callbacks: PauseModalCallbacks;
  private quality: GraphicsQuality = 'ultra';
  private muted = false;

  constructor(callbacks: PauseModalCallbacks) {
    this.callbacks = callbacks;
    this.dialog = document.getElementById('pause-dialog') as HTMLDialogElement;
    this.controlsEl = document.getElementById('pause-controls-list') as HTMLElement;
    this.togglesEl = document.getElementById('pause-toggles') as HTMLElement;

    this.dialog.addEventListener('close', () => {
      const val = this.dialog.returnValue;
      this.dialog.returnValue = '';
      if (val === 'restart' || val === 'pregame') {
        this.callbacks.onAction(val);
      } else {
        this.callbacks.onAction('resume');
      }
    });

    this.renderStaticControls();
  }

  private renderStaticControls(): void {
    this.controlsEl.innerHTML = `
      <div><strong>GAMEPAD</strong><br>Stick: Move · RT: Turbo<br>A: Pass / Switch · Y: Alley-Oop<br>X: Shoot / Blitz Tackle<br>B: Spin Juke / Dive</div>
      <div><strong>KEYBOARD (P1 / P2)</strong><br>WASD / Arrows: Move<br>L-Shift / R-Shift: Turbo<br>Space / M: Pass · E / /: Alley-Oop<br>J / N: Shoot/Tackle · K / ,: Spin/Dive</div>
    `;
  }

  private renderToggles(): void {
    this.togglesEl.innerHTML = `
      <button type="button" class="arcade-btn arcade-btn--sm" id="pause-gfx-btn">
        GRAPHICS: ${this.quality === 'ultra' ? 'ULTRA (BLOOM + SHADOWS)' : 'PERFORMANCE'}
      </button>
      <button type="button" class="arcade-btn arcade-btn--sm" id="pause-mute-btn">
        AUDIO: ${this.muted ? 'MUTED' : 'ON'}
      </button>
    `;

    this.togglesEl.querySelector('#pause-gfx-btn')?.addEventListener('click', () => {
      this.quality = this.callbacks.onQualityToggle();
      this.renderToggles();
    });

    this.togglesEl.querySelector('#pause-mute-btn')?.addEventListener('click', () => {
      this.muted = this.callbacks.onMuteToggle();
      this.renderToggles();
    });
  }

  open(quality: GraphicsQuality, muted: boolean): void {
    this.quality = quality;
    this.muted = muted;
    this.renderToggles();
    if (!this.dialog.open) {
      this.dialog.showModal();
    }
  }

  close(): void {
    if (this.dialog.open) {
      this.dialog.close('resume');
    }
  }

  isOpen(): boolean {
    return this.dialog.open;
  }
}
