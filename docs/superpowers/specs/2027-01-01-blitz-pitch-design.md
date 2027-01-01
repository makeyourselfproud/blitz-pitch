# BLITZ PITCH — Design Document

**Date:** 2027-01-01  
**Concept:** 3v3 Arcade Soccer fusing *NBA Hangtime* and *NFL Blitz* with Unreal-style 3D visuals, Midway-style pre-game screen, and local 1P/2P gameplay with full controller support.

---

## 1. Intent & Why

Build an immediately playable, high-adrenaline 3D browser arcade soccer game that captures the golden-era Midway sports feel—zero downtime, zero fouls, outrageous athleticism, glowing fire streaks, bone-crunching hits, and booming announcer energy—rendered with dark, moody, high-contrast Unreal-style stadium graphics (floodlight beams, wet reflective turf, HDR bloom, sparks, and camera impact).

Players jump straight into local couch or solo play using USB/Bluetooth gamepads (with rumble) or keyboard, pick teams and enter classic Midway pre-game cheat codes, and immediately launch into chaotic 3v3 matches.

---

## 2. Goals, Non-Goals & Anti-Goals

### Goals
- **Unmistakable Hangtime × Blitz Core Loop:** 3v3 compact enclosed pitch (balls rebound off illuminated perimeter boards—no throw-ins or out-of-bounds delays), zero fouls/cards, turbo meter, 360° spin jukes, lobbed alley-oop bicycle kicks/volleys, "ON FIRE" / "TEAM FIRE" streaks, brutal Blitz tackles with launch knockdowns, and a post-goal "LATE HIT" window.
- **Unreal-Style 3D Visuals at 60 FPS:** Three.js WebGL PBR pipeline with ACES Filmic tone mapping, `UnrealBloomPass` HDR glow, wet clearcoat turf reflecting floodlights and fire trails, volumetric-style stadium light cones, custom GLSL fire/shockwave/rain effects, articulated stylized muscular arcade characters, dynamic broadcast-action camera with zoom/shake, and 60–80ms hit-stop freeze frames on big impacts.
- **Midway Pre-Game Screen:** Live 3D stadium attract backdrop, mode selection (`1P VS CPU`, `2P VERSUS`, `2P CO-OP VS CPU`), controller hot-plug lobby, 4 distinct arcade teams with unique palettes/stats, classic 3-slot Midway secret cheat code screen (Big Head Mode, Permanent On Fire, Infinite Turbo, Hyper Blitz, No Goalkeepers, Super Rainstorm), and a Graphics Quality toggle (`Ultra` / `Performance`).
- **First-Class Controller + Keyboard Support:** Native HTML5 Gamepad API supporting 1–2 controllers (standard Xbox/PlayStation/generic mapping, analog deadzones, D-pad UI nav, and `dual-rumble` haptics on tackles/shots/goals) with full simultaneous 1P/2P keyboard controls and auto-switching button prompts.
- **Arcade Audio & Announcer:** Procedural Web Audio API stadium/impact/pyro sound effects plus bold arcade announcer callouts (layered Web Speech API + stylized on-screen Midway callout banners).

### Non-Goals
- Online networked multiplayer or matchmaking (local-only for now).
- User accounts, authentication, or cloud database persistence.
- Realistic soccer rules (no fouls, no offsides, no red/yellow cards, no throw-ins, no realistic stamina simulation).
- External third-party 3D model/audio downloads (all geometry, PBR canvas textures, shaders, and SFX are generated cleanly in code for instant load and zero broken links).

### Anti-Goals
- Sluggish or overly realistic simulation physics that make dribbling, passing, or alley-oops frustrating.
- Unreadable dark scenes where the ball, player ring, or teammate target gets lost in bloom or shadows.
- Controller-only lockouts that prevent testing or playing with a keyboard.

---

## 3. Approaches Considered

### Option 1: Three.js + `UnrealBloomPass` + Custom GLSL Shaders + Hand-Tuned Arcade Engine *(Selected)*
- **Stack:** Vite + TypeScript + Three.js (`EffectComposer`, `RenderPass`, `UnrealBloomPass`, `OutputPass`), custom procedural PBR textures & GLSL shaders, Web Audio API, HTML5 Gamepad API, served via a lightweight Node/Express static server (`PORT || 8080`).
- **Strengths:** Delivers authentic Unreal-style HDR stadium lighting, wet reflections, fire/shockwave shaders, and instant load with zero external asset failures. Hand-tuned arcade sports physics allow magnetic dribbling, curved flaming power shots, forgiving alley-oop timing windows, and snappy hit-stop freeze frames.
- **Trade-offs:** Stylized articulated arcade players and launch/tumble knockdown animations instead of photorealistic scans or multi-joint physics ragdolls.

### Option 2: Babylon.js + Full Rigid-Body Physics (Rapier) *(Not Selected)*
- **Strengths:** True multi-joint ragdoll physics and realistic rigid-body ball spin.
- **Trade-offs:** Rigid-body physics actively fights classic Midway arcade feel (bouncy dribbles, unreliable alley-oops, harder hit-stop tuning) and brings heavier initial bundle weight.

**Decision:** The user selected **Option 1** with the **Midway pre-game screen**.

---

## 4. Gameplay Specification

### 4.1 Pitch, Teams & Match Flow
- **Arena:** Compact enclosed 3v3 turf stadium (`44m × 26m` logical units) surrounded by glowing glass/LED perimeter dasher boards so the ball ricochets cleanly back into play—zero out-of-bounds stoppages. Goals are `7.2m` wide × `3.2m` tall with reactive deformable/flaming mesh nets.
- **Roster per Side:** 2 outfield arcade players + 1 agile AI goalkeeper. Goalkeepers actively charge loose balls and dive for shots, and *can* be Blitz-tackled out of the crease (stunned briefly if hit cleanly).
- **Match Structure:** Two **90-second** halves (3:00 total) with an arcade clock that stops during goal celebrations and halftime. Tied matches go straight into **Golden Goal Overtime** (first goal wins).
- **Late Hit Window:** Scoring triggers a **2.5-second** live "LATE HIT!" celebration window—goal pyro fires, net burns if On Fire, and players can still run around and Blitz-tackle opponents before snapping back to center kickoff.
- **CPU AI:** Role-aware arcade AI (ball carrier dribbles, spin-jukes when pressured, shoots when in range, or lobs alley-oops to open teammates; off-ball attacker makes diagonal runs into alley-oop space; defenders chase with turbo and attempt Blitz tackles). Subtle arcade rubber-banding keeps CPU games exciting without feeling rigged.

### 4.2 Controls (Gamepad + Keyboard)
Unified input layer maps Gamepad 0/1 and Keyboard P1/P2 into identical semantic actions (`moveX`, `moveY`, `turbo`, `pass`, `shoot`, `special`, `alleyOop`, `pause`).

| Context | Action | Gamepad (Standard) | Keyboard P1 | Keyboard P2 |
|---|---|---|---|---|
| **Move** | 360° Sprint / Aim | Left Stick / D-Pad | `W A S D` | Arrow Keys |
| **Turbo** | Hold for Boost / Empowered Moves | `RT` / `R2` (or `RB`/`R1`) | `Left Shift` | `Right Shift` |
| **Offense: Pass** | Crisp Pass to Teammate | `A` / `Cross` | `Space` | `M` or `Num 0` |
| **Offense: Alley-Oop Lob** | High Lob Ahead of Teammate | `Y` / `Triangle` (or `Turbo + Pass`) | `E` | `/` or `Num 3` |
| **Offense: Shoot / Volley** | Tap = Quick Shot; Hold = Power Shot; Mid-air = **Bicycle / Diving Volley** | `X` / `Square` | `J` or `F` | `N` or `Num 1` |
| **Offense: Spin Juke** | Invincible 360° Spin Dodge (uses Turbo) | `B` / `Circle` | `K` or `G` | `,` or `Num 2` |
| **Defense: Switch** | Switch to Closest Outfield Player | `A` / `Cross` | `Space` | `M` or `Num 0` |
| **Defense: Blitz Tackle** | Turbo Shoulder Check / Slide Tackle (No Fouls!) | `X` / `Square` | `J` or `F` | `N` or `Num 1` |
| **Defense: Flying Dive** | Long-Range Lunge Tackle (High Risk / Huge Launch) | `B` / `Circle` | `K` or `G` | `,` or `Num 2` |
| **Pause** | Pause / Controls / Quality Menu | `Start` / `Options` | `Escape` / `P` | `Enter` |

- **Gamepad Specifics:** Radial analog deadzone `0.18`, trigger threshold `0.35`, live connect/disconnect toast notifications, and `dual-rumble` haptics scaled to impact intensity (light pulse on pass/shot, heavy jolt on Blitz tackle/goal).
- **1P vs 2P Assignment:**
  - `1P VS CPU`: Controller 0 or P1 Keyboard controls Team A (switches between outfielders on pass/switch).
  - `2P VERSUS`: Slot 1 (Controller 0 or P1 Keyboard) controls Team A; Slot 2 (Controller 1 or P2 Keyboard) controls Team B.
  - `2P CO-OP VS CPU`: Slot 1 and Slot 2 each permanently control one of Team A's two outfield players!

### 4.3 Signature Arcade Mechanics
1. **Turbo Gauge:** 0–100 per player, shown both in the top arcade HUD and as a glowing diegetic arc directly under the controlled player's feet. Recharges automatically (`+24/s`) after a brief `0.35s` cooldown when not held. Infinite while On Fire or with Infinite Turbo code.
2. **Blitz Tackles & Knockdowns:**
   - Tackling with Turbo active increases lunge distance and impact impulse.
   - Clean contact triggers: **70ms hit-stop**, directional camera shake, dual-rumble, sparks + turf divot burst, shockwave ring shader, announcer bark (`"CRUSHED!"`, `"BOOM!"`, `"NO FOULS!"`), loose ball pop, and launches the victim in an arc (`1.35s` tumble + stand-up stun).
3. **Alley-Oop One-Timers (NBA Hangtime):**
   - Pressing **Alley-Oop Lob** launches a high glowing arc toward an open teammate's forward run and renders a pulsing **target reticle ring** on the turf.
   - While the ball is airborne in the catch window (`height > 0.9m` and within `4.0m` of the receiving teammate), a glowing `"SHOOT!"` prompt pulses above the receiver.
   - Pressing **Shoot** executes an acrobatic **Flaming Bicycle Kick** or **Diving Super Volley**: brief slow-mo (`0.35×` for `0.28s`), camera punch-in, blazing fire trail, massive curve/speed, and announcer callout (`"ALLEY-OOP BICYCLE!"`).
4. **ON FIRE & TEAM FIRE:**
   - Track consecutive team goals and player hot streaks.
   - **Player On Fire:** 2 consecutive goals by the same player (or 1 goal + 2 Blitz knockdowns without conceding). Grants infinite turbo, `+18%` speed, `+30%` shot power, glowing molten player rim-aura, and blazing fireball.
   - **Team Fire:** 3 consecutive unanswered goals by a team. Both outfielders ignite, stadium LED boards blaze orange/red, and scoring ignites the opponent's goal net in flames!
   - Extinguished immediately if the opposing team scores.

---

## 5. Pre-Game Midway Screen Specification

Rendered as crisp translucent neon-metallic arcade overlays floating directly over the live rotating 3D floodlit stadium camera:

1. **Title / Mode & Controller Bar:**
   - Bold metallic arcade logo **BLITZ PITCH**.
   - Mode selector: `1P VS CPU`, `2P VERSUS`, `2P CO-OP VS CPU`.
   - Live P1 / P2 input badges (`GAMEPAD 1 READY` / `KEYBOARD P1`, etc.) with automatic detection on any button press.
   - Quick Graphics toggle (`ULTRA` / `PERFORMANCE`) and Sound mute toggle.
2. **Team Select (4 Arcade Squads):**
   - **IRON WOLVES** — Steel Blue / Volt Gold (`SPD 8 | PWR 9 | TKL 9 | TRB 8`)
   - **NEON VIPERS** — Cyber Emerald / Obsidian (`SPD 10 | PWR 7 | TKL 7 | TRB 10`)
   - **CRIMSON TITANS** — Molten Red / Chrome (`SPD 7 | PWR 10 | TKL 10 | TRB 7`)
   - **MIDNIGHT PHANTOMS** — Electric Violet / Cyan (`SPD 9 | PWR 8 | TKL 8 | TRB 9`)
   - Each team has distinct outfield + keeper kits, glowing accents, and 2 named arcade players per team (e.g., *VOLT* & *SLEDGE* for Iron Wolves).
3. **Midway Pre-Game Secret Code Screen ("TONIGHT'S MATCHUP"):**
   - Classic 3-box Midway code dial (`[ 0 ] [ 0 ] [ 0 ]`) between Team 1 and Team 2 matchup cards, with visual icons & digits.
   - Controlled via Gamepad (`X`/`A`/`B` or D-pad to increment each slot, `Y`/Enter to apply code) OR clicking slots / toggling codes from an expandable **"SECRET CODES"** cheat-sheet drawer so every player can discover and stack codes effortlessly:
     - `1-1-1` — **BIG HEAD MODE** (2.3× player head scale)
     - `2-2-2` — **PERMANENT ON FIRE** (all players & ball start and stay On Fire)
     - `3-3-3` — **INFINITE TURBO** (turbo never drains)
     - `4-4-4` — **HYPER BLITZ** (2× tackle launch impulse & low-gravity knockdowns)
     - `5-5-5` — **NO GOALKEEPERS** (open-net 3v3 chaos — replaces keepers with a 3rd outfield striker!)
     - `0-9-9` — **SUPER RAINSTORM** (heavy rain streaks, slicker turf reflections, periodic lightning flashes)
   - Multiple codes can be stacked simultaneously with glowing active badges!
   - Big **"KICK OFF!"** button (or press `Start` / `A` / `Enter`) transitions smoothly from the orbital stadium camera down into the match broadcast camera.

---

## 6. Unreal-Style 3D Visuals & Audio Direction

### Visual Pipeline
- **Tone Mapping & Post-Processing:** `THREE.ACESFilmicToneMapping` (`exposure: 1.15`), `EffectComposer` with `RenderPass`, `UnrealBloomPass` (tuned high threshold ~`0.78`, strong crisp glow on floodlights, fire, neon trim, LED boards, and shockwaves without washing out the pitch), and `OutputPass`. In `Performance` mode, bloom/shadows/rain scale down cleanly.
- **Stadium & Lighting:**
  - Deep midnight atmosphere (`FogExp2`) with 4 towering corner floodlight stanchions casting real shadows + custom additive GLSL volumetric light-cone meshes.
  - Steep tiered stadium stands encircling the pitch with procedural glowing crowd specks that wave/flash on goals.
  - Perimeter LED ribbon boards with dynamic canvas texture scrolling arcade messages (`"BLITZ PITCH"`, `"NO FOULS"`, `"ON FIRE!"`, `"GOAL!!!"`).
  - Goalposts with emissive rim strips, reactive net mesh, and post-goal pyrotechnic flame jets behind each goal.
- **Wet Reflective Turf:** Procedural high-resolution canvas albedo (mowed stripes, crisp white pitch markings, center logo), normal/bump map, and puddle roughness map applied to a `MeshPhysicalMaterial` with `clearcoat` so floodlights and fireballs glisten across the pitch.
- **Characters:** Chunky stylized Blitz/Hangtime articulated 3D figures (head + visor/hair accent, broad armored-jersey torso with shoulder pads/collar accent, articulated upper/lower arms and legs, cleats). Clear visual readability: high-contrast team-colored ground rings under active players, turbo arc gauge on the turf, overhead `P1` / `P2` chevron markers, and a blazing halo when On Fire.
- **Custom Shaders & Particles:**
  - Animated GLSL fire shell for the On Fire ball and burning goal nets.
  - Expanding glowing ring shockwave mesh for Blitz tackles and Power Shots.
  - Instanced/pooled particle system for sparks, dirt/turf chunks, fire embers, goal fireworks, and rain streaks.

### Audio & Announcer
- **Procedural Web Audio Synthesizer:** Punchy layered impacts (sub-bass thump + noise crunch for tackles, metallic ring on posts, synthesized stadium horn + filtered crowd roar on goals, whoosh on turbo/spin, soaring chime on alley-oop launch, thunder clap during rainstorm).
- **Announcer System:** Web Speech API (optional voice with fast energetic pitch/rate, safely guarded if unavailable or muted) paired with bold arcade comic-style on-screen callout banners (`"HE'S ON FIRE!"`, `"BOOM!"`, `"FROM DOWNTOWN!"`, `"ALLEY-OOP!"`, `"CRUSHING TACKLE!"`, `"LATE HIT!"`, `"OVERTIME!"`).

---

## 7. Architecture & Constraints

- **Runtime & Deployment:** Node.js + Vite + TypeScript client app built into `dist/`, served by a minimal `server.js` (Express/Node HTTP) listening on `process.env.PORT || 8080` (`0.0.0.0` in Cloud Run when `K_SERVICE` is set, `127.0.0.1` locally). No `Dockerfile` (Cloud Run Node.js buildpack / `--no-build` compatible).
- **Module Boundaries:**
  - `src/types.ts` — Shared immutable config, team definitions, cheat codes, match state snapshots.
  - `src/input/InputManager.ts` — Unified Gamepad API (polling, deadzones, hot-plug, rumble) + 1P/2P Keyboard mapping + active device tracking.
  - `src/audio/AudioEngine.ts` — Web Audio procedural SFX + stadium ambience + announcer voice/banner bridge.
  - `src/game/MatchEngine.ts` — Pure fixed-timestep (`60Hz` accumulator) arcade soccer simulation: movement, magnetic dribble, passing, alley-oop arcs, power shots, Blitz tackles/knockdowns, goalkeeper AI, outfield AI, On Fire state, Late Hit window, clock/score, cheat-code modifiers, event queue for VFX/audio/rumble.
  - `src/render/StadiumBuilder.ts` — Procedural wet PBR turf textures, stadium stands, floodlight pylons + GLSL volumetric cones, glowing LED boards, goals & nets.
  - `src/render/PlayerMesh.ts` — Articulated stylized 3D player rig + procedural animation state machine + Big Head / On Fire visuals + diegetic turf ring/turbo arc.
  - `src/render/VfxSystem.ts` — Custom GLSL fire ball/net shaders, shockwave rings, pooled particles (sparks, turf, embers, rain, goal pyro), lightning flashes.
  - `src/render/SceneRenderer.ts` — Three.js renderer, `EffectComposer` + `UnrealBloomPass`, dynamic broadcast/orbit camera with hit-stop & trauma shake, quality scaling.
  - `src/ui/` — Pre-game Midway screen (mode/controller bar, team select, 3-slot Midway cheat codes), in-match arcade HUD (scorebug, turbo bars, callout banners, alley-oop prompt), pause/controls modal, post-match stat summary & instant rematch.
  - `server.js` — Production static server for `dist/` on `PORT`.
- **What's Left to the Builder:** Exact numeric tuning of pass/shot speeds, AI decision thresholds, exact GLSL noise constants, UI typography/CSS styling details, and unit test layout for the pure simulation core (`MatchEngine`).
