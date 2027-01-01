# BLITZ PITCH — 3v3 Arcade Soccer (macOS Apple Silicon)

**Soccer meets *NBA Hangtime* meets *NFL Blitz*** — built with Unreal-style 3D PBR stadium graphics, wet clearcoat turf, volumetric floodlights, `UnrealBloom` HDR effects, bone-crunching no-foul Blitz tackles, lobbed Alley-Oop bicycle kicks, **ON FIRE** / **TEAM FIRE** streaks, a Midway-style Pre-Game Secret Code screen, and full USB/Bluetooth controller support with dual-rumble haptics.

## Play on Apple Silicon Mac (M1 / M2 / M3 / M4)

### Option A: Download pre-built `.dmg` / `.zip` from GitHub Actions
1. Open the **Actions** tab → **Build macOS Apple Silicon App** → latest run → download **`BLITZ-PITCH-macOS-AppleSilicon`**.
2. Unzip / open the `.dmg` and drag **BLITZ PITCH.app** into **Applications**.
3. Because this build is unsigned, on first launch right-click **BLITZ PITCH.app → Open** (or run `xattr -cr "/Applications/BLITZ PITCH.app"` once in Terminal).

### Option B: Run or package locally on your Mac
```bash
bun install
bun run electron:dev   # Launch native Mac app window immediately
bun run mac:dmg        # Build Apple Silicon .dmg & .zip in ./release/
```

## Controls (Xbox / DualSense / Switch Pro & Keyboard)

| Action | Gamepad | Keyboard P1 | Keyboard P2 |
|---|---|---|---|
| **Move** | Left Stick / D-Pad | `W A S D` | Arrow Keys |
| **Turbo** | `RT` / `R2` (or `RB`) | `Left Shift` | `Right Shift` |
| **Pass / Switch** | `A` / Cross | `Space` | `M` / `Num 0` |
| **Shoot / Blitz Tackle** | `X` / Square | `J` / `F` | `N` / `Num 1` |
| **Spin Juke / Flying Dive** | `B` / Circle | `K` / `G` | `,` / `Num 2` |
| **Alley-Oop Lob** | `Y` / Triangle (or `RT + A`) | `E` | `/` / `Num 3` |
| **Pause** | `Start` / Options | `Esc` / `P` | `Enter` |

## Midway Pre-Game Secret Codes
Enter in the 3-slot **TONIGHT'S MATCHUP** dial (or toggle in the Secret Codes directory):
- `1-1-1` — **BIG HEAD MODE**
- `2-2-2` — **PERMANENT ON FIRE**
- `3-3-3` — **INFINITE TURBO**
- `4-4-4` — **HYPER BLITZ** (2× launch physics & low-gravity knockdowns)
- `5-5-5` — **NO GOALKEEPERS** (3v3 open-net chaos)
- `0-9-9` — **SUPER RAINSTORM** (heavy storm rain + lightning flashes)
