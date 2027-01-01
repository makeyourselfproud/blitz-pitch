import { describe, expect, it, vi } from 'vitest';
import { InputManager } from '../src/input/InputManager';

function makeMockGamepad(overrides: {
  index?: number;
  id?: string;
  axes?: number[];
  pressedButtons?: number[];
  buttonValues?: Record<number, number>;
  playEffect?: (type: string, params: unknown) => Promise<string>;
} = {}): Gamepad {
  const buttons: GamepadButton[] = Array.from({ length: 16 }, (_, i) => {
    const val = overrides.buttonValues?.[i] ?? (overrides.pressedButtons?.includes(i) ? 1 : 0);
    return {
      pressed: val > 0.35,
      touched: val > 0,
      value: val,
    };
  });

  return {
    axes: overrides.axes ?? [0, 0, 0, 0],
    buttons,
    connected: true,
    id: overrides.id ?? 'Xbox Wireless Controller (STANDARD GAMEPAD)',
    index: overrides.index ?? 0,
    mapping: 'standard',
    timestamp: performance.now(),
    hapticActuators: [],
    vibrationActuator: overrides.playEffect
      ? ({ playEffect: overrides.playEffect } as unknown as GamepadHapticActuator)
      : null,
  } as unknown as Gamepad;
}

describe('InputManager', () => {
  it('applies radial deadzone (0.18) and avoids NaN on near-zero stick input', () => {
    let pads: (Gamepad | null)[] = [makeMockGamepad({ axes: [0.1, -0.1, 0, 0] })];
    const input = new InputManager({ getGamepads: () => pads });

    input.poll();
    const dead = input.getFrame(0);
    expect(dead.moveX).toBe(0);
    expect(dead.moveY).toBe(0);

    pads = [makeMockGamepad({ axes: [0.8, 0, 0, 0] })];
    input.poll();
    const active = input.getFrame(0);
    expect(active.moveX).toBeGreaterThan(0.7);
    expect(active.moveX).toBeLessThanOrEqual(1);
    expect(Number.isNaN(active.moveX)).toBe(false);
    expect(active.moveY).toBe(0);

    input.dispose();
  });

  it('handles sparse gamepad arrays and mid-match disconnects cleanly', () => {
    let pads: (Gamepad | null)[] = [null, makeMockGamepad({ index: 1, axes: [0, -0.9] })];
    const input = new InputManager({ getGamepads: () => pads });

    input.poll();
    expect(input.getSlotStatus(0).device).toBe('gamepad');
    expect(input.getSlotStatus(0).gamepadIndex).toBe(1);
    expect(input.getFrame(0).moveY).toBeLessThan(-0.7);

    // Disconnect mid-match
    pads = [null, null];
    input.poll();
    expect(input.getSlotStatus(0).device).toBe('keyboard');
    expect(input.getFrame(0).moveX).toBe(0);
    expect(input.getFrame(0).moveY).toBe(0);

    input.dispose();
  });

  it('enforces trigger threshold (0.35) and edge-triggered press/release detection', () => {
    let pads: (Gamepad | null)[] = [
      makeMockGamepad({ buttonValues: { 7: 0.2 }, pressedButtons: [2] }),
    ];
    const input = new InputManager({ getGamepads: () => pads });

    // Frame 1: shoot pressed, RT below threshold
    input.poll();
    const f1 = input.getFrame(0);
    expect(f1.turbo).toBe(false);
    expect(f1.shoot).toBe(true);
    expect(f1.shootPressed).toBe(true);
    expect(f1.shootReleased).toBe(false);

    // Frame 2: shoot held, RT above threshold
    pads = [makeMockGamepad({ buttonValues: { 7: 0.6 }, pressedButtons: [2] })];
    input.poll();
    const f2 = input.getFrame(0);
    expect(f2.turbo).toBe(true);
    expect(f2.shoot).toBe(true);
    expect(f2.shootPressed).toBe(false);
    expect(f2.shootReleased).toBe(false);

    // Frame 3: shoot released
    pads = [makeMockGamepad({ buttonValues: { 7: 0.6 }, pressedButtons: [] })];
    input.poll();
    const f3 = input.getFrame(0);
    expect(f3.shoot).toBe(false);
    expect(f3.shootPressed).toBe(false);
    expect(f3.shootReleased).toBe(true);

    input.dispose();
  });

  it('maps simultaneous P1 and P2 keyboard inputs independently', () => {
    const fakeWindow = new EventTarget();
    const input = new InputManager({ getGamepads: () => [], targetWindow: fakeWindow });

    const emitKey = (type: string, code: string) =>
      fakeWindow.dispatchEvent(Object.assign(new Event(type), { code }));

    emitKey('keydown', 'KeyD');
    emitKey('keydown', 'ShiftLeft');
    emitKey('keydown', 'KeyJ');
    emitKey('keydown', 'ArrowLeft');
    emitKey('keydown', 'KeyM');

    input.poll();
    const p1 = input.getFrame(0);
    const p2 = input.getFrame(1);

    expect(p1.moveX).toBe(1);
    expect(p1.turbo).toBe(true);
    expect(p1.shootPressed).toBe(true);

    expect(p2.moveX).toBe(-1);
    expect(p2.passPressed).toBe(true);
    expect(p2.shootPressed).toBe(false);

    input.dispose();
  });

  it('triggers dual-rumble haptics safely and ignores rejected/missing actuators', () => {
    const playEffect = vi.fn().mockRejectedValue(new Error('not supported'));
    const pads: (Gamepad | null)[] = [makeMockGamepad({ playEffect })];
    const input = new InputManager({ getGamepads: () => pads });
    input.poll();

    expect(() => input.rumble(0, 0.85, 140)).not.toThrow();
    expect(playEffect).toHaveBeenCalledWith('dual-rumble', {
      duration: 140,
      strongMagnitude: 0.85,
      weakMagnitude: 0.595,
    });
    expect(() => input.rumble(1, 0.5, 100)).not.toThrow();

    input.dispose();
  });

  it('keeps MenuNav start/confirm/slotCycle strictly driven by gamepads so DOM keys never conflict', () => {
    const fakeWindow = new EventTarget();
    const input = new InputManager({ getGamepads: () => [], targetWindow: fakeWindow });

    const emitKey = (type: string, code: string) =>
      fakeWindow.dispatchEvent(Object.assign(new Event(type), { code }));

    emitKey('keydown', 'Escape');
    emitKey('keydown', 'Enter');
    emitKey('keydown', 'Space');
    input.poll();

    const nav0 = input.getMenuNav(0);
    const nav1 = input.getMenuNav(1);
    expect(nav0.start).toBe(false);
    expect(nav1.start).toBe(false);
    expect(nav0.confirm).toBe(false);
    expect(nav0.slotCycle).toEqual([false, false, false]);

    input.dispose();
  });
});
