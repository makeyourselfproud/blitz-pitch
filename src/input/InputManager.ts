import { emptyInputFrame, type InputFrame } from '../types';

export type InputDeviceKind = 'gamepad' | 'keyboard';

export interface SlotStatus {
  slot: 0 | 1;
  device: InputDeviceKind;
  label: string;
  connected: boolean;
  gamepadIndex: number | null;
}

export interface MenuNavEvent {
  slot: 0 | 1;
  dirX: -1 | 0 | 1;
  dirY: -1 | 0 | 1;
  confirm: boolean;
  cancel: boolean;
  slotCycle: [boolean, boolean, boolean];
  applyCode: boolean;
  start: boolean;
}

interface RawButtonState {
  pass: boolean;
  shoot: boolean;
  special: boolean;
  alleyOop: boolean;
  pause: boolean;
  navLeft: boolean;
  navRight: boolean;
  navUp: boolean;
  navDown: boolean;
}

const DEADZONE = 0.18;
const TRIGGER_THRESHOLD = 0.35;

function emptyRawButtons(): RawButtonState {
  return {
    pass: false,
    shoot: false,
    special: false,
    alleyOop: false,
    pause: false,
    navLeft: false,
    navRight: false,
    navUp: false,
    navDown: false,
  };
}

function emptyMenuNav(slot: 0 | 1): MenuNavEvent {
  return {
    slot,
    dirX: 0,
    dirY: 0,
    confirm: false,
    cancel: false,
    slotCycle: [false, false, false],
    applyCode: false,
    start: false,
  };
}

function applyRadialDeadzone(rawX: number, rawY: number): [number, number] {
  const x = Number.isFinite(rawX) ? rawX : 0;
  const y = Number.isFinite(rawY) ? rawY : 0;
  const mag = Math.hypot(x, y);
  if (mag <= DEADZONE || mag === 0) {
    return [0, 0];
  }
  const clampedMag = Math.min(1, mag);
  const scaled = (clampedMag - DEADZONE) / (1 - DEADZONE);
  return [(x / mag) * scaled, (y / mag) * scaled];
}

function formatGamepadLabel(id: string, slotNum: number): string {
  const lower = id.toLowerCase();
  if (lower.includes('xbox') || lower.includes('xinput') || lower.includes('045e')) {
    return `XBOX PAD ${slotNum}`;
  }
  if (lower.includes('dual') || lower.includes('playstation') || lower.includes('054c')) {
    return `PS PAD ${slotNum}`;
  }
  if (lower.includes('nintendo') || lower.includes('switch') || lower.includes('pro controller')) {
    return `PRO PAD ${slotNum}`;
  }
  return `GAMEPAD ${slotNum}`;
}

export class InputManager {
  private readonly getGamepadsFn: () => (Gamepad | null)[];
  private readonly targetWindow: EventTarget | null;
  private readonly keysDown = new Set<string>();
  private readonly frames: [InputFrame, InputFrame] = [emptyInputFrame(), emptyInputFrame()];
  private readonly menuNavs: [MenuNavEvent, MenuNavEvent] = [emptyMenuNav(0), emptyMenuNav(1)];
  private readonly prevButtons: [RawButtonState, RawButtonState] = [emptyRawButtons(), emptyRawButtons()];
  private readonly prevGpButtons: [RawButtonState, RawButtonState] = [emptyRawButtons(), emptyRawButtons()];
  private readonly statuses: [SlotStatus, SlotStatus] = [
    { slot: 0, device: 'keyboard', label: 'KEYBOARD P1', connected: true, gamepadIndex: null },
    { slot: 1, device: 'keyboard', label: 'KEYBOARD P2', connected: true, gamepadIndex: null },
  ];
  private readonly listeners = new Set<(statuses: [SlotStatus, SlotStatus]) => void>();
  private readonly boundKeyDown: (e: Event) => void;
  private readonly boundKeyUp: (e: Event) => void;
  private readonly boundBlur: () => void;
  private readonly boundGamepadChange: () => void;

  constructor(options?: {
    getGamepads?: () => (Gamepad | null)[];
    targetWindow?: EventTarget;
  }) {
    this.getGamepadsFn =
      options?.getGamepads ??
      (() => {
        if (typeof navigator !== 'undefined' && typeof navigator.getGamepads === 'function') {
          return Array.from(navigator.getGamepads());
        }
        return [];
      });

    this.targetWindow =
      options?.targetWindow ?? (typeof window !== 'undefined' ? window : null);

    this.boundKeyDown = (e: Event) => {
      const ke = e as KeyboardEvent;
      this.keysDown.add(ke.code);
      if (
        ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(ke.code) &&
        typeof ke.preventDefault === 'function'
      ) {
        const activeTag =
          typeof document !== 'undefined' ? document.activeElement?.tagName.toLowerCase() : '';
        if (activeTag !== 'button' && activeTag !== 'input' && activeTag !== 'summary') {
          ke.preventDefault();
        }
      }
    };

    this.boundKeyUp = (e: Event) => {
      const ke = e as KeyboardEvent;
      this.keysDown.delete(ke.code);
    };

    this.boundBlur = () => {
      this.keysDown.clear();
    };

    this.boundGamepadChange = () => {
      this.syncGamepadSlots();
    };

    if (this.targetWindow) {
      this.targetWindow.addEventListener('keydown', this.boundKeyDown);
      this.targetWindow.addEventListener('keyup', this.boundKeyUp);
      this.targetWindow.addEventListener('blur', this.boundBlur);
      this.targetWindow.addEventListener('gamepadconnected', this.boundGamepadChange);
      this.targetWindow.addEventListener('gamepaddisconnected', this.boundGamepadChange);
    }
  }

  private getConnectedGamepads(): Gamepad[] {
    const raw = this.getGamepadsFn() ?? [];
    const connected: Gamepad[] = [];
    for (const pad of raw) {
      if (pad && pad.connected) {
        connected.push(pad);
      }
    }
    return connected;
  }

  private syncGamepadSlots(): Gamepad[] {
    const pads = this.getConnectedGamepads();
    let changed = false;

    for (let s = 0; s < 2; s++) {
      const slot = s as 0 | 1;
      const pad = pads[slot] ?? null;
      const prev = this.statuses[slot];
      const next: SlotStatus = pad
        ? {
            slot,
            device: 'gamepad',
            label: formatGamepadLabel(pad.id, slot + 1),
            connected: true,
            gamepadIndex: pad.index,
          }
        : {
            slot,
            device: 'keyboard',
            label: slot === 0 ? 'KEYBOARD P1' : 'KEYBOARD P2',
            connected: true,
            gamepadIndex: null,
          };

      if (
        prev.device !== next.device ||
        prev.label !== next.label ||
        prev.gamepadIndex !== next.gamepadIndex
      ) {
        this.statuses[slot] = next;
        changed = true;
      }
    }

    if (changed) {
      this.emitDeviceChange();
    }

    return pads;
  }

  private emitDeviceChange(): void {
    const snapshot: [SlotStatus, SlotStatus] = [
      { ...this.statuses[0] },
      { ...this.statuses[1] },
    ];
    for (const cb of this.listeners) {
      cb(snapshot);
    }
  }

  private readKeyboard(slot: 0 | 1): {
    moveX: number;
    moveY: number;
    turbo: boolean;
    buttons: RawButtonState;
  } {
    const k = this.keysDown;
    if (slot === 0) {
      const left = k.has('KeyA');
      const right = k.has('KeyD');
      const up = k.has('KeyW');
      const down = k.has('KeyS');
      let moveX = (right ? 1 : 0) - (left ? 1 : 0);
      let moveY = (down ? 1 : 0) - (up ? 1 : 0);
      if (moveX !== 0 && moveY !== 0) {
        const inv = Math.SQRT1_2;
        moveX *= inv;
        moveY *= inv;
      }
      return {
        moveX,
        moveY,
        turbo: k.has('ShiftLeft'),
        buttons: {
          pass: k.has('Space'),
          shoot: k.has('KeyJ') || k.has('KeyF'),
          special: k.has('KeyK') || k.has('KeyG'),
          alleyOop: k.has('KeyE'),
          pause: k.has('Escape') || k.has('KeyP'),
          navLeft: left,
          navRight: right,
          navUp: up,
          navDown: down,
        },
      };
    }

    const left = k.has('ArrowLeft');
    const right = k.has('ArrowRight');
    const up = k.has('ArrowUp');
    const down = k.has('ArrowDown');
    let moveX = (right ? 1 : 0) - (left ? 1 : 0);
    let moveY = (down ? 1 : 0) - (up ? 1 : 0);
    if (moveX !== 0 && moveY !== 0) {
      const inv = Math.SQRT1_2;
      moveX *= inv;
      moveY *= inv;
    }
    return {
      moveX,
      moveY,
      turbo: k.has('ShiftRight'),
      buttons: {
        pass: k.has('KeyM') || k.has('Numpad0'),
        shoot: k.has('KeyN') || k.has('Numpad1'),
        special: k.has('Comma') || k.has('Numpad2'),
        alleyOop: k.has('Slash') || k.has('Numpad3'),
        pause: k.has('Enter'),
        navLeft: left,
        navRight: right,
        navUp: up,
        navDown: down,
      },
    };
  }

  private readGamepad(pad: Gamepad | null): {
    moveX: number;
    moveY: number;
    turbo: boolean;
    buttons: RawButtonState;
  } {
    if (!pad) {
      return { moveX: 0, moveY: 0, turbo: false, buttons: emptyRawButtons() };
    }

    const btn = (idx: number): boolean => {
      const b = pad.buttons[idx];
      if (!b) return false;
      return b.pressed || b.value > TRIGGER_THRESHOLD;
    };

    const triggerVal = (idx: number): number => {
      const b = pad.buttons[idx];
      return b && Number.isFinite(b.value) ? b.value : 0;
    };

    let [moveX, moveY] = applyRadialDeadzone(pad.axes[0] ?? 0, pad.axes[1] ?? 0);

    const dpadUp = btn(12);
    const dpadDown = btn(13);
    const dpadLeft = btn(14);
    const dpadRight = btn(15);

    if (moveX === 0 && moveY === 0 && (dpadLeft || dpadRight || dpadUp || dpadDown)) {
      moveX = (dpadRight ? 1 : 0) - (dpadLeft ? 1 : 0);
      moveY = (dpadDown ? 1 : 0) - (dpadUp ? 1 : 0);
      if (moveX !== 0 && moveY !== 0) {
        moveX *= Math.SQRT1_2;
        moveY *= Math.SQRT1_2;
      }
    }

    const turbo = triggerVal(7) > TRIGGER_THRESHOLD || btn(5) || triggerVal(6) > TRIGGER_THRESHOLD;

    return {
      moveX,
      moveY,
      turbo,
      buttons: {
        pass: btn(0), // A / Cross
        special: btn(1), // B / Circle
        shoot: btn(2), // X / Square
        alleyOop: btn(3), // Y / Triangle
        pause: btn(9), // Start / Options
        navLeft: dpadLeft || moveX < -0.55,
        navRight: dpadRight || moveX > 0.55,
        navUp: dpadUp || moveY < -0.55,
        navDown: dpadDown || moveY > 0.55,
      },
    };
  }

  poll(): void {
    const pads = this.syncGamepadSlots();

    for (let s = 0; s < 2; s++) {
      const slot = s as 0 | 1;
      const gp = this.readGamepad(pads[slot] ?? null);
      const kb = this.readKeyboard(slot);

      const useGpMove = gp.moveX !== 0 || gp.moveY !== 0;
      const moveX = useGpMove ? gp.moveX : kb.moveX;
      const moveY = useGpMove ? gp.moveY : kb.moveY;
      const turbo = gp.turbo || kb.turbo;

      const cur: RawButtonState = {
        pass: gp.buttons.pass || kb.buttons.pass,
        shoot: gp.buttons.shoot || kb.buttons.shoot,
        special: gp.buttons.special || kb.buttons.special,
        alleyOop: gp.buttons.alleyOop || kb.buttons.alleyOop,
        pause: gp.buttons.pause || kb.buttons.pause,
        navLeft: gp.buttons.navLeft || kb.buttons.navLeft,
        navRight: gp.buttons.navRight || kb.buttons.navRight,
        navUp: gp.buttons.navUp || kb.buttons.navUp,
        navDown: gp.buttons.navDown || kb.buttons.navDown,
      };

      const prev = this.prevButtons[slot];

      const passPressed = cur.pass && !prev.pass;
      const shootPressed = cur.shoot && !prev.shoot;
      const shootReleased = !cur.shoot && prev.shoot;
      const specialPressed = cur.special && !prev.special;
      const alleyOopPressed = cur.alleyOop && !prev.alleyOop;
      const pausePressed = cur.pause && !prev.pause;

      this.frames[slot] = {
        moveX,
        moveY,
        turbo,
        pass: cur.pass,
        passPressed,
        shoot: cur.shoot,
        shootPressed,
        shootReleased,
        specialPressed,
        alleyOopPressed,
        pausePressed,
      };

      const prevGp = this.prevGpButtons[slot];
      const gpPassPressed = gp.buttons.pass && !prevGp.pass;
      const gpShootPressed = gp.buttons.shoot && !prevGp.shoot;
      const gpSpecialPressed = gp.buttons.special && !prevGp.special;
      const gpAlleyOopPressed = gp.buttons.alleyOop && !prevGp.alleyOop;
      const gpPausePressed = gp.buttons.pause && !prevGp.pause;
      const gpLeftPressed = gp.buttons.navLeft && !prevGp.navLeft;
      const gpRightPressed = gp.buttons.navRight && !prevGp.navRight;
      const gpUpPressed = gp.buttons.navUp && !prevGp.navUp;
      const gpDownPressed = gp.buttons.navDown && !prevGp.navDown;

      this.menuNavs[slot] = {
        slot,
        dirX: gpRightPressed ? 1 : gpLeftPressed ? -1 : 0,
        dirY: gpDownPressed ? 1 : gpUpPressed ? -1 : 0,
        confirm: gpPassPressed,
        cancel: gpSpecialPressed,
        slotCycle: [gpShootPressed, gpPassPressed, gpSpecialPressed],
        applyCode: gpAlleyOopPressed,
        start: gpPausePressed,
      };

      this.prevButtons[slot] = cur;
      this.prevGpButtons[slot] = { ...gp.buttons };
    }
  }

  getFrame(slot: 0 | 1): InputFrame {
    return this.frames[slot];
  }

  getMenuNav(slot: 0 | 1): MenuNavEvent {
    return this.menuNavs[slot];
  }

  getSlotStatus(slot: 0 | 1): SlotStatus {
    return { ...this.statuses[slot] };
  }

  rumble(slot: 0 | 1, intensity: number, durationMs: number): void {
    const pads = this.getConnectedGamepads();
    const pad = pads[slot];
    if (!pad) return;

    const clamped = Math.max(0, Math.min(1, intensity));
    const actuator = (pad as Gamepad & {
      vibrationActuator?: {
        playEffect?: (
          type: string,
          params: { duration: number; strongMagnitude: number; weakMagnitude: number },
        ) => Promise<unknown>;
      } | null;
    }).vibrationActuator;

    if (actuator && typeof actuator.playEffect === 'function') {
      try {
        const result = actuator.playEffect('dual-rumble', {
          duration: durationMs,
          strongMagnitude: clamped,
          weakMagnitude: Number((clamped * 0.7).toFixed(3)),
        });
        if (result && typeof result.catch === 'function') {
          result.catch(() => {});
        }
      } catch {
        // Ignore browsers without dual-rumble support
      }
    }
  }

  onDeviceChange(cb: (statuses: [SlotStatus, SlotStatus]) => void): () => void {
    this.listeners.add(cb);
    return () => {
      this.listeners.delete(cb);
    };
  }

  dispose(): void {
    if (this.targetWindow) {
      this.targetWindow.removeEventListener('keydown', this.boundKeyDown);
      this.targetWindow.removeEventListener('keyup', this.boundKeyUp);
      this.targetWindow.removeEventListener('blur', this.boundBlur);
      this.targetWindow.removeEventListener('gamepadconnected', this.boundGamepadChange);
      this.targetWindow.removeEventListener('gamepaddisconnected', this.boundGamepadChange);
    }
    this.listeners.clear();
  }
}
