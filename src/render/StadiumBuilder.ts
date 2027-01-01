import * as THREE from 'three';
import { ARENA, type GraphicsQuality } from '../types';

export interface StadiumRig {
  group: THREE.Group;
  update(
    dt: number,
    time: number,
    bannerText: string,
    teamFire: [boolean, boolean],
    burningGoal: [number, number],
  ): void;
  setQuality(q: GraphicsQuality): void;
}

function createTurfTextures(): {
  albedo: THREE.CanvasTexture;
  roughness: THREE.CanvasTexture;
  bump: THREE.CanvasTexture;
} {
  const w = 1024;
  const h = 640;

  // Albedo: rich mowed night turf stripes + crisp pitch markings + BLITZ emblem
  const albedoCanvas = document.createElement('canvas');
  albedoCanvas.width = w;
  albedoCanvas.height = h;
  const ctx = albedoCanvas.getContext('2d')!;

  const stripeCount = 12;
  const stripeW = w / stripeCount;
  for (let i = 0; i < stripeCount; i++) {
    ctx.fillStyle = i % 2 === 0 ? '#0f3d28' : '#144d33';
    ctx.fillRect(i * stripeW, 0, stripeW + 1, h);
  }

  // Subtle turf grain noise
  for (let i = 0; i < 9000; i++) {
    const x = (i * 1973) % w;
    const y = (i * 4219) % h;
    ctx.fillStyle = i % 2 === 0 ? 'rgba(255,255,255,0.03)' : 'rgba(0,0,0,0.05)';
    ctx.fillRect(x, y, 2, 2);
  }

  // Glowing stadium pitch lines
  ctx.strokeStyle = 'rgba(226, 245, 255, 0.85)';
  ctx.lineWidth = 6;
  const pad = 20;
  ctx.strokeRect(pad, pad, w - pad * 2, h - pad * 2);

  // Midfield line & circle
  ctx.beginPath();
  ctx.moveTo(w / 2, pad);
  ctx.lineTo(w / 2, h - pad);
  ctx.stroke();

  ctx.beginPath();
  ctx.arc(w / 2, h / 2, 86, 0, Math.PI * 2);
  ctx.stroke();

  // Stylized center BLITZ emblem
  ctx.fillStyle = 'rgba(15, 23, 42, 0.55)';
  ctx.beginPath();
  ctx.arc(w / 2, h / 2, 54, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = 'rgba(250, 204, 21, 0.72)';
  ctx.lineWidth = 4;
  ctx.stroke();

  ctx.fillStyle = 'rgba(250, 204, 21, 0.8)';
  ctx.font = 'bold 24px sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('BLITZ', w / 2, h / 2 - 11);
  ctx.fillStyle = 'rgba(56, 189, 248, 0.88)';
  ctx.font = 'bold 18px sans-serif';
  ctx.fillText('PITCH', w / 2, h / 2 + 14);

  // Penalty boxes
  ctx.strokeStyle = 'rgba(226, 245, 255, 0.85)';
  ctx.lineWidth = 6;
  const boxW = 155;
  const boxH = 290;
  ctx.strokeRect(pad, (h - boxH) / 2, boxW, boxH);
  ctx.strokeRect(w - pad - boxW, (h - boxH) / 2, boxW, boxH);

  // Goal creases
  ctx.strokeRect(pad, (h - 165) / 2, 62, 165);
  ctx.strokeRect(w - pad - 62, (h - 165) / 2, 62, 165);

  // Penalty arcs
  ctx.beginPath();
  ctx.arc(pad + 115, h / 2, 68, -0.78, 0.78);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(w - pad - 115, h / 2, 68, Math.PI - 0.78, Math.PI + 0.78);
  ctx.stroke();

  const albedo = new THREE.CanvasTexture(albedoCanvas);
  albedo.colorSpace = THREE.SRGBColorSpace;
  albedo.anisotropy = 8;

  // Roughness: organic wet rain puddle streaks (darker = mirror-glossy!)
  const roughCanvas = document.createElement('canvas');
  roughCanvas.width = 512;
  roughCanvas.height = 320;
  const rctx = roughCanvas.getContext('2d')!;
  rctx.fillStyle = '#9a9a9a';
  rctx.fillRect(0, 0, 512, 320);

  for (let i = 0; i < 42; i++) {
    const px = ((i * 137) % 480) + 16;
    const py = ((i * 211) % 288) + 16;
    const rx = 24 + (i % 5) * 18;
    const ry = 14 + (i % 4) * 11;
    const grad = rctx.createRadialGradient(px, py, 2, px, py, rx);
    grad.addColorStop(0, 'rgba(28, 28, 28, 0.85)');
    grad.addColorStop(1, 'rgba(154, 154, 154, 0)');
    rctx.fillStyle = grad;
    rctx.beginPath();
    rctx.ellipse(px, py, rx, ry, (i % 6) * 0.4, 0, Math.PI * 2);
    rctx.fill();
  }
  const roughness = new THREE.CanvasTexture(roughCanvas);

  // Bump map for fine turf micro-texture
  const bumpCanvas = document.createElement('canvas');
  bumpCanvas.width = 256;
  bumpCanvas.height = 256;
  const bctx = bumpCanvas.getContext('2d')!;
  bctx.fillStyle = '#808080';
  bctx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 4500; i++) {
    const x = (i * 97) % 256;
    const y = (i * 193) % 256;
    const shade = 100 + (i % 55);
    bctx.fillStyle = `rgb(${shade},${shade},${shade})`;
    bctx.fillRect(x, y, 2, 2);
  }
  const bump = new THREE.CanvasTexture(bumpCanvas);
  bump.wrapS = THREE.RepeatWrapping;
  bump.wrapT = THREE.RepeatWrapping;
  bump.repeat.set(8, 5);

  return { albedo, roughness, bump };
}

function createLedRibbonTexture(): {
  canvas: HTMLCanvasElement;
  ctx: CanvasRenderingContext2D;
  texture: THREE.CanvasTexture;
} {
  const canvas = document.createElement('canvas');
  canvas.width = 1024;
  canvas.height = 96;
  const ctx = canvas.getContext('2d')!;
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.ClampToEdgeWrapping;
  return { canvas, ctx, texture };
}

function createGoalNetTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 128;
  const ctx = c.getContext('2d')!;
  ctx.clearRect(0, 0, 128, 128);
  ctx.strokeStyle = 'rgba(210, 235, 255, 0.72)';
  ctx.lineWidth = 3;
  const step = 16;
  for (let i = 0; i <= 128; i += step) {
    ctx.beginPath();
    ctx.moveTo(i, 0);
    ctx.lineTo(i, 128);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(0, i);
    ctx.lineTo(128, i);
    ctx.stroke();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(5, 3);
  return tex;
}

const VOLUMETRIC_CONE_VERT = /* glsl */ `
  varying vec2 vUv;
  varying vec3 vNormal;
  varying vec3 vViewPos;
  void main() {
    vUv = uv;
    vNormal = normalize(normalMatrix * normal);
    vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
    vViewPos = -mvPos.xyz;
    gl_Position = projectionMatrix * mvPos;
  }
`;

const VOLUMETRIC_CONE_FRAG = /* glsl */ `
  uniform vec3 uColor;
  uniform float uOpacity;
  varying vec2 vUv;
  varying vec3 vNormal;
  varying vec3 vViewPos;
  void main() {
    float verticalFade = smoothstep(0.0, 0.85, vUv.y) * smoothstep(1.0, 0.78, vUv.y);
    float fresnel = pow(abs(dot(normalize(vNormal), normalize(vViewPos))), 1.45);
    float alpha = verticalFade * fresnel * uOpacity;
    gl_FragColor = vec4(uColor, alpha);
  }
`;

const BURNING_NET_VERT = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const BURNING_NET_FRAG = /* glsl */ `
  uniform float uTime;
  uniform float uIntensity;
  varying vec2 vUv;
  float hash(vec2 p) {
    return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
  }
  float noise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    vec2 u = f * f * (3.0 - 2.0 * f);
    return mix(
      mix(hash(i + vec2(0.0, 0.0)), hash(i + vec2(1.0, 0.0)), u.x),
      mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x),
      u.y
    );
  }
  void main() {
    if (uIntensity <= 0.01) discard;
    vec2 uv = vUv;
    float n = noise(vec2(uv.x * 9.0, uv.y * 6.0 - uTime * 5.2))
            + 0.5 * noise(vec2(uv.x * 18.0 + 3.1, uv.y * 12.0 - uTime * 8.5));
    float flame = smoothstep(0.35, 1.15, n * (1.25 - uv.y * 0.75)) * uIntensity;
    vec3 col = mix(vec3(1.0, 0.25, 0.02), vec3(1.6, 1.15, 0.25), flame);
    gl_FragColor = vec4(col, flame * 0.88);
  }
`;

export function buildStadium(scene: THREE.Scene): StadiumRig {
  const group = new THREE.Group();
  scene.add(group);

  // Dark Unreal night atmosphere
  scene.background = new THREE.Color(0x050814);
  scene.fog = new THREE.FogExp2(0x070d1e, 0.0115);

  // Ambient + Hemisphere lighting for crisp dark-stadium contrast
  const hemi = new THREE.HemisphereLight(0x5282c8, 0x0b1622, 0.75);
  group.add(hemi);

  // 2 main high-contrast shadow-casting stadium key lights
  const keyLightA = new THREE.DirectionalLight(0xdbeafe, 2.15);
  keyLightA.position.set(-24, 34, 20);
  keyLightA.castShadow = true;
  keyLightA.shadow.mapSize.set(2048, 2048);
  keyLightA.shadow.camera.near = 5;
  keyLightA.shadow.camera.far = 95;
  keyLightA.shadow.camera.left = -30;
  keyLightA.shadow.camera.right = 30;
  keyLightA.shadow.camera.top = 24;
  keyLightA.shadow.camera.bottom = -24;
  keyLightA.shadow.bias = -0.0005;
  group.add(keyLightA);

  const keyLightB = new THREE.DirectionalLight(0x93c5fd, 1.25);
  keyLightB.position.set(26, 28, -22);
  group.add(keyLightB);

  // Outer stadium concrete apron
  const apronGeo = new THREE.PlaneGeometry(140, 110);
  const apronMat = new THREE.MeshStandardMaterial({
    color: 0x0b1020,
    roughness: 0.78,
    metalness: 0.18,
  });
  const apron = new THREE.Mesh(apronGeo, apronMat);
  apron.rotation.x = -Math.PI / 2;
  apron.position.y = -0.04;
  apron.receiveShadow = true;
  group.add(apron);

  // Wet clearcoat PBR Turf
  const { albedo, roughness, bump } = createTurfTextures();
  const turfGeo = new THREE.PlaneGeometry(ARENA.halfLength * 2 + 1.4, ARENA.halfWidth * 2 + 1.4);
  const turfMat = new THREE.MeshPhysicalMaterial({
    map: albedo,
    roughnessMap: roughness,
    bumpMap: bump,
    bumpScale: 0.04,
    roughness: 0.56,
    metalness: 0.06,
    clearcoat: 0.72,
    clearcoatRoughness: 0.16,
  });
  const turf = new THREE.Mesh(turfGeo, turfMat);
  turf.rotation.x = -Math.PI / 2;
  turf.receiveShadow = true;
  group.add(turf);

  // Dynamic LED Perimeter Dasher Boards + Armored Glass
  const led = createLedRibbonTexture();
  const ledMat = new THREE.MeshStandardMaterial({
    map: led.texture,
    emissive: new THREE.Color(0xffffff),
    emissiveMap: led.texture,
    emissiveIntensity: 1.35,
    roughness: 0.3,
    metalness: 0.2,
  });

  const glassMat = new THREE.MeshPhysicalMaterial({
    color: 0x7dd3fc,
    transparent: true,
    opacity: 0.16,
    roughness: 0.08,
    metalness: 0.1,
    transmission: 0.2,
  });

  const boardHeight = 1.25;
  const sideLen = ARENA.halfLength * 2;
  const endHalfSeg = ARENA.halfWidth - ARENA.goalHalfWidth;

  const addWall = (w: number, h: number, d: number, x: number, z: number, ry = 0) => {
    const board = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), ledMat);
    board.position.set(x, h / 2, z);
    board.rotation.y = ry;
    group.add(board);

    const glass = new THREE.Mesh(new THREE.BoxGeometry(w, 0.9, 0.08), glassMat);
    glass.position.set(x, h + 0.45, z);
    glass.rotation.y = ry;
    group.add(glass);
  };

  // North & South sideline boards
  addWall(sideLen + 0.6, boardHeight, 0.35, 0, -ARENA.halfWidth - 0.18, 0);
  addWall(sideLen + 0.6, boardHeight, 0.35, 0, ARENA.halfWidth + 0.18, 0);

  // West & East end boards flanking each goal mouth
  for (const side of [-1, 1]) {
    for (const zSign of [-1, 1]) {
      const segZ = zSign * (ARENA.goalHalfWidth + endHalfSeg / 2);
      addWall(endHalfSeg, boardHeight, 0.35, side * (ARENA.halfLength + 0.18), segZ, Math.PI / 2);
    }
  }

  // Heroic Goals with glowing posts & burning-net shader shells
  const netTex = createGoalNetTexture();
  const netMat = new THREE.MeshBasicMaterial({
    map: netTex,
    transparent: true,
    opacity: 0.62,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  const postMat = new THREE.MeshStandardMaterial({
    color: 0xe2e8f0,
    metalness: 0.82,
    roughness: 0.22,
  });
  const burningNetMats: [THREE.ShaderMaterial, THREE.ShaderMaterial] = [
    new THREE.ShaderMaterial({
      vertexShader: BURNING_NET_VERT,
      fragmentShader: BURNING_NET_FRAG,
      uniforms: { uTime: { value: 0 }, uIntensity: { value: 0 } },
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    }),
    new THREE.ShaderMaterial({
      vertexShader: BURNING_NET_VERT,
      fragmentShader: BURNING_NET_FRAG,
      uniforms: { uTime: { value: 0 }, uIntensity: { value: 0 } },
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    }),
  ];

  for (let gIdx = 0; gIdx < 2; gIdx++) {
    const sign = gIdx === 0 ? -1 : 1; // Goal 0 defended by Team 0 at -X; Goal 1 by Team 1 at +X
    const gx = sign * ARENA.halfLength;
    const goalGroup = new THREE.Group();
    const gw = ARENA.goalHalfWidth * 2;
    const gh = ARENA.goalHeight;
    const gd = ARENA.goalDepth;

    const rimColor = gIdx === 0 ? 0x38bdf8 : 0xf97316;
    const rimMat = new THREE.MeshBasicMaterial({ color: rimColor });

    // Left & right goalposts + crossbar
    for (const zs of [-1, 1]) {
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.13, gh, 12), postMat);
      post.position.set(gx, gh / 2, zs * ARENA.goalHalfWidth);
      post.castShadow = true;
      goalGroup.add(post);

      const strip = new THREE.Mesh(new THREE.BoxGeometry(0.08, gh, 0.08), rimMat);
      strip.position.set(gx - sign * 0.1, gh / 2, zs * ARENA.goalHalfWidth);
      goalGroup.add(strip);
    }
    const crossbar = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.13, gw + 0.24, 12), postMat);
    crossbar.rotation.x = Math.PI / 2;
    crossbar.position.set(gx, gh, 0);
    goalGroup.add(crossbar);

    const topStrip = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.08, gw), rimMat);
    topStrip.position.set(gx - sign * 0.1, gh, 0);
    goalGroup.add(topStrip);

    // Back, roof, and side nets
    const backNet = new THREE.Mesh(new THREE.PlaneGeometry(gw, gh), netMat);
    backNet.position.set(gx + sign * gd, gh / 2, 0);
    backNet.rotation.y = sign > 0 ? -Math.PI / 2 : Math.PI / 2;
    goalGroup.add(backNet);

    const flameNet = new THREE.Mesh(new THREE.PlaneGeometry(gw, gh), burningNetMats[gIdx]);
    flameNet.position.set(gx + sign * (gd - 0.08), gh / 2, 0);
    flameNet.rotation.y = sign > 0 ? -Math.PI / 2 : Math.PI / 2;
    goalGroup.add(flameNet);

    const roofNet = new THREE.Mesh(new THREE.PlaneGeometry(gd, gw), netMat);
    roofNet.rotation.x = Math.PI / 2;
    roofNet.position.set(gx + sign * (gd / 2), gh, 0);
    goalGroup.add(roofNet);

    for (const zs of [-1, 1]) {
      const sideNet = new THREE.Mesh(new THREE.PlaneGeometry(gd, gh), netMat);
      sideNet.position.set(gx + sign * (gd / 2), gh / 2, zs * ARENA.goalHalfWidth);
      goalGroup.add(sideNet);
    }

    // Subtle interior goal glow
    const goalLight = new THREE.PointLight(rimColor, 6, 11);
    goalLight.position.set(gx + sign * (gd * 0.5), gh * 0.7, 0);
    goalGroup.add(goalLight);

    group.add(goalGroup);
  }

  // Steep Tiered Stadium Stands + Glowing Animated Crowd
  const standMat = new THREE.MeshStandardMaterial({
    color: 0x0f172a,
    roughness: 0.85,
    metalness: 0.2,
  });
  const tierSpec = [
    { x: 0, z: -22.5, w: 62, h: 12, d: 10, ry: 0 },
    { x: 0, z: 22.5, w: 62, h: 12, d: 10, ry: 0 },
    { x: -32.5, z: 0, w: 40, h: 12, d: 10, ry: Math.PI / 2 },
    { x: 32.5, z: 0, w: 40, h: 12, d: 10, ry: Math.PI / 2 },
  ];
  for (const t of tierSpec) {
    for (let step = 0; step < 3; step++) {
      const mesh = new THREE.Mesh(
        new THREE.BoxGeometry(t.w + step * 3, 3.2, 3.4),
        standMat,
      );
      const offset = step * 3.1;
      mesh.position.set(
        t.x + (t.x === 0 ? 0 : Math.sign(t.x) * offset),
        1.6 + step * 3.1,
        t.z + (t.z === 0 ? 0 : Math.sign(t.z) * offset),
      );
      mesh.rotation.y = t.ry;
      group.add(mesh);
    }
  }

  // Instanced Crowd Spectacle (720 glowing stadium spectators!)
  const crowdCount = 720;
  const crowdGeo = new THREE.BoxGeometry(0.42, 0.75, 0.42);
  const crowdMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
  const crowdMesh = new THREE.InstancedMesh(crowdGeo, crowdMat, crowdCount);
  const crowdBase: { x: number; y: number; z: number; phase: number }[] = [];
  const palette = [
    new THREE.Color(0x38bdf8),
    new THREE.Color(0xf97316),
    new THREE.Color(0xfacc15),
    new THREE.Color(0xa855f7),
    new THREE.Color(0xe2e8f0),
    new THREE.Color(0x22c55e),
  ];
  const dummy = new THREE.Object3D();

  for (let i = 0; i < crowdCount; i++) {
    const side = i % 4;
    const tier = i % 3;
    const frac = ((i * 73) % 100) / 100 - 0.5;
    let cx = 0;
    let cz = 0;
    if (side === 0) {
      cx = frac * 54;
      cz = -21 - tier * 3.1;
    } else if (side === 1) {
      cx = frac * 54;
      cz = 21 + tier * 3.1;
    } else if (side === 2) {
      cx = -31 - tier * 3.1;
      cz = frac * 34;
    } else {
      cx = 31 + tier * 3.1;
      cz = frac * 34;
    }
    const cy = 3.5 + tier * 3.1;
    crowdBase.push({ x: cx, y: cy, z: cz, phase: (i * 0.43) % (Math.PI * 2) });
    dummy.position.set(cx, cy, cz);
    dummy.updateMatrix();
    crowdMesh.setMatrixAt(i, dummy.matrix);
    crowdMesh.setColorAt(i, palette[i % palette.length].clone().multiplyScalar(0.55));
  }
  crowdMesh.instanceMatrix.needsUpdate = true;
  if (crowdMesh.instanceColor) crowdMesh.instanceColor.needsUpdate = true;
  group.add(crowdMesh);

  // 4 Towering Corner Floodlight Stanchions + GLSL Volumetric Light Cones
  const poleMat = new THREE.MeshStandardMaterial({
    color: 0x1e293b,
    metalness: 0.85,
    roughness: 0.3,
  });
  const bulbMat = new THREE.MeshBasicMaterial({ color: 0xe0f2fe });
  const coneMaterials: THREE.ShaderMaterial[] = [];
  const coneMeshes: THREE.Mesh[] = [];

  const towerPositions: [number, number][] = [
    [-25.5, -16.5],
    [25.5, -16.5],
    [-25.5, 16.5],
    [25.5, 16.5],
  ];

  for (const [tx, tz] of towerPositions) {
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.35, 0.55, 22, 10), poleMat);
    pole.position.set(tx, 11, tz);
    group.add(pole);

    const head = new THREE.Mesh(new THREE.BoxGeometry(3.6, 1.5, 0.8), poleMat);
    head.position.set(tx, 21.8, tz);
    head.lookAt(0, 0, 0);
    group.add(head);

    const panel = new THREE.Mesh(new THREE.PlaneGeometry(3.2, 1.15), bulbMat);
    panel.position.set(tx, 21.8, tz);
    panel.lookAt(0, 0, 0);
    panel.translateZ(0.44);
    group.add(panel);

    // Volumetric light cone aiming down onto the pitch
    const coneMat = new THREE.ShaderMaterial({
      vertexShader: VOLUMETRIC_CONE_VERT,
      fragmentShader: VOLUMETRIC_CONE_FRAG,
      uniforms: {
        uColor: { value: new THREE.Color(0x93c5fd) },
        uOpacity: { value: 0.14 },
      },
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    coneMaterials.push(coneMat);

    const coneGeo = new THREE.ConeGeometry(9.5, 28, 24, 1, true);
    coneGeo.translate(0, -14, 0);
    const cone = new THREE.Mesh(coneGeo, coneMat);
    cone.position.set(tx, 21.6, tz);
    const target = new THREE.Vector3(tx * 0.25, 0, tz * 0.2);
    const dir = target.clone().sub(cone.position).normalize();
    cone.quaternion.setFromUnitVectors(new THREE.Vector3(0, -1, 0), dir);
    group.add(cone);
    coneMeshes.push(cone);
  }

  let lastBanner = '';
  let lastFireKey = '';

  const redrawBanner = (text: string, onFire: boolean) => {
    const { ctx, canvas, texture } = led;
    const grad = ctx.createLinearGradient(0, 0, canvas.width, 0);
    if (onFire) {
      grad.addColorStop(0, '#7c2d12');
      grad.addColorStop(0.5, '#ea580c');
      grad.addColorStop(1, '#7c2d12');
    } else {
      grad.addColorStop(0, '#0f172a');
      grad.addColorStop(0.5, '#1e3a8a');
      grad.addColorStop(1, '#0f172a');
    }
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    ctx.fillStyle = onFire ? '#fef08a' : '#38bdf8';
    ctx.fillRect(0, 0, canvas.width, 6);
    ctx.fillRect(0, canvas.height - 6, canvas.width, 6);

    ctx.font = 'italic 900 44px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = onFire ? '#fff7ed' : '#f8fafc';
    const repeated = `${text}   ★   ${text}`;
    ctx.fillText(repeated, canvas.width / 2, canvas.height / 2 + 2);
    texture.needsUpdate = true;
  };

  redrawBanner('BLITZ PITCH  •  NO FOULS  •  ARCADE SOCCER', false);

  return {
    group,
    update(dt, time, bannerText, teamFire, burningGoal) {
      const anyFire = teamFire[0] || teamFire[1];
      const fireKey = anyFire ? '1' : '0';
      if (bannerText !== lastBanner || fireKey !== lastFireKey) {
        lastBanner = bannerText;
        lastFireKey = fireKey;
        redrawBanner(bannerText, anyFire);
      }

      led.texture.offset.x = (time * 0.16) % 1;

      // Update burning goal net flame shaders
      for (let g = 0; g < 2; g++) {
        burningNetMats[g].uniforms.uTime.value = time;
        burningNetMats[g].uniforms.uIntensity.value = Math.min(1, burningGoal[g] / 1.5);
      }

      // Subtle crowd cheer wave
      const excitement = bannerText.includes('GOAL') || anyFire ? 0.55 : 0.16;
      const speed = bannerText.includes('GOAL') ? 9.5 : 3.2;
      for (let i = 0; i < crowdCount; i++) {
        const b = crowdBase[i];
        const hop = Math.abs(Math.sin(time * speed + b.phase)) * excitement;
        dummy.position.set(b.x, b.y + hop, b.z);
        dummy.updateMatrix();
        crowdMesh.setMatrixAt(i, dummy.matrix);
      }
      crowdMesh.instanceMatrix.needsUpdate = true;

      // Slight volumetric shimmer
      for (const cm of coneMaterials) {
        cm.uniforms.uOpacity.value = anyFire ? 0.18 + Math.sin(time * 4) * 0.02 : 0.13;
      }
      void dt;
    },
    setQuality(q) {
      const ultra = q === 'ultra';
      keyLightA.castShadow = ultra;
      turfMat.clearcoat = ultra ? 0.72 : 0.25;
      for (const cone of coneMeshes) {
        cone.visible = ultra;
      }
    },
  };
}
