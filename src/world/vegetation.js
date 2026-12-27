import * as THREE from 'three';
import { mulberry32, fbm2D } from './math.js';
import { BRIDGE_CENTER, ROAD_HALF_WIDTH, VILLAGE_CENTER, WATER_LEVEL, WORLD_SIZE } from './terrain.js';

export function buildVegetationAndRocks(world, textures) {
  const group = new THREE.Group();
  const rand = mulberry32(2026);

  const cedarTransforms = [];
  const mapleTransforms = [];
  const ginkgoTransforms = [];
  const rockTransforms = [];
  const shrubTransforms = [];

  const dummy = new THREE.Object3D();

  // Overlook sightline cone clearing so the grand panorama view stays crisp
  const overlookPos = new THREE.Vector2(68, -138);
  const lakeTarget = new THREE.Vector2(-24, 18);
  const sightDir = lakeTarget.clone().sub(overlookPos).normalize();

  function isClearForTree(x, z, minRoadDist = ROAD_HALF_WIDTH + 6.4) {
    const h = world.getHeightAt(x, z);
    if (h < WATER_LEVEL + 0.9 || h > 118) return false;
    const slope = 1.0 - world.getNormalAt(x, z).y;
    if (slope > 0.34) return false;

    const rInfo = world.getRoadInfo(x, z);
    if (rInfo.dist < minRoadDist) return false;

    // Keep village plateau mostly open around houses
    const vDist = Math.hypot(x - VILLAGE_CENTER.x, z - VILLAGE_CENTER.y);
    if (vDist < 31) return false;

    // Keep bridge abutments and railings clear
    if (Math.hypot(x - BRIDGE_CENTER.x, z - BRIDGE_CENTER.y) < 28) return false;

    // Keep stepped rice terraces (tanada) open to the sun
    if (Math.hypot(x - 70, z - 70) < 34) return false;

    // Keep shrine knoll path clean
    const sDist = Math.hypot(x - (-116), z - 36);
    if (sDist < 12) return false;

    // Keep immediate overlook plaza and sightline cone through the Torii gate clear
    const dx = x - overlookPos.x;
    const dz = z - overlookPos.y;
    const oDist = Math.hypot(dx, dz);
    if (oDist < 24) return false;
    const proj = dx * sightDir.x + dz * sightDir.y;
    if (proj > 0 && proj < 130) {
      const perp = Math.abs(dx * -sightDir.y + dz * sightDir.x);
      if (perp < 16 + proj * 0.14) return false;
    }

    return true;
  }

  // Dense organic valley forest sampling
  const attempts = 4400;
  for (let i = 0; i < attempts; i++) {
    const x = (rand() - 0.5) * (WORLD_SIZE - 56);
    const z = (rand() - 0.5) * (WORLD_SIZE - 56);
    if (!isClearForTree(x, z)) continue;

    const h = world.getHeightAt(x, z);
    const rInfo = world.getRoadInfo(x, z);
    const groveNoise = fbm2D(x * 0.016 + 4.1, z * 0.016 - 3.3, 3);
    const nearRoad = rInfo.dist < ROAD_HALF_WIDTH + 18;
    const nearLake = h < WATER_LEVEL + 8.5;

    // Choose species organically:
    // - Crimson Japanese maples & golden ginkgos cluster along roads, lake shores & village edges
    // - Deep-green Japanese cedars (sugi) blanket the rising mountain slopes
    let type = 'cedar';
    if ((nearRoad || nearLake) && rand() < 0.52) {
      type = rand() < 0.72 ? 'maple' : 'ginkgo';
    } else if (groveNoise > 0.63 && h < 58 && rand() < 0.58) {
      type = rand() < 0.68 ? 'maple' : 'ginkgo';
    }

    const scale = type === 'cedar' ? 0.8 + rand() * 0.85 : 0.75 + rand() * 0.65;
    const yaw = rand() * Math.PI * 2;
    const tiltX = (rand() - 0.5) * 0.06;
    const tiltZ = (rand() - 0.5) * 0.06;

    dummy.position.set(x, h - 0.28, z);
    dummy.rotation.set(tiltX, yaw, tiltZ);
    dummy.scale.set(scale, scale * (0.9 + rand() * 0.22), scale);
    dummy.updateMatrix();

    if (type === 'cedar') cedarTransforms.push(dummy.matrix.clone());
    else if (type === 'maple') mapleTransforms.push(dummy.matrix.clone());
    else ginkgoTransforms.push(dummy.matrix.clone());
  }

  // Mossy basalt boulders along shoreline, cliffs, and road embankments
  for (let i = 0; i < 420; i++) {
    const x = (rand() - 0.5) * (WORLD_SIZE - 80);
    const z = (rand() - 0.5) * (WORLD_SIZE - 80);
    const h = world.getHeightAt(x, z);
    if (h < WATER_LEVEL - 0.8 || h > 95) continue;
    const rInfo = world.getRoadInfo(x, z);
    if (rInfo.dist < ROAD_HALF_WIDTH + 2.8) continue;
    if (Math.hypot(x - VILLAGE_CENTER.x, z - VILLAGE_CENTER.y) < 26) continue;

    const nearShore = h < WATER_LEVEL + 3.5;
    const slope = 1.0 - world.getNormalAt(x, z).y;
    if (!nearShore && slope < 0.16 && rand() > 0.25) continue;

    const sx = 1.2 + rand() * 3.4;
    const sy = 0.7 + rand() * 2.1;
    const sz = 1.1 + rand() * 3.2;
    dummy.position.set(x, h - sy * 0.28, z);
    dummy.rotation.set(rand() * 0.5, rand() * Math.PI * 2, rand() * 0.5);
    dummy.scale.set(sx, sy, sz);
    dummy.updateMatrix();
    rockTransforms.push(dummy.matrix.clone());
  }

  // Low roadside shrubs / fern clusters softening verges
  for (let i = 0; i < 900; i++) {
    const x = (rand() - 0.5) * (WORLD_SIZE - 90);
    const z = (rand() - 0.5) * (WORLD_SIZE - 90);
    const h = world.getHeightAt(x, z);
    if (h < WATER_LEVEL + 0.6 || h > 72) continue;
    const rInfo = world.getRoadInfo(x, z);
    if (rInfo.dist < ROAD_HALF_WIDTH + 1.8) continue;
    if (Math.hypot(x - VILLAGE_CENTER.x, z - VILLAGE_CENTER.y) < 25) continue;
    if (rInfo.dist > ROAD_HALF_WIDTH + 24 && rand() > 0.35) continue;

    const s = 0.65 + rand() * 1.15;
    dummy.position.set(x, h - 0.15, z);
    dummy.rotation.set(0, rand() * Math.PI * 2, 0);
    dummy.scale.set(s * 1.2, s * 0.75, s * 1.2);
    dummy.updateMatrix();
    shrubTransforms.push(dummy.matrix.clone());
  }

  // Shared materials
  const trunkMat = new THREE.MeshStandardMaterial({
    map: textures.bark,
    roughness: 0.92,
  });

  // 1. Japanese Cedar (Sugi) instanced meshes (trunk + 4 tiered cones)
  if (cedarTransforms.length > 0) {
    const trunkGeo = new THREE.CylinderGeometry(0.18, 0.42, 7.6, 6);
    trunkGeo.translate(0, 3.8, 0);
    const trunkInst = new THREE.InstancedMesh(trunkGeo, trunkMat, cedarTransforms.length);
    cedarTransforms.forEach((m, i) => trunkInst.setMatrixAt(i, m));
    trunkInst.castShadow = true;
    trunkInst.receiveShadow = true;
    group.add(trunkInst);

    const cedarColors = [0x1f3b26, 0x26482c, 0x2d5030, 0x1c3422];
    const tiers = [
      { r: 3.1, h: 5.2, y: 4.8 },
      { r: 2.55, h: 4.8, y: 7.4 },
      { r: 1.95, h: 4.4, y: 9.8 },
      { r: 1.25, h: 3.8, y: 12.1 },
    ];
    tiers.forEach((t, ti) => {
      const coneGeo = new THREE.ConeGeometry(t.r, t.h, 7);
      coneGeo.translate(0, t.y, 0);
      const coneMat = new THREE.MeshStandardMaterial({
        color: 0xffffff,
        roughness: 0.88,
      });
      const inst = new THREE.InstancedMesh(coneGeo, coneMat, cedarTransforms.length);
      const col = new THREE.Color();
      cedarTransforms.forEach((m, i) => {
        inst.setMatrixAt(i, m);
        col.setHex(cedarColors[(i + ti) % cedarColors.length]);
        col.offsetHSL(0, 0, (rand() - 0.5) * 0.04);
        inst.setColorAt(i, col);
      });
      inst.castShadow = true;
      inst.receiveShadow = true;
      group.add(inst);
    });
  }

  // 2. Japanese Maple (Momiji) — layered warm crimson & burnt orange canopy clusters
  buildBroadleafSpecies(
    group,
    mapleTransforms,
    trunkMat,
    [0xb83724, 0xd44b24, 0xc86428, 0x9b2a22, 0xdf742c],
    rand
  );

  // 3. Golden Ginkgo — luminous autumn gold canopy clusters
  buildBroadleafSpecies(
    group,
    ginkgoTransforms,
    trunkMat,
    [0xdca92f, 0xcf9324, 0xe8bc42, 0xb88622],
    rand
  );

  // 4. Mossy basalt boulders
  if (rockTransforms.length > 0) {
    const rockGeo = new THREE.DodecahedronGeometry(1.0, 1);
    const rockPos = rockGeo.attributes.position;
    for (let i = 0; i < rockPos.count; i++) {
      const x = rockPos.getX(i);
      const y = rockPos.getY(i);
      const z = rockPos.getZ(i);
      const n = 0.82 + fbm2D(x * 1.4 + 2.1, z * 1.4 - y * 0.9, 2) * 0.34;
      rockPos.setXYZ(i, x * n, y * n * 0.82, z * n);
    }
    rockGeo.computeVertexNormals();
    const rockMat = new THREE.MeshStandardMaterial({
      color: 0x5c5b58,
      roughness: 0.92,
    });
    const rockInst = new THREE.InstancedMesh(rockGeo, rockMat, rockTransforms.length);
    const col = new THREE.Color();
    rockTransforms.forEach((m, i) => {
      rockInst.setMatrixAt(i, m);
      const shade = 0.78 + rand() * 0.32;
      col.setRGB(0.36 * shade, 0.36 * shade, 0.35 * shade);
      rockInst.setColorAt(i, col);
    });
    rockInst.castShadow = true;
    rockInst.receiveShadow = true;
    group.add(rockInst);
  }

  // 5. Roadside shrubs
  if (shrubTransforms.length > 0) {
    const shrubGeo = new THREE.DodecahedronGeometry(1.1, 0);
    shrubGeo.translate(0, 0.55, 0);
    const shrubMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.9,
    });
    const shrubInst = new THREE.InstancedMesh(shrubGeo, shrubMat, shrubTransforms.length);
    const col = new THREE.Color();
    const palette = [0x3d552e, 0x526430, 0x7a5c2d, 0x455a34];
    shrubTransforms.forEach((m, i) => {
      shrubInst.setMatrixAt(i, m);
      col.setHex(palette[i % palette.length]);
      shrubInst.setColorAt(i, col);
    });
    shrubInst.receiveShadow = true;
    group.add(shrubInst);
  }

  // 6. Subtle drifting autumn maple leaves
  const leafCount = 160;
  const leafGeo = new THREE.BufferGeometry();
  const leafPos = new Float32Array(leafCount * 3);
  const leafVel = [];
  for (let i = 0; i < leafCount; i++) {
    leafPos[i * 3] = (rand() - 0.5) * 260;
    leafPos[i * 3 + 1] = 10 + rand() * 48;
    leafPos[i * 3 + 2] = (rand() - 0.5) * 260;
    leafVel.push({
      vx: 0.8 + rand() * 1.4,
      vy: -(0.6 + rand() * 0.9),
      vz: (rand() - 0.5) * 0.9,
      phase: rand() * Math.PI * 2,
    });
  }
  leafGeo.setAttribute('position', new THREE.BufferAttribute(leafPos, 3));
  const leafMat = new THREE.PointsMaterial({
    color: 0xe66530,
    size: 0.85,
    transparent: true,
    opacity: 0.82,
    sizeAttenuation: true,
  });
  const leafPoints = new THREE.Points(leafGeo, leafMat);
  group.add(leafPoints);

  return {
    group,
    stats: {
      cedars: cedarTransforms.length,
      maples: mapleTransforms.length,
      ginkgos: ginkgoTransforms.length,
      rocks: rockTransforms.length,
    },
    update(dt, elapsed) {
      const p = leafGeo.attributes.position.array;
      for (let i = 0; i < leafCount; i++) {
        const v = leafVel[i];
        p[i * 3] += (v.vx + Math.sin(elapsed * 0.9 + v.phase) * 0.6) * dt;
        p[i * 3 + 1] += v.vy * dt;
        p[i * 3 + 2] += (v.vz + Math.cos(elapsed * 0.7 + v.phase) * 0.5) * dt;
        if (p[i * 3 + 1] < WATER_LEVEL + 1 || p[i * 3] > 140) {
          p[i * 3] = -130 + (i * 19.3) % 240;
          p[i * 3 + 1] = 44 + (i * 3.7) % 18;
          p[i * 3 + 2] = -120 + (i * 23.1) % 240;
        }
      }
      leafGeo.attributes.position.needsUpdate = true;
    },
  };
}

function buildBroadleafSpecies(group, transforms, trunkMat, palette, rand) {
  if (transforms.length === 0) return;

  const trunkGeo = new THREE.CylinderGeometry(0.16, 0.34, 4.4, 6);
  trunkGeo.translate(0, 2.2, 0);
  const trunkInst = new THREE.InstancedMesh(trunkGeo, trunkMat, transforms.length);
  transforms.forEach((m, i) => trunkInst.setMatrixAt(i, m));
  trunkInst.castShadow = true;
  trunkInst.receiveShadow = true;
  group.add(trunkInst);

  const clusters = [
    { r: 2.35, ox: 0.0, oy: 5.2, oz: 0.0, sy: 0.72 },
    { r: 1.75, ox: 1.35, oy: 4.5, oz: 0.55, sy: 0.68 },
    { r: 1.65, ox: -1.25, oy: 4.35, oz: -0.7, sy: 0.66 },
  ];

  const col = new THREE.Color();
  clusters.forEach((cl, ci) => {
    const geo = new THREE.IcosahedronGeometry(cl.r, 1);
    geo.scale(1.12, cl.sy, 1.05);
    geo.translate(cl.ox, cl.oy, cl.oz);
    const mat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.84,
    });
    const inst = new THREE.InstancedMesh(geo, mat, transforms.length);
    transforms.forEach((m, i) => {
      inst.setMatrixAt(i, m);
      col.setHex(palette[(i + ci) % palette.length]);
      col.offsetHSL((rand() - 0.5) * 0.02, 0, (rand() - 0.5) * 0.05);
      inst.setColorAt(i, col);
    });
    inst.castShadow = true;
    inst.receiveShadow = true;
    group.add(inst);
  });
}
