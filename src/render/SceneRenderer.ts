import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import {
  TEAMS,
  type GraphicsQuality,
  type MatchEvent,
  type MatchSnapshot,
  type TeamDef,
} from '../types';
import { buildStadium, type StadiumRig } from './StadiumBuilder';
import { PlayerVisual } from './PlayerMesh';
import { VfxSystem } from './VfxSystem';

export class SceneRenderer {
  private readonly canvas: HTMLCanvasElement;
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene: THREE.Scene;
  private readonly camera: THREE.PerspectiveCamera;
  private readonly composer: EffectComposer;
  private readonly bloomPass: UnrealBloomPass;
  private readonly stadium: StadiumRig;
  private readonly vfx: VfxSystem;

  private readonly playerGroup = new THREE.Group();
  private playerVisuals: PlayerVisual[] = [];
  private quality: GraphicsQuality = 'ultra';
  private attractMode = true;
  private elapsed = 0;

  private camPos = new THREE.Vector3(0, 22, 29);
  private camLook = new THREE.Vector3(0, 0, 0);
  private shakeTrauma = 0;
  private bannerText = 'BLITZ PITCH  •  NO FOULS  •  HANGTIME MEETS BLITZ';
  private bannerHoldTimer = 0;

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    this.renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: true,
      powerPreference: 'high-performance',
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.setSize(window.innerWidth, window.innerHeight, false);
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.18;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(
      46,
      window.innerWidth / Math.max(1, window.innerHeight),
      0.5,
      220,
    );
    this.camera.position.copy(this.camPos);

    this.stadium = buildStadium(this.scene);
    this.scene.add(this.playerGroup);
    this.vfx = new VfxSystem(this.scene);

    // Unreal-style HDR Bloom Post-Processing Pipeline
    this.composer = new EffectComposer(this.renderer);
    this.composer.addPass(new RenderPass(this.scene, this.camera));
    this.bloomPass = new UnrealBloomPass(
      new THREE.Vector2(window.innerWidth, window.innerHeight),
      0.68,
      0.48,
      0.76,
    );
    this.composer.addPass(this.bloomPass);
    this.composer.addPass(new OutputPass());

    this.configureTeams(TEAMS[0], TEAMS[2], false);
  }

  configureTeams(teamA: TeamDef, teamB: TeamDef, noKeepers: boolean): void {
    for (const vis of this.playerVisuals) {
      vis.dispose();
    }
    while (this.playerGroup.children.length > 0) {
      this.playerGroup.remove(this.playerGroup.children[0]);
    }
    this.playerVisuals = [];

    const jerseyNums = [7, 9, 1];
    const teams: TeamDef[] = [teamA, teamB];
    for (const team of teams) {
      for (let slot = 0; slot < 3; slot++) {
        const isKeeper = slot === 2 && !noKeepers;
        const vis = new PlayerVisual(team, isKeeper, jerseyNums[slot]);
        this.playerGroup.add(vis.root);
        this.playerVisuals.push(vis);
      }
    }
  }

  setQuality(quality: GraphicsQuality): void {
    this.quality = quality;
    const ultra = quality === 'ultra';
    this.renderer.setPixelRatio(ultra ? Math.min(window.devicePixelRatio || 1, 2) : 1);
    this.renderer.shadowMap.enabled = ultra;
    this.bloomPass.enabled = ultra;
    this.stadium.setQuality(quality);
    this.resize();
  }

  setAttractMode(enabled: boolean): void {
    this.attractMode = enabled;
    if (enabled) {
      this.bannerText = 'BLITZ PITCH  •  NO FOULS  •  ARCADE 3V3 SOCCER';
    }
  }

  render(dt: number, snapshot: MatchSnapshot | null, events: readonly MatchEvent[]): void {
    const safeDt = Math.min(Math.max(dt, 0.001), 0.1);
    this.elapsed += safeDt;

    // Trigger camera shake & LED banner callouts from events
    for (const ev of events) {
      if (ev.type === 'TACKLE_HIT' || ev.type === 'LATE_HIT') {
        this.shakeTrauma = Math.min(1, this.shakeTrauma + 0.65);
        this.bannerText = ev.type === 'LATE_HIT' ? 'LATE HIT!!  NO FOULS!' : 'CRUSHING BLITZ HIT!!';
        this.bannerHoldTimer = 2.0;
      } else if (ev.type === 'GOAL') {
        this.shakeTrauma = 1.0;
        this.bannerText = ev.isOnFire
          ? `GOAL!!  ${ev.scorerName} IS ON FIRE!!`
          : `GOAL!!  ${ev.scorerName} SCORES!!`;
        this.bannerHoldTimer = 3.2;
      } else if (ev.type === 'ALLEY_OOP_VOLLEY') {
        this.shakeTrauma = Math.min(1, this.shakeTrauma + 0.72);
        this.bannerText = 'ALLEY-OOP BICYCLE ROCKET!!';
        this.bannerHoldTimer = 2.2;
      } else if (ev.type === 'POWER_SHOT') {
        this.shakeTrauma = Math.min(1, this.shakeTrauma + 0.35);
      } else if (ev.type === 'TEAM_FIRE') {
        this.bannerText = `${ev.teamName} — TEAM FIRE!!`;
        this.bannerHoldTimer = 3.0;
      } else if (ev.type === 'POST_HIT') {
        this.shakeTrauma = Math.min(1, this.shakeTrauma + 0.4);
      }
    }

    if (this.bannerHoldTimer > 0) {
      this.bannerHoldTimer -= safeDt;
      if (this.bannerHoldTimer <= 0) {
        this.bannerText = 'BLITZ PITCH  •  NO FOULS  •  ARCADE 3V3 SOCCER';
      }
    }

    // Sync articulated player meshes
    if (snapshot) {
      const bigHead = snapshot.activeCheats.includes('BIG_HEAD');
      for (let i = 0; i < snapshot.players.length && i < this.playerVisuals.length; i++) {
        const p = snapshot.players[i];
        const label =
          snapshot.controlledIds[0] === p.id
            ? 'P1'
            : snapshot.controlledIds[1] === p.id
              ? 'P2'
              : null;
        this.playerVisuals[i].sync(p, safeDt, this.elapsed, bigHead, label);
      }
    }

    // Update stadium, LEDs, crowd, floodlights, burning nets & VFX
    this.stadium.update(
      safeDt,
      this.elapsed,
      this.bannerText,
      snapshot ? snapshot.teamFire : [false, false],
      snapshot ? snapshot.burningGoal : [0, 0],
    );
    this.vfx.handleEvents(events);
    this.vfx.update(safeDt, this.elapsed, snapshot, this.quality);

    // Dynamic Camera Rig
    if (this.attractMode || !snapshot) {
      const angle = this.elapsed * 0.2;
      const targetPos = new THREE.Vector3(
        Math.cos(angle) * 29,
        14.5 + Math.sin(this.elapsed * 0.4) * 2.2,
        Math.sin(angle) * 24,
      );
      this.camPos.lerp(targetPos, Math.min(1, safeDt * 2.5));
      this.camLook.lerp(new THREE.Vector3(0, 1.2, 0), Math.min(1, safeDt * 3));
    } else {
      const b = snapshot.ball;
      const focusX = Math.max(-13.5, Math.min(13.5, b.x * 0.62));
      const focusZ = Math.max(-5.5, Math.min(5.5, b.z * 0.48));
      const isZoomMoment = snapshot.slowMoRemaining > 0 || snapshot.phase === 'LATE_HIT';
      const camHeight = isZoomMoment ? 16.5 : 21.5;
      const camDistZ = isZoomMoment ? 21.5 : 27.5;

      const targetPos = new THREE.Vector3(focusX * 0.9, camHeight, focusZ + camDistZ);
      const targetLook = new THREE.Vector3(focusX, isZoomMoment ? 1.4 : 0.6, focusZ * 0.72);
      const lerpRate = Math.min(1, safeDt * (isZoomMoment ? 6.5 : 4.8));
      this.camPos.lerp(targetPos, lerpRate);
      this.camLook.lerp(targetLook, lerpRate);
    }

    // Apply trauma screen-shake
    let shakeX = 0;
    let shakeY = 0;
    if (this.shakeTrauma > 0) {
      const mag = this.shakeTrauma * this.shakeTrauma * 1.15;
      shakeX = (Math.random() * 2 - 1) * mag;
      shakeY = (Math.random() * 2 - 1) * mag;
      this.shakeTrauma = Math.max(0, this.shakeTrauma - safeDt * 2.4);
    }

    this.camera.position.set(this.camPos.x + shakeX, this.camPos.y + shakeY, this.camPos.z);
    this.camera.lookAt(this.camLook);

    if (this.quality === 'ultra') {
      this.composer.render();
    } else {
      this.renderer.render(this.scene, this.camera);
    }
  }

  resize(): void {
    const w = this.canvas.clientWidth || window.innerWidth;
    const h = this.canvas.clientHeight || window.innerHeight;
    if (w <= 0 || h <= 0) return;
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h, false);
    this.composer.setSize(w, h);
    this.bloomPass.setSize(w, h);
  }

  dispose(): void {
    for (const vis of this.playerVisuals) {
      vis.dispose();
    }
    this.playerVisuals = [];
    this.composer.dispose();
    this.renderer.dispose();
  }
}
