import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { ROAD_HALF_WIDTH } from './terrain.js';
import { CG_CAR } from './physics.js';
import { batchStaticGroup } from './optimize.js';

// Loads public/assets/models/car/car.glb (Honda N600 classic Japanese micro-car, ~3.1m long)
// with auto-fit scaling, exact bounding-box wheel hub pivots, MeshPhysicalMaterial clearcoat paint,
// lightweight reflective tinted glass, dynamic brake lights, subtle headlight cones, and 1024px texture cap.
// Keeps the exact Rapier physics feel, controls, cameras, and speedometer unchanged.
export function createDrivableCar({ scene, world, physics }) {
  const { RAPIER, world: pWorld } = physics;

  const carRoot = new THREE.Group();
  const bodyPivot = new THREE.Group();
  // Separate chassis suspension group so body squats, dives & rolls while tires stay planted on asphalt!
  const chassisSusp = new THREE.Group();
  bodyPivot.add(chassisSusp);
  carRoot.add(bodyPivot);
  scene.add(carRoot);

  // Rich, deep grounded contact AO shadow directly under the chassis + 4 individual tire contact patches
  const shadowCanvas = document.createElement('canvas');
  shadowCanvas.width = 128;
  shadowCanvas.height = 256;
  const sCtx = shadowCanvas.getContext('2d');
  // Soft full-chassis dark shadow footprint
  const sGrad = sCtx.createRadialGradient(64, 128, 22, 64, 128, 62);
  sGrad.addColorStop(0.0, 'rgba(6, 8, 12, 0.88)');
  sGrad.addColorStop(0.55, 'rgba(6, 8, 12, 0.62)');
  sGrad.addColorStop(0.85, 'rgba(6, 8, 12, 0.22)');
  sGrad.addColorStop(1.0, 'rgba(6, 8, 12, 0.0)');
  sCtx.fillStyle = sGrad;
  sCtx.fillRect(0, 0, 128, 256);
  const shadowTex = new THREE.CanvasTexture(shadowCanvas);
  const contactShadow = new THREE.Mesh(
    new THREE.PlaneGeometry(1.98, 3.55),
    new THREE.MeshBasicMaterial({
      map: shadowTex,
      transparent: true,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -5,
      polygonOffsetUnits: -5,
    })
  );
  contactShadow.rotation.x = -Math.PI / 2;
  // Local y = 0.075 places decal cleanly above markingsMesh (+0.025) even with carRoot -0.02 seat offset!
  contactShadow.position.y = 0.075;
  contactShadow.renderOrder = 6;
  bodyPivot.add(contactShadow);

  // Tight individual tire contact-patch shadow material
  const tireAoCanvas = document.createElement('canvas');
  tireAoCanvas.width = 64;
  tireAoCanvas.height = 64;
  const tCtx = tireAoCanvas.getContext('2d');
  const tGrad = tCtx.createRadialGradient(32, 32, 4, 32, 32, 30);
  tGrad.addColorStop(0.0, 'rgba(4, 5, 8, 0.92)');
  tGrad.addColorStop(0.6, 'rgba(4, 5, 8, 0.55)');
  tGrad.addColorStop(1.0, 'rgba(4, 5, 8, 0.0)');
  tCtx.fillStyle = tGrad;
  tCtx.fillRect(0, 0, 64, 64);
  const tireAoMat = new THREE.MeshBasicMaterial({
    map: new THREE.CanvasTexture(tireAoCanvas),
    transparent: true,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -6,
    polygonOffsetUnits: -6,
  });
  const tireAoGeo = new THREE.PlaneGeometry(0.46, 0.72);
  tireAoGeo.rotateX(-Math.PI / 2);

  // Subtle forward headlight light cones (active only in Twilight for realistic beam feel)
  const coneMat = new THREE.MeshBasicMaterial({
    color: 0xffeec7,
    transparent: true,
    opacity: 0.0,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const coneGeo = new THREE.ConeGeometry(1.4, 9.5, 16, 1, true);
  coneGeo.translate(0, -4.75, 0);
  coneGeo.rotateX(-Math.PI / 2);
  const headlightCones = [];
  for (const sx of [-0.54, 0.54]) {
    const cone = new THREE.Mesh(coneGeo, coneMat);
    cone.position.set(sx, 0.58, 1.52);
    bodyPivot.add(cone);
    headlightCones.push(cone);
  }

  // Instant Frame-0 lightweight stand-in Honda N600 so the car is ALWAYS visible on Vercel
  // even while the 9.5 MB high-detail car.glb streams over the network (swapped cleanly on load)
  const fallbackGroup = new THREE.Group();
  const fallbackWheelRefs = [];
  const fallbackSteerRefs = [];
  const fbPaint = new THREE.MeshPhysicalMaterial({
    color: 0xd94838,
    roughness: 0.28,
    metalness: 0.25,
    clearcoat: 0.9,
    clearcoatRoughness: 0.12,
  });
  const fbGlass = new THREE.MeshStandardMaterial({
    color: 0x1e2c3a,
    roughness: 0.1,
    metalness: 0.65,
  });
  const fbDark = new THREE.MeshStandardMaterial({ color: 0x1c1e22, roughness: 0.85 });
  const fbChrome = new THREE.MeshStandardMaterial({ color: 0xd6d9de, roughness: 0.2, metalness: 0.88 });
  const fbBrake = new THREE.MeshStandardMaterial({
    color: 0xff3b2f,
    emissive: 0xff2114,
    emissiveIntensity: 0.95,
    roughness: 0.22,
  });
  const fbHead = new THREE.MeshStandardMaterial({
    color: 0xfff5dc,
    emissive: 0xffe4aa,
    emissiveIntensity: 1.65,
    roughness: 0.18,
  });

  const fbBody = new THREE.Mesh(new THREE.BoxGeometry(1.32, 0.56, 2.98), fbPaint);
  fbBody.position.set(0, 0.52, 0);
  fbBody.castShadow = true;
  fbBody.receiveShadow = true;
  fallbackGroup.add(fbBody);

  const fbCabin = new THREE.Mesh(new THREE.BoxGeometry(1.18, 0.52, 1.72), fbPaint);
  fbCabin.position.set(0, 1.02, -0.22);
  fbCabin.castShadow = true;
  fallbackGroup.add(fbCabin);

  const fbGlassBox = new THREE.Mesh(new THREE.BoxGeometry(1.20, 0.36, 1.56), fbGlass);
  fbGlassBox.position.set(0, 1.01, -0.22);
  fallbackGroup.add(fbGlassBox);

  for (const bz of [-1.52, 1.52]) {
    const bumper = new THREE.Mesh(new THREE.BoxGeometry(1.34, 0.1, 0.1), fbChrome);
    bumper.position.set(0, 0.32, bz);
    fallbackGroup.add(bumper);
  }
  for (const sx of [-0.46, 0.46]) {
    const tl = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.14, 0.05), fbBrake);
    tl.position.set(sx, 0.56, -1.5);
    fallbackGroup.add(tl);
    const hl = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.1, 0.05, 12), fbHead);
    hl.rotation.x = Math.PI / 2;
    hl.position.set(sx, 0.56, 1.5);
    fallbackGroup.add(hl);
  }

  const fbWheelGeo = new THREE.CylinderGeometry(0.28, 0.28, 0.2, 14);
  fbWheelGeo.rotateZ(Math.PI / 2);
  const fbHubGeo = new THREE.CylinderGeometry(0.16, 0.16, 0.21, 10);
  fbHubGeo.rotateZ(Math.PI / 2);
  const fbWheelCoords = [
    [-0.64, 0.28, 0.94, true],
    [0.64, 0.28, 0.94, true],
    [-0.64, 0.28, -0.94, false],
    [0.64, 0.28, -0.94, false],
  ];
  for (const [wx, wy, wz, isFront] of fbWheelCoords) {
    const st = new THREE.Group();
    st.position.set(wx, wy, wz);
    const sp = new THREE.Group();
    const tyre = new THREE.Mesh(fbWheelGeo, fbDark);
    tyre.castShadow = true;
    sp.add(tyre);
    sp.add(new THREE.Mesh(fbHubGeo, fbChrome));
    st.add(sp);
    fallbackGroup.add(st);
    fallbackWheelRefs.push(sp);
    if (isFront) fallbackSteerRefs.push(st);
  }
  chassisSusp.add(fallbackGroup);

  // Wheel animation rigs populated on GLB load
  const frontSteerPivots = [];
  const wheelSpinMeshes = [];
  const brakeLightMats = [fbBrake];
  const headLightMats = [fbHead];
  let wheelRadius = 0.28;
  let modelLoaded = false;

  // Cap large embedded GLB textures at 1024px to keep VRAM low and hold 60 FPS on MacBook Air
  const resizedCache = new WeakMap();
  function capTextureSize(tex, maxDim = 1024) {
    if (!tex || !tex.image) return;
    if (resizedCache.has(tex)) return;
    const img = tex.image;
    const w = img.width || 0;
    const h = img.height || 0;
    if (w > maxDim || h > maxDim) {
      const scale = maxDim / Math.max(w, h);
      const nw = Math.max(1, Math.round(w * scale));
      const nh = Math.max(1, Math.round(h * scale));
      try {
        const c = document.createElement('canvas');
        c.width = nw;
        c.height = nh;
        c.getContext('2d').drawImage(img, 0, 0, nw, nh);
        tex.image = c;
        tex.needsUpdate = true;
      } catch {
        // Ignore non-drawable images gracefully
      }
    }
    tex.anisotropy = 2;
    resizedCache.set(tex, true);
  }

  // Load realistic Honda N600 GLB via Vite BASE_URL so production paths never break on Vercel
  const carUrl = `${import.meta.env.BASE_URL}assets/models/car/car.glb`;
  const loader = new GLTFLoader();
  loader.load(
    carUrl,
    (gltf) => {
      const car = gltf.scene;
      car.updateMatrixWorld(true);

      // 1. Measure raw bounds & auto-fit scale (~3.1m for Honda N600)
      const rawBox = new THREE.Box3().setFromObject(car);
      const rawSize = new THREE.Vector3();
      const rawCenter = new THREE.Vector3();
      rawBox.getSize(rawSize);
      rawBox.getCenter(rawCenter);

      const isHonda = Boolean(car.getObjectByName('HONDA_N600_NATIVE::hubLF'));
      const targetLen = isHonda ? 3.15 : 4.05;
      const maxHoriz = Math.max(rawSize.x, rawSize.z);
      const scale = targetLen / Math.max(maxHoriz, 0.01);
      car.scale.setScalar(scale);

      // Rotate so headlights face +Z down the road
      car.updateMatrixWorld(true);
      const hlNode = car.getObjectByName('headlightL_a_0_[chrome]') || car.getObjectByName('BodyHeadlights');
      const tlNode = car.getObjectByName('taillightL_a_0_[blackframe]') || car.getObjectByName('BodyTaillights');
      if (hlNode && tlNode) {
        const hp = new THREE.Vector3();
        const tp = new THREE.Vector3();
        hlNode.getWorldPosition(hp);
        tlNode.getWorldPosition(tp);
        const dir = hp.sub(tp);
        if (Math.abs(dir.x) > Math.abs(dir.z)) {
          car.rotation.y = dir.x > 0 ? -Math.PI / 2 : Math.PI / 2;
        } else if (dir.z < 0) {
          car.rotation.y = Math.PI;
        }
      }

      // Ground bottom of tires cleanly at y = 0 & center X/Z
      car.updateMatrixWorld(true);
      const fittedBox = new THREE.Box3().setFromObject(car);
      const fittedCenter = new THREE.Vector3();
      fittedBox.getCenter(fittedCenter);
      car.position.x -= fittedCenter.x;
      car.position.z -= fittedCenter.z;
      car.position.y -= fittedBox.min.y;
      car.updateMatrixWorld(true);

      // 2. Optimize materials, hide internal engine/trunk bays & ALL 4 mudguards (fendersCustom/bodyCustom),
      // upgrade paint to MeshPhysicalMaterial clearcoat, replace transmission glass
      const hideRegex = /engineBay_a_|trunkBay_a_|engine_a_|doorJamb|screw_|label_ch1|PlatelightUS|fendersCustom_a_|bodyCustom_a_/i;
      const noShadowRegex = /interior|floor|carpet|seat|dash|pillarTrim|glass|steering|pedal|cable/i;

      const clearcoatPaintMat = new THREE.MeshPhysicalMaterial({
        color: 0xd94838,
        roughness: 0.24,
        metalness: 0.28,
        clearcoat: 0.92,
        clearcoatRoughness: 0.1,
        envMapIntensity: 1.15,
      });

      const tintedGlassMat = new THREE.MeshStandardMaterial({
        color: 0x1e2c3a,
        roughness: 0.08,
        metalness: 0.65,
        transparent: true,
        opacity: 0.56,
        envMapIntensity: 1.25,
      });

      const brakeEmissiveMat = new THREE.MeshStandardMaterial({
        color: 0xff3b2f,
        emissive: 0xff2114,
        emissiveIntensity: 0.95,
        roughness: 0.22,
      });
      brakeLightMats.push(brakeEmissiveMat);

      const headEmissiveMat = new THREE.MeshStandardMaterial({
        color: 0xfff5dc,
        emissive: 0xffe4aa,
        emissiveIntensity: 1.65,
        roughness: 0.18,
      });
      headLightMats.push(headEmissiveMat);

      car.traverse((obj) => {
        if (!obj.isMesh) return;
        const name = obj.name || '';
        if (hideRegex.test(name)) {
          obj.visible = false;
          return;
        }

        const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
        const firstMatName = (mats[0] && mats[0].name) || '';

        // Upgrade car body paint to MeshPhysicalMaterial clearcoat (shadow cast handled by single proxy box!)
        if (/carpaint/i.test(firstMatName) || /\[carpaint\]/i.test(name)) {
          obj.material = clearcoatPaintMat;
          obj.castShadow = false;
          obj.receiveShadow = true;
          return;
        }

        // Replace heavy glass / transmission with lightweight dark tinted reflective glass
        if ((/glass/i.test(firstMatName) || /glass/i.test(name)) && !/taillight|headlight|sidemarker/i.test(name)) {
          obj.material = tintedGlassMat;
          obj.castShadow = false;
          obj.receiveShadow = false;
          return;
        }

        // Dynamic glowing taillights (brighten on braking)
        if (/taillight.*emitter/i.test(name) || /taillight.*bulb/i.test(name) || /glass[CLR]TL/i.test(name)) {
          obj.material = brakeEmissiveMat;
          obj.castShadow = false;
          return;
        }

        // Glowing warm headlights
        if (/headlight.*emitter/i.test(name) || /headlight.*bulb/i.test(name)) {
          obj.material = headEmissiveMat;
          obj.castShadow = false;
          return;
        }

        // Cap all remaining textures at 1024px; disable high-poly mesh shadow casting (single proxy casts shadows!)
        obj.castShadow = false;
        obj.receiveShadow = true;
        mats.forEach((m) => {
          if (!m) return;
          capTextureSize(m.map, 1024);
          capTextureSize(m.normalMap, 1024);
          capTextureSize(m.roughnessMap, 1024);
          capTextureSize(m.metalnessMap, 1024);
          if (m.transmission && m.transmission > 0) {
            obj.material = tintedGlassMat;
          }
        });
      });

      // 3. Rig car + all 4 wheels inside a NEUTRAL local-origin staging group (position 0,0,0, identity rot)
      // so carRoot's world slope/pitch/roll NEVER corrupts tire grounding or wheel hub centers!
      const stage = new THREE.Group();
      const stageBody = new THREE.Group();
      stage.add(stageBody);
      stageBody.add(car);
      stage.updateMatrixWorld(true);

      // First snap bottom of ALL 4 rubber tyres to exact local y = 0.000
      const tyreBox = new THREE.Box3();
      car.traverse((o) => {
        if (o.isMesh && /^tyre_/i.test(o.name)) {
          tyreBox.expandByObject(o);
        }
      });
      if (!tyreBox.isEmpty()) {
        car.position.y -= tyreBox.min.y;
        stage.updateMatrixWorld(true);
      }

      const corners = [
        { key: 'LF', isFront: true },
        { key: 'RF', isFront: true },
        { key: 'LR', isFront: false },
        { key: 'RR', isFront: false },
      ];

      for (const c of corners) {
        const cornerRegex = new RegExp(`^(rim_${c.key}|tyre_${c.key}|HON_rotor${c.key})_`, 'i');
        const parts = [];
        car.traverse((o) => {
          if (o.isMesh && cornerRegex.test(o.name)) {
            parts.push(o);
          }
        });
        if (parts.length === 0) continue;

        // Exact combined neutral-space bounding-box center of tyre + rim + rotor
        const wBox = new THREE.Box3();
        for (const p of parts) wBox.expandByObject(p);
        const wCenter = new THREE.Vector3();
        const wSize = new THREE.Vector3();
        wBox.getCenter(wCenter);
        wBox.getSize(wSize);
        if (c.key === 'LF') wheelRadius = Math.max(0.22, wSize.y * 0.5);

        const steerGroup = new THREE.Group();
        steerGroup.position.copy(wCenter);
        steerGroup.rotation.order = 'YXZ';

        const spinGroup = new THREE.Group();
        steerGroup.add(spinGroup);
        stage.add(steerGroup);

        for (const part of parts) {
          spinGroup.attach(part);
        }

        if (c.isFront) frontSteerPivots.push(steerGroup);
        wheelSpinMeshes.push(spinGroup);
      }

      // Batch & quantize static Honda N600 body meshes by material (~380 draw calls -> ~20!)
      const batchedCarBody = batchStaticGroup(stageBody, { quantize: true });
      chassisSusp.add(batchedCarBody.group);

      // Batch & quantize each wheel's tyre+rim+rotor meshes in neutral local hub space (14 meshes -> ~3 per wheel!)
      const wheelTempRoot = new THREE.Group();
      for (const wm of wheelSpinMeshes) {
        if (wm.parent) {
          const steerGrp = wm.parent;
          const hubPos = steerGrp.position.clone();
          // Detach wm into a clean origin root so batchStaticGroup bakes strictly local hub-centered coordinates
          wheelTempRoot.add(wm);
          wheelTempRoot.updateMatrixWorld(true);
          const batchedWheel = batchStaticGroup(wm, { quantize: true });
          wm.clear();
          wm.add(batchedWheel.group);
          steerGrp.add(wm);
          steerGrp.position.copy(hubPos);

          bodyPivot.add(steerGrp);
          // Ground each wheel with a tight dark tire contact-patch AO decal right on the asphalt
          const tPatch = new THREE.Mesh(tireAoGeo, tireAoMat);
          tPatch.position.set(hubPos.x, 0.08, hubPos.z);
          tPatch.renderOrder = 7;
          bodyPivot.add(tPatch);
        }
      }

      modelLoaded = true;

      // Remove temporary Frame-0 stand-in once the high-detail Honda N600 GLB is rigged & ready
      chassisSusp.remove(fallbackGroup);
      fallbackGroup.traverse((o) => {
        if (o.isMesh && o.geometry) o.geometry.dispose();
      });
      [fbPaint, fbGlass, fbDark, fbChrome].forEach((m) => m.dispose());
      fallbackWheelRefs.length = 0;
      fallbackSteerRefs.length = 0;

      // Sculpted lightweight Honda N600 shadow caster silhouette (body + greenhouse + wheel cylinders)
      // Casts a crisp, true hatchback shadow instead of a crude single box, at near-zero GPU cost!
      const shadowProxyMat = new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false });
      const shadowRig = new THREE.Group();
      const sBody = new THREE.Mesh(new THREE.BoxGeometry(1.32, 0.56, 2.92), shadowProxyMat);
      sBody.position.set(0, 0.46, 0.0);
      sBody.castShadow = true;
      shadowRig.add(sBody);
      const sCabin = new THREE.Mesh(new THREE.BoxGeometry(1.16, 0.52, 1.72), shadowProxyMat);
      sCabin.position.set(0, 0.96, -0.22);
      sCabin.castShadow = true;
      shadowRig.add(sCabin);
      const sWheelGeo = new THREE.CylinderGeometry(wheelRadius, wheelRadius, 0.22, 8);
      sWheelGeo.rotateZ(Math.PI / 2);
      for (const wm of wheelSpinMeshes) {
        if (!wm.parent) continue;
        const sw = new THREE.Mesh(sWheelGeo, shadowProxyMat);
        sw.position.copy(wm.parent.position);
        sw.castShadow = true;
        bodyPivot.add(sw);
      }
      chassisSusp.add(shadowRig);

      console.info(
        `[Kurokawa Valley] Loaded Honda N600 car.glb — wheels rigged: ${wheelSpinMeshes.length}, radius: ${wheelRadius.toFixed(3)}m`
      );
    },
    undefined,
    (err) => {
      console.error('[Kurokawa Valley] Failed to load public/assets/models/car/car.glb:', err);
    }
  );

  // Compute safe spawn right on the village straight in the LEFT lane facing the bridge
  const up = new THREE.Vector3(0, 1, 0);
  function getRoadSpawn(t = 0.056) {
    const p = world.roadCurve.getPointAt(t);
    const tangent = world.roadCurve.getTangentAt(t).normalize();
    const right = new THREE.Vector3().crossVectors(tangent, up).normalize();
    const laneOffset = ROAD_HALF_WIDTH * 0.52;
    const x = p.x - right.x * laneOffset;
    const z = p.z - right.z * laneOffset;
    const y = p.y + 0.44;
    const yaw = Math.atan2(tangent.x, tangent.z);
    return { x, y, z, yaw };
  }

  const spawn = getRoadSpawn(0.056);

  // Smooth rounded sphere collider (1,250 kg Forza-style weighty planted feel)
  const chassisHalfH = 0.92;
  const hoverOffset = 0.25;
  const body = pWorld.createRigidBody(
    RAPIER.RigidBodyDesc.dynamic()
      .setTranslation(spawn.x, spawn.y + chassisHalfH + hoverOffset, spawn.z)
      .setGravityScale(0.0)
      .setLinearDamping(0.14)
      .setAngularDamping(3.0)
      .enabledTranslations(true, false, true)
      .enabledRotations(false, false, false)
  );
  pWorld.createCollider(
    RAPIER.ColliderDesc.ball(0.92)
      .setMass(1250)
      .setFriction(0.0)
      .setRestitution(0.12)
      .setCollisionGroups(CG_CAR),
    body
  );

  // Vehicle runtime state (Forza Horizon-style weighty suspension & progressive grip)
  let yaw = spawn.yaw;
  let steerInputSmooth = 0;
  let steerAngle = 0;
  let wheelSpin = 0;
  let speedMs = 0;
  let forwardSpeed = 0;
  let prevForwardSpeed = 0;
  let suspPitch = 0; // squat (nose up) on accel, dive (nose down) on brake
  let suspPitchVel = 0;
  let suspRoll = 0;  // outward body lean through corners
  let suspRollVel = 0;
  let suspHeave = 0; // subtle compression under load
  let throttleSmooth = 0;
  let brakeSmooth = 0;
  let slipRatio = 0;
  let currentPitch = 0;
  let currentRoll = 0;

  const keys = new Set();
  const onKeyDown = (e) => {
    if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) {
      e.preventDefault();
    }
    keys.add(e.code);
  };
  const onKeyUp = (e) => {
    keys.delete(e.code);
  };
  const onBlur = () => keys.clear();
  window.addEventListener('keydown', onKeyDown, { passive: false });
  window.addEventListener('keyup', onKeyUp);
  window.addEventListener('blur', onBlur);

  function resetToNearestRoad() {
    const pos = body.translation();
    const info = world.getRoadInfo(pos.x, pos.z);
    const t = info.sample ? info.sample.t : 0.056;
    const sp = getRoadSpawn(t);
    yaw = sp.yaw;
    steerAngle = 0;
    currentPitch = 0;
    currentRoll = 0;
    const gY = sampleSupportHeight(sp.x, sp.z);
    body.setTranslation({ x: sp.x, y: gY + chassisHalfH + hoverOffset, z: sp.z }, true);
    body.setLinvel({ x: 0, y: 0, z: 0 }, true);
    body.setAngvel({ x: 0, y: 0, z: 0 }, true);
  }

  // Smooth continuous curve-tangent projection (zero staircase stepping!)
  function sampleSupportHeight(x, z) {
    const rInfo = world.getRoadInfo(x, z);
    const terrainY = world.getHeightAt(x, z);
    if (rInfo.sample && rInfo.dist < ROAD_HALF_WIDTH + 0.9) {
      const s = rInfo.sample;
      const dx = x - s.x;
      const dz = z - s.z;
      const horizLenSq = s.tx * s.tx + s.tz * s.tz;
      let roadY = s.y;
      if (horizLenSq > 0.0001) {
        const along = (dx * s.tx + dz * s.tz) / Math.sqrt(horizLenSq);
        const slope = s.ty / Math.sqrt(horizLenSq);
        roadY = s.y + along * slope;
      }
      return roadY + 0.42;
    }
    return terrainY;
  }

  const fwd = new THREE.Vector3();
  const rightVec = new THREE.Vector3();
  const upAxis = new THREE.Vector3(0, 1, 0);
  const xAxis = new THREE.Vector3(1, 0, 0);
  const zAxis = new THREE.Vector3(0, 0, 1);
  const qYaw = new THREE.Quaternion();
  const qPitch = new THREE.Quaternion();
  const qRoll = new THREE.Quaternion();
  const qFinal = new THREE.Quaternion();

  function update(dt) {
    const throttleRaw = keys.has('KeyW') || keys.has('ArrowUp') ? 1 : 0;
    const brakeRaw = keys.has('KeyS') || keys.has('ArrowDown') ? 1 : 0;
    const steerInput =
      (keys.has('KeyA') || keys.has('ArrowLeft') ? 1 : 0) -
      (keys.has('KeyD') || keys.has('ArrowRight') ? 1 : 0);
    const handbrake = keys.has('Space');

    // Smooth progressive throttle/brake pedal feel (no jerky instant snaps)
    throttleSmooth = THREE.MathUtils.lerp(throttleSmooth, throttleRaw, Math.min(dt * (throttleRaw ? 6.5 : 10.0), 1));
    brakeSmooth = THREE.MathUtils.lerp(brakeSmooth, brakeRaw, Math.min(dt * (brakeRaw ? 9.5 : 12.0), 1));

    const t = body.translation();
    const v = body.linvel();

    fwd.set(Math.sin(yaw), 0, Math.cos(yaw)).normalize();
    rightVec.set(fwd.z, 0, -fwd.x);

    forwardSpeed = v.x * fwd.x + v.z * fwd.z;
    const lateralSpeed = v.x * rightVec.x + v.z * rightVec.z;
    speedMs = Math.hypot(v.x, v.z);

    // Progressive speed-sensitive steering with weighty high-speed stability & crisp self-centering
    const speedNorm = Math.min(speedMs / 25.0, 1.0);
    const hasSteerInput = Math.abs(steerInput) > 0.01;
    const steerRate = hasSteerInput
      ? THREE.MathUtils.lerp(6.8, 3.8, speedNorm)
      : THREE.MathUtils.lerp(9.5, 12.5, speedNorm);
    steerInputSmooth = THREE.MathUtils.lerp(steerInputSmooth, steerInput, Math.min(dt * steerRate, 1));
    const maxSteer = THREE.MathUtils.lerp(0.46, 0.19, speedNorm);
    steerAngle = steerInputSmooth * maxSteer;

    const groundY = sampleSupportHeight(t.x, t.z);

    // Weighty 1,250 kg Japanese compact car (~92 km/h top speed, realistic torque & engine braking)
    const maxFwdSpeed = 25.5; // ~92 km/h
    const maxRevSpeed = 9.0;
    let driveAccel = 0;

    if (throttleSmooth > 0.01 && forwardSpeed < maxFwdSpeed) {
      driveAccel = throttleSmooth * 11.4 * (1.0 - 0.34 * Math.min(forwardSpeed / maxFwdSpeed, 1));
    }
    if (brakeSmooth > 0.01) {
      if (forwardSpeed > 0.8) {
        driveAccel -= brakeSmooth * 24.0;
      } else if (forwardSpeed > -maxRevSpeed) {
        driveAccel -= brakeSmooth * 8.2;
      }
    }
    if (handbrake) {
      driveAccel -= Math.sign(forwardSpeed) * Math.min(Math.abs(forwardSpeed) * 7.2, 16.5);
    }

    // Progressive tire grip: heavy planted traction normally, controlled slip under load or Space handbrake
    const hardCornerLoad = Math.abs(lateralSpeed) > 2.8 ? 0.74 : 1.0;
    const gripFactor = handbrake ? 2.2 : 11.8 * hardCornerLoad;
    slipRatio = Math.min(1, (Math.abs(lateralSpeed) / 7.0) + (handbrake && speedMs > 3 ? 0.65 : 0));
    const newLat = lateralSpeed * Math.exp(-gripFactor * dt);
    const rollDrag = Math.exp((throttleRaw || brakeRaw ? -0.13 : -1.65) * dt); // realistic engine braking
    const newFwd = Math.min(maxFwdSpeed, (forwardSpeed + driveAccel * dt) * rollDrag);

    body.setTranslation({ x: t.x, y: groundY + chassisHalfH + hoverOffset, z: t.z }, true);
    body.setLinvel(
      {
        x: fwd.x * newFwd + rightVec.x * newLat,
        y: 0,
        z: fwd.z * newFwd + rightVec.z * newLat,
      },
      true
    );

    if (Math.abs(forwardSpeed) > 0.2) {
      const speedFactor = Math.min(Math.abs(forwardSpeed) / 6.0, 1.0);
      const driftBoost = handbrake ? 1.46 : 1.0;
      const turnDir = Math.sign(forwardSpeed);
      yaw += steerAngle * 2.85 * speedFactor * driftBoost * turnDir * dt;
    }

    // Real spring-damper suspension (squat, dive, outward corner roll & damped rebound!)
    const longAccel = (forwardSpeed - prevForwardSpeed) / Math.max(dt, 0.008);
    prevForwardSpeed = forwardSpeed;
    const clampedLong = THREE.MathUtils.clamp(longAccel, -26, 16);
    const targetSuspPitch = THREE.MathUtils.clamp(-clampedLong * 0.0038, -0.068, 0.052);
    const targetSuspRoll = THREE.MathUtils.clamp(
      -steerAngle * Math.min(speedMs / 16, 1.25) * 0.165 - lateralSpeed * 0.008,
      -0.088,
      0.088
    );
    const targetHeave = brakeRaw > 0 || handbrake ? -0.032 : throttleRaw > 0 ? -0.014 : 0.0;

    // Critically damped coil-spring integration for weighty Forza body movement
    const stiffness = 68.0;
    const damping = 12.0;
    suspPitchVel += ((targetSuspPitch - suspPitch) * stiffness - suspPitchVel * damping) * dt;
    suspPitch += suspPitchVel * dt;
    suspRollVel += ((targetSuspRoll - suspRoll) * stiffness - suspRollVel * damping) * dt;
    suspRoll += suspRollVel * dt;
    suspHeave = THREE.MathUtils.lerp(suspHeave, targetHeave, Math.min(dt * 10.0, 1));

    chassisSusp.rotation.x = suspPitch;
    chassisSusp.rotation.z = suspRoll;
    chassisSusp.position.y = suspHeave;

    // Sample exact road plane beneath the car's 4 corners so all 4 tires sit glued flat on cambers & slopes
    const aheadY = sampleSupportHeight(t.x + fwd.x * 1.15, t.z + fwd.z * 1.15);
    const behindY = sampleSupportHeight(t.x - fwd.x * 1.15, t.z - fwd.z * 1.15);
    const leftY = sampleSupportHeight(t.x - rightVec.x * 0.72, t.z - rightVec.z * 0.72);
    const rightY = sampleSupportHeight(t.x + rightVec.x * 0.72, t.z + rightVec.z * 0.72);

    const targetPitch = -Math.atan2(aheadY - behindY, 2.3);
    const targetRoll = Math.atan2(rightY - leftY, 1.44);
    currentPitch = THREE.MathUtils.lerp(currentPitch, targetPitch, Math.min(dt * 14, 1));
    currentRoll = THREE.MathUtils.lerp(currentRoll, targetRoll, Math.min(dt * 14, 1));

    const nt = body.translation();
    // Seat tires firmly into asphalt micro-grain (with visible AO decals at local y = 0.075/0.08)
    carRoot.position.set(nt.x, groundY - 0.02, nt.z);

    qYaw.setFromAxisAngle(upAxis, yaw);
    qPitch.setFromAxisAngle(xAxis, currentPitch);
    qRoll.setFromAxisAngle(zAxis, currentRoll);
    qFinal.copy(qYaw).multiply(qPitch).multiply(qRoll);
    carRoot.quaternion.copy(qFinal);

    // Sync spinning (all 4) & steering (front 2) around exact bounding-box wheel hubs
    wheelSpin += (forwardSpeed / wheelRadius) * dt;
    for (const sp of frontSteerPivots) {
      sp.rotation.y = steerAngle;
    }
    for (const wm of wheelSpinMeshes) {
      wm.rotation.x = wheelSpin;
    }
    // Also animate Frame-0 fallback wheels while GLB is downloading
    for (const sp of fallbackSteerRefs) {
      sp.rotation.y = steerAngle;
    }
    for (const wm of fallbackWheelRefs) {
      wm.rotation.x = wheelSpin;
    }

    // Dynamic brake light glow (brighten strongly when S / Down / Space pressed)
    const braking = brakeRaw > 0 || handbrake;
    for (const bm of brakeLightMats) {
      bm.emissiveIntensity = braking ? 4.4 : 0.95;
    }
  }

  function setLightingMode(mode) {
    const isTwilight = mode === 'twilight';
    const isMorning = mode === 'morning';
    coneMat.opacity = isTwilight ? 0.065 : 0.0;
    for (const hm of headLightMats) {
      hm.emissiveIntensity = isTwilight ? 3.2 : isMorning ? 0.65 : 1.65;
    }
  }

  function getTelemetry() {
    const kmh = Math.round(Math.abs(forwardSpeed) * 3.6);
    let gear = 'N';
    if (forwardSpeed < -0.7) gear = 'R';
    else if (kmh < 2) gear = 'N';
    else if (kmh < 18) gear = '1';
    else if (kmh < 34) gear = '2';
    else if (kmh < 50) gear = '3';
    else if (kmh < 66) gear = '4';
    else if (kmh < 80) gear = '5';
    else gear = '6';
    return {
      kmh,
      gear,
      speedMs,
      forwardSpeed,
      yaw,
      steerAngle,
      throttle: throttleSmooth,
      slip: slipRatio,
      accelInput: throttleSmooth - brakeSmooth,
      position: carRoot.position,
      quaternion: carRoot.quaternion,
      loaded: modelLoaded,
    };
  }

  return {
    root: carRoot,
    body,
    update,
    setLightingMode,
    resetToNearestRoad,
    getTelemetry,
    dispose() {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', onBlur);
    },
  };
}
