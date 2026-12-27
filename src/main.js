import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { createProceduralTextures } from './world/textures.js';
import { createSkySystem, LIGHTING_PRESETS } from './world/sky.js';
import { buildDistantMountains, buildTerrainMesh, createWorldHeightSystem } from './world/terrain.js';
import { buildRoadAndBridge } from './world/road.js';
import { buildLakeWater } from './world/water.js';
import { buildVegetationAndRocks } from './world/vegetation.js';
import { buildVillageAndLandmarks } from './world/village.js';
import { buildTrafficSystem } from './world/traffic.js';
import { buildRoadsideLifeAndTerraces } from './world/roadside.js';
import { createHUD } from './ui/hud.js';

const CAMERA_PRESETS = [
  {
    key: 'overview',
    label: 'Overview',
    pos: new THREE.Vector3(165, 118, 178),
    target: new THREE.Vector3(-18, 10, -8),
  },
  {
    key: 'overlook',
    label: 'Overlook',
    pos: new THREE.Vector3(82, 56, -156),
    target: new THREE.Vector3(-28, 14, 18),
  },
  {
    key: 'touge',
    label: 'Touge',
    pos: new THREE.Vector3(218, 66, -42),
    target: new THREE.Vector3(128, 22, 16),
  },
  {
    key: 'village',
    label: 'Village',
    pos: new THREE.Vector3(-8, 24, 58),
    target: new THREE.Vector3(-86, 13, 46),
  },
  {
    key: 'bridge',
    label: 'Bridge',
    pos: new THREE.Vector3(26, 22, -26),
    target: new THREE.Vector3(-24, 10, -66),
  },
];

async function probeOptionalAssets() {
  try {
    const res = await fetch('./assets/manifest.json', { cache: 'no-store' });
    if (!res.ok) return null;
    return await res.json();
  } catch {
    return null;
  }
}

function init() {
  const canvas = document.getElementById('scene');
  const renderer = new THREE.WebGLRenderer({
    canvas,
    antialias: true,
    powerPreference: 'high-performance',
  });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = LIGHTING_PRESETS.golden.exposure;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;

  const scene = new THREE.Scene();

  const camera = new THREE.PerspectiveCamera(48, window.innerWidth / window.innerHeight, 0.5, 4200);
  camera.position.copy(CAMERA_PRESETS[0].pos);

  const controls = new OrbitControls(camera, renderer.domElement);
  controls.target.copy(CAMERA_PRESETS[0].target);
  controls.enableDamping = true;
  controls.dampingFactor = 0.06;
  controls.maxPolarAngle = Math.PI * 0.485;
  controls.minDistance = 16;
  controls.maxDistance = 420;
  controls.update();

  // Build world systems in strict architectural order
  const textures = createProceduralTextures();
  const sky = createSkySystem(scene, 'golden');
  const world = createWorldHeightSystem();

  // Guarantee every camera preset sits safely above the sculpted terrain heightfield
  for (const p of CAMERA_PRESETS) {
    const minY = world.getHeightAt(p.pos.x, p.pos.z) + 10.5;
    if (p.pos.y < minY) p.pos.y = minY;
  }

  const terrainMesh = buildTerrainMesh(world, textures);
  scene.add(terrainMesh);

  const distantMountains = buildDistantMountains();
  scene.add(distantMountains);

  const road = buildRoadAndBridge(world, textures);
  scene.add(road.group);

  const water = buildLakeWater(world, sky);
  scene.add(water.mesh);

  const vegetation = buildVegetationAndRocks(world, textures);
  scene.add(vegetation.group);

  const village = buildVillageAndLandmarks(world, textures);
  scene.add(village.group);

  const traffic = buildTrafficSystem(world);
  scene.add(traffic.group);

  const roadside = buildRoadsideLifeAndTerraces(world, road.curveFrames, textures);
  scene.add(roadside.group);

  // Subtle camera fly-to transition state
  let camTransition = null;
  function flyToPreset(key, instant = false) {
    const preset = CAMERA_PRESETS.find((p) => p.key === key);
    if (!preset) return;
    hud.setActivePreset(key);
    if (instant) {
      camTransition = null;
      camera.position.copy(preset.pos);
      controls.target.copy(preset.target);
      controls.update();
      return;
    }
    camTransition = {
      startPos: camera.position.clone(),
      endPos: preset.pos.clone(),
      startTarget: controls.target.clone(),
      endTarget: preset.target.clone(),
      elapsed: 0,
      duration: 1.15,
    };
  }

  controls.addEventListener('start', () => {
    camTransition = null;
  });

  function setLighting(key) {
    sky.applyPreset(key, renderer, (p) => {
      road.lampBulbMat.emissiveIntensity = p.lanternGlow;
      village.lanternMat.emissiveIntensity = p.lanternGlow;
      village.shojiMat.emissiveIntensity = p.shojiGlow;
      roadside.lampGlowMat.emissiveIntensity = p.lanternGlow;
      traffic.setNightMode(key === 'twilight');
    });
    hud.setActiveLighting(key);
  }

  const hud = createHUD({
    presets: CAMERA_PRESETS,
    lightingModes: Object.entries(LIGHTING_PRESETS).map(([key, v]) => ({ key, label: v.label })),
    initialPreset: 'overview',
    initialLighting: 'golden',
    onSelectPreset: (key) => flyToPreset(key, false),
    onSelectLighting: setLighting,
  });

  // Expose debug / QA handle
  window.hakoneMap = {
    scene,
    camera,
    controls,
    setPreset: (key, instant = true) => flyToPreset(key, instant),
    setLighting,
    setCamera: (px, py, pz, tx, ty, tz) => {
      camTransition = null;
      camera.position.set(px, py, pz);
      controls.target.set(tx, ty, tz);
      controls.update();
    },
    getStats: () => ({
      ...vegetation.stats,
      drawCalls: renderer.info.render.calls,
      triangles: renderer.info.render.triangles,
      lighting: sky.presetKey,
    }),
  };

  // Optional check for user-supplied assets in public/assets/
  probeOptionalAssets().then((manifest) => {
    if (manifest) {
      console.info('[Kurokawa Valley] Detected public/assets/manifest.json:', manifest);
    }
  });

  // Responsive resize
  window.addEventListener('resize', () => {
    const w = window.innerWidth;
    const h = window.innerHeight;
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    renderer.setSize(w, h);
  });

  // Render loop
  const clock = new THREE.Clock();
  let lastTime = 0;

  function animate() {
    requestAnimationFrame(animate);
    const elapsed = clock.getElapsedTime();
    const dt = Math.min(elapsed - lastTime, 0.05);
    lastTime = elapsed;

    if (camTransition) {
      camTransition.elapsed += dt;
      const t = Math.min(camTransition.elapsed / camTransition.duration, 1);
      const ease = t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
      camera.position.lerpVectors(camTransition.startPos, camTransition.endPos, ease);
      controls.target.lerpVectors(camTransition.startTarget, camTransition.endTarget, ease);
      if (t >= 1) camTransition = null;
    }

    controls.update();

    // Prevent free-roam camera from clipping beneath terrain
    const groundFloor = world.getHeightAt(camera.position.x, camera.position.z) + 3.5;
    if (camera.position.y < groundFloor) {
      camera.position.y = groundFloor;
    }

    sky.update(elapsed);
    water.update(elapsed, sky);
    vegetation.update(dt, elapsed);
    traffic.update(dt, elapsed);

    renderer.render(scene, camera);
  }

  animate();
}

init();
