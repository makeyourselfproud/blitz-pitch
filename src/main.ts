import './styles/main.css';
import { TEAMS, type GraphicsQuality, type MatchEvent } from './types';
import { InputManager } from './input/InputManager';
import { MatchEngine } from './game/MatchEngine';
import { SceneRenderer } from './render/SceneRenderer';
import { AudioEngine } from './audio/AudioEngine';
import { PreGameScreen, type PreGameSelection } from './ui/PreGameScreen';
import { MatchHud } from './ui/MatchHud';
import { PauseModal } from './ui/PauseModal';
import { PostMatchOverlay } from './ui/PostMatchOverlay';

type AppScreen = 'PRE_GAME' | 'MATCH' | 'POST_MATCH';

function bootstrap(): void {
  const desktop = (window as unknown as { blitzDesktop?: { platform?: string } }).blitzDesktop;
  if (desktop?.platform === 'darwin') {
    document.documentElement.classList.add('is-mac');
  }
  const canvas = document.getElementById('game-canvas') as HTMLCanvasElement;
  const uiRoot = document.getElementById('ui-root') as HTMLElement;

  const renderer = new SceneRenderer(canvas);
  const input = new InputManager();

  let currentScreen: AppScreen = 'PRE_GAME';
  let quality: GraphicsQuality = 'ultra';
  let selection: PreGameSelection = {
    mode: '1P_CPU',
    teamAIndex: 0,
    teamBIndex: 2,
    cheats: new Set(),
    quality: 'ultra',
    muted: false,
  };

  let matchEngine = new MatchEngine({
    mode: selection.mode,
    teamAIndex: selection.teamAIndex,
    teamBIndex: selection.teamBIndex,
    cheats: selection.cheats,
  });

  const matchHud = new MatchHud(uiRoot, () => openPause());
  const audio = new AudioEngine({
    onCallout: (banner) => {
      if (currentScreen === 'MATCH') {
        matchHud.showCallout(banner);
      }
    },
  });

  const postMatch = new PostMatchOverlay(uiRoot, {
    onRematch: () => {
      audio.unlock();
      audio.playUiTick();
      startMatch(selection);
    },
    onPreGame: () => {
      audio.playUiTick();
      enterPreGame();
    },
  });

  let suppressPauseUntilRelease = false;

  const blurActiveElement = () => {
    const active = document.activeElement as HTMLElement | null;
    if (active && typeof active.blur === 'function') {
      active.blur();
    }
  };

  const pauseModal = new PauseModal({
    onAction: (action) => {
      suppressPauseUntilRelease = true;
      blurActiveElement();
      if (action === 'resume') {
        matchEngine.setPaused(false);
      } else if (action === 'restart') {
        startMatch(selection);
      } else if (action === 'pregame') {
        enterPreGame();
      }
    },
    onQualityToggle: () => {
      quality = quality === 'ultra' ? 'performance' : 'ultra';
      selection.quality = quality;
      renderer.setQuality(quality);
      return quality;
    },
    onMuteToggle: () => {
      const next = !audio.isMuted();
      selection.muted = next;
      audio.setMuted(next);
      return next;
    },
  });

  let preGame!: PreGameScreen;

  const openPause = () => {
    if (currentScreen !== 'MATCH') return;
    matchEngine.setPaused(true);
    pauseModal.open(quality, audio.isMuted());
  };

  const applyTeamPreview = (sel: PreGameSelection) => {
    selection = {
      ...sel,
      cheats: new Set(sel.cheats),
    };
    const teamA = TEAMS[sel.teamAIndex] ?? TEAMS[0];
    const teamB = TEAMS[sel.teamBIndex] ?? TEAMS[2];
    renderer.configureTeams(teamA, teamB, sel.cheats.has('NO_KEEPERS'));
    if (currentScreen === 'PRE_GAME') {
      matchEngine = new MatchEngine({
        mode: sel.mode,
        teamAIndex: sel.teamAIndex,
        teamBIndex: sel.teamBIndex,
        cheats: sel.cheats,
      });
    }
  };

  const startMatch = (sel: PreGameSelection) => {
    audio.unlock();
    blurActiveElement();
    suppressPauseUntilRelease = true;
    applyTeamPreview(sel);
    matchEngine = new MatchEngine({
      mode: sel.mode,
      teamAIndex: sel.teamAIndex,
      teamBIndex: sel.teamBIndex,
      cheats: sel.cheats,
    });
    matchEngine.startMatch();
    renderer.setAttractMode(false);
    currentScreen = 'MATCH';
    matchHud.mount([input.getSlotStatus(0), input.getSlotStatus(1)]);
  };

  const enterPreGame = () => {
    pauseModal.close();
    currentScreen = 'PRE_GAME';
    renderer.setAttractMode(true);
    preGame = new PreGameScreen(
      uiRoot,
      selection,
      [input.getSlotStatus(0), input.getSlotStatus(1)],
      {
        onStartMatch: (sel) => startMatch(sel),
        onSelectionPreview: (sel) => applyTeamPreview(sel),
        onQualityChange: (q) => {
          quality = q;
          selection.quality = q;
          renderer.setQuality(q);
        },
        onMuteToggle: (muted) => {
          selection.muted = muted;
          audio.setMuted(muted);
        },
        onUiTick: () => audio.playUiTick(),
        onCodeResult: (action) => {
          if (action === 'invalid') audio.playCodeInvalid();
          else audio.playCodeAccepted(action === 'enabled');
        },
      },
    );
    applyTeamPreview(selection);
    preGame.render();
  };

  input.onDeviceChange((statuses) => {
    if (currentScreen === 'PRE_GAME') {
      preGame.updateStatuses(statuses);
    } else if (currentScreen === 'MATCH') {
      matchHud.updateDeviceLegend(statuses);
    }
  });

  // Unlock Web Audio on first user interaction
  const unlockOnce = () => audio.unlock();
  window.addEventListener('pointerdown', unlockOnce, { passive: true });
  window.addEventListener('keydown', unlockOnce, { passive: true });
  window.addEventListener('resize', () => renderer.resize());

  const triggerRumbleForEvents = (events: readonly MatchEvent[]) => {
    for (const ev of events) {
      if (ev.type === 'TACKLE_HIT' || ev.type === 'LATE_HIT') {
        input.rumble(0, 0.9, 160);
        input.rumble(1, 0.9, 160);
      } else if (ev.type === 'GOAL') {
        input.rumble(0, 1.0, 280);
        input.rumble(1, 1.0, 280);
      } else if (ev.type === 'ALLEY_OOP_VOLLEY') {
        input.rumble(0, 0.85, 200);
        input.rumble(1, 0.85, 200);
      } else if (ev.type === 'POWER_SHOT') {
        const slot = ev.team === 0 ? 0 : 1;
        input.rumble(slot, 0.55, 95);
      }
    }
  };

  enterPreGame();

  let lastTime = performance.now();
  const loop = (now: number) => {
    const dt = Math.min(0.05, Math.max(0.001, (now - lastTime) / 1000));
    lastTime = now;

    input.poll();

    if (currentScreen === 'PRE_GAME') {
      preGame.handleGamepadNav(input.getMenuNav(0), input.getMenuNav(1));
      renderer.render(dt, matchEngine.getSnapshot(), []);
    } else if (currentScreen === 'MATCH') {
      const f1 = input.getFrame(0);
      const f2 = input.getFrame(1);
      const nav0 = input.getMenuNav(0);
      const nav1 = input.getMenuNav(1);

      if (pauseModal.isOpen()) {
        if (nav0.start || nav1.start) {
          pauseModal.close();
        }
      } else if (suppressPauseUntilRelease) {
        suppressPauseUntilRelease = false;
      } else if (f1.pausePressed || f2.pausePressed) {
        openPause();
      }

      const events = matchEngine.step(dt, f1, f2);
      const snapshot = matchEngine.getSnapshot();

      if (events.length > 0) {
        audio.processEvents(events);
        triggerRumbleForEvents(events);
      }

      matchHud.update(snapshot);
      renderer.render(dt, snapshot, events);

      if (snapshot.phase === 'POST_MATCH') {
        currentScreen = 'POST_MATCH';
        postMatch.render(snapshot);
      }
    } else {
      // POST_MATCH: gamepad Start/A triggers instant rematch
      const nav0 = input.getMenuNav(0);
      if (nav0.start || nav0.confirm) {
        startMatch(selection);
      }
      renderer.render(dt, matchEngine.getSnapshot(), []);
    }

    requestAnimationFrame(loop);
  };

  requestAnimationFrame(loop);
}

bootstrap();
