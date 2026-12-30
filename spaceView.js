/**
 * AEGIS Planetary Observatory 3D Engine (Three.js + Natural Earth Atlas)
 *
 * Improvements:
 * - Paired procedural Albedo, Bump, and Roughness maps from real Natural Earth coastlines
 *   (ocean specular sheen vs. matte continental relief + polar ice + night city lights).
 * - Subtle multi-octave cloud layer drifting independently over Earth.
 * - Multi-octave displaced rocky asteroid meshes with realistic regolith shading.
 * - Selective orbital trajectories (PHAs, closest object, and selected object only)
 *   to eliminate visual clutter while preserving scientific clarity.
 *
 * DISCLAIMER: Objects are real NASA NeoWs records, but sizes, distances, and paths
 * are illustratively scaled for visibility rather than exact live ephemeris positions.
 */

import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { escapeHtml, formatCompactKm, formatDiameterRange, formatVelocity } from './state.js';

let initialized = false;
let scene = null;
let camera = null;
let renderer = null;
let controls = null;
let earthGroup = null;
let earthMesh = null;
let cloudsMesh = null;
let starFieldFar = null;
let starFieldNear = null;
let asteroidGroup = null;
let orbitLinesGroup = null;
let asteroidItems = [];
let animationId = null;
let isPaused = false;
let showOrbits = true;
let selectedId = null;
let closestId = null;
let onOpenDetailsCallback = null;
let cachedGeo = null;

const raycaster = new THREE.Raycaster();
const pointer = new THREE.Vector2();
const clock = new THREE.Clock();

function getDefaultCameraAndTarget() {
  const isNarrow = window.innerWidth < 960;
  return isNarrow
    ? { cam: new THREE.Vector3(0, 6.2, 19.5), target: new THREE.Vector3(0, -1.2, 0) }
    : { cam: new THREE.Vector3(-4.2, 5.0, 16.4), target: new THREE.Vector3(-3.3, 0, 0) };
}

async function loadCountriesGeo() {
  if (cachedGeo) return cachedGeo;
  try {
    const resp = await fetch('/vendor/world-atlas/countries-110m.json');
    if (!resp.ok || !window.topojson) return null;
    const topo = await resp.json();
    cachedGeo = window.topojson.feature(topo, topo.objects.countries);
    return cachedGeo;
  } catch {
    return null;
  }
}

function drawRing(ctx, ring, w, h) {
  for (let i = 0; i < ring.length; i++) {
    const [lon, lat] = ring[i];
    const x = ((lon + 180) / 360) * w;
    const y = ((90 - lat) / 180) * h;
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.closePath();
}

function traceGeo(ctx, geo, w, h) {
  if (!geo?.features) return;
  for (const f of geo.features) {
    const g = f.geometry;
    if (!g) continue;
    if (g.type === 'Polygon') g.coordinates.forEach((r) => drawRing(ctx, r, w, h));
    else if (g.type === 'MultiPolygon') g.coordinates.forEach((p) => p.forEach((r) => drawRing(ctx, r, w, h)));
  }
}

const CITY_LIGHTS = [
  [-74, 40.7, 1], [-87.6, 41.8, 0.8], [-118.2, 34, 0.9], [-95.3, 29.7, 0.8], [-122.4, 37.7, 0.7],
  [-99.1, 19.4, 0.8], [-46.6, -23.5, 0.9], [-58.4, -34.6, 0.7], [-0.1, 51.5, 1], [2.3, 48.8, 0.9],
  [13.4, 52.5, 0.8], [12.5, 41.9, 0.8], [-3.7, 40.4, 0.75], [37.6, 55.7, 0.85], [28.9, 41, 0.85],
  [31.2, 30, 0.85], [55.3, 25.2, 0.85], [72.8, 19, 0.95], [77.2, 28.6, 1], [88.3, 22.5, 0.8],
  [100.5, 13.7, 0.8], [103.8, 1.3, 0.7], [116.4, 39.9, 1], [121.4, 31.2, 1], [114.1, 22.3, 0.9],
  [126.9, 37.5, 0.9], [139.7, 35.6, 1], [151.2, -33.8, 0.75], [28, -26.2, 0.7], [3.3, 6.5, 0.7],
];

/**
 * Generates paired Albedo, Bump, and Roughness textures for a realistic Earth globe.
 */
function createEarthMaps(geo) {
  const w = 2048;
  const h = 1024;

  const colorCanvas = document.createElement('canvas');
  colorCanvas.width = w;
  colorCanvas.height = h;
  const ctx = colorCanvas.getContext('2d');

  const bumpCanvas = document.createElement('canvas');
  bumpCanvas.width = w;
  bumpCanvas.height = h;
  const bCtx = bumpCanvas.getContext('2d');

  const roughCanvas = document.createElement('canvas');
  roughCanvas.width = w;
  roughCanvas.height = h;
  const rCtx = roughCanvas.getContext('2d');

  // Deep ocean bathymetry gradient
  const ocean = ctx.createLinearGradient(0, 0, 0, h);
  ocean.addColorStop(0, '#0a192c');
  ocean.addColorStop(0.25, '#071b32');
  ocean.addColorStop(0.5, '#06203a');
  ocean.addColorStop(0.75, '#071b32');
  ocean.addColorStop(1, '#0a192c');
  ctx.fillStyle = ocean;
  ctx.fillRect(0, 0, w, h);

  // Subtle oceanic ridge & depth variation
  for (let i = 0; i < 90; i++) {
    const x = (i * 199) % w;
    const y = 70 + ((i * 113) % (h - 140));
    const rad = 35 + ((i * 41) % 85);
    const rg = ctx.createRadialGradient(x, y, 2, x, y, rad);
    rg.addColorStop(0, 'rgba(28, 86, 128, 0.12)');
    rg.addColorStop(1, 'rgba(6, 32, 58, 0)');
    ctx.fillStyle = rg;
    ctx.beginPath();
    ctx.arc(x, y, rad, 0, Math.PI * 2);
    ctx.fill();
  }

  // Ocean is flat in bump map and semi-glossy in roughness map
  bCtx.fillStyle = '#080808';
  bCtx.fillRect(0, 0, w, h);
  rCtx.fillStyle = '#5c5c5c';
  rCtx.fillRect(0, 0, w, h);

  if (geo) {
    // Subtle continental shelf glow
    ctx.save();
    ctx.beginPath();
    traceGeo(ctx, geo, w, h);
    ctx.strokeStyle = 'rgba(72, 168, 212, 0.22)';
    ctx.lineWidth = 4;
    ctx.stroke();
    ctx.restore();

    // Landmass fill with realistic biome latitude gradient
    ctx.save();
    ctx.beginPath();
    traceGeo(ctx, geo, w, h);
    ctx.clip();

    const land = ctx.createLinearGradient(0, 0, 0, h);
    land.addColorStop(0, '#7c8ea0');    // Arctic ice/tundra
    land.addColorStop(0.16, '#2f4544'); // Boreal
    land.addColorStop(0.3, '#223b34');  // Temperate
    land.addColorStop(0.41, '#444636'); // Subtropical arid
    land.addColorStop(0.5, '#1c3b2e');  // Equatorial forest
    land.addColorStop(0.62, '#424234'); // Southern arid
    land.addColorStop(0.76, '#253c35'); // Southern temperate
    land.addColorStop(0.89, '#768899'); // Antarctic shelf
    land.addColorStop(1, '#98a9ba');    // Polar ice
    ctx.fillStyle = land;
    ctx.fillRect(0, 0, w, h);

    // Subtle terrain mottling inside land
    for (let i = 0; i < 650; i++) {
      const tx = (i * 137 + 19) % w;
      const ty = (i * 73 + 31) % h;
      const tr = 6 + ((i * 13) % 18);
      ctx.fillStyle = i % 2 === 0 ? 'rgba(14, 24, 20, 0.22)' : 'rgba(130, 128, 102, 0.12)';
      ctx.beginPath();
      ctx.arc(tx, ty, tr, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();

    // Crisp subtle coastline highlight
    ctx.beginPath();
    traceGeo(ctx, geo, w, h);
    ctx.strokeStyle = 'rgba(92, 207, 230, 0.26)';
    ctx.lineWidth = 0.9;
    ctx.stroke();

    // Land elevation in bump map + matte roughness in roughness map
    bCtx.beginPath();
    traceGeo(bCtx, geo, w, h);
    bCtx.fillStyle = '#888888';
    bCtx.fill();
    bCtx.strokeStyle = '#383838';
    bCtx.lineWidth = 2;
    bCtx.stroke();

    rCtx.beginPath();
    traceGeo(rCtx, geo, w, h);
    rCtx.fillStyle = '#dadada';
    rCtx.fill();
  }

  // Warm city light clusters
  for (const [lon, lat, wt] of CITY_LIGHTS) {
    const cx = ((lon + 180) / 360) * w;
    const cy = ((90 - lat) / 180) * h;
    const g = ctx.createRadialGradient(cx, cy, 0.4, cx, cy, 18 * wt);
    g.addColorStop(0, `rgba(255, 226, 168, ${0.65 * wt})`);
    g.addColorStop(0.32, `rgba(244, 184, 96, ${0.24 * wt})`);
    g.addColorStop(1, 'rgba(244, 184, 96, 0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(cx, cy, 18 * wt, 0, Math.PI * 2);
    ctx.fill();
    for (let i = 0; i < 8; i++) {
      const a = i * 2.4 + lon;
      const r = (2.5 + (i % 4) * 3.8) * wt;
      ctx.fillStyle = 'rgba(255, 238, 198, 0.6)';
      ctx.fillRect(cx + Math.cos(a) * r, cy + Math.sin(a) * r * 0.7, 1.4, 1.4);
    }
  }

  const albedo = new THREE.CanvasTexture(colorCanvas);
  albedo.colorSpace = THREE.SRGBColorSpace;
  albedo.anisotropy = 4;

  const bump = new THREE.CanvasTexture(bumpCanvas);
  const roughness = new THREE.CanvasTexture(roughCanvas);

  return { albedo, bump, roughness };
}

function createCloudTexture() {
  const w = 1024;
  const h = 512;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');

  for (let i = 0; i < 140; i++) {
    const x = (i * 131 + 20) % w;
    const band = i % 3 === 0 ? 256 : i % 3 === 1 ? 142 : 370;
    const y = band + Math.sin(i * 1.9) * 56;
    const rx = 26 + ((i * 23) % 74);
    const ry = 5 + ((i * 7) % 14);
    const g = ctx.createRadialGradient(x, y, 2, x, y, rx);
    g.addColorStop(0, 'rgba(232, 242, 252, 0.28)');
    g.addColorStop(0.55, 'rgba(220, 234, 248, 0.12)');
    g.addColorStop(1, 'rgba(220, 234, 248, 0)');
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(1, ry / rx);
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(0, 0, rx, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }
  return new THREE.CanvasTexture(canvas);
}

function createAtmosphereMesh(radius, intensity = 0.85, power = 3.0, color = 0x5ccfe6) {
  const mat = new THREE.ShaderMaterial({
    uniforms: { glowColor: { value: new THREE.Color(color) }, intensity: { value: intensity }, power: { value: power } },
    vertexShader: `
      varying vec3 vNormal;
      varying vec3 vView;
      void main() {
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        vNormal = normalize(normalMatrix * normal);
        vView = normalize(-mv.xyz);
        gl_Position = projectionMatrix * mv;
      }
    `,
    fragmentShader: `
      uniform vec3 glowColor;
      uniform float intensity;
      uniform float power;
      varying vec3 vNormal;
      varying vec3 vView;
      void main() {
        float f = pow(1.0 - max(dot(vNormal, vView), 0.0), power);
        gl_FragColor = vec4(glowColor, f * intensity);
      }
    `,
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.FrontSide,
  });
  return new THREE.Mesh(new THREE.SphereGeometry(radius, 64, 48), mat);
}

function hashStr(str) {
  let h = 0;
  for (let i = 0; i < str.length; i++) h = (h * 31 + str.charCodeAt(i)) | 0;
  return Math.abs(h);
}

/**
 * Generates an elongated, cratered rocky asteroid mesh (subdivision 2 for natural facets).
 */
function createRockGeo(radius, seed) {
  const geo = new THREE.IcosahedronGeometry(radius, 2);
  const pos = geo.attributes.position;
  const stretchX = 0.82 + (seed % 30) / 100;
  const stretchY = 0.72 + ((seed >> 2) % 26) / 100;
  const stretchZ = 0.9 + ((seed >> 4) % 24) / 100;

  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const ridge = Math.sin(x * 8 + seed) * Math.cos(y * 7 - seed) * 0.14;
    const crater = Math.sin((x + y + z) * 14 + seed * 0.5) * 0.07;
    const f = 0.88 + ridge + crater;
    pos.setXYZ(i, x * f * stretchX, y * f * stretchY, z * f * stretchZ);
  }
  geo.computeVertexNormals();
  return geo;
}

function buildStars() {
  // Far background starfield
  const countFar = 1800;
  const posFar = new Float32Array(countFar * 3);
  for (let i = 0; i < countFar; i++) {
    const r = 65 + Math.random() * 90;
    const theta = Math.random() * Math.PI * 2;
    const phi = Math.acos(2 * Math.random() - 1);
    posFar[i * 3] = r * Math.sin(phi) * Math.cos(theta);
    posFar[i * 3 + 1] = r * Math.cos(phi);
    posFar[i * 3 + 2] = r * Math.sin(phi) * Math.sin(theta);
  }
  const geoFar = new THREE.BufferGeometry();
  geoFar.setAttribute('position', new THREE.BufferAttribute(posFar, 3));
  starFieldFar = new THREE.Points(
    geoFar,
    new THREE.PointsMaterial({ color: 0xdbeafe, size: 0.17, transparent: true, opacity: 0.68, depthWrite: false })
  );
  scene.add(starFieldFar);

  // Subtle nearer dust/celestial layer for parallax depth
  const countNear = 360;
  const posNear = new Float32Array(countNear * 3);
  for (let i = 0; i < countNear; i++) {
    const r = 24 + Math.random() * 28;
    const theta = Math.random() * Math.PI * 2;
    const phi = Math.acos(2 * Math.random() - 1);
    posNear[i * 3] = r * Math.sin(phi) * Math.cos(theta);
    posNear[i * 3 + 1] = r * Math.cos(phi);
    posNear[i * 3 + 2] = r * Math.sin(phi) * Math.sin(theta);
  }
  const geoNear = new THREE.BufferGeometry();
  geoNear.setAttribute('position', new THREE.BufferAttribute(posNear, 3));
  starFieldNear = new THREE.Points(
    geoNear,
    new THREE.PointsMaterial({ color: 0x9bd7f0, size: 0.12, transparent: true, opacity: 0.35, depthWrite: false })
  );
  scene.add(starFieldNear);
}

function buildEarth() {
  earthGroup = new THREE.Group();
  earthGroup.rotation.z = THREE.MathUtils.degToRad(22.5);

  const maps = createEarthMaps(null);
  earthMesh = new THREE.Mesh(
    new THREE.SphereGeometry(4.65, 64, 48),
    new THREE.MeshStandardMaterial({
      map: maps.albedo,
      bumpMap: maps.bump,
      bumpScale: 0.055,
      roughnessMap: maps.roughness,
      roughness: 0.88,
      metalness: 0.08,
    })
  );
  earthMesh.rotation.y = Math.PI * 1.12;
  earthGroup.add(earthMesh);

  cloudsMesh = new THREE.Mesh(
    new THREE.SphereGeometry(4.73, 56, 40),
    new THREE.MeshStandardMaterial({ map: createCloudTexture(), transparent: true, opacity: 0.68, depthWrite: false })
  );
  earthGroup.add(cloudsMesh);

  // Dual-layer atmospheric Fresnel rim
  earthGroup.add(createAtmosphereMesh(4.86, 0.86, 2.95, 0x5ccfe6));
  earthGroup.add(
    new THREE.Mesh(
      new THREE.SphereGeometry(5.18, 48, 36),
      new THREE.MeshBasicMaterial({ color: 0x2a76b8, transparent: true, opacity: 0.085, side: THREE.BackSide, depthWrite: false })
    )
  );

  scene.add(earthGroup);

  loadCountriesGeo().then((geo) => {
    if (!geo || !earthMesh) return;
    const upgraded = createEarthMaps(geo);
    earthMesh.material.map?.dispose();
    earthMesh.material.bumpMap?.dispose();
    earthMesh.material.roughnessMap?.dispose();
    earthMesh.material.map = upgraded.albedo;
    earthMesh.material.bumpMap = upgraded.bump;
    earthMesh.material.roughnessMap = upgraded.roughness;
    earthMesh.material.needsUpdate = true;
  });
}

function clearGroup(group) {
  while (group.children.length > 0) {
    const c = group.children[0];
    group.remove(c);
    c.geometry?.dispose();
    if (c.material) (Array.isArray(c.material) ? c.material : [c.material]).forEach((m) => m.dispose());
  }
}

function renderReadout(neo) {
  const el = document.getElementById('heroObjectReadout');
  if (!el) return;
  if (!neo) { el.classList.add('hidden'); return; }

  const badge = neo.isPotentiallyHazardous
    ? '<span class="tag tag-hazard">PHA</span>'
    : '<span class="tag tag-safe">Nominal</span>';

  el.innerHTML = `
    <div class="hr-head">
      <span class="hr-name">${escapeHtml(neo.name)}</span>
      ${badge}
    </div>
    <div class="hr-row"><span>Distance</span><strong class="mono">${escapeHtml(formatCompactKm(neo.closeApproach?.missDistanceKm))}</strong></div>
    <div class="hr-row"><span>Velocity</span><strong class="mono">${escapeHtml(formatVelocity(neo.closeApproach?.velocityKmPerSec))}</strong></div>
    <div class="hr-row"><span>Diameter</span><strong class="mono">${escapeHtml(formatDiameterRange(neo.estimatedDiameter?.meters))}</strong></div>
    <button type="button" class="text-action" id="heroReadoutBtn" style="margin-top:10px;">Open NASA record →</button>
  `;
  el.classList.remove('hidden');

  document.getElementById('heroReadoutBtn')?.addEventListener('click', () => {
    if (onOpenDetailsCallback) onOpenDetailsCallback(neo);
  });
}

function updateOrbitVisibility() {
  for (const item of asteroidItems) {
    if (!item.orbitLine) continue;
    const isSel = item.neo.id === selectedId;
    const isKeyObject = item.neo.isPotentiallyHazardous || item.neo.id === closestId;
    item.orbitLine.visible = showOrbits && (isSel || isKeyObject);
    item.orbitLine.material.opacity = isSel ? 0.85 : item.neo.isPotentiallyHazardous ? 0.44 : 0.28;
  }
}

export function selectAsteroid(neo) {
  selectedId = neo?.id || null;
  for (const item of asteroidItems) {
    const sel = item.neo.id === selectedId;
    item.mesh.scale.setScalar(sel ? 1.55 : 1);
  }
  updateOrbitVisibility();
  renderReadout(neo);
}

function populateAsteroids(asteroids) {
  if (!scene || !asteroidGroup || !orbitLinesGroup) return;
  clearGroup(asteroidGroup);
  clearGroup(orbitLinesGroup);
  asteroidItems = [];

  // Show up to 20 closest real asteroids so space feels deep and uncluttered
  const subset = [...asteroids]
    .sort((a, b) => (a.closeApproach?.missDistanceKm ?? Infinity) - (b.closeApproach?.missDistanceKm ?? Infinity))
    .slice(0, 20);

  if (!subset.length) return;
  closestId = subset[0].id;

  const dists = subset.map((a) => a.closeApproach?.missDistanceKm).filter(Number.isFinite);
  const minD = dists.length ? Math.min(...dists) : 1;
  const maxD = dists.length ? Math.max(...dists) : 2;
  const span = Math.max(maxD - minD, 1);

  subset.forEach((neo, i) => {
    const seed = hashStr(neo.id || String(i));
    const norm = ((neo.closeApproach?.missDistanceKm ?? maxD) - minD) / span;
    const semiMajor = 6.3 + Math.sqrt(norm) * 5.2;
    const semiMinor = semiMajor * (0.9 - ((seed % 14) / 100));
    const rotEuler = new THREE.Euler((((seed % 46) - 23) * Math.PI) / 180, 0, ((((seed >> 3) % 40) - 20) * Math.PI) / 180);

    const isPha = neo.isPotentiallyHazardous;
    const maxDiam = neo.estimatedDiameter?.meters?.max ?? 50;
    const radius = THREE.MathUtils.clamp(0.1 + Math.log10(Math.max(maxDiam, 10)) * 0.045, 0.12, 0.25);

    const mesh = new THREE.Mesh(
      createRockGeo(radius, seed),
      new THREE.MeshStandardMaterial({
        color: isPha ? 0xb8665a : 0x8697ab,
        emissive: isPha ? 0x9e2f24 : 0x224a5e,
        emissiveIntensity: isPha ? 0.35 : 0.18,
        roughness: 0.88,
        metalness: 0.12,
      })
    );
    mesh.userData = { neo };

    // Build orbit ring (only shown for PHAs, closest object, and selected object)
    const pts = [];
    for (let s = 0; s <= 96; s++) {
      const a = (s / 96) * Math.PI * 2;
      pts.push(new THREE.Vector3(Math.cos(a) * semiMajor, 0, Math.sin(a) * semiMinor).applyEuler(rotEuler));
    }
    const orbitLine = new THREE.Line(
      new THREE.BufferGeometry().setFromPoints(pts),
      new THREE.LineBasicMaterial({
        color: isPha ? 0xe05a47 : 0x5ccfe6,
        transparent: true,
        opacity: isPha ? 0.44 : 0.28,
      })
    );
    orbitLinesGroup.add(orbitLine);

    const vel = neo.closeApproach?.velocityKmPerSec ?? 12;
    const speed = THREE.MathUtils.clamp(0.038 + vel * 0.0032, 0.038, 0.16);
    asteroidGroup.add(mesh);
    asteroidItems.push({ neo, mesh, orbitLine, semiMajor, semiMinor, rotEuler, angle: ((seed % 360) * Math.PI) / 180, speed });
  });

  updateOrbitVisibility();
  updatePositions(0);
}

function updatePositions(dt) {
  for (const item of asteroidItems) {
    if (!isPaused) {
      item.angle += item.speed * dt;
      item.mesh.rotation.y += dt * 0.32;
      item.mesh.rotation.x += dt * 0.14;
    }
    item.mesh.position.set(
      Math.cos(item.angle) * item.semiMajor,
      0,
      Math.sin(item.angle) * item.semiMinor
    ).applyEuler(item.rotEuler);
  }
}

function animate() {
  animationId = requestAnimationFrame(animate);
  const dt = Math.min(clock.getDelta(), 0.05);
  if (!isPaused) {
    if (earthMesh) earthMesh.rotation.y += dt * 0.045;
    if (cloudsMesh) cloudsMesh.rotation.y += dt * 0.068;
    if (starFieldFar) starFieldFar.rotation.y += dt * 0.003;
    if (starFieldNear) starFieldNear.rotation.y += dt * 0.006;
  }
  updatePositions(dt);
  controls?.update();
  renderer?.render(scene, camera);
}

export function resizeSpaceView() {
  const wrap = document.getElementById('spaceCanvasWrap');
  if (!initialized || !wrap || !renderer || !camera) return;
  const w = wrap.clientWidth;
  const h = wrap.clientHeight;
  if (!w || !h) return;
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
  renderer.setSize(w, h);
}

export function initSpaceView({ onOpenDetails } = {}) {
  if (onOpenDetails) onOpenDetailsCallback = onOpenDetails;
  const wrap = document.getElementById('spaceCanvasWrap');
  if (!wrap || initialized) return initialized;

  try {
    renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(wrap.clientWidth || window.innerWidth, wrap.clientHeight || window.innerHeight);
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.14;
    wrap.insertBefore(renderer.domElement, wrap.firstChild);
  } catch {
    const fb = document.createElement('div');
    fb.className = 'webgl-fallback';
    fb.innerHTML = '<h3>Interactive 3D Unavailable</h3><p>WebGL is disabled on this device. All NASA telemetry, charts, and explorer controls remain fully functional below.</p>';
    wrap.appendChild(fb);
    return false;
  }

  scene = new THREE.Scene();
  camera = new THREE.PerspectiveCamera(40, (wrap.clientWidth || window.innerWidth) / (wrap.clientHeight || window.innerHeight), 0.1, 260);

  const pose = getDefaultCameraAndTarget();
  camera.position.copy(pose.cam);

  controls = new OrbitControls(camera, renderer.domElement);
  controls.enableDamping = true;
  controls.dampingFactor = 0.045;
  controls.enableZoom = false;
  controls.minPolarAngle = Math.PI * 0.22;
  controls.maxPolarAngle = Math.PI * 0.78;
  controls.target.copy(pose.target);

  // Realistic solar terminator + subtle cool Earthshine fill
  scene.add(new THREE.AmbientLight(0x4a6b94, 0.44));
  const sun = new THREE.DirectionalLight(0xfff4e3, 2.35);
  sun.position.set(16, 7, 14);
  scene.add(sun);
  const rim = new THREE.DirectionalLight(0x5ccfe6, 0.65);
  rim.position.set(-14, -4, -10);
  scene.add(rim);

  buildStars();
  buildEarth();

  asteroidGroup = new THREE.Group();
  orbitLinesGroup = new THREE.Group();
  scene.add(orbitLinesGroup);
  scene.add(asteroidGroup);

  const tooltip = document.getElementById('spaceTooltip');
  renderer.domElement.addEventListener('pointermove', (e) => {
    const rect = renderer.domElement.getBoundingClientRect();
    pointer.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
    pointer.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
    raycaster.setFromCamera(pointer, camera);
    const hits = raycaster.intersectObjects(asteroidItems.map((a) => a.mesh), false);
    if (hits.length) {
      const neo = hits[0].object.userData.neo;
      renderer.domElement.style.cursor = 'pointer';
      if (tooltip) {
        tooltip.classList.remove('hidden');
        tooltip.style.left = `${e.clientX - rect.left}px`;
        tooltip.style.top = `${e.clientY - rect.top}px`;
        tooltip.innerHTML = `<strong>${escapeHtml(neo.name)}</strong><br/><span class="mono" style="color:#8e9db2;">${escapeHtml(formatCompactKm(neo.closeApproach?.missDistanceKm))} · ${escapeHtml(formatVelocity(neo.closeApproach?.velocityKmPerSec))}</span>`;
      }
    } else {
      renderer.domElement.style.cursor = 'grab';
      tooltip?.classList.add('hidden');
    }
  });

  renderer.domElement.addEventListener('pointerleave', () => tooltip?.classList.add('hidden'));
  renderer.domElement.addEventListener('click', (e) => {
    const rect = renderer.domElement.getBoundingClientRect();
    pointer.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
    pointer.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
    raycaster.setFromCamera(pointer, camera);
    const hits = raycaster.intersectObjects(asteroidItems.map((a) => a.mesh), false);
    if (hits.length) selectAsteroid(hits[0].object.userData.neo);
  });

  document.getElementById('toggleOrbitsLinesBtn')?.addEventListener('click', (e) => {
    showOrbits = !showOrbits;
    e.currentTarget.classList.toggle('active', showOrbits);
    updateOrbitVisibility();
  });

  document.getElementById('toggleOrbitPauseBtn')?.addEventListener('click', (e) => {
    isPaused = !isPaused;
    e.currentTarget.textContent = isPaused ? 'Resume' : 'Pause';
    e.currentTarget.classList.toggle('active', isPaused);
  });

  document.getElementById('resetCameraBtn')?.addEventListener('click', () => {
    const p = getDefaultCameraAndTarget();
    camera.position.copy(p.cam);
    controls.target.copy(p.target);
    controls.update();
    selectAsteroid(null);
  });

  window.addEventListener('resize', resizeSpaceView);

  initialized = true;
  animate();
  return true;
}

export function updateSpaceView(asteroids) {
  if (!initialized) return;
  populateAsteroids(asteroids);
  resizeSpaceView();
}
