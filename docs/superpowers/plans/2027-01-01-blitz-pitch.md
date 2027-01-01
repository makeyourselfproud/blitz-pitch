# BLITZ PITCH Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build **BLITZ PITCH**, an instant-play 3D browser arcade soccer game fusing *NBA Hangtime* and *NFL Blitz* with Unreal-style WebGL visuals, a Midway-style pre-game team & secret-code screen, and local 1P/2P gameplay with full Gamepad API (including rumble) + keyboard support.

**Architecture:** Fixed-timestep (`60Hz`) pure TypeScript arcade soccer simulation (`src/game/`) decoupled from rendering, input, and audio via typed state snapshots and an event queue. A Three.js WebGL PBR renderer (`src/render/`) drives `ACESFilmicToneMapping`, `UnrealBloomPass`, clearcoat wet turf, volumetric floodlights, articulated arcade players, and GLSL fire/shockwave/rain VFX; a native HTML/CSS overlay layer (`src/ui/`) handles the Midway pre-game screen, match HUD, and native `<dialog>` pause modal, served by a minimal Node.js Express static server (`server.js`).

**Tech Stack:** TypeScript, Vite, Three.js (`EffectComposer`, `UnrealBloomPass`, `OutputPass`), Vitest, Bun (local install/build/test), Node.js + Express (`server.js` runtime for Cloud Run compatibility), HTML5 Gamepad API, Web Audio API.

**Spec:** `/home/antigravity/docs/superpowers/specs/2027-01-01-blitz-pitch-design.md`

## Global Constraints

- Local install/dev/test via `bun` (`bun install`, `bun run build`, `bun run test`); `package.json` `"start"` MUST be `"node server.js"` with no `Dockerfile` or `project.toml`.
- `server.js` listens on `process.env.PORT || 8080`, binding `process.env.K_SERVICE ? '0.0.0.0' : '127.0.0.1'` and serving `dist/`.
- Zero external 3D model, texture, or audio asset URLs; all geometry, PBR canvas maps, GLSL shaders, and Web Audio SFX are generated procedurally.
- No tech-stack callouts anywhere in user-facing UI copy.
- Use native `<dialog>` opened via `.showModal()` with `<form method="dialog">` and `overscroll-behavior: contain` (no redundant `role="dialog"` or `aria-modal`); apply `display: block` on `<canvas>` and `dvh`/`dvw` viewport sizing.
- Pitch dimensions: `44m × 26m` enclosed rebound arena; goal mouth `7.2m` wide × `3.2m` tall; two `90s` halves + Golden Goal Overtime; `2.5s` Late Hit window after every goal; `70ms` hit-stop on clean Blitz tackles.

## Review Focus

1. **Sparse/disconnected gamepads & stick drift:** `navigator.getGamepads()` returning `[null, pad]`, stick values within the `0.18` radial deadzone, or mid-match disconnects must produce exact `0` movement without `NaN` or exceptions (pinned in Task 2).
2. **Alley-oop fallback when receiver is unavailable or out of window:** Pressing `alleyOop` when no teammate is upright or pressing `shoot` outside `ball.y > 0.9 && dist <= 4.0` must cleanly fall back to a normal lob/ground shot without locking player state or dividing by zero (pinned in Task 3).
3. **No goal double-counting during the `2.5s` Late Hit window:** A ball resting or bouncing inside the goal during `LATE_HIT` must never increment the score twice, while Blitz tackles must still land and launch opponents until kickoff resets positions (pinned in Task 3).
4. **Midway cheat code toggling, invalid codes, and `5-5-5` No Goalkeepers:** Invalid 3-digit codes must report rejection without mutating active codes; re-entering an active code must toggle it off; `5-5-5` must convert keepers into 3rd outfield strikers without out-of-bounds player switching or AI crashes (pinned in Tasks 1 & 3).
5. **Clock freeze, Golden Goal Overtime & clean Rematch reset:** Clock must freeze during `PAUSED`, `LATE_HIT`, and `HALFTIME`; a tie at `0:00` in Half 2 must enter `OVERTIME` where the next goal transitions directly to `POST_MATCH`; rematching must reset scores, fire streaks, knockdowns, and clock (pinned in Task 3).

---

### Task 1: Project Scaffold, Shared Types, Team Roster & Midway Cheat Codes

**Files:**
- Create: `package.json`, `tsconfig.json`, `vite.config.ts`, `index.html`, `server.js`, `.gitignore`, `.gcloudignore`
- Create: `src/types.ts`, `src/game/cheats.ts`
- Test: `tests/cheats.test.ts`

**Interfaces:**
- Produces in `src/types.ts`:
  - `export type GameMode = '1P_CPU' | '2P_VS' | '2P_COOP'`
  - `export type GraphicsQuality = 'ultra' | 'performance'`
  - `export type CheatCodeId = 'BIG_HEAD' | 'PERMA_FIRE' | 'INF_TURBO' | 'HYPER_BLITZ' | 'NO_KEEPERS' | 'SUPER_RAIN'`
  - `export type MatchPhase = 'PRE_GAME' | 'KICKOFF' | 'PLAYING' | 'LATE_HIT' | 'HALFTIME' | 'OVERTIME' | 'POST_MATCH'`
  - `export type PlayerAnimState = 'IDLE' | 'RUN' | 'TURBO_RUN' | 'SPIN' | 'TACKLE' | 'DIVE' | 'BICYCLE' | 'KNOCKED_DOWN' | 'CELEBRATE'`
  - `export interface TeamDef { id: string; name: string; shortName: string; primaryHex: number; accentHex: number; keeperHex: number; cssPrimary: string; cssAccent: string; stats: { speed: number; power: number; tackle: number; turbo: number }; players: [string, string, string]; }`
  - `export const TEAMS: readonly TeamDef[]` (4 teams from spec: Iron Wolves, Neon Vipers, Crimson Titans, Midnight Phantoms)
  - `export const ARENA = { halfLength: 22, halfWidth: 13, goalHalfWidth: 3.6, goalHeight: 3.2, goalDepth: 2.6, halfDurationSec: 90, lateHitSec: 2.5, hitStopSec: 0.07 } as const`
  - `export interface InputFrame { moveX: number; moveY: number; turbo: boolean; pass: boolean; passPressed: boolean; shoot: boolean; shootPressed: boolean; shootReleased: boolean; specialPressed: boolean; alleyOopPressed: boolean; pausePressed: boolean; }`
  - `export interface MatchEvent` (discriminated union: `GOAL`, `TACKLE_HIT`, `LATE_HIT`, `POWER_SHOT`, `ALLEY_OOP_LAUNCH`, `ALLEY_OOP_VOLLEY`, `SPIN_JUKE`, `ON_FIRE`, `TEAM_FIRE`, `POST_HIT`, `PASS`, `SAVE`, `HALFTIME`, `OVERTIME`, `MATCH_END`, `WHISTLE`)
  - `export interface MatchSnapshot` (read-only render/HUD snapshot of phase, clock, half, scores, players, ball, alleyOopTarget, activeCheats, teamFire, hitStopRemaining, slowMoRemaining, stats)
- Produces in `src/game/cheats.ts`:
  - `export interface CheatDefinition { id: CheatCodeId; digits: [number, number, number]; name: string; description: string; }`
  - `export const CHEAT_CATALOG: readonly CheatDefinition[]` (`1-1-1`, `2-2-2`, `3-3-3`, `4-4-4`, `5-5-5`, `0-9-9`)
  - `export function lookupCheat(digits: [number, number, number]): CheatDefinition | null`
  - `export function applyCheatDigits(active: ReadonlySet<CheatCodeId>, digits: [number, number, number]): { next: Set<CheatCodeId>; matched: CheatDefinition | null; action: 'enabled' | 'disabled' | 'invalid' }`

- [ ] **Step 1: Scaffold config files & install dependencies**

Create `package.json` (`type: "module"`, scripts `dev: vite`, `build: tsc --noEmit && vite build`, `test: vitest run`, `start: node server.js`; deps `three`, `express`; devDeps `@types/three`, `typescript`, `vite`, `vitest`), `tsconfig.json` (strict ES2022 + DOM), `vite.config.ts`, `index.html` (semantic HTML5 shell with `#game-canvas`, `#ui-root`, and `<dialog id="pause-dialog">`), `server.js` (serves `dist/` on `PORT || 8080` binding `K_SERVICE ? '0.0.0.0' : '127.0.0.1'`), `.gitignore`, and `.gcloudignore`. Run `bun install`.

- [ ] **Step 2: Write the failing test in `tests/cheats.test.ts`**

Test assertions:
- `lookupCheat([1, 1, 1])?.id === 'BIG_HEAD'` and all 6 catalog codes (`1-1-1`, `2-2-2`, `3-3-3`, `4-4-4`, `5-5-5`, `0-9-9`) resolve.
- `applyCheatDigits(new Set(), [9, 8, 7])` returns `{ action: 'invalid', matched: null }` with empty `next`.
- `applyCheatDigits` enables `BIG_HEAD` on first entry (`action: 'enabled'`) and disables it on second entry (`action: 'disabled'`).
- Stacking multiple codes (`[1,1,1]`, `[3,3,3]`, `[0,9,9]`) preserves all active codes without mutating the input set.
- `TEAMS` contains exactly 4 teams with distinct IDs and 3 player names each.

- [ ] **Step 3: Run test to verify it fails**

Run: `bun run test tests/cheats.test.ts`
Expected: FAIL (missing modules `src/types.ts` / `src/game/cheats.ts`).

- [ ] **Step 4: Implement `src/types.ts` and `src/game/cheats.ts`**

Define all shared types, `ARENA` constants, the 4 `TEAMS` from the spec, and pure cheat-code catalog/toggling functions.

- [ ] **Step 5: Run tests & syntax check**

Run: `bun run test tests/cheats.test.ts && node --check server.js`
Expected: PASS (0 failures, clean syntax).

---

### Task 2: Unified Input Manager (Gamepad API + Rumble + 1P/2P Keyboard)

**Files:**
- Create: `src/input/InputManager.ts`
- Test: `tests/input.test.ts`

**Interfaces:**
- Consumes: `InputFrame` from `src/types.ts`
- Produces in `src/input/InputManager.ts`:
  - `export type InputDeviceKind = 'gamepad' | 'keyboard'`
  - `export interface SlotStatus { slot: 0 | 1; device: InputDeviceKind; label: string; connected: boolean; gamepadIndex: number | null; }`
  - `export interface MenuNavEvent { slot: 0 | 1; dirX: -1 | 0 | 1; dirY: -1 | 0 | 1; confirm: boolean; cancel: boolean; slotCycle: [boolean, boolean, boolean]; applyCode: boolean; start: boolean; }`
  - `export class InputManager`:
    - `constructor(options?: { getGamepads?: () => (Gamepad | null)[]; targetWindow?: EventTarget })`
    - `poll(): void` (updates both player slots from connected gamepads + keyboard, computes `justPressed`/`justReleased` edges)
    - `getFrame(slot: 0 | 1): InputFrame`
    - `getMenuNav(slot: 0 | 1): MenuNavEvent`
    - `getSlotStatus(slot: 0 | 1): SlotStatus`
    - `rumble(slot: 0 | 1, intensity: number, durationMs: number): void`
    - `onDeviceChange(cb: (statuses: [SlotStatus, SlotStatus]) => void): () => void`
    - `dispose(): void`

- [ ] **Step 1: Write the failing test in `tests/input.test.ts`**

Test assertions:
- Radial deadzone (`0.18`): stick `(0.10, -0.10)` yields `moveX === 0, moveY === 0`; stick `(0.8, 0)` rescales smoothly to positive `moveX` with length `<= 1` and never `NaN`.
- Sparse gamepad array `[null, mockGamepad]` binds the connected gamepad cleanly to slot 0 without throwing; disconnecting it mid-poll resets slot 0 to keyboard and zeroed movement.
- Trigger threshold (`0.35`): RT value `0.2` yields `turbo === false`; `0.6` yields `turbo === true`.
- Edge detection: holding `X` across two `poll()` calls produces `shootPressed === true` on frame 1, `false` on frame 2, and `shootReleased === true` on frame 3 when released.
- Keyboard P1 (`WASD`, `ShiftLeft`, `Space`, `KeyJ`, `KeyK`, `KeyE`) and P2 (`Arrow*`, `ShiftRight`, `KeyM`, `KeyN`, `Comma`, `Slash`) produce independent `InputFrame`s for slots 0 and 1.
- `rumble(0, 0.8, 120)` invokes `vibrationActuator.playEffect('dual-rumble', ...)` when present and silently no-ops when missing or when `playEffect` rejects.

- [ ] **Step 2: Run test to verify it fails**

Run: `bun run test tests/input.test.ts`
Expected: FAIL (missing `src/input/InputManager.ts`).

- [ ] **Step 3: Implement `src/input/InputManager.ts`**

Implement Standard Gamepad mapping (`buttons[0]=A/pass`, `buttons[2]=X/shoot`, `buttons[1]=B/special`, `buttons[3]=Y/alleyOop`, `buttons[5]/buttons[7]=RB/RT turbo`, `buttons[9]=Start`, `buttons[12..15]=D-pad`), radial deadzone normalization, keyboard listeners, auto-device switching on last input, and guarded dual-rumble.

- [ ] **Step 4: Run test to verify it passes**

Run: `bun run test tests/input.test.ts`
Expected: PASS.

---

### Task 3: Core Arcade Soccer Simulation Engine (`MatchEngine` + `AiController`)

**Files:**
- Create: `src/game/AiController.ts`
- Create: `src/game/MatchEngine.ts`
- Test: `tests/matchEngine.test.ts`

**Interfaces:**
- Consumes: `ARENA`, `TEAMS`, `CheatCodeId`, `GameMode`, `InputFrame`, `MatchEvent`, `MatchPhase`, `MatchSnapshot`, `PlayerAnimState` from `src/types.ts`
- Produces in `src/game/AiController.ts`:
  - `export function computeAiInput(playerIndex: number, state: InternalMatchState, rubberBandFactor: number): InputFrame`
- Produces in `src/game/MatchEngine.ts`:
  - `export interface MatchConfig { mode: GameMode; teamAIndex: number; teamBIndex: number; cheats: ReadonlySet<CheatCodeId>; }`
  - `export class MatchEngine`:
    - `constructor(config: MatchConfig)`
    - `startMatch(): void`
    - `setPaused(paused: boolean): void`
    - `isPaused(): boolean`
    - `step(dtSec: number, p1Input: InputFrame, p2Input: InputFrame): MatchEvent[]` (internal `1/60` fixed accumulator + hit-stop & slow-mo time scaling)
    - `getSnapshot(): MatchSnapshot`
    - `resetMatch(config?: MatchConfig): void`

- [ ] **Step 1: Write the failing tests in `tests/matchEngine.test.ts`**

Test assertions covering every core mechanic + all Review Focus failure modes:
- **Arena rebound:** Ball travelling into sideline (`|z| > ARENA.halfWidth`) or non-goal end wall rebounds inward with restitution (`> 0.7`) without stopping play.
- **Blitz Tackle & Knockdown:** Defender tackling ball carrier within lunge range triggers `TACKLE_HIT` event, sets `hitStopRemaining >= 0.06`, knocks victim into `KNOCKED_DOWN` (`stunTimer > 1.0`), pops ball loose, and never calls a foul; `HYPER_BLITZ` doubles launch velocity.
- **Spin Juke invulnerability:** Ball carrier pressing `specialPressed` with sufficient turbo enters `SPIN` and evades an overlapping Blitz tackle without losing possession.
- **Alley-Oop Lob & Aerial Volley + Fallback:** Pressing `alleyOopPressed` with an upright teammate launches a high arc (`vy > 8`), sets `alleyOopTarget`, and emits `ALLEY_OOP_LAUNCH`; pressing `shootPressed` while `ball.y > 0.9` and receiver within `4.0m` triggers `ALLEY_OOP_VOLLEY` (`BICYCLE` state + slow-mo). Pressing `alleyOopPressed` while teammate is knocked down or shooting outside the window falls back safely without `NaN` or locked state.
- **ON FIRE & TEAM FIRE:** Scoring 2 consecutive goals by the same player ignites `onFire = true` (turbo stops draining); scoring 3 consecutive team goals ignites `teamFire[team] = true`; an opponent goal extinguishes both. `PERMA_FIRE` and `INF_TURBO` cheats hold fire/turbo permanently.
- **Late Hit Window & No Double-Goal:** Ball entering goal mouth emits `GOAL`, increments score by `1`, enters `LATE_HIT` for `2.5s`, freezes match clock; leaving the ball inside the goal during `LATE_HIT` never increments score again; tackling an opponent during `LATE_HIT` still lands and emits `LATE_HIT` event; after `2.5s` positions reset to kickoff.
- **No Goalkeepers (`5-5-5`):** With `NO_KEEPERS` active, all 3 players per team have `isKeeper === false` and outfield switching cycles cleanly across all 3 without out-of-bounds indices.
- **Halftime, Golden Goal Overtime & Rematch:** Reaching `0:00` in Half 1 enters `HALFTIME` (clock frozen) then Half 2; reaching `0:00` in Half 2 tied enters `OVERTIME`, where the first goal transitions directly to `POST_MATCH`; `resetMatch()` zeroes scores, streaks, fire states, and resets clock to `90s`.

- [ ] **Step 2: Run test to verify it fails**

Run: `bun run test tests/matchEngine.test.ts`
Expected: FAIL (missing `src/game/MatchEngine.ts`).

- [ ] **Step 3: Implement `src/game/AiController.ts` and `src/game/MatchEngine.ts`**

Implement the 60Hz fixed-timestep arcade simulation with magnetic dribbling, charged curved power shots, alley-oop lobs/volleys, Blitz shoulder checks & flying dives, tackle-able goalkeepers, role-aware outfield AI with subtle arcade rubber-banding, On Fire / Team Fire progression, Late Hit window, and all 6 Midway cheat modifiers.

- [ ] **Step 4: Run test to verify it passes**

Run: `bun run test tests/matchEngine.test.ts`
Expected: PASS.

---

### Task 4: Unreal-Style 3D Stadium, Articulated Players, GLSL Shaders & Scene Renderer

**Files:**
- Create: `src/render/StadiumBuilder.ts`
- Create: `src/render/PlayerMesh.ts`
- Create: `src/render/VfxSystem.ts`
- Create: `src/render/SceneRenderer.ts`

**Interfaces:**
- Consumes: `ARENA`, `TEAMS`, `GraphicsQuality`, `MatchEvent`, `MatchSnapshot`, `TeamDef` from `src/types.ts`
- Produces in `src/render/StadiumBuilder.ts`:
  - `export interface StadiumRig { group: THREE.Group; update(dt: number, time: number, bannerText: string, teamFire: [boolean, boolean], burningGoal: [number, number]): void; setQuality(q: GraphicsQuality): void; }`
  - `export function buildStadium(scene: THREE.Scene): StadiumRig` (procedural high-res mowed striped wet turf albedo/bump/roughness canvas maps on `MeshPhysicalMaterial` with `clearcoat`, 4 floodlight towers + directional shadows + additive GLSL volumetric light-cone meshes, tiered stadium stands with animated instanced glowing crowd, dynamic canvas LED perimeter boards, goal frames with reactive glowing nets)
- Produces in `src/render/PlayerMesh.ts`:
  - `export class PlayerVisual`:
    - `constructor(team: TeamDef, isKeeper: boolean, jerseyNumber: number)`
    - `readonly root: THREE.Group`
    - `sync(player: MatchSnapshot['players'][number], dt: number, time: number, bigHead: boolean, controlledLabel: 'P1' | 'P2' | null): void` (articulated limbs, procedural animation state machine for all `PlayerAnimState`s, `2.3x` Big Head scaling, On Fire molten rim glow + ground ring, diegetic turf turbo arc, overhead P1/P2 chevron)
- Produces in `src/render/VfxSystem.ts`:
  - `export class VfxSystem`:
    - `constructor(scene: THREE.Scene)`
    - `handleEvents(events: readonly MatchEvent[]): void` (sparks, turf chunks, expanding GLSL shockwave rings, goal pyro fountains)
    - `update(dt: number, time: number, snapshot: MatchSnapshot, quality: GraphicsQuality): void` (custom GLSL fire aura on On Fire ball, pulsing alley-oop turf target reticle, rain streaks + periodic storm lightning flashes when `SUPER_RAIN` is active)
- Produces in `src/render/SceneRenderer.ts`:
  - `export class SceneRenderer`:
    - `constructor(canvas: HTMLCanvasElement)`
    - `configureTeams(teamA: TeamDef, teamB: TeamDef, noKeepers: boolean): void`
    - `setQuality(quality: GraphicsQuality): void`
    - `setAttractMode(enabled: boolean): void` (smooth cinematic orbital camera over the floodlit pitch during Pre-Game)
    - `render(dt: number, snapshot: MatchSnapshot | null, events: readonly MatchEvent[]): void` (broadcast-action tracking camera with smooth alley-oop zoom, directional trauma screen-shake, `EffectComposer` + `UnrealBloomPass` + `OutputPass`)
    - `resize(): void`
    - `dispose(): void`

- [ ] **Step 1: Implement `src/render/StadiumBuilder.ts`**

Build procedural canvas textures (wet striped pitch albedo, bump map, puddle roughness map, scrolling LED perimeter board canvas), dark midnight sky/fog, 4 floodlight pylons with additive GLSL volumetric light cones, instanced glowing crowd stands, and goals with emissive rims and reactive nets.

- [ ] **Step 2: Implement `src/render/PlayerMesh.ts` and `src/render/VfxSystem.ts`**

Build chunky stylized Blitz/Hangtime articulated 3D character rigs with diegetic turf rings/turbo arcs, P1/P2 indicators, Big Head & On Fire shaders, plus pooled GPU particles (sparks, turf, embers, rain, goal pyro), GLSL fireball/shockwave shaders, and alley-oop landing reticle.

- [ ] **Step 3: Implement `src/render/SceneRenderer.ts`**

Wire `WebGLRenderer` (`ACESFilmicToneMapping`, `PCFSoftShadowMap`), `EffectComposer` (`RenderPass`, `UnrealBloomPass`, `OutputPass`), dynamic broadcast/attract camera with trauma shake and zoom punch-in, and `Ultra` vs `Performance` quality scaling.

- [ ] **Step 4: Verify TypeScript compilation**

Run: `bunx tsc --noEmit`
Expected: PASS with 0 errors.

---

### Task 5: Procedural Web Audio SFX & Midway Arcade Announcer

**Files:**
- Create: `src/audio/AudioEngine.ts`
- Test: `tests/audio.test.ts`

**Interfaces:**
- Consumes: `MatchEvent` from `src/types.ts`
- Produces in `src/audio/AudioEngine.ts`:
  - `export interface CalloutBanner { text: string; subtext?: string; tone: 'fire' | 'blitz' | 'goal' | 'oop' | 'info'; id: number; }`
  - `export class AudioEngine`:
    - `constructor(options?: { onCallout?: (banner: CalloutBanner) => void })`
    - `unlock(): void` (resumes/creates `AudioContext` safely on first user interaction)
    - `setMuted(muted: boolean): void`
    - `isMuted(): boolean`
    - `playUiTick(): void`
    - `playCodeAccepted(enabled: boolean): void`
    - `playCodeInvalid(): void`
    - `processEvents(events: readonly MatchEvent[]): void` (triggers procedural SFX + throttled Midway announcer callouts & `onCallout` banners)

- [ ] **Step 1: Write the failing test in `tests/audio.test.ts`**

Test assertions:
- Processing `GOAL`, `TACKLE_HIT`, `ALLEY_OOP_VOLLEY`, `ON_FIRE`, `TEAM_FIRE`, and `LATE_HIT` events emits non-empty arcade `CalloutBanner` callbacks with matching tones (`goal`, `blitz`, `oop`, `fire`) even in a headless Node/Vitest environment without `AudioContext` or `speechSynthesis`.
- Muting via `setMuted(true)` suppresses audio synthesis without throwing and still delivers visual `CalloutBanner` callbacks.

- [ ] **Step 2: Run test to verify it fails**

Run: `bun run test tests/audio.test.ts`
Expected: FAIL (missing `src/audio/AudioEngine.ts`).

- [ ] **Step 3: Implement `src/audio/AudioEngine.ts`**

Implement Web Audio procedural synthesis (layered tackle crunch, power-shot bass cannon, goal horn + filtered crowd roar, goalpost clang, turbo/spin whoosh, alley-oop chime, broken kickoff whistle, thunder) plus guarded `speechSynthesis` voice callouts and `CalloutBanner` emissions.

- [ ] **Step 4: Run test to verify it passes**

Run: `bun run test tests/audio.test.ts`
Expected: PASS.

---

### Task 6: Midway Pre-Game Screen, Arcade HUD, Native `<dialog>` Pause/Controls & Main Integration

**Files:**
- Create: `src/styles/main.css`
- Create: `src/ui/PreGameScreen.ts`
- Create: `src/ui/MatchHud.ts`
- Create: `src/ui/PauseModal.ts`
- Create: `src/ui/PostMatchOverlay.ts`
- Create: `src/main.ts`

**Interfaces:**
- Consumes: `TEAMS`, `GameMode`, `GraphicsQuality`, `CheatCodeId`, `MatchSnapshot`, `MatchEvent` from `src/types.ts`; `CHEAT_CATALOG`, `applyCheatDigits` from `src/game/cheats.ts`; `InputManager`, `SlotStatus` from `src/input/InputManager.ts`; `MatchEngine` from `src/game/MatchEngine.ts`; `SceneRenderer` from `src/render/SceneRenderer.ts`; `AudioEngine`, `CalloutBanner` from `src/audio/AudioEngine.ts`.
- Produces: Complete playable browser application wired in `src/main.ts`, built to `dist/` and served via `server.js`.

- [ ] **Step 1: Create `src/styles/main.css`**

Dark Unreal-stadium neon-metallic arcade aesthetic: `display: block` on full-viewport `100dvw × 100dvh` canvas, translucent obsidian HUD/pre-game glass panels with molten orange / electric cyan / volt gold accents, CSS grid/flexbox with logical properties, native `<dialog>:modal` with `overscroll-behavior: contain` and `::backdrop` dim/blur, animated Midway callout banner keyframes, and pulsing alley-oop prompt.

- [ ] **Step 2: Implement `src/ui/PreGameScreen.ts`, `src/ui/MatchHud.ts`, `src/ui/PauseModal.ts`, and `src/ui/PostMatchOverlay.ts`**

- `PreGameScreen`: Mode selector (`1P VS CPU`, `2P VERSUS`, `2P CO-OP`), live P1/P2 controller connection badges, 4 team cards with stat bars, classic 3-box Midway cheat code dials (clickable + gamepad/keyboard cycleable) + expandable `<details>` **"SECRET CODES"** cheat-sheet drawer for instant toggle/discovery, `Ultra`/`Performance` toggle, Mute toggle, and **KICK OFF!** CTA.
- `MatchHud`: Broadcast-arcade scorebug (team logos/colors, scores, clock, half/OVERTIME badge, `LATE HIT!` timer), P1/P2 turbo gauges with `ON FIRE` flames, animated Midway callout banners, pulsing `"SHOOT! ALLEY-OOP!"` prompt when an alley-oop window is active, and auto-adapting gamepad/keyboard button legend.
- `PauseModal`: Native `<dialog>` opened with `.showModal()` (`<form method="dialog">`, Resume, Restart, Controls guide, Quality & Mute toggles, Quit to Pre-Game).
- `PostMatchOverlay`: Final score, MVP & match stats (Goals, Blitz Knockdowns, Alley-Oops, On Fire Streaks), instant **REMATCH** and **TEAM SELECT** buttons.

- [ ] **Step 3: Implement `src/main.ts`**

Wire `SceneRenderer`, `InputManager`, `AudioEngine`, `MatchEngine`, and UI controllers in a `requestAnimationFrame` loop with attract camera in `PRE_GAME`, smooth transition into live match, gamepad rumble dispatch on `TACKLE_HIT`/`GOAL`/`POWER_SHOT`/`ALLEY_OOP_VOLLEY`, and responsive window resize.

- [ ] **Step 4: Run full verification suite**

Run:
```bash
bun run test
bun run build
node --check server.js
```
Expected: All Vitest tests PASS, `tsc --noEmit && vite build` succeeds with 0 errors and emits `dist/`, `server.js` syntax passes.

- [ ] **Step 5: Live smoke verification in headless browser**

Start `node server.js` temporarily (or verify via browser subagent on `http://localhost:8080`), confirm 0 console errors, verify Pre-Game Midway screen renders over the live 3D floodlit stadium, test entering cheat code `1-1-1`, click **KICK OFF!**, verify live 3D match canvas + HUD render cleanly, then verify whether to deploy or present per `build-application` Step 12.
