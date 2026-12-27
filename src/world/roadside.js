import * as THREE from 'three';
import { BRIDGE_CENTER, ROAD_HALF_WIDTH } from './terrain.js';

// Adds authentic Japanese mountain village roadside life:
// 1. Concrete utility poles (denchu) with transformers, streetlights & sagging catenary wires
// 2. Iconic glowing vending machines (jidohanbaiki)
// 3. Wooden village bus stop shelter & round Japanese bus stop sign
// 4. Orange-rimmed convex curve mirrors at hairpin corners
// 5. Japanese stop/warning signs
// 6. Stepped sunlit rice terraces (tanada) carved visually along a gentle valley slope
export function buildRoadsideLifeAndTerraces(world, roadFrames, textures) {
  const group = new THREE.Group();

  const lampGlowMat = new THREE.MeshStandardMaterial({
    color: 0xfff0cc,
    emissive: 0xffd07a,
    emissiveIntensity: 1.2,
    roughness: 0.2,
  });

  // 1. Utility poles with sagging power lines
  buildUtilityPolesAndWires(group, world, roadFrames, lampGlowMat);

  // 2. Roadside curve mirrors & STOP/warning signs
  buildCurveMirrorsAndSigns(group, roadFrames, textures);

  // 3. Village Bus Stop & Vending Machines right along the village high street
  buildVillageBusStopAndVending(group, world, roadFrames, textures, lampGlowMat);

  // 4. Stepped Rice Terraces (Tanada) on the sunny eastern-south slope
  buildRiceTerraces(group, world);

  return { group, lampGlowMat };
}

function buildUtilityPolesAndWires(group, world, roadFrames, lampGlowMat) {
  const poleMat = new THREE.MeshStandardMaterial({ color: 0x9b9ca0, roughness: 0.82 });
  const steelMat = new THREE.MeshStandardMaterial({ color: 0x555961, roughness: 0.55, metalness: 0.45 });
  const hazardMat = new THREE.MeshStandardMaterial({ color: 0xe6be2e, roughness: 0.65 });
  const wireMat = new THREE.MeshBasicMaterial({ color: 0x1c1d21 });

  const poleAnchors = [];
  const stride = 20;

  for (let i = 0; i < roadFrames.length; i += stride) {
    const f = roadFrames[i];
    if (f.isBridge) {
      poleAnchors.push(null); // break span cleanly across the vermilion arch bridge
      continue;
    }

    // Place utility poles consistently along the outer/right shoulder
    const side = 1;
    const dist = ROAD_HALF_WIDTH + 1.9;
    const x = f.p.x + f.right.x * side * dist;
    const z = f.p.z + f.right.z * side * dist;
    const y = world.getHeightAt(x, z);
    const yaw = Math.atan2(f.tangent.x, f.tangent.z);

    const poleGroup = new THREE.Group();
    poleGroup.position.set(x, y - 0.5, z);
    poleGroup.rotation.y = yaw;

    // Tapered concrete pole (denchu)
    const poleH = 9.4;
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.21, poleH, 7), poleMat);
    pole.position.y = poleH / 2;
    pole.castShadow = true;
    poleGroup.add(pole);

    // Yellow hazard guard sleeve near base
    const guard = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.22, 1.5, 7), hazardMat);
    guard.position.y = 1.4;
    poleGroup.add(guard);

    // Cross-arm (udegi)
    const arm = new THREE.Mesh(new THREE.BoxGeometry(2.4, 0.14, 0.14), steelMat);
    arm.position.set(0, poleH - 0.75, 0);
    poleGroup.add(arm);

    // Lower secondary arm
    const arm2 = new THREE.Mesh(new THREE.BoxGeometry(1.7, 0.12, 0.12), steelMat);
    arm2.position.set(0, poleH - 1.65, 0);
    poleGroup.add(arm2);

    // Pole-mounted transformer bucket every 3rd pole
    if ((i / stride) % 3 === 0) {
      const xfmr = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.28, 0.85, 8), steelMat);
      xfmr.position.set(0.36, poleH - 2.35, 0.18);
      poleGroup.add(xfmr);
    }

    // Curved streetlight arm jutting over the road
    const lightArm = new THREE.Mesh(new THREE.BoxGeometry(2.0, 0.08, 0.08), steelMat);
    lightArm.position.set(-0.95, 6.2, 0);
    lightArm.rotation.z = -0.18;
    poleGroup.add(lightArm);

    const bulb = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.12, 0.24), lampGlowMat);
    bulb.position.set(-1.82, 6.02, 0);
    poleGroup.add(bulb);

    group.add(poleGroup);

    // World anchor points for 3 parallel sagging overhead wires
    const wirePoints = [-0.95, 0.0, 0.95].map((ox) => {
      const wx = x + f.right.x * ox;
      const wz = z + f.right.z * ox;
      return new THREE.Vector3(wx, y - 0.5 + poleH - 0.68, wz);
    });
    poleAnchors.push(wirePoints);
  }

  // Create smooth sagging catenary wires between consecutive poles
  const validCount = poleAnchors.length;
  for (let i = 0; i < validCount; i++) {
    const a = poleAnchors[i];
    const b = poleAnchors[(i + 1) % validCount];
    if (!a || !b) continue;
    const spanDist = a[1].distanceTo(b[1]);
    if (spanDist > 52) continue;

    for (let w = 0; w < 3; w++) {
      const mid = new THREE.Vector3().addVectors(a[w], b[w]).multiplyScalar(0.5);
      // Realistic catenary sag proportional to span
      mid.y -= Math.min(2.2, spanDist * 0.048);
      const bez = new THREE.QuadraticBezierCurve3(a[w], mid, b[w]);
      const geo = new THREE.TubeGeometry(bez, 10, 0.032, 4, false);
      const wire = new THREE.Mesh(geo, wireMat);
      group.add(wire);
    }
  }
}

function buildCurveMirrorsAndSigns(group, roadFrames, textures) {
  const poleMat = new THREE.MeshStandardMaterial({ color: 0xbec2c7, roughness: 0.45, metalness: 0.5 });
  const orangeRimMat = new THREE.MeshStandardMaterial({ color: 0xe86220, roughness: 0.35 });
  const mirrorMat = new THREE.MeshStandardMaterial({ color: 0xdbe8f5, roughness: 0.08, metalness: 0.92 });
  const stopMat = new THREE.MeshStandardMaterial({ map: textures.stopSign, roughness: 0.42, transparent: true });

  for (let i = 0; i < roadFrames.length; i += 8) {
    const f = roadFrames[i];
    if (f.isBridge) continue;
    const fPrev = roadFrames[(i - 4 + roadFrames.length) % roadFrames.length];
    const fNext = roadFrames[(i + 4) % roadFrames.length];
    const curv = new THREE.Vector3().crossVectors(fPrev.tangent, fNext.tangent).y;

    // Place bright orange-rimmed convex curve mirrors on tight bends
    if (Math.abs(curv) > 0.09 && i % 16 === 0) {
      const side = Math.sign(curv);
      const mx = f.p.x + f.right.x * side * (ROAD_HALF_WIDTH + 1.35);
      const mz = f.p.z + f.right.z * side * (ROAD_HALF_WIDTH + 1.35);
      const my = f.p.y + 0.15;

      const mg = new THREE.Group();
      mg.position.set(mx, my, mz);
      mg.rotation.y = Math.atan2(-f.tangent.x, -f.tangent.z);

      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.065, 3.1, 6), poleMat);
      post.position.y = 1.55;
      post.castShadow = true;
      mg.add(post);

      const rim = new THREE.Mesh(new THREE.CylinderGeometry(0.62, 0.62, 0.14, 16), orangeRimMat);
      rim.rotation.x = Math.PI / 2;
      rim.position.y = 3.05;
      mg.add(rim);

      const glass = new THREE.Mesh(new THREE.SphereGeometry(0.54, 14, 10), mirrorMat);
      glass.scale.set(1, 1, 0.25);
      glass.position.set(0, 3.05, 0.06);
      mg.add(glass);

      group.add(mg);
    }

    // Place crisp Japanese triangular STOP sign near the village approaches
    if (i === 18 || i === roadFrames.length - 26) {
      const sx = f.p.x - f.right.x * (ROAD_HALF_WIDTH + 1.25);
      const sz = f.p.z - f.right.z * (ROAD_HALF_WIDTH + 1.25);
      const sg = new THREE.Group();
      sg.position.set(sx, f.p.y + 0.12, sz);
      sg.rotation.y = Math.atan2(-f.tangent.x, -f.tangent.z);

      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 2.5, 6), poleMat);
      post.position.y = 1.25;
      sg.add(post);

      const plate = new THREE.Mesh(new THREE.PlaneGeometry(0.98, 0.98), stopMat);
      plate.position.set(0, 2.55, 0.04);
      sg.add(plate);
      group.add(sg);
    }
  }
}

function buildVillageBusStopAndVending(group, world, roadFrames, textures, lampGlowMat) {
  // Choose a scenic road frame directly alongside the village street
  const stopIdx = 28;
  const f = roadFrames[stopIdx % roadFrames.length];
  const side = -1; // Left side facing village
  const bx = f.p.x + f.right.x * side * (ROAD_HALF_WIDTH + 2.5);
  const bz = f.p.z + f.right.z * side * (ROAD_HALF_WIDTH + 2.5);
  const by = world.getHeightAt(bx, bz);
  const yaw = Math.atan2(f.tangent.x, f.tangent.z);

  const shelter = new THREE.Group();
  shelter.position.set(bx, by, bz);
  shelter.rotation.y = yaw;

  const woodMat = new THREE.MeshStandardMaterial({ color: 0x4b3626, roughness: 0.85 });
  const roofMat = new THREE.MeshStandardMaterial({
    map: textures.roofTile.map,
    roughness: 0.55,
  });

  // Stone pad
  const pad = new THREE.Mesh(
    new THREE.BoxGeometry(2.8, 0.4, 5.2),
    new THREE.MeshStandardMaterial({ color: 0x7a7b7c, roughness: 0.9 })
  );
  pad.position.y = 0.05;
  pad.receiveShadow = true;
  shelter.add(pad);

  // Back wall & timber posts
  const back = new THREE.Mesh(new THREE.BoxGeometry(0.18, 2.4, 4.6), woodMat);
  back.position.set(-1.1, 1.35, 0);
  back.castShadow = true;
  shelter.add(back);

  for (const sz of [-2.1, 2.1]) {
    const post = new THREE.Mesh(new THREE.BoxGeometry(0.18, 2.4, 0.18), woodMat);
    post.position.set(1.0, 1.35, sz);
    post.castShadow = true;
    shelter.add(post);
  }

  // Wooden bench
  const bench = new THREE.Mesh(new THREE.BoxGeometry(0.65, 0.14, 3.2), woodMat);
  bench.position.set(-0.65, 0.65, 0);
  shelter.add(bench);

  // Sloped tiled shelter roof
  const roof = new THREE.Mesh(new THREE.BoxGeometry(3.2, 0.2, 5.6), roofMat);
  roof.position.set(0, 2.75, 0);
  roof.rotation.z = 0.12;
  roof.castShadow = true;
  shelter.add(roof);

  // Hanging warm bus stop light
  const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.16, 8, 8), lampGlowMat);
  bulb.position.set(0.35, 2.45, 0);
  shelter.add(bulb);

  // Iconic round Japanese Bus Stop Signpost (basu-tei)
  const signPost = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 2.2, 6), new THREE.MeshStandardMaterial({ color: 0xd0d4d8 }));
  signPost.position.set(1.25, 1.1, 3.1);
  shelter.add(signPost);

  const signDisc = new THREE.Mesh(
    new THREE.CylinderGeometry(0.42, 0.42, 0.08, 16),
    new THREE.MeshStandardMaterial({ map: textures.busStopSign, roughness: 0.35 })
  );
  signDisc.rotation.z = Math.PI / 2;
  signDisc.position.set(1.25, 2.18, 3.1);
  shelter.add(signDisc);

  group.add(shelter);

  // Trio of iconic glowing Japanese Vending Machines (red, blue, white) beside the village stop
  const vmTextures = [
    { tex: textures.vendingRed, side: 0xc93529 },
    { tex: textures.vendingBlue, side: 0x2c68ab },
    { tex: textures.vendingWhite, side: 0xdfe5ec },
  ];
  vmTextures.forEach((vm, idx) => {
    const g = new THREE.Group();
    const ox = -0.7;
    const oz = -3.8 - idx * 1.18;
    const sideMat = new THREE.MeshStandardMaterial({ color: vm.side, roughness: 0.38, metalness: 0.25 });
    const frontMat = new THREE.MeshStandardMaterial({
      map: vm.tex,
      emissive: 0xffffff,
      emissiveMap: vm.tex,
      emissiveIntensity: 0.42,
      roughness: 0.25,
    });
    const mats = [frontMat, sideMat, sideMat, sideMat, sideMat, sideMat];
    const box = new THREE.Mesh(new THREE.BoxGeometry(0.88, 1.98, 1.04), mats);
    box.position.y = 1.02;
    box.castShadow = true;
    g.add(box);
    g.position.set(ox, 0.1, oz);
    shelter.add(g);
  });

  // Extra red vending machine near the scenic overlook turnoff
  const ovF = roadFrames[Math.floor(roadFrames.length * 0.42)];
  const vx = ovF.p.x - ovF.right.x * (ROAD_HALF_WIDTH + 2.2);
  const vz = ovF.p.z - ovF.right.z * (ROAD_HALF_WIDTH + 2.2);
  const vy = world.getHeightAt(vx, vz);
  const ovVm = new THREE.Mesh(
    new THREE.BoxGeometry(0.88, 1.98, 1.04),
    [
      new THREE.MeshStandardMaterial({
        map: textures.vendingRed,
        emissive: 0xffffff,
        emissiveMap: textures.vendingRed,
        emissiveIntensity: 0.45,
      }),
      new THREE.MeshStandardMaterial({ color: 0xc93529, roughness: 0.4 }),
      new THREE.MeshStandardMaterial({ color: 0xc93529, roughness: 0.4 }),
      new THREE.MeshStandardMaterial({ color: 0xc93529, roughness: 0.4 }),
      new THREE.MeshStandardMaterial({ color: 0xc93529, roughness: 0.4 }),
      new THREE.MeshStandardMaterial({ color: 0xc93529, roughness: 0.4 }),
    ]
  );
  ovVm.position.set(vx, vy + 0.96, vz);
  ovVm.rotation.y = Math.atan2(ovF.right.x, ovF.right.z);
  ovVm.castShadow = true;
  group.add(ovVm);
}

// Sculptural stepped Japanese Rice Terraces (Tanada) nestled on the sunlit valley slope
function buildRiceTerraces(group, world) {
  const terraceGroup = new THREE.Group();
  const centerX = 76;
  const centerZ = 66;
  const baseY = world.getHeightAt(centerX, centerZ) - 1.5;

  const bundMat = new THREE.MeshStandardMaterial({ color: 0x5c6142, roughness: 0.95 });
  const paddyWaterMat = new THREE.MeshStandardMaterial({
    color: 0x6f8f54,
    roughness: 0.16,
    metalness: 0.45,
  });
  const riceMat = new THREE.MeshStandardMaterial({ color: 0x99b349, roughness: 0.85 });

  // 6 curving stepped paddy tiers descending gently toward the lake
  for (let i = 0; i < 6; i++) {
    const rOuter = 13 + i * 5.2;
    const stepY = baseY + (5 - i) * 1.45;
    const shape = new THREE.Shape();
    shape.absarc(0, 0, rOuter, -0.55, 0.72, false);
    shape.absarc(0, 0, Math.max(2, rOuter - 5.1), 0.72, -0.55, true);

    const wallGeo = new THREE.ExtrudeGeometry(shape, { depth: 2.8, bevelEnabled: false });
    wallGeo.rotateX(Math.PI / 2);
    const wall = new THREE.Mesh(wallGeo, bundMat);
    wall.position.set(centerX - 18, stepY, centerZ + 12);
    wall.rotation.y = Math.PI * 0.72;
    wall.receiveShadow = true;
    wall.castShadow = true;
    terraceGroup.add(wall);

    // Reflective flooded rice paddy surface inside each tier
    const waterGeo = new THREE.ExtrudeGeometry(shape, { depth: 0.16, bevelEnabled: false });
    waterGeo.rotateX(Math.PI / 2);
    const water = new THREE.Mesh(waterGeo, paddyWaterMat);
    water.position.set(centerX - 18, stepY + 0.08, centerZ + 12);
    water.rotation.y = Math.PI * 0.72;
    water.receiveShadow = true;
    terraceGroup.add(water);

    // Lush golden-green rice sprout rows along the arc
    const sproutCount = 12 + i * 3;
    for (let s = 0; s < sproutCount; s++) {
      const a = -0.45 + (s / (sproutCount - 1)) * 1.05;
      const rad = rOuter - 2.6;
      const sx = Math.cos(a) * rad;
      const sz = Math.sin(a) * rad;
      const tuft = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.42, 0.85), riceMat);
      tuft.position.set(sx, 0.25, sz);
      tuft.rotation.y = -a;
      water.add(tuft);
    }
  }

  group.add(terraceGroup);
}
