import * as THREE from 'three';
import { ARENA, type GraphicsQuality, type MatchEvent, type MatchSnapshot } from '../types';

interface Particle {
  active: boolean;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  life: number;
  maxLife: number;
  r: number;
  g: number;
  b: number;
}

interface Shockwave {
  mesh: THREE.Mesh;
  mat: THREE.MeshBasicMaterial;
  life: number;
  maxLife: number;
  maxScale: number;
}

const FIRE_BALL_VERT = /* glsl */ `
  uniform float uTime;
  varying vec3 vNormal;
  varying vec3 vPos;
  void main() {
    vNormal = normal;
    vPos = position;
    float wobble = sin(position.x * 10.0 + uTime * 14.0)
                 * cos(position.y * 10.0 - uTime * 12.0) * 0.055;
    vec3 displaced = position + normal * wobble;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(displaced, 1.0);
  }
`;

const FIRE_BALL_FRAG = /* glsl */ `
  uniform float uTime;
  varying vec3 vNormal;
  varying vec3 vPos;
  void main() {
    float wave = sin(vPos.x * 12.0 + uTime * 16.0)
               + cos(vPos.y * 12.0 - uTime * 14.0)
               + sin(vPos.z * 12.0 + uTime * 11.0);
    float heat = clamp(0.55 + wave * 0.2, 0.0, 1.0);
    vec3 col = mix(vec3(1.2, 0.28, 0.02), vec3(1.9, 1.35, 0.25), heat);
    gl_FragColor = vec4(col, 0.72);
  }
`;

function createBallTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 128;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#f8fafc';
  ctx.fillRect(0, 0, 256, 128);

  // Classic bold arcade hex/panel blocks + glowing cyan accent seams
  ctx.fillStyle = '#0f172a';
  for (let gx = 0; gx < 6; gx++) {
    for (let gy = 0; gy < 3; gy++) {
      if ((gx + gy) % 2 === 0) {
        ctx.beginPath();
        ctx.arc(gx * 44 + 22, gy * 42 + 22, 14, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }
  ctx.strokeStyle = '#38bdf8';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(0, 64);
  ctx.lineTo(256, 64);
  ctx.stroke();

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export class VfxSystem {
  private readonly scene: THREE.Scene;
  private readonly ballGroup = new THREE.Group();
  private readonly ballMesh: THREE.Mesh;
  private readonly fireShell: THREE.Mesh;
  private readonly fireMat: THREE.ShaderMaterial;
  private readonly ballShadow: THREE.Mesh;
  private readonly ballLight: THREE.PointLight;
  private readonly oopRing: THREE.Mesh;
  private readonly oopInner: THREE.Mesh;

  private readonly maxParticles = 600;
  private readonly particles: Particle[] = [];
  private readonly particlePositions: Float32Array;
  private readonly particleColors: Float32Array;
  private readonly particleGeo: THREE.BufferGeometry;
  private readonly particlePoints: THREE.Points;

  private readonly shockwaves: Shockwave[] = [];
  private readonly rainLines: THREE.LineSegments;
  private readonly rainCount = 450;
  private readonly rainPositions: Float32Array;
  private readonly lightningLight: THREE.DirectionalLight;
  private lightningTimer = 3.5;
  private lightningFlash = 0;

  constructor(scene: THREE.Scene) {
    this.scene = scene;

    // Soccer Ball + Fireball GLSL Aura + Ground Shadow
    const ballTex = createBallTexture();
    const ballMat = new THREE.MeshStandardMaterial({
      map: ballTex,
      roughness: 0.25,
      metalness: 0.15,
      emissive: new THREE.Color(0x1e293b),
      emissiveIntensity: 0.25,
    });
    this.ballMesh = new THREE.Mesh(
      new THREE.SphereGeometry(ARENA.ballRadius, 22, 22),
      ballMat,
    );
    this.ballMesh.castShadow = true;
    this.ballGroup.add(this.ballMesh);

    this.fireMat = new THREE.ShaderMaterial({
      vertexShader: FIRE_BALL_VERT,
      fragmentShader: FIRE_BALL_FRAG,
      uniforms: { uTime: { value: 0 } },
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.fireShell = new THREE.Mesh(
      new THREE.SphereGeometry(ARENA.ballRadius * 1.48, 20, 20),
      this.fireMat,
    );
    this.fireShell.visible = false;
    this.ballGroup.add(this.fireShell);

    this.ballLight = new THREE.PointLight(0xff6b00, 0, 12);
    this.ballGroup.add(this.ballLight);
    scene.add(this.ballGroup);

    const shadowGeo = new THREE.CircleGeometry(ARENA.ballRadius * 1.15, 20);
    shadowGeo.rotateX(-Math.PI / 2);
    this.ballShadow = new THREE.Mesh(
      shadowGeo,
      new THREE.MeshBasicMaterial({
        color: 0x000000,
        transparent: true,
        opacity: 0.52,
        depthWrite: false,
      }),
    );
    this.ballShadow.position.y = 0.02;
    scene.add(this.ballShadow);

    // Pulsing Alley-Oop Landing Reticle
    const oopOuterGeo = new THREE.RingGeometry(1.45, 1.8, 32);
    oopOuterGeo.rotateX(-Math.PI / 2);
    this.oopRing = new THREE.Mesh(
      oopOuterGeo,
      new THREE.MeshBasicMaterial({
        color: 0x22d3ee,
        transparent: true,
        opacity: 0.9,
        side: THREE.DoubleSide,
      }),
    );
    this.oopRing.position.y = 0.06;
    this.oopRing.visible = false;
    scene.add(this.oopRing);

    const oopInnerGeo = new THREE.RingGeometry(0.45, 0.72, 24);
    oopInnerGeo.rotateX(-Math.PI / 2);
    this.oopInner = new THREE.Mesh(
      oopInnerGeo,
      new THREE.MeshBasicMaterial({
        color: 0xfacc15,
        transparent: true,
        opacity: 0.9,
        side: THREE.DoubleSide,
      }),
    );
    this.oopInner.position.y = 0.07;
    this.oopInner.visible = false;
    scene.add(this.oopInner);

    // Pooled GPU Particle System
    this.particlePositions = new Float32Array(this.maxParticles * 3);
    this.particleColors = new Float32Array(this.maxParticles * 3);
    for (let i = 0; i < this.maxParticles; i++) {
      this.particles.push({
        active: false,
        x: 0,
        y: -100,
        z: 0,
        vx: 0,
        vy: 0,
        vz: 0,
        life: 0,
        maxLife: 1,
        r: 1,
        g: 1,
        b: 1,
      });
      this.particlePositions[i * 3 + 1] = -100;
    }

    this.particleGeo = new THREE.BufferGeometry();
    this.particleGeo.setAttribute(
      'position',
      new THREE.BufferAttribute(this.particlePositions, 3),
    );
    this.particleGeo.setAttribute(
      'color',
      new THREE.BufferAttribute(this.particleColors, 3),
    );

    const particleMat = new THREE.PointsMaterial({
      size: 0.42,
      vertexColors: true,
      transparent: true,
      opacity: 0.92,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.particlePoints = new THREE.Points(this.particleGeo, particleMat);
    this.particlePoints.frustumCulled = false;
    scene.add(this.particlePoints);

    // Super Rainstorm Rain Streaks + Lightning Flash
    this.rainPositions = new Float32Array(this.rainCount * 6);
    for (let i = 0; i < this.rainCount; i++) {
      const rx = (Math.random() - 0.5) * 60;
      const ry = Math.random() * 24;
      const rz = (Math.random() - 0.5) * 40;
      const idx = i * 6;
      this.rainPositions[idx] = rx;
      this.rainPositions[idx + 1] = ry;
      this.rainPositions[idx + 2] = rz;
      this.rainPositions[idx + 3] = rx - 0.22;
      this.rainPositions[idx + 4] = ry - 1.3;
      this.rainPositions[idx + 5] = rz + 0.1;
    }
    const rainGeo = new THREE.BufferGeometry();
    rainGeo.setAttribute('position', new THREE.BufferAttribute(this.rainPositions, 3));
    const rainMat = new THREE.LineBasicMaterial({
      color: 0x93c5fd,
      transparent: true,
      opacity: 0.34,
    });
    this.rainLines = new THREE.LineSegments(rainGeo, rainMat);
    this.rainLines.visible = false;
    scene.add(this.rainLines);

    this.lightningLight = new THREE.DirectionalLight(0xe0f2fe, 0);
    this.lightningLight.position.set(0, 40, 10);
    scene.add(this.lightningLight);
  }

  private spawnBurst(
    x: number,
    y: number,
    z: number,
    count: number,
    speed: number,
    colorHex: number,
    life = 0.55,
    upBias = 4.5,
  ): void {
    const col = new THREE.Color(colorHex);
    let spawned = 0;
    for (let i = 0; i < this.maxParticles && spawned < count; i++) {
      const p = this.particles[i];
      if (p.active) continue;
      const theta = Math.random() * Math.PI * 2;
      const mag = (0.35 + Math.random() * 0.65) * speed;
      p.active = true;
      p.x = x + (Math.random() - 0.5) * 0.4;
      p.y = y + Math.random() * 0.3;
      p.z = z + (Math.random() - 0.5) * 0.4;
      p.vx = Math.cos(theta) * mag;
      p.vy = upBias + Math.random() * speed * 0.7;
      p.vz = Math.sin(theta) * mag;
      p.life = life * (0.7 + Math.random() * 0.5);
      p.maxLife = p.life;
      p.r = col.r;
      p.g = col.g;
      p.b = col.b;
      spawned++;
    }
  }

  private spawnShockwave(x: number, y: number, z: number, colorHex: number, maxScale: number): void {
    const geo = new THREE.RingGeometry(0.4, 0.7, 32);
    geo.rotateX(-Math.PI / 2);
    const mat = new THREE.MeshBasicMaterial({
      color: colorHex,
      transparent: true,
      opacity: 0.95,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set(x, Math.max(0.08, y * 0.25), z);
    this.scene.add(mesh);
    this.shockwaves.push({ mesh, mat, life: 0.42, maxLife: 0.42, maxScale });
  }

  handleEvents(events: readonly MatchEvent[]): void {
    for (const ev of events) {
      switch (ev.type) {
        case 'TACKLE_HIT':
        case 'LATE_HIT':
          this.spawnBurst(ev.x, ev.y, ev.z, 34, 11, 0xfacc15, 0.5, 5.5);
          this.spawnBurst(ev.x, 0.2, ev.z, 18, 8, 0x22c55e, 0.45, 4.2);
          this.spawnShockwave(ev.x, 0.1, ev.z, 0xf97316, 4.6);
          break;
        case 'POWER_SHOT':
          this.spawnBurst(ev.x, ev.y, ev.z, 26, 9, ev.isOnFire ? 0xff5500 : 0x38bdf8, 0.42, 3.2);
          this.spawnShockwave(ev.x, 0.1, ev.z, ev.isOnFire ? 0xff5500 : 0x38bdf8, 3.4);
          break;
        case 'ALLEY_OOP_LAUNCH':
          this.spawnBurst(ev.x, ev.y, ev.z, 18, 7, 0x22d3ee, 0.45, 6);
          this.spawnShockwave(ev.x, 0.1, ev.z, 0x22d3ee, 2.8);
          break;
        case 'ALLEY_OOP_VOLLEY':
          this.spawnBurst(ev.x, ev.y, ev.z, 46, 13, 0xff6b00, 0.65, 5);
          this.spawnShockwave(ev.x, ev.y, ev.z, 0xfacc15, 5.5);
          break;
        case 'SPIN_JUKE':
          this.spawnBurst(ev.x, 0.5, ev.z, 16, 6, 0x38bdf8, 0.35, 2.2);
          this.spawnShockwave(ev.x, 0.1, ev.z, 0x38bdf8, 2.4);
          break;
        case 'POST_HIT':
          this.spawnBurst(ev.x, ev.y, ev.z, 28, 12, 0xfef08a, 0.45, 4);
          break;
        case 'GOAL': {
          const pyroX = ev.team === 0 ? ARENA.halfLength + 1.8 : -ARENA.halfLength - 1.8;
          this.spawnBurst(pyroX, 1.5, -ARENA.goalHalfWidth, 45, 13, 0xff6b00, 1.1, 14);
          this.spawnBurst(pyroX, 1.5, ARENA.goalHalfWidth, 45, 13, 0xfacc15, 1.1, 14);
          this.spawnShockwave(ev.x, 0.2, ev.z, 0xfacc15, 7.5);
          break;
        }
        default:
          break;
      }
    }
  }

  update(dt: number, time: number, snapshot: MatchSnapshot | null, quality: GraphicsQuality): void {
    // Sync soccer ball + fireball shader
    if (snapshot) {
      const b = snapshot.ball;
      this.ballGroup.position.set(b.x, b.y, b.z);
      this.ballMesh.rotation.x += b.spinX * dt;
      this.ballMesh.rotation.z += b.spinZ * dt;

      const shadowScale = Math.max(0.35, 1 - b.y * 0.08);
      this.ballShadow.position.set(b.x, 0.025, b.z);
      this.ballShadow.scale.setScalar(shadowScale);

      const blazing = b.onFire || b.isPowerShot;
      this.fireShell.visible = blazing;
      this.fireMat.uniforms.uTime.value = time;
      this.ballLight.intensity = b.onFire ? 10 : b.isPowerShot ? 5 : 0;
      this.ballLight.color.setHex(b.onFire ? 0xff5500 : 0x38bdf8);

      // Continuous fire/power ember trail
      if (blazing && Math.hypot(b.vx, b.vz) > 4) {
        this.spawnBurst(
          b.x,
          b.y,
          b.z,
          quality === 'ultra' ? 3 : 1,
          2.2,
          b.onFire ? 0xff6b00 : 0x38bdf8,
          0.32,
          1.4,
        );
      }

      // Alley-Oop Landing Reticle
      const oop = snapshot.alleyOopTarget;
      this.oopRing.visible = Boolean(oop);
      this.oopInner.visible = Boolean(oop);
      if (oop) {
        this.oopRing.position.set(oop.x, 0.06, oop.z);
        this.oopInner.position.set(oop.x, 0.07, oop.z);
        const pulse = 1 + Math.sin(time * 14) * 0.14;
        this.oopRing.scale.setScalar(pulse);
        this.oopInner.rotation.z = time * 4;
        const rMat = this.oopRing.material as THREE.MeshBasicMaterial;
        rMat.color.setHex(oop.readyToShoot ? 0xf97316 : 0x22d3ee);
      }
    }

    // Update particles
    for (let i = 0; i < this.maxParticles; i++) {
      const p = this.particles[i];
      if (!p.active) continue;
      p.life -= dt;
      if (p.life <= 0) {
        p.active = false;
        this.particlePositions[i * 3 + 1] = -100;
        continue;
      }
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.z += p.vz * dt;
      p.vy -= 18 * dt;
      if (p.y < 0.05) {
        p.y = 0.05;
        p.vy *= -0.35;
      }
      const fade = Math.max(0, p.life / p.maxLife);
      const idx = i * 3;
      this.particlePositions[idx] = p.x;
      this.particlePositions[idx + 1] = p.y;
      this.particlePositions[idx + 2] = p.z;
      this.particleColors[idx] = p.r * fade;
      this.particleColors[idx + 1] = p.g * fade;
      this.particleColors[idx + 2] = p.b * fade;
    }
    (this.particleGeo.attributes.position as THREE.BufferAttribute).needsUpdate = true;
    (this.particleGeo.attributes.color as THREE.BufferAttribute).needsUpdate = true;

    // Update shockwaves
    for (let i = this.shockwaves.length - 1; i >= 0; i--) {
      const sw = this.shockwaves[i];
      sw.life -= dt;
      if (sw.life <= 0) {
        this.scene.remove(sw.mesh);
        sw.mesh.geometry.dispose();
        sw.mat.dispose();
        this.shockwaves.splice(i, 1);
        continue;
      }
      const progress = 1 - sw.life / sw.maxLife;
      const scale = 0.5 + progress * sw.maxScale;
      sw.mesh.scale.setScalar(scale);
      sw.mat.opacity = (1 - progress) * 0.92;
    }

    // Rainstorm & Lightning (0-9-9 cheat, plus subtle atmospheric drizzle in Ultra attract mode)
    const superRain = snapshot ? snapshot.activeCheats.includes('SUPER_RAIN') : false;
    const showRain = superRain || (snapshot === null && quality === 'ultra');
    this.rainLines.visible = showRain;

    if (showRain) {
      const dropSpeed = superRain ? 36 : 22;
      for (let i = 0; i < this.rainCount; i++) {
        const idx = i * 6;
        let ry = this.rainPositions[idx + 1] - dropSpeed * dt;
        let rx = this.rainPositions[idx] - 4.2 * dt;
        if (ry < 0) {
          ry = 22 + Math.random() * 6;
          rx = (Math.random() - 0.5) * 60;
        }
        this.rainPositions[idx] = rx;
        this.rainPositions[idx + 1] = ry;
        this.rainPositions[idx + 3] = rx - 0.25;
        this.rainPositions[idx + 4] = ry - (superRain ? 1.65 : 1.0);
      }
      (this.rainLines.geometry.attributes.position as THREE.BufferAttribute).needsUpdate = true;
    }

    if (superRain) {
      this.lightningTimer -= dt;
      if (this.lightningTimer <= 0) {
        this.lightningFlash = 4.2;
        this.lightningTimer = 4.5 + Math.random() * 5.5;
      }
    }
    if (this.lightningFlash > 0) {
      this.lightningFlash = Math.max(0, this.lightningFlash - dt * 14);
      this.lightningLight.intensity = this.lightningFlash;
    } else {
      this.lightningLight.intensity = 0;
    }
  }
}
