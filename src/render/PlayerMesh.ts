import * as THREE from 'three';
import type { PlayerSnapshot, TeamDef } from '../types';

function createLabelSprite(text: string, color: string): THREE.Sprite {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 96;
  const ctx = canvas.getContext('2d')!;
  ctx.clearRect(0, 0, 256, 96);

  // Pill background
  ctx.fillStyle = 'rgba(5, 10, 24, 0.82)';
  ctx.beginPath();
  ctx.roundRect(24, 14, 208, 52, 16);
  ctx.fill();
  ctx.strokeStyle = color;
  ctx.lineWidth = 4;
  ctx.stroke();

  // Downward pointer chevron
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(116, 70);
  ctx.lineTo(140, 70);
  ctx.lineTo(128, 88);
  ctx.closePath();
  ctx.fill();

  ctx.font = 'bold 30px sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#ffffff';
  ctx.fillText(text, 128, 41);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  const mat = new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: false });
  const sprite = new THREE.Sprite(mat);
  sprite.scale.set(2.3, 0.86, 1);
  return sprite;
}

export class PlayerVisual {
  readonly root = new THREE.Group();
  private readonly bodyPivot = new THREE.Group();
  private readonly torsoGroup = new THREE.Group();
  private readonly headGroup = new THREE.Group();
  private readonly leftArm = new THREE.Group();
  private readonly rightArm = new THREE.Group();
  private readonly leftLeg = new THREE.Group();
  private readonly rightLeg = new THREE.Group();
  private readonly groundRing: THREE.Mesh;
  private readonly turboArc: THREE.Mesh;
  private readonly fireAura: THREE.Mesh;
  private readonly p1Badge: THREE.Sprite;
  private readonly p2Badge: THREE.Sprite;
  private readonly accentMat: THREE.MeshStandardMaterial;

  constructor(team: TeamDef, isKeeper: boolean, _jerseyNumber: number) {
    this.bodyPivot.rotation.order = 'YXZ';
    this.root.add(this.bodyPivot);

    const primaryColor = isKeeper ? team.keeperHex : team.primaryHex;
    const jerseyMat = new THREE.MeshStandardMaterial({
      color: primaryColor,
      roughness: 0.36,
      metalness: 0.25,
    });
    const shortsMat = new THREE.MeshStandardMaterial({
      color: 0x0f172a,
      roughness: 0.55,
      metalness: 0.15,
    });
    const skinMat = new THREE.MeshStandardMaterial({
      color: 0xd99b6c,
      roughness: 0.62,
      metalness: 0.05,
    });
    this.accentMat = new THREE.MeshStandardMaterial({
      color: team.accentHex,
      emissive: new THREE.Color(team.accentHex),
      emissiveIntensity: 0.75,
      roughness: 0.25,
      metalness: 0.6,
    });
    const bootMat = new THREE.MeshStandardMaterial({
      color: 0xf8fafc,
      emissive: new THREE.Color(team.accentHex),
      emissiveIntensity: 0.35,
      roughness: 0.3,
    });

    // Broad muscular Blitz-style torso & shoulder pads
    this.torsoGroup.position.set(0, 1.25, 0);
    this.bodyPivot.add(this.torsoGroup);

    const chest = new THREE.Mesh(new THREE.BoxGeometry(0.86, 0.78, 0.52), jerseyMat);
    chest.castShadow = true;
    this.torsoGroup.add(chest);

    const shoulderBar = new THREE.Mesh(new THREE.BoxGeometry(1.14, 0.22, 0.58), this.accentMat);
    shoulderBar.position.set(0, 0.32, 0);
    shoulderBar.castShadow = true;
    this.torsoGroup.add(shoulderBar);

    const chestStripe = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.68, 0.56), this.accentMat);
    this.torsoGroup.add(chestStripe);

    const waist = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.26, 0.44), shortsMat);
    waist.position.set(0, -0.44, 0);
    this.torsoGroup.add(waist);

    // Head + glowing arcade visor
    this.headGroup.position.set(0, 0.66, 0);
    this.torsoGroup.add(this.headGroup);

    const head = new THREE.Mesh(new THREE.SphereGeometry(0.29, 14, 14), skinMat);
    head.castShadow = true;
    this.headGroup.add(head);

    const helmetBand = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.14, 0.52), jerseyMat);
    helmetBand.position.set(0, 0.14, 0);
    this.headGroup.add(helmetBand);

    const visor = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.11, 0.14), this.accentMat);
    visor.position.set(0, 0.03, 0.24);
    this.headGroup.add(visor);

    // Articulated Arms
    const buildArm = (side: -1 | 1): THREE.Group => {
      const armPivot = new THREE.Group();
      armPivot.position.set(side * 0.62, 0.26, 0);
      const upper = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.58, 0.24), jerseyMat);
      upper.position.set(0, -0.24, 0);
      upper.castShadow = true;
      armPivot.add(upper);

      const hand = new THREE.Mesh(
        new THREE.BoxGeometry(isKeeper ? 0.28 : 0.2, isKeeper ? 0.28 : 0.2, isKeeper ? 0.28 : 0.2),
        isKeeper ? this.accentMat : skinMat,
      );
      hand.position.set(0, -0.58, 0);
      armPivot.add(hand);
      return armPivot;
    };

    this.leftArm = buildArm(-1);
    this.rightArm = buildArm(1);
    this.torsoGroup.add(this.leftArm, this.rightArm);

    // Articulated Legs
    const buildLeg = (side: -1 | 1): THREE.Group => {
      const legPivot = new THREE.Group();
      legPivot.position.set(side * 0.22, 0.78, 0);
      const thigh = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.52, 0.28), shortsMat);
      thigh.position.set(0, -0.24, 0);
      thigh.castShadow = true;
      legPivot.add(thigh);

      const sock = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.34, 0.22), jerseyMat);
      sock.position.set(0, -0.58, 0);
      legPivot.add(sock);

      const boot = new THREE.Mesh(new THREE.BoxGeometry(0.25, 0.16, 0.38), bootMat);
      boot.position.set(0, -0.72, 0.08);
      legPivot.add(boot);
      return legPivot;
    };

    this.leftLeg = buildLeg(-1);
    this.rightLeg = buildLeg(1);
    this.bodyPivot.add(this.leftLeg, this.rightLeg);

    // Diegetic Turf Ground Ring
    const ringGeo = new THREE.RingGeometry(0.74, 0.94, 32);
    ringGeo.rotateX(-Math.PI / 2);
    const ringMat = new THREE.MeshBasicMaterial({
      color: team.accentHex,
      transparent: true,
      opacity: 0.35,
      side: THREE.DoubleSide,
    });
    this.groundRing = new THREE.Mesh(ringGeo, ringMat);
    this.groundRing.position.y = 0.03;
    this.root.add(this.groundRing);

    // Diegetic Turbo Arc Gauge on turf
    const arcGeo = new THREE.RingGeometry(1.02, 1.18, 28, 1, 0, Math.PI * 2);
    arcGeo.rotateX(-Math.PI / 2);
    const arcMat = new THREE.MeshBasicMaterial({
      color: 0x38bdf8,
      transparent: true,
      opacity: 0.85,
      side: THREE.DoubleSide,
    });
    this.turboArc = new THREE.Mesh(arcGeo, arcMat);
    this.turboArc.position.y = 0.04;
    this.turboArc.visible = false;
    this.root.add(this.turboArc);

    // Molten ON FIRE aura shell
    const auraGeo = new THREE.CylinderGeometry(0.85, 1.05, 2.2, 16, 1, true);
    const auraMat = new THREE.MeshBasicMaterial({
      color: 0xff6b00,
      transparent: true,
      opacity: 0.42,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    this.fireAura = new THREE.Mesh(auraGeo, auraMat);
    this.fireAura.position.y = 1.15;
    this.fireAura.visible = false;
    this.root.add(this.fireAura);

    // Overhead P1 / P2 Badges
    this.p1Badge = createLabelSprite('P1', '#38bdf8');
    this.p1Badge.position.set(0, 2.95, 0);
    this.p1Badge.visible = false;
    this.root.add(this.p1Badge);

    this.p2Badge = createLabelSprite('P2', '#f97316');
    this.p2Badge.position.set(0, 2.95, 0);
    this.p2Badge.visible = false;
    this.root.add(this.p2Badge);
  }

  sync(
    player: PlayerSnapshot,
    _dt: number,
    time: number,
    bigHead: boolean,
    controlledLabel: 'P1' | 'P2' | null,
  ): void {
    this.root.position.set(player.x, player.y, player.z);

    // Facing: Three.js local +Z is forward, while engine facing 0 = +X
    const targetRotY = Math.PI / 2 - player.facing;
    this.bodyPivot.rotation.set(0, targetRotY, 0);
    this.bodyPivot.position.set(0, 0, 0);

    // Big Head Mode (1-1-1)
    const headScale = bigHead ? 2.3 : 1.0;
    this.headGroup.scale.setScalar(headScale);
    this.headGroup.position.y = bigHead ? 0.92 : 0.66;

    // Reset limbs before procedural animation state
    this.torsoGroup.rotation.set(0, 0, 0);
    this.leftArm.rotation.set(0, 0, 0);
    this.rightArm.rotation.set(0, 0, 0);
    this.leftLeg.rotation.set(0, 0, 0);
    this.rightLeg.rotation.set(0, 0, 0);

    const speed = Math.hypot(player.vx, player.vz);
    const t = time * (player.animState === 'TURBO_RUN' ? 17 : 12);

    switch (player.animState) {
      case 'RUN':
      case 'TURBO_RUN': {
        const stride = Math.min(1, speed / 10) * (player.animState === 'TURBO_RUN' ? 1.05 : 0.78);
        const swing = Math.sin(t) * stride;
        this.leftLeg.rotation.x = swing;
        this.rightLeg.rotation.x = -swing;
        this.leftArm.rotation.x = -swing * 0.9;
        this.rightArm.rotation.x = swing * 0.9;
        this.torsoGroup.rotation.x = player.animState === 'TURBO_RUN' ? 0.32 : 0.14;
        this.bodyPivot.position.y = Math.abs(Math.cos(t)) * 0.12;
        break;
      }
      case 'SPIN': {
        this.bodyPivot.rotation.y = targetRotY + player.animTimer * 19;
        this.leftArm.rotation.z = -1.1;
        this.rightArm.rotation.z = 1.1;
        this.bodyPivot.position.y = 0.18;
        break;
      }
      case 'TACKLE': {
        this.torsoGroup.rotation.x = 0.68;
        this.leftArm.rotation.x = -1.2;
        this.rightArm.rotation.x = -1.2;
        this.leftLeg.rotation.x = 0.75;
        this.rightLeg.rotation.x = -0.6;
        this.bodyPivot.position.y = 0.08;
        break;
      }
      case 'DIVE': {
        this.bodyPivot.rotation.x = 1.28;
        this.bodyPivot.position.y = 0.65;
        this.leftArm.rotation.x = -2.4;
        this.rightArm.rotation.x = -2.4;
        break;
      }
      case 'BICYCLE': {
        const flip = Math.min(1, player.animTimer / 0.45) * Math.PI * 2;
        this.bodyPivot.rotation.x = -flip;
        this.leftLeg.rotation.x = -1.3;
        this.rightLeg.rotation.x = 0.9;
        break;
      }
      case 'KNOCKED_DOWN': {
        this.bodyPivot.rotation.x = -Math.PI / 2;
        this.bodyPivot.rotation.z = Math.sin(player.animTimer * 12) * 0.65;
        this.bodyPivot.position.y = 0.32;
        this.leftArm.rotation.z = -1.4;
        this.rightArm.rotation.z = 1.4;
        break;
      }
      case 'CELEBRATE': {
        this.bodyPivot.position.y = Math.abs(Math.sin(time * 9)) * 0.42;
        this.leftArm.rotation.x = -2.7;
        this.rightArm.rotation.x = -2.7;
        break;
      }
      default: {
        // Athletic idle bounce
        this.bodyPivot.position.y = Math.sin(time * 4.5 + player.id) * 0.04;
        this.leftArm.rotation.z = -0.14;
        this.rightArm.rotation.z = 0.14;
        break;
      }
    }

    // Controlled ring + Turbo Arc + Overhead P1/P2 Chevron
    const ringMat = this.groundRing.material as THREE.MeshBasicMaterial;
    if (player.onFire) {
      ringMat.color.setHex(0xff5500);
      ringMat.opacity = 0.85 + Math.sin(time * 14) * 0.15;
    } else if (controlledLabel === 'P1') {
      ringMat.color.setHex(0x38bdf8);
      ringMat.opacity = 0.92;
    } else if (controlledLabel === 'P2') {
      ringMat.color.setHex(0xf97316);
      ringMat.opacity = 0.92;
    } else {
      ringMat.color.setHex(0x94a3b8);
      ringMat.opacity = 0.24;
    }

    const showControls = controlledLabel !== null;
    this.turboArc.visible = showControls;
    if (showControls) {
      const turboScale = 0.35 + (player.turbo / 100) * 0.65;
      this.turboArc.scale.setScalar(turboScale);
      const arcMat = this.turboArc.material as THREE.MeshBasicMaterial;
      arcMat.color.setHex(
        player.onFire ? 0xfacc15 : player.shotCharge > 0.1 ? 0xf43f5e : controlledLabel === 'P1' ? 0x38bdf8 : 0xf97316,
      );
    }

    this.p1Badge.visible = controlledLabel === 'P1';
    this.p2Badge.visible = controlledLabel === 'P2';
    const badgeY = bigHead ? 3.55 : 2.95;
    this.p1Badge.position.y = badgeY + Math.sin(time * 6) * 0.08;
    this.p2Badge.position.y = badgeY + Math.sin(time * 6) * 0.08;

    // On Fire molten aura
    this.fireAura.visible = player.onFire;
    if (player.onFire) {
      this.fireAura.rotation.y = time * 5.5;
      const pulse = 0.92 + Math.sin(time * 16) * 0.14;
      this.fireAura.scale.set(pulse, 1 + Math.sin(time * 12) * 0.12, pulse);
      this.accentMat.emissiveIntensity = 1.9;
    } else {
      this.accentMat.emissiveIntensity = 0.75;
    }
  }

  dispose(): void {
    const geometries = new Set<THREE.BufferGeometry>();
    const materials = new Set<THREE.Material>();
    const textures = new Set<THREE.Texture>();

    this.root.traverse((obj) => {
      if (obj instanceof THREE.Mesh || obj instanceof THREE.Sprite) {
        if (obj instanceof THREE.Mesh && obj.geometry) {
          geometries.add(obj.geometry);
        }
        const matList = Array.isArray(obj.material) ? obj.material : [obj.material];
        for (const m of matList) {
          if (!m) continue;
          materials.add(m);
          const maybeMap = (m as THREE.Material & { map?: THREE.Texture | null }).map;
          if (maybeMap) textures.add(maybeMap);
        }
      }
    });

    for (const t of textures) t.dispose();
    for (const m of materials) m.dispose();
    for (const g of geometries) g.dispose();
  }
}
