import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { createProceduralTextures } from './world/textures.js';
import { createSkySystem, LIGHTING_PRESETS } from './world/sky.js';
import { buildDistantMountains, buildTerrainMesh, createWorldHeightSystem } from './world/terrain.js';
import { buildRoadAndBridge } from './world/road.js';
import { buildLakeWater } from './world/water.js';
import { buildVegetationAndRocks } from './world/vegetation.js';
import { buildVillageAndLandmarks } from './world/village.js';
import { buildTrafficSystem } from './world/traffic.js';
import { buildRoadsideLifeAndTerraces } from './world/roadside.js';
import { createPhysicsWorld } from './world/physics.js';
import { createDrivableCar } from './world/car.js';
import { createHUD } from './ui/hud.js';

const CAMERA_PRESETS = [
  { key: 'drive', label: 'Drive' },
  {
    key: 'overview',
    label: 'Overview (M)',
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

const DRIVE_CAM_MODES = [
  { key: 'chase', label: 'Chase', back: 8.6, up: 3.1, lookAhead: 5.5, lookUp: 1.35 },
  { key: 'close', label: 'Close Chase', back: 6.0, up: 2.25, lookAhead: 5.0, lookUp: 1.2 },
  { key: 'hood', label: 'Hood', back: -1.15, up: 1.48, lookAhead: 18.0, lookUp: 1.08 },
  { key: 'orbit', label: 'Free Orbit', back: 12, up: 5, lookAhead: 0, lookUp: 1.2 },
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

async function init() {
  const canvas = document.getElementById('scene');
  const renderer = new THREE.WebGLRenderer({
    canvas,
    antialias: true,
    powerPreference: 'high-performance',
  });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.25));
  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = LIGHTING_PRESETS.golden.exposure;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  // Static shadow baking optimization: redraw only when sun preset changes
  renderer.shadowMap.autoUpdate = false;

  const scene = new THREE.Scene();

  const camera = new THREE.PerspectiveCamera(50, window.innerWidth / window.innerHeight, 0.4, 6000);
  camera.position.copy(CAMERA_PRESETS[1].pos);

  const controls = new OrbitControls(camera, renderer.domElement);
  controls.target.copy(CAMERA_PRESETS[1].target);
  controls.enableDamping = true;
  controls.dampingFactor = 0.06;
  controls.maxPolarAngle = Math.PI * 0.485;
  controls.minDistance = 8;
  controls.maxDistance = 420;
  controls.update();

  // Build world systems in strict architectural order
  const textures = createProceduralTextures();
  const sky = createSkySystem(scene, 'golden');
  sky.bakeEnvironmentIBL(renderer);
  const world = createWorldHeightSystem();

  for (const p of CAMERA_PRESETS) {
    if (!p.pos) continue;
    const minY = world.getHeightAt(p.pos.x, p.pos.z) + 10.5;
    if (p.pos.y < minY) p.pos.y = minY;
  }

  const terrainMesh = buildTerrainMesh(world, textures);
  if (terrainMesh.material.userData.uniforms) {
    terrainMesh.material.userData.uniforms.uSunDir.value.copy(sky.sunDir);
  }
  scene.add(terrainMesh);

  const distantMountains = buildDistantMountains();
  scene.add(distantMountains);

  const road = buildRoadAndBridge(world, textures);
  scene.add(road.group);

  const water = buildLakeWater(world, sky, renderer);
  scene.add(water.mesh);

  const vegetation = buildVegetationAndRocks(world, textures);
  vegetation.setSun(sky.sunDir, sky.sunLight.color);
  scene.add(vegetation.group);

  const village = buildVillageAndLandmarks(world, textures);
  scene.add(village.group);

  const traffic = buildTrafficSystem(world);
  scene.add(traffic.group);

  const roadside = buildRoadsideLifeAndTerraces(world, road.curveFrames, textures);
  scene.add(roadside.group);

  // Initialize Rapier physics & solid colliders (road, bridge, guardrails, buildings, traffic)
  const physics = await createPhysicsWorld({ world, road, village, traffic });
  const car = createDrivableCar({ scene, world, physics });

  // Bake initial shadows once after all geometry is placed
  renderer.shadowMap.needsUpdate = true;

  // Lightweight HalfFloat HDR selective bloom pipeline (samples: 0 for smooth 60fps across GPUs)
  const renderTarget = new THREE.WebGLRenderTarget(window.innerWidth, window.innerHeight, {
    type: THREE.HalfFloatType,
    samples: 0,
  });
  const composer = new EffectComposer(renderer, renderTarget);
  composer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.25));
  composer.setSize(window.innerWidth, window.innerHeight);

  const renderPass = new RenderPass(scene, camera);
  composer.addPass(renderPass);

  const bloomPass = new UnrealBloomPass(
    new THREE.Vector2(window.innerWidth, window.innerHeight),
    0.24,
    0.42,
    0.94
  );
  composer.addPass(bloomPass);

  // Lightweight 5-tap radial edge motion blur scaled by car speed (off at rest, crisp center!)
  const motionBlurShader = {
    uniforms: {
      tDiffuse: { value: null },
      uBlurAmount: { value: 0.0 },
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform sampler2D tDiffuse;
      uniform float uBlurAmount;
      varying vec2 vUv;
      void main() {
        if (uBlurAmount <= 0.001) {
          gl_FragColor = texture2D(tDiffuse, vUv);
          return;
        }
        vec2 dir = vUv - 0.5;
        float dist = length(dir);
        float edgeMask = smoothstep(0.22, 0.72, dist);
        vec2 stepUv = dir * uBlurAmount * edgeMask * 0.018;
        vec4 col = texture2D(tDiffuse, vUv) * 0.36;
        col += texture2D(tDiffuse, vUv - stepUv * 0.5) * 0.22;
        col += texture2D(tDiffuse, vUv + stepUv * 0.5) * 0.22;
        col += texture2D(tDiffuse, vUv - stepUv) * 0.10;
        col += texture2D(tDiffuse, vUv + stepUv) * 0.10;
        gl_FragColor = col;
      }
    `,
  };
  const motionBlurPass = new ShaderPass(motionBlurShader);
  composer.addPass(motionBlurPass);

  const outputPass = new OutputPass();
  composer.addPass(outputPass);

  // Camera state: starts directly in Chase Drive mode!
  let activeView = 'drive'; // 'drive' | 'overview' | 'overlook' | 'village' | 'bridge'
  let driveCamIndex = 0; // index into DRIVE_CAM_MODES
  let camTransition = null;

  const smoothCamPos = new THREE.Vector3();
  const smoothLook = new THREE.Vector3();
  const desiredCamPos = new THREE.Vector3();
  const desiredLook = new THREE.Vector3();
  const carFwd = new THREE.Vector3();
  let chaseYaw = 0;
  let chaseInitialized = false;

  function selectPreset(key, instant = false) {
    activeView = key;
    hud.setActivePreset(key);

    if (key === 'drive') {
      camTransition = null;
      chaseInitialized = false;
      controls.enabled = DRIVE_CAM_MODES[driveCamIndex].key === 'orbit';
      return;
    }

    const preset = CAMERA_PRESETS.find((p) => p.key === key);
    if (!preset || !preset.pos) return;
    controls.enabled = true;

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
      duration: 0.9,
    };
  }

  function cycleDriveCam() {
    if (activeView !== 'drive') {
      selectPreset('drive');
      return;
    }
    driveCamIndex = (driveCamIndex + 1) % DRIVE_CAM_MODES.length;
    controls.enabled = DRIVE_CAM_MODES[driveCamIndex].key === 'orbit';
    if (controls.enabled) {
      const tel = car.getTelemetry();
      controls.target.copy(tel.position).add(new THREE.Vector3(0, 1.3, 0));
      controls.update();
    }
  }

  function toggleOverviewMap() {
    if (activeView === 'overview') {
      selectPreset('drive');
    } else {
      selectPreset('overview');
    }
  }

  window.addEventListener('keydown', (e) => {
    if (e.repeat) return;
    if (e.code === 'KeyC') cycleDriveCam();
    else if (e.code === 'KeyM') toggleOverviewMap();
    else if (e.code === 'KeyR') car.resetToNearestRoad();
  });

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
      if (terrainMesh.material.userData.uniforms) {
        terrainMesh.material.userData.uniforms.uSunDir.value.copy(sky.sunDir);
      }
      vegetation.setSun(sky.sunDir, sky.sunLight.color);
      water.setLightingMode(key);
      car.setLightingMode(key);
      bloomPass.strength = key === 'twilight' ? 0.42 : key === 'morning' ? 0.16 : 0.24;
      renderer.shadowMap.needsUpdate = true;
    });
    hud.setActiveLighting(key);
  }

  const hud = createHUD({
    presets: CAMERA_PRESETS,
    lightingModes: Object.entries(LIGHTING_PRESETS).map(([key, v]) => ({ key, label: v.label })),
    initialPreset: 'drive',
    initialLighting: 'golden',
    onSelectPreset: (key) => selectPreset(key, false),
    onSelectLighting: setLighting,
  });

  selectPreset('drive', true);

  // Expose debug / QA handle
  window.hakoneMap = {
    scene,
    camera,
    controls,
    car,
    setPreset: (key, instant = true) => selectPreset(key, instant),
    cycleDriveCam,
    toggleOverviewMap,
    setLighting,
    setCamera: (px, py, pz, tx, ty, tz) => {
      activeView = 'overview';
      controls.enabled = true;
      camTransition = null;
      camera.position.set(px, py, pz);
      controls.target.set(tx, ty, tz);
      controls.update();
    },
    getStats: () => ({
      ...vegetation.stats,
      car: car.getTelemetry(),
      drawCalls: renderer.info.render.calls,
      triangles: renderer.info.render.triangles,
      fps: currentFps,
      pixelRatio: renderer.getPixelRatio(),
      lighting: sky.presetKey,
    }),
  };

  probeOptionalAssets().then((manifest) => {
    if (manifest) {
      console.info('[Kurokawa Valley] Detected public/assets/manifest.json:', manifest);
    }
  });

  window.addEventListener('resize', () => {
    const w = window.innerWidth;
    const h = window.innerHeight;
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    renderer.setSize(w, h);
    composer.setSize(w, h);
    bloomPass.setSize(w, h);
    water.resize();
  });

  const clock = new THREE.Clock();
  let lastTime = 0;
  let frameCount = 0;
  let fpsTimer = 0;
  let currentFps = 60;
  let isPaused = false;
  const lastLodPos = new THREE.Vector3(9999, 0, 9999);
  const lastShadowCenter = new THREE.Vector3(9999, 9999, 9999);
  const _shadowSnap = new THREE.Vector3();
  const _lakeCenter = new THREE.Vector3(2, 4, -6);
  const _orbitTarget = new THREE.Vector3();
  let shadowFrameCounter = 0;
  let avgFrameMs = 16.6;
  let perfLogged = false;
  const shadowTexelWorld = 100 / 1024; // exact world texel size for 100m tight frustum

  // Pause rendering cleanly when tab is hidden or window unfocused (keeps MacBook Air cool!)
  function updatePausedState() {
    isPaused = document.hidden || !document.hasFocus();
    if (!isPaused) {
      lastTime = clock.getElapsedTime();
    }
  }
  document.addEventListener('visibilitychange', updatePausedState);
  window.addEventListener('blur', updatePausedState);
  window.addEventListener('focus', updatePausedState);

  function animate() {
    requestAnimationFrame(animate);
    if (isPaused) return;
    const elapsed = clock.getElapsedTime();
    const dt = Math.min(Math.max(elapsed - lastTime, 0.001), 0.05);
    lastTime = elapsed;

    // Lightweight FPS tracker
    frameCount++;
    fpsTimer += dt;
    if (fpsTimer >= 0.5) {
      currentFps = Math.round(frameCount / fpsTimer);
      frameCount = 0;
      fpsTimer = 0;
    }

    // Update animated traffic & physics simulation
    traffic.update(dt, elapsed);
    car.update(dt);
    physics.step(dt);

    const tel = car.getTelemetry();

    // Update active camera mode
    if (activeView === 'drive') {
      const mode = DRIVE_CAM_MODES[driveCamIndex];
      if (mode.key === 'orbit') {
        _orbitTarget.set(tel.position.x, tel.position.y + 1.3, tel.position.z);
        controls.target.lerp(_orbitTarget, Math.min(dt * 8, 1));
        controls.update();
      } else {
        // Forza-style spring-damped chase camera with gentle yaw lag so rear quarter swings into corners!
        let yawDiff = tel.yaw - chaseYaw;
        while (yawDiff > Math.PI) yawDiff -= Math.PI * 2;
        while (yawDiff < -Math.PI) yawDiff += Math.PI * 2;
        if (!chaseInitialized || mode.key === 'hood') {
          chaseYaw = tel.yaw;
        } else {
          const lagRate = mode.key === 'close' ? 5.8 : 4.2;
          chaseYaw += yawDiff * Math.min(dt * lagRate, 1);
        }

        const speedRatio = Math.min(tel.kmh / 90, 1);
        // Subtle high-speed road vibration
        const vib = speedRatio * speedRatio * (mode.key === 'hood' ? 0.012 : 0.022);
        const vibX = Math.sin(elapsed * 43.0) * vib;
        const vibY = Math.cos(elapsed * 57.0) * vib * 0.7;

        carFwd.set(Math.sin(chaseYaw), 0, Math.cos(chaseYaw)).normalize();
        desiredCamPos.set(
          tel.position.x - carFwd.x * mode.back + vibX,
          tel.position.y + mode.up + vibY,
          tel.position.z - carFwd.z * mode.back
        );
        const minCamY = world.getHeightAt(desiredCamPos.x, desiredCamPos.z) + 1.8;
        if (desiredCamPos.y < minCamY) desiredCamPos.y = minCamY;

        desiredLook.set(
          tel.position.x + Math.sin(tel.yaw) * mode.lookAhead,
          tel.position.y + mode.lookUp,
          tel.position.z + Math.cos(tel.yaw) * mode.lookAhead
        );

        if (!chaseInitialized || mode.key === 'hood') {
          smoothCamPos.copy(desiredCamPos);
          smoothLook.copy(desiredLook);
          chaseInitialized = true;
        } else {
          const lerpRate = Math.min(dt * 9.0, 1);
          smoothCamPos.lerp(desiredCamPos, lerpRate);
          smoothLook.lerp(desiredLook, Math.min(dt * 11.5, 1));
        }
        camera.position.copy(smoothCamPos);
        camera.lookAt(smoothLook);

        // Dynamic Forza Horizon speed FOV widening (55° at rest → ~68° near top speed)
        const targetFov = mode.key === 'hood' ? 60 + speedRatio * 9 : 55 + speedRatio * 13;
        if (Math.abs(camera.fov - targetFov) > 0.05) {
          camera.fov = THREE.MathUtils.lerp(camera.fov, targetFov, Math.min(dt * 5.5, 1));
          camera.updateProjectionMatrix();
        }

        // Smooth radial edge motion blur scaled by car speed (0 when stopped!)
        motionBlurPass.uniforms.uBlurAmount.value = Math.max(0, (tel.kmh - 24) / 66);
      }
    } else {
      motionBlurPass.uniforms.uBlurAmount.value = 0.0;
      if (camTransition) {
        camTransition.elapsed += dt;
        const t = Math.min(camTransition.elapsed / camTransition.duration, 1);
        const ease = t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
        camera.position.lerpVectors(camTransition.startPos, camTransition.endPos, ease);
        controls.target.lerpVectors(camTransition.startTarget, camTransition.endTarget, ease);
        if (t >= 1) camTransition = null;
      }
      controls.update();
      const groundFloor = world.getHeightAt(camera.position.x, camera.position.z) + 3.5;
      if (camera.position.y < groundFloor) camera.position.y = groundFloor;
    }

    // Throttle vegetation LOD sector updates for steady 60fps
    if (camera.position.distanceToSquared(lastLodPos) > 100) {
      lastLodPos.copy(camera.position);
      vegetation.update(dt, elapsed, camera.position);
    } else {
      vegetation.update(dt, elapsed, null);
    }

    sky.update(elapsed);
    water.update(elapsed, sky);

    // Tight texel-snapped 100m x 100m shadow frustum tracking the active car/camera target
    const focusPt = activeView === 'drive' ? tel.position : controls.target;
    _shadowSnap.set(
      Math.round(focusPt.x / shadowTexelWorld) * shadowTexelWorld,
      Math.round(focusPt.y / shadowTexelWorld) * shadowTexelWorld,
      Math.round(focusPt.z / shadowTexelWorld) * shadowTexelWorld
    );
    shadowFrameCounter++;
    const movedEnough = lastShadowCenter.distanceToSquared(_shadowSnap) > 1.5;
    if (movedEnough || (shadowFrameCounter % 3 === 0 && tel.kmh > 1)) {
      lastShadowCenter.copy(_shadowSnap);
      sky.sunLight.target.position.copy(_shadowSnap);
      sky.sunLight.position.copy(sky.sunDir).multiplyScalar(190).add(sky.sunLight.target.position);
      sky.sunLight.target.updateMatrixWorld();
      renderer.shadowMap.needsUpdate = true;
    }

    // Only render planar reflection when camera is close enough to see the lake crisply
    if (camera.position.distanceToSquared(_lakeCenter) < 260 * 260) {
      water.renderReflection(renderer, scene, camera);
    }

    const t0 = performance.now();
    composer.render();
    avgFrameMs = avgFrameMs * 0.9 + (performance.now() - t0) * 0.1;

    if (!perfLogged && tel.loaded && shadowFrameCounter > 15) {
      perfLogged = true;
      console.info(
        `[Perf] drawCalls=${renderer.info.render.calls} triangles=${renderer.info.render.triangles} jsFrameMs=${avgFrameMs.toFixed(2)} fps=${currentFps} dpr=${renderer.getPixelRatio()}`
      );
    }

    const activeCamLabel =
      activeView === 'drive'
        ? `${DRIVE_CAM_MODES[driveCamIndex].label} Cam`
        : `${CAMERA_PRESETS.find((p) => p.key === activeView)?.label || 'Map'}`;
    hud.updateSpeedometer({
      kmh: tel.kmh,
      gear: tel.gear,
      camLabel: activeCamLabel,
      fps: currentFps,
    });
  }

  animate();
}

init();
