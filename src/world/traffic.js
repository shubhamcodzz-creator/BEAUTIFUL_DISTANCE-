import * as THREE from 'three';
import { ROAD_HALF_WIDTH } from './terrain.js';

// Authentic, furnished slow Japanese village traffic strictly keeping LEFT on the mountain touge loop.
// Features clearcoat paint, tinted reflective glass with cabin interiors, chrome bumpers, grilles,
// wing mirrors, Japanese yellow/green license plates, spinning alloy wheels, and realistic cargo!
export function buildTrafficSystem(world) {
  const group = new THREE.Group();
  const curve = world.roadCurve;
  const curveLength = curve.getLength();
  const up = new THREE.Vector3(0, 1, 0);

  // Shared PBR automotive materials
  const headLightMat = new THREE.MeshStandardMaterial({
    color: 0xfff6dc,
    emissive: 0xffe2a0,
    emissiveIntensity: 1.4,
    roughness: 0.18,
  });
  const tailLightMat = new THREE.MeshStandardMaterial({
    color: 0xff4538,
    emissive: 0xff281b,
    emissiveIntensity: 1.25,
    roughness: 0.22,
  });
  const amberMat = new THREE.MeshStandardMaterial({
    color: 0xffa828,
    emissive: 0xff8814,
    emissiveIntensity: 0.7,
    roughness: 0.28,
  });
  const tireMat = new THREE.MeshStandardMaterial({ color: 0x1e2024, roughness: 0.88 });
  const rimMat = new THREE.MeshStandardMaterial({ color: 0xd0d5dc, roughness: 0.28, metalness: 0.78 });
  const chromeMat = new THREE.MeshStandardMaterial({ color: 0xe6ebf0, roughness: 0.16, metalness: 0.92 });
  const trimMat = new THREE.MeshStandardMaterial({ color: 0x262930, roughness: 0.68, metalness: 0.15 });
  const interiorMat = new THREE.MeshStandardMaterial({ color: 0x23252a, roughness: 0.85 });
  const glassMat = new THREE.MeshStandardMaterial({
    color: 0x1f3040,
    roughness: 0.08,
    metalness: 0.72,
    transparent: true,
    opacity: 0.68,
  });
  const keiPlateMat = new THREE.MeshStandardMaterial({ color: 0xf0c832, roughness: 0.4 });
  const busPlateMat = new THREE.MeshStandardMaterial({ color: 0x216b3e, roughness: 0.4 });

  const sharedMats = {
    headLightMat,
    tailLightMat,
    amberMat,
    tireMat,
    rimMat,
    chromeMat,
    trimMat,
    interiorMat,
    glassMat,
    keiPlateMat,
    busPlateMat,
  };

  // Shared soft radial AO contact-shadow texture under every traffic vehicle
  const aoCanvas = document.createElement('canvas');
  aoCanvas.width = 64;
  aoCanvas.height = 128;
  const aoCtx = aoCanvas.getContext('2d');
  const aoGrad = aoCtx.createRadialGradient(32, 64, 8, 32, 64, 30);
  aoGrad.addColorStop(0.0, 'rgba(6, 8, 12, 0.78)');
  aoGrad.addColorStop(0.65, 'rgba(6, 8, 12, 0.42)');
  aoGrad.addColorStop(1.0, 'rgba(6, 8, 12, 0.0)');
  aoCtx.fillStyle = aoGrad;
  aoCtx.fillRect(0, 0, 64, 128);
  const aoTex = new THREE.CanvasTexture(aoCanvas);
  const aoMat = new THREE.MeshBasicMaterial({
    map: aoTex,
    transparent: true,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -5,
    polygonOffsetUnits: -5,
  });

  const vehicles = [];

  // Curated mix of slow village vehicles distributed smoothly around the loop
  const specs = [
    { type: 'keiTruck', color: 0xf4f2ec, cargo: 'wood', t: 0.28, dir: 1, speed: 9.5 },
    { type: 'keiTruck', color: 0xa6c4d8, cargo: 'tarp', t: 0.48, dir: -1, speed: 8.8 },
    { type: 'keiTruck', color: 0xe6dec8, cargo: 'crates', t: 0.72, dir: 1, speed: 10.2 },
    { type: 'bus', color: 0xf4eee0, accent: 0xc93a2b, t: 0.22, dir: 1, speed: 7.4 },
    { type: 'bus', color: 0xe9f0ed, accent: 0x2a6e63, t: 0.84, dir: -1, speed: 7.1 },
    { type: 'scooter', color: 0xd64838, t: 0.12, dir: 1, speed: 11.2 },
    { type: 'scooter', color: 0x4f949c, t: 0.36, dir: -1, speed: 10.6 },
    { type: 'scooter', color: 0xe8bc42, t: 0.62, dir: 1, speed: 11.8 },
  ];

  for (const s of specs) {
    let built;
    let aoW = 2.05;
    let aoL = 4.25;
    let wheelR = 0.34;

    if (s.type === 'keiTruck') {
      built = createKeiTruck(s.color, s.cargo, sharedMats);
    } else if (s.type === 'bus') {
      built = createVillageBus(s.color, s.accent, sharedMats);
      aoW = 2.75;
      aoL = 7.1;
      wheelR = 0.44;
    } else {
      built = createScooter(s.color, sharedMats);
      aoW = 0.95;
      aoL = 2.0;
      wheelR = 0.28;
    }

    const ao = new THREE.Mesh(new THREE.PlaneGeometry(aoW, aoL), aoMat);
    ao.rotation.x = -Math.PI / 2;
    ao.position.y = 0.06;
    ao.renderOrder = 5;
    built.mesh.add(ao);

    group.add(built.mesh);
    vehicles.push({
      ...s,
      mesh: built.mesh,
      wheels: built.wheels,
      wheelR,
      wheelSpin: 0,
      phase: Math.random() * Math.PI * 2,
    });
  }

  const p = new THREE.Vector3();
  const pAhead = new THREE.Vector3();
  const right = new THREE.Vector3();
  const forward = new THREE.Vector3();
  const orthoUp = new THREE.Vector3();
  const negRight = new THREE.Vector3();
  const lookMat = new THREE.Matrix4();
  const laneOffset = ROAD_HALF_WIDTH * 0.48;
  const roadLift = 0.42;

  function placeVehicle(v, elapsed = 0) {
    const t = ((v.t % 1) + 1) % 1;
    const tAhead = (t + v.dir * 0.004 + 1) % 1;

    curve.getPointAt(t, p);
    curve.getPointAt(tAhead, pAhead);

    forward.subVectors(pAhead, p).normalize();
    right.crossVectors(forward, up).normalize();

    const leftX = -right.x * laneOffset;
    const leftZ = -right.z * laneOffset;

    v.mesh.position.set(p.x + leftX, p.y + roadLift - 0.02 + Math.sin(elapsed * 8 + v.phase) * 0.01, p.z + leftZ);

    orthoUp.crossVectors(right, forward).normalize();
    negRight.copy(right).negate();
    lookMat.makeBasis(negRight, orthoUp, forward);
    v.mesh.quaternion.setFromRotationMatrix(lookMat);
  }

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

        // Smooth spinning wheels on every NPC vehicle
        v.wheelSpin += (v.speed / v.wheelR) * dt;
        for (const w of v.wheels) {
          w.rotation.x = v.wheelSpin;
        }
      }
    },
    setNightMode(isTwilight) {
      headLightMat.emissiveIntensity = isTwilight ? 3.2 : 1.1;
      tailLightMat.emissiveIntensity = isTwilight ? 2.6 : 1.0;
    },
  };
}

function createSpinningWheel(r, w, mats) {
  const wg = new THREE.Group();
  const tireGeo = new THREE.CylinderGeometry(r, r, w, 14);
  tireGeo.rotateZ(Math.PI / 2);
  const tire = new THREE.Mesh(tireGeo, mats.tireMat);
  tire.castShadow = true;
  wg.add(tire);

  const rimGeo = new THREE.CylinderGeometry(r * 0.58, r * 0.58, w + 0.02, 10);
  rimGeo.rotateZ(Math.PI / 2);
  wg.add(new THREE.Mesh(rimGeo, mats.rimMat));

  const hubGeo = new THREE.CylinderGeometry(r * 0.22, r * 0.22, w + 0.04, 8);
  hubGeo.rotateZ(Math.PI / 2);
  wg.add(new THREE.Mesh(hubGeo, mats.trimMat));

  const spokeGeo = new THREE.BoxGeometry(w + 0.03, r * 1.05, 0.05);
  wg.add(new THREE.Mesh(spokeGeo, mats.rimMat));
  const spoke2 = new THREE.Mesh(spokeGeo, mats.rimMat);
  spoke2.rotation.x = Math.PI / 2;
  wg.add(spoke2);

  return wg;
}

// Furnished realistic Japanese Kei Truck (Honda Acty / Suzuki Carry style)
function createKeiTruck(paintHex, cargoType, mats) {
  const g = new THREE.Group();
  const wheels = [];
  const paintMat = new THREE.MeshPhysicalMaterial({
    color: paintHex,
    roughness: 0.28,
    metalness: 0.16,
    clearcoat: 0.75,
    clearcoatRoughness: 0.14,
  });
  const bedMat = new THREE.MeshStandardMaterial({ color: 0xb8b2a6, roughness: 0.78 });

  // Underbody chassis rail & exhaust pipe
  const chassis = new THREE.Mesh(new THREE.BoxGeometry(1.42, 0.26, 3.55), mats.trimMat);
  chassis.position.y = 0.44;
  g.add(chassis);

  // Lower cab body + subtly sloped front nose
  const cabLower = new THREE.Mesh(new THREE.BoxGeometry(1.64, 0.74, 1.46), paintMat);
  cabLower.position.set(0, 0.88, 1.05);
  cabLower.castShadow = true;
  cabLower.receiveShadow = true;
  g.add(cabLower);

  // Upper cab greenhouse with recessed cabin interior & driver silhouette
  const cabRoof = new THREE.Mesh(new THREE.BoxGeometry(1.56, 0.12, 1.24), paintMat);
  cabRoof.position.set(0, 1.88, 0.96);
  cabRoof.castShadow = true;
  g.add(cabRoof);

  const cabBack = new THREE.Mesh(new THREE.BoxGeometry(1.58, 0.66, 0.16), paintMat);
  cabBack.position.set(0, 1.54, 0.4);
  g.add(cabBack);

  // Dark cabin seats + driver silhouette visible behind glass
  const seat = new THREE.Mesh(new THREE.BoxGeometry(1.18, 0.48, 0.36), mats.interiorMat);
  seat.position.set(0, 1.42, 0.64);
  g.add(seat);
  const driverHead = new THREE.Mesh(new THREE.SphereGeometry(0.14, 8, 8), mats.interiorMat);
  driverHead.position.set(-0.34, 1.66, 0.68); // RHD Japan driver on right side of cab!
  g.add(driverHead);

  // Sloped windshield + side windows + A-pillars
  const windshield = new THREE.Mesh(new THREE.BoxGeometry(1.44, 0.62, 0.06), mats.glassMat);
  windshield.position.set(0, 1.54, 1.66);
  windshield.rotation.x = -0.22;
  g.add(windshield);

  for (const sx of [-1, 1]) {
    const sideGlass = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.56, 0.96), mats.glassMat);
    sideGlass.position.set(sx * 0.77, 1.54, 1.02);
    g.add(sideGlass);

    const aPillar = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.66, 0.1), paintMat);
    aPillar.position.set(sx * 0.76, 1.54, 1.56);
    aPillar.rotation.x = -0.22;
    g.add(aPillar);

    // Door wing mirror on dark stalk
    const stalk = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.04, 0.04), mats.trimMat);
    stalk.position.set(sx * 0.88, 1.38, 1.48);
    g.add(stalk);
    const mirror = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.22, 0.14), mats.trimMat);
    mirror.position.set(sx * 0.98, 1.44, 1.48);
    g.add(mirror);
  }

  // Front black grille, chrome bumper, headlights, amber indicators & Japanese yellow Kei plate
  const grille = new THREE.Mesh(new THREE.BoxGeometry(1.16, 0.24, 0.08), mats.trimMat);
  grille.position.set(0, 0.92, 1.78);
  g.add(grille);

  const fBumper = new THREE.Mesh(new THREE.BoxGeometry(1.72, 0.2, 0.18), mats.trimMat);
  fBumper.position.set(0, 0.56, 1.82);
  g.add(fBumper);

  const fPlate = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.16, 0.04), mats.keiPlateMat);
  fPlate.position.set(0, 0.56, 1.92);
  g.add(fPlate);

  // Classic Kei-truck steel rollbar cab-guard ("torii" rack) behind cab
  const rackTop = new THREE.Mesh(new THREE.BoxGeometry(1.56, 0.08, 0.08), paintMat);
  rackTop.position.set(0, 1.94, 0.28);
  g.add(rackTop);
  for (const sx of [-0.74, -0.25, 0.25, 0.74]) {
    const bar = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.95, 0.06), paintMat);
    bar.position.set(sx, 1.48, 0.28);
    g.add(bar);
  }

  // Flat steel cargo bed with folding hinged side gates & rear tailgate
  const bedFloor = new THREE.Mesh(new THREE.BoxGeometry(1.66, 0.16, 2.12), bedMat);
  bedFloor.position.set(0, 0.72, -0.78);
  bedFloor.castShadow = true;
  bedFloor.receiveShadow = true;
  g.add(bedFloor);

  for (const sx of [-1, 1]) {
    const gate = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.42, 2.12), paintMat);
    gate.position.set(sx * 0.79, 1.0, -0.78);
    gate.castShadow = true;
    g.add(gate);
  }
  const tailgate = new THREE.Mesh(new THREE.BoxGeometry(1.66, 0.42, 0.08), paintMat);
  tailgate.position.set(0, 1.0, -1.8);
  tailgate.castShadow = true;
  g.add(tailgate);

  const rBumper = new THREE.Mesh(new THREE.BoxGeometry(1.62, 0.14, 0.14), mats.trimMat);
  rBumper.position.set(0, 0.56, -1.86);
  g.add(rBumper);

  const rPlate = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.16, 0.04), mats.keiPlateMat);
  rPlate.position.set(0, 0.56, -1.94);
  g.add(rPlate);

  // Detailed farm/mountain cargo
  if (cargoType === 'tarp') {
    const tarpMat = new THREE.MeshStandardMaterial({ color: 0x2f6096, roughness: 0.76 });
    const tarp = new THREE.Mesh(new THREE.BoxGeometry(1.42, 0.84, 1.88), tarpMat);
    tarp.position.set(0, 1.24, -0.76);
    tarp.castShadow = true;
    g.add(tarp);
    // Straps holding tarp down
    for (const sz of [-1.25, -0.3]) {
      const strap = new THREE.Mesh(new THREE.BoxGeometry(1.46, 0.86, 0.08), mats.trimMat);
      strap.position.set(0, 1.24, sz);
      g.add(strap);
    }
  } else if (cargoType === 'wood') {
    const woodMat = new THREE.MeshStandardMaterial({ color: 0x7d5736, roughness: 0.9 });
    const barkEndMat = new THREE.MeshStandardMaterial({ color: 0xd4b486, roughness: 0.85 });
    const logOffsets = [
      [-0.44, 0.98],
      [0.0, 0.98],
      [0.44, 0.98],
      [-0.22, 1.32],
      [0.22, 1.32],
    ];
    for (const [lx, ly] of logOffsets) {
      const log = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.19, 1.92, 8), [woodMat, barkEndMat, barkEndMat]);
      log.rotation.x = Math.PI / 2;
      log.position.set(lx, ly, -0.76);
      log.castShadow = true;
      g.add(log);
    }
  } else {
    const crateMat = new THREE.MeshStandardMaterial({ color: 0xc29258, roughness: 0.82 });
    const produceMat = new THREE.MeshStandardMaterial({ color: 0xe67c28, roughness: 0.65 });
    for (const [cx, cz] of [
      [-0.36, -0.4],
      [0.36, -0.4],
      [-0.36, -1.24],
      [0.36, -1.24],
    ]) {
      const crate = new THREE.Mesh(new THREE.BoxGeometry(0.64, 0.52, 0.72), crateMat);
      crate.position.set(cx, 1.08, cz);
      crate.castShadow = true;
      g.add(crate);
      const top = new THREE.Mesh(new THREE.BoxGeometry(0.54, 0.14, 0.62), produceMat);
      top.position.set(cx, 1.36, cz);
      g.add(top);
    }
  }

  // Headlights, amber turn signals & taillights
  for (const sx of [-1, 1]) {
    const hl = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.2, 0.08), mats.headLightMat);
    hl.position.set(sx * 0.58, 0.94, 1.78);
    g.add(hl);
    const sig = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.14, 0.08), mats.amberMat);
    sig.position.set(sx * 0.74, 0.94, 1.76);
    g.add(sig);
    const tl = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.14, 0.08), mats.tailLightMat);
    tl.position.set(sx * 0.58, 0.68, -1.86);
    g.add(tl);

    // 4 spinning alloy wheels
    const wF = createSpinningWheel(0.34, 0.22, mats);
    wF.position.set(sx * 0.78, 0.34, 1.12);
    g.add(wF);
    wheels.push(wF);

    const wR = createSpinningWheel(0.34, 0.22, mats);
    wR.position.set(sx * 0.78, 0.34, -1.0);
    g.add(wR);
    wheels.push(wR);
  }

  return { mesh: g, wheels };
}

// Furnished Japanese Rural Shuttle Bus (retro Hino Poncho / Coaster style)
function createVillageBus(paintHex, accentHex, mats) {
  const g = new THREE.Group();
  const wheels = [];
  const bodyMat = new THREE.MeshPhysicalMaterial({
    color: paintHex,
    roughness: 0.26,
    metalness: 0.14,
    clearcoat: 0.8,
    clearcoatRoughness: 0.12,
  });
  const accentMat = new THREE.MeshPhysicalMaterial({
    color: accentHex,
    roughness: 0.3,
    metalness: 0.16,
    clearcoat: 0.75,
    clearcoatRoughness: 0.14,
  });

  // Lower skirt & main coach shell
  const lower = new THREE.Mesh(new THREE.BoxGeometry(2.2, 1.05, 6.45), bodyMat);
  lower.position.y = 1.0;
  lower.castShadow = true;
  lower.receiveShadow = true;
  g.add(lower);

  // Two-tone livery belt stripe + chrome accent trim
  const stripe = new THREE.Mesh(new THREE.BoxGeometry(2.24, 0.52, 6.48), accentMat);
  stripe.position.y = 1.18;
  g.add(stripe);

  const chromeStrip = new THREE.Mesh(new THREE.BoxGeometry(2.26, 0.06, 6.5), mats.chromeMat);
  chromeStrip.position.y = 1.46;
  g.add(chromeStrip);

  // Upper roof cap + twin HVAC pods
  const roof = new THREE.Mesh(new THREE.BoxGeometry(2.12, 0.32, 6.32), bodyMat);
  roof.position.y = 2.54;
  roof.castShadow = true;
  g.add(roof);

  for (const az of [0.85, -1.15]) {
    const ac = new THREE.Mesh(new THREE.BoxGeometry(1.24, 0.24, 1.38), bodyMat);
    ac.position.set(0, 2.78, az);
    ac.castShadow = true;
    g.add(ac);
  }

  // Interior floor + rows of bus seats visible through panoramic tinted glass!
  const cabinCore = new THREE.Mesh(new THREE.BoxGeometry(1.92, 0.85, 5.75), mats.interiorMat);
  cabinCore.position.y = 1.85;
  g.add(cabinCore);

  // Panoramic dark reflective windows + crisp window mullions/pillars
  const frontGlass = new THREE.Mesh(new THREE.BoxGeometry(2.04, 0.92, 0.08), mats.glassMat);
  frontGlass.position.set(0, 1.98, 3.22);
  frontGlass.rotation.x = -0.08;
  g.add(frontGlass);

  const rearGlass = new THREE.Mesh(new THREE.BoxGeometry(1.96, 0.84, 0.08), mats.glassMat);
  rearGlass.position.set(0, 1.98, -3.22);
  g.add(rearGlass);

  for (const sx of [-1, 1]) {
    const sideGlass = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.9, 5.9), mats.glassMat);
    sideGlass.position.set(sx * 1.08, 1.98, 0);
    g.add(sideGlass);

    // Structural vertical window pillars
    for (const pz of [2.95, 1.65, 0.35, -0.95, -2.25, -3.12]) {
      const pillar = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.96, 0.14), bodyMat);
      pillar.position.set(sx * 1.07, 1.98, pz);
      g.add(pillar);
    }

    // Long Japanese coach wing mirrors on bent stalks
    const stalk = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.05, 0.05), mats.trimMat);
    stalk.position.set(sx * 1.2, 2.08, 3.16);
    g.add(stalk);
    const mirror = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.38, 0.16), mats.trimMat);
    mirror.position.set(sx * 1.32, 1.96, 3.22);
    g.add(mirror);
  }

  // Front grille, glowing LED route marquee, chrome bumpers & green commercial plates
  const marquee = new THREE.Mesh(new THREE.BoxGeometry(1.25, 0.24, 0.1), mats.headLightMat);
  marquee.position.set(0, 2.52, 3.21);
  g.add(marquee);

  const grille = new THREE.Mesh(new THREE.BoxGeometry(1.32, 0.32, 0.08), mats.trimMat);
  grille.position.set(0, 0.95, 3.24);
  g.add(grille);

  for (const bz of [3.26, -3.26]) {
    const bumper = new THREE.Mesh(new THREE.BoxGeometry(2.28, 0.24, 0.2), mats.trimMat);
    bumper.position.set(0, 0.56, bz);
    g.add(bumper);
    const plate = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.2, 0.05), mats.busPlateMat);
    plate.position.set(0, 0.56, bz + Math.sign(bz) * 0.11);
    g.add(plate);
  }

  for (const sx of [-1, 1]) {
    const hl = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.2, 0.09), mats.headLightMat);
    hl.position.set(sx * 0.78, 0.92, 3.24);
    g.add(hl);
    const fog = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.12, 0.09), mats.amberMat);
    fog.position.set(sx * 0.78, 0.66, 3.25);
    g.add(fog);
    const tl = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.22, 0.09), mats.tailLightMat);
    tl.position.set(sx * 0.78, 0.96, -3.24);
    g.add(tl);

    const wF = createSpinningWheel(0.44, 0.28, mats);
    wF.position.set(sx * 1.04, 0.44, 1.98);
    g.add(wF);
    wheels.push(wF);

    const wR = createSpinningWheel(0.44, 0.28, mats);
    wR.position.set(sx * 1.04, 0.44, -1.9);
    g.add(wR);
    wheels.push(wR);
  }

  return { mesh: g, wheels };
}

// Furnished Japanese Retro Commuter Scooter (Honda Super Cub / Vespa style) + rider
function createScooter(paintHex, mats) {
  const g = new THREE.Group();
  const wheels = [];
  const bodyMat = new THREE.MeshPhysicalMaterial({
    color: paintHex,
    roughness: 0.24,
    metalness: 0.18,
    clearcoat: 0.85,
    clearcoatRoughness: 0.1,
  });
  const shieldMat = new THREE.MeshStandardMaterial({ color: 0xf4f0e6, roughness: 0.35 });
  const seatMat = new THREE.MeshStandardMaterial({ color: 0x3b2a1e, roughness: 0.72 });
  const jacketMat = new THREE.MeshStandardMaterial({ color: 0x334559, roughness: 0.78 });
  const pantsMat = new THREE.MeshStandardMaterial({ color: 0x242933, roughness: 0.85 });
  const helmetMat = new THREE.MeshPhysicalMaterial({
    color: 0xf5f4ef,
    roughness: 0.18,
    clearcoat: 0.85,
  });

  // Step-through chassis, cream leg shield & curved rear fender
  const deck = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.22, 1.44), bodyMat);
  deck.position.set(0, 0.46, 0.0);
  deck.castShadow = true;
  g.add(deck);

  const legShield = new THREE.Mesh(new THREE.BoxGeometry(0.54, 0.74, 0.18), shieldMat);
  legShield.position.set(0, 0.84, 0.48);
  legShield.rotation.x = -0.22;
  legShield.castShadow = true;
  g.add(legShield);

  const frontFender = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.16, 0.48), bodyMat);
  frontFender.position.set(0, 0.56, 0.64);
  g.add(frontFender);

  // Handlebars, retro round chrome headlight & twin chrome mirrors
  const handle = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 0.68, 6), mats.chromeMat);
  handle.rotation.z = Math.PI / 2;
  handle.position.set(0, 1.18, 0.44);
  g.add(handle);

  const hlShell = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.12, 0.16, 10), mats.chromeMat);
  hlShell.rotation.x = Math.PI / 2;
  hlShell.position.set(0, 1.16, 0.54);
  g.add(hlShell);

  const hlLens = new THREE.Mesh(new THREE.SphereGeometry(0.1, 10, 8), mats.headLightMat);
  hlLens.position.set(0, 1.16, 0.61);
  g.add(hlLens);

  // Leather seat + rear delivery box + chrome exhaust muffler
  const seat = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.14, 0.56), seatMat);
  seat.position.set(0, 0.82, -0.18);
  g.add(seat);

  const rackBox = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.32, 0.4), shieldMat);
  rackBox.position.set(0, 0.94, -0.66);
  rackBox.castShadow = true;
  g.add(rackBox);

  const muffler = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.05, 0.72, 8), mats.chromeMat);
  muffler.rotation.x = Math.PI / 2 - 0.08;
  muffler.position.set(0.22, 0.36, -0.45);
  g.add(muffler);

  const tl = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.1, 0.08), mats.tailLightMat);
  tl.position.set(0, 0.64, -0.78);
  g.add(tl);

  // Articulated commuter rider (jacket, legs, arms reaching handlebars, glossy helmet + visor)
  const torso = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.54, 0.26), jacketMat);
  torso.position.set(0, 1.2, -0.16);
  torso.rotation.x = 0.2;
  torso.castShadow = true;
  g.add(torso);

  for (const sx of [-1, 1]) {
    const arm = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.05, 0.54, 6), jacketMat);
    arm.position.set(sx * 0.24, 1.26, 0.14);
    arm.rotation.x = 1.25;
    g.add(arm);

    const leg = new THREE.Mesh(new THREE.BoxGeometry(0.13, 0.46, 0.16), pantsMat);
    leg.position.set(sx * 0.16, 0.68, 0.12);
    leg.rotation.x = -0.25;
    g.add(leg);
  }

  const helmet = new THREE.Mesh(new THREE.SphereGeometry(0.2, 12, 10), helmetMat);
  helmet.position.set(0, 1.66, -0.04);
  helmet.castShadow = true;
  g.add(helmet);

  const visor = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.1, 0.14), mats.glassMat);
  visor.position.set(0, 1.65, 0.12);
  g.add(visor);

  // Spinning spoked front & rear wheels
  const wF = createSpinningWheel(0.28, 0.14, mats);
  wF.position.set(0, 0.28, 0.62);
  g.add(wF);
  wheels.push(wF);

  const wR = createSpinningWheel(0.28, 0.14, mats);
  wR.position.set(0, 0.28, -0.58);
  g.add(wR);
  wheels.push(wR);

  return { mesh: g, wheels };
}
