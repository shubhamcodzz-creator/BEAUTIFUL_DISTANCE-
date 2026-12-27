import * as THREE from 'three';
import { ROAD_HALF_WIDTH } from './terrain.js';

// Authentic slow Japanese village traffic strictly keeping LEFT on the mountain touge loop.
// In Three.js right-handed coordinates with up = (0, 1, 0):
//   right = normalize(forward x up)
//   left  = -right
export function buildTrafficSystem(world) {
  const group = new THREE.Group();
  const curve = world.roadCurve;
  const curveLength = curve.getLength();
  const up = new THREE.Vector3(0, 1, 0);

  const headLightMat = new THREE.MeshStandardMaterial({
    color: 0xfff4d6,
    emissive: 0xffe09c,
    emissiveIntensity: 1.4,
    roughness: 0.2,
  });
  const tailLightMat = new THREE.MeshStandardMaterial({
    color: 0xff4b3e,
    emissive: 0xff2c1f,
    emissiveIntensity: 1.25,
    roughness: 0.25,
  });
  const tireMat = new THREE.MeshStandardMaterial({
    color: 0x222428,
    roughness: 0.9,
  });
  const glassMat = new THREE.MeshStandardMaterial({
    color: 0x456078,
    roughness: 0.16,
    metalness: 0.45,
  });

  const vehicles = [];

  // Shared soft radial AO contact-shadow texture under every traffic vehicle
  const aoCanvas = document.createElement('canvas');
  aoCanvas.width = 64;
  aoCanvas.height = 128;
  const aoCtx = aoCanvas.getContext('2d');
  const aoGrad = aoCtx.createRadialGradient(32, 64, 6, 32, 64, 30);
  aoGrad.addColorStop(0.0, 'rgba(8, 10, 14, 0.56)');
  aoGrad.addColorStop(0.65, 'rgba(8, 10, 14, 0.24)');
  aoGrad.addColorStop(1.0, 'rgba(8, 10, 14, 0.0)');
  aoCtx.fillStyle = aoGrad;
  aoCtx.fillRect(0, 0, 64, 128);
  const aoTex = new THREE.CanvasTexture(aoCanvas);
  const aoMat = new THREE.MeshBasicMaterial({
    map: aoTex,
    transparent: true,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -3,
    polygonOffsetUnits: -3,
  });

  // Curated mix of slow village vehicles distributed smoothly around the loop
  const specs = [
    // White Kei Truck going forward (+1, keeping left) — clear of player spawn at t=0.056
    { type: 'keiTruck', color: 0xf4f2ec, cargo: 'wood', t: 0.28, dir: 1, speed: 9.5 },
    // Pale-blue Kei Truck going opposite (-1, keeping left)
    { type: 'keiTruck', color: 0xbdd1df, cargo: 'tarp', t: 0.48, dir: -1, speed: 8.8 },
    // Cream Kei Truck with crates going forward
    { type: 'keiTruck', color: 0xe6dec8, cargo: 'crates', t: 0.72, dir: 1, speed: 10.2 },
    // Small retro Kurokawa village shuttle bus (forward)
    { type: 'bus', color: 0xf2ebd8, accent: 0xc93a2b, t: 0.22, dir: 1, speed: 7.4 },
    // Second tiny village minibus (opposite)
    { type: 'bus', color: 0xeaf0ed, accent: 0x2f7468, t: 0.84, dir: -1, speed: 7.1 },
    // Cute Japanese scooters (gentsuki) with riders
    { type: 'scooter', color: 0xd94b3b, t: 0.12, dir: 1, speed: 11.2 },
    { type: 'scooter', color: 0x5ea2a8, t: 0.36, dir: -1, speed: 10.6 },
    { type: 'scooter', color: 0xebc049, t: 0.62, dir: 1, speed: 11.8 },
  ];

  for (const s of specs) {
    let mesh;
    let aoW = 2.0;
    let aoL = 4.1;
    if (s.type === 'keiTruck') {
      mesh = createKeiTruck(s.color, s.cargo, { headLightMat, tailLightMat, tireMat, glassMat });
    } else if (s.type === 'bus') {
      mesh = createVillageBus(s.color, s.accent, { headLightMat, tailLightMat, tireMat, glassMat });
      aoW = 2.7;
      aoL = 6.9;
    } else {
      mesh = createScooter(s.color, { headLightMat, tailLightMat, tireMat });
      aoW = 0.95;
      aoL = 1.95;
    }
    // Subtle dark radial contact-shadow blob grounded directly under each vehicle
    const ao = new THREE.Mesh(new THREE.PlaneGeometry(aoW, aoL), aoMat);
    ao.rotation.x = -Math.PI / 2;
    ao.position.y = 0.04;
    mesh.add(ao);

    group.add(mesh);
    vehicles.push({ ...s, mesh, phase: Math.random() * Math.PI * 2 });
  }

  const p = new THREE.Vector3();
  const pAhead = new THREE.Vector3();
  const tangent = new THREE.Vector3();
  const right = new THREE.Vector3();
  const forward = new THREE.Vector3();
  const lookMat = new THREE.Matrix4();
  const laneOffset = ROAD_HALF_WIDTH * 0.48; // Centered cleanly in left lane
  const roadLift = 0.42;

  function placeVehicle(v, elapsed = 0) {
    const t = ((v.t % 1) + 1) % 1;
    const tAhead = (t + v.dir * 0.004 + 1) % 1;

    curve.getPointAt(t, p);
    curve.getPointAt(tAhead, pAhead);

    forward.subVectors(pAhead, p).normalize();
    curve.getTangentAt(t, tangent).normalize();
    right.crossVectors(forward, up).normalize();

    // Keep strictly LEFT of the centerline relative to direction of travel
    const leftX = -right.x * laneOffset;
    const leftZ = -right.z * laneOffset;

    v.mesh.position.set(p.x + leftX, p.y + roadLift + Math.sin(elapsed * 8 + v.phase) * 0.015, p.z + leftZ);

    // Orient vehicle +Z axis along travel direction with smooth slope pitch
    const orthoUp = new THREE.Vector3().crossVectors(right, forward).normalize();
    lookMat.makeBasis(right.clone().negate(), orthoUp, forward);
    v.mesh.quaternion.setFromRotationMatrix(lookMat);
  }

  // Initial placement before first frame
  vehicles.forEach((v) => placeVehicle(v, 0));

  return {
    group,
    headLightMat,
    tailLightMat,
    vehicles,
    update(dt, elapsed) {
      for (const v of vehicles) {
        const dT = (v.speed * dt) / curveLength;
        v.t = (v.t + v.dir * dT + 1) % 1;
        placeVehicle(v, elapsed);
      }
    },
    setNightMode(isTwilight) {
      headLightMat.emissiveIntensity = isTwilight ? 3.2 : 1.1;
      tailLightMat.emissiveIntensity = isTwilight ? 2.6 : 1.0;
    },
  };
}

function addWheel(parent, x, y, z, r, w, tireMat) {
  const wheel = new THREE.Mesh(new THREE.CylinderGeometry(r, r, w, 10), tireMat);
  wheel.rotation.z = Math.PI / 2;
  wheel.position.set(x, y, z);
  wheel.castShadow = true;
  parent.add(wheel);
}

function createKeiTruck(paintHex, cargoType, mats) {
  const g = new THREE.Group();
  const bodyMat = new THREE.MeshStandardMaterial({ color: paintHex, roughness: 0.42, metalness: 0.16 });
  const bedMat = new THREE.MeshStandardMaterial({ color: 0xc2b9a7, roughness: 0.72 });

  // Chassis
  const chassis = new THREE.Mesh(new THREE.BoxGeometry(1.52, 0.32, 3.55), mats.tireMat);
  chassis.position.y = 0.48;
  g.add(chassis);

  // Classic boxy Kei cab-over front
  const cab = new THREE.Mesh(new THREE.BoxGeometry(1.62, 1.38, 1.38), bodyMat);
  cab.position.set(0, 1.18, 1.08);
  cab.castShadow = true;
  cab.receiveShadow = true;
  g.add(cab);

  // Windshield
  const windshield = new THREE.Mesh(new THREE.BoxGeometry(1.44, 0.62, 0.08), mats.glassMat);
  windshield.position.set(0, 1.46, 1.76);
  windshield.rotation.x = -0.14;
  g.add(windshield);

  // Flat cargo bed with side rails
  const bedFloor = new THREE.Mesh(new THREE.BoxGeometry(1.64, 0.18, 2.05), bedMat);
  bedFloor.position.set(0, 0.74, -0.72);
  bedFloor.castShadow = true;
  g.add(bedFloor);

  const railSideGeo = new THREE.BoxGeometry(0.1, 0.38, 2.05);
  for (const sx of [-1, 1]) {
    const rail = new THREE.Mesh(railSideGeo, bodyMat);
    rail.position.set(sx * 0.77, 1.0, -0.72);
    g.add(rail);
  }
  const railBack = new THREE.Mesh(new THREE.BoxGeometry(1.64, 0.38, 0.1), bodyMat);
  railBack.position.set(0, 1.0, -1.7);
  g.add(railBack);

  // Charming Japanese farm cargo
  if (cargoType === 'tarp') {
    const tarp = new THREE.Mesh(
      new THREE.BoxGeometry(1.38, 0.78, 1.78),
      new THREE.MeshStandardMaterial({ color: 0x3869a3, roughness: 0.78 })
    );
    tarp.position.set(0, 1.22, -0.72);
    tarp.castShadow = true;
    g.add(tarp);
  } else if (cargoType === 'wood') {
    const woodMat = new THREE.MeshStandardMaterial({ color: 0x8b623c, roughness: 0.88 });
    for (let i = 0; i < 3; i++) {
      const log = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.2, 1.85, 7), woodMat);
      log.rotation.x = Math.PI / 2;
      log.position.set((i - 1) * 0.42, 1.06, -0.74);
      log.castShadow = true;
      g.add(log);
    }
  } else {
    const crateMat = new THREE.MeshStandardMaterial({ color: 0xc29258, roughness: 0.85 });
    for (const cx of [-0.34, 0.34]) {
      const crate = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.56, 0.86), crateMat);
      crate.position.set(cx, 1.12, -0.45);
      crate.castShadow = true;
      g.add(crate);
    }
  }

  // Headlights & taillights
  for (const sx of [-1, 1]) {
    const hl = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.16, 0.08), mats.headLightMat);
    hl.position.set(sx * 0.52, 0.88, 1.78);
    g.add(hl);
    const tl = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.14, 0.08), mats.tailLightMat);
    tl.position.set(sx * 0.54, 0.74, -1.78);
    g.add(tl);
  }

  // Wheels
  for (const sx of [-1, 1]) {
    addWheel(g, sx * 0.78, 0.34, 1.12, 0.34, 0.22, mats.tireMat);
    addWheel(g, sx * 0.78, 0.34, -0.96, 0.34, 0.22, mats.tireMat);
  }

  return g;
}

function createVillageBus(paintHex, accentHex, mats) {
  const g = new THREE.Group();
  const bodyMat = new THREE.MeshStandardMaterial({ color: paintHex, roughness: 0.4, metalness: 0.14 });
  const accentMat = new THREE.MeshStandardMaterial({ color: accentHex, roughness: 0.42, metalness: 0.12 });

  // Main retro shuttle body
  const body = new THREE.Mesh(new THREE.BoxGeometry(2.16, 2.08, 6.2), bodyMat);
  body.position.y = 1.56;
  body.castShadow = true;
  body.receiveShadow = true;
  g.add(body);

  // Mid-belt livery stripe
  const stripe = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.58, 6.26), accentMat);
  stripe.position.y = 1.12;
  g.add(stripe);

  // Roof AC pod
  const ac = new THREE.Mesh(new THREE.BoxGeometry(1.15, 0.28, 1.8), bodyMat);
  ac.position.set(0, 2.72, 0.2);
  g.add(ac);

  // Windows band
  const frontGlass = new THREE.Mesh(new THREE.BoxGeometry(1.94, 0.82, 0.1), mats.glassMat);
  frontGlass.position.set(0, 1.92, 3.12);
  g.add(frontGlass);

  const sideGlass = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.74, 4.9), mats.glassMat);
  sideGlass.position.set(0, 1.92, -0.15);
  g.add(sideGlass);

  // Warm amber route destination marquee above windshield
  const marquee = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.22, 0.12), mats.headLightMat);
  marquee.position.set(0, 2.46, 3.11);
  g.add(marquee);

  for (const sx of [-1, 1]) {
    const hl = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.2, 0.1), mats.headLightMat);
    hl.position.set(sx * 0.74, 0.92, 3.12);
    g.add(hl);
    const tl = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.18, 0.1), mats.tailLightMat);
    tl.position.set(sx * 0.76, 0.92, -3.12);
    g.add(tl);
    addWheel(g, sx * 1.06, 0.44, 1.95, 0.44, 0.28, mats.tireMat);
    addWheel(g, sx * 1.06, 0.44, -1.85, 0.44, 0.28, mats.tireMat);
  }

  return g;
}

function createScooter(paintHex, mats) {
  const g = new THREE.Group();
  const bodyMat = new THREE.MeshStandardMaterial({ color: paintHex, roughness: 0.36, metalness: 0.18 });
  const riderMat = new THREE.MeshStandardMaterial({ color: 0x3b4859, roughness: 0.8 });
  const helmetMat = new THREE.MeshStandardMaterial({ color: 0xf4f4f0, roughness: 0.35 });

  // Moped body & step deck
  const deck = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.28, 1.48), bodyMat);
  deck.position.y = 0.52;
  deck.castShadow = true;
  g.add(deck);

  const frontShield = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.72, 0.28), bodyMat);
  frontShield.position.set(0, 0.86, 0.52);
  frontShield.rotation.x = -0.18;
  g.add(frontShield);

  const hl = new THREE.Mesh(new THREE.SphereGeometry(0.11, 8, 8), mats.headLightMat);
  hl.position.set(0, 1.12, 0.64);
  g.add(hl);

  const tl = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.1, 0.08), mats.tailLightMat);
  tl.position.set(0, 0.64, -0.76);
  g.add(tl);

  // Stylized rider + white commuter helmet
  const torso = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.58, 0.28), riderMat);
  torso.position.set(0, 1.18, -0.12);
  torso.rotation.x = 0.16;
  torso.castShadow = true;
  g.add(torso);

  const helmet = new THREE.Mesh(new THREE.SphereGeometry(0.21, 10, 8), helmetMat);
  helmet.position.set(0, 1.66, -0.02);
  helmet.castShadow = true;
  g.add(helmet);

  // Front & rear wheels
  addWheel(g, 0, 0.28, 0.62, 0.28, 0.14, mats.tireMat);
  addWheel(g, 0, 0.28, -0.58, 0.28, 0.14, mats.tireMat);

  return g;
}
