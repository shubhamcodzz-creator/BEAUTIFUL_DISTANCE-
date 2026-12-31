import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { mulberry32, fbm2D } from './math.js';
import { BRIDGE_CENTER, ROAD_HALF_WIDTH, VILLAGE_CENTER, WATER_LEVEL, WORLD_SIZE } from './terrain.js';
import { quantizeGeometry, VisibilityCuller } from './optimize.js';

const LOD_GRID = 4; // 4x4 spatial sectors for frustum, occlusion & 3-tier LOD
const LOD_NEAR_DIST = 145; // Tier 0 -> Tier 1 (alpha-cut cards -> mid silhouette)
const LOD_IMPOSTOR_DIST = 235; // Tier 1 -> Tier 2 (mid silhouette -> 2-tri billboard impostor!)
const LOD_HYSTERESIS = 16; // Prevents rapid popping/flickering when orbiting near boundaries

export function buildVegetationAndRocks(world, textures) {
  const group = new THREE.Group();
  const rand = mulberry32(2026);

  const cedarTransforms = [];
  const mapleTransforms = [];
  const ginkgoTransforms = [];
  const sakuraTransforms = [];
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

    let type = 'cedar';
    if ((nearRoad || nearLake) && rand() < 0.28) {
      type = 'sakura';
    } else if ((nearRoad || nearLake) && rand() < 0.52) {
      type = rand() < 0.72 ? 'maple' : 'ginkgo';
    } else if (groveNoise > 0.63 && h < 58 && rand() < 0.58) {
      type = rand() < 0.68 ? 'maple' : 'ginkgo';
    }

    const scale = type === 'cedar' ? 0.85 + rand() * 0.82 : type === 'sakura' ? 0.84 + rand() * 0.58 : 0.78 + rand() * 0.65;
    const yaw = rand() * Math.PI * 2;
    const tiltX = (rand() - 0.5) * 0.06;
    const tiltZ = (rand() - 0.5) * 0.06;

    dummy.position.set(x, h - 0.28, z);
    dummy.rotation.set(tiltX, yaw, tiltZ);
    dummy.scale.set(scale, scale * (0.92 + rand() * 0.2), scale);
    dummy.updateMatrix();

    const entry = { x, z, matrix: dummy.matrix.clone(), colorSeed: rand() };
    if (type === 'cedar') cedarTransforms.push(entry);
    else if (type === 'maple') mapleTransforms.push(entry);
    else if (type === 'sakura') sakuraTransforms.push(entry);
    else ginkgoTransforms.push(entry);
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
    // Skip boulders on steep cliffs so zero rocks float on slopes
    if (slope > 0.12) continue;
    if (!nearShore && rand() > 0.32) continue;

    const sx = 1.1 + rand() * 2.4;
    const sy = 0.65 + rand() * 1.4;
    const sz = 1.0 + rand() * 2.3;
    // Sink firmly into terrain so undersides never expose a gap
    dummy.position.set(x, h - sy * 0.72, z);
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

  // Alpha-cut botanical foliage materials
  const cedarNearMat = new THREE.MeshStandardMaterial({
    map: textures.cedarFoliage,
    alphaTest: 0.36,
    side: THREE.DoubleSide,
    roughness: 0.84,
    metalness: 0.0,
  });
  const cedarFarMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    roughness: 0.9,
  });

  const mapleNearMat = new THREE.MeshStandardMaterial({
    map: textures.mapleFoliage,
    alphaTest: 0.38,
    side: THREE.DoubleSide,
    roughness: 0.8,
  });
  // Shared sun uniforms for lightweight subsurface scattering (SSS) translucency
  const sssUniforms = {
    uSunDir: { value: new THREE.Vector3(-0.7, 0.42, -0.58).normalize() },
    uSunColor: { value: new THREE.Color(0xffd6a5) },
  };

  function applySubsurfaceScattering(mat, strength = 0.58, swayTimeUniform = null) {
    mat.onBeforeCompile = (shader) => {
      shader.uniforms.uSunDir = sssUniforms.uSunDir;
      shader.uniforms.uSunColor = sssUniforms.uSunColor;
      if (swayTimeUniform) shader.uniforms.uTime = swayTimeUniform;

      if (swayTimeUniform) {
        shader.vertexShader = shader.vertexShader
          .replace('#include <common>', `#include <common>\nuniform float uTime;`)
          .replace(
            '#include <begin_vertex>',
            `#include <begin_vertex>
            float tipWeight = clamp(position.y / 1.05, 0.0, 1.0);
            tipWeight = tipWeight * tipWeight;
            vec3 instPos = vec3(instanceMatrix[3][0], instanceMatrix[3][1], instanceMatrix[3][2]);
            float phase = instPos.x * 0.19 + instPos.z * 0.15;
            transformed.x += sin(uTime * 1.6 + phase) * 0.12 * tipWeight;
            transformed.z += cos(uTime * 1.3 + phase * 0.8) * 0.08 * tipWeight;`
          );
      }

      shader.fragmentShader = shader.fragmentShader
        .replace(
          '#include <common>',
          `#include <common>
          uniform vec3 uSunDir;
          uniform vec3 uSunColor;`
        )
        .replace(
          '#include <lights_fragment_end>',
          `#include <lights_fragment_end>
          // Lightweight backlit subsurface scattering so sunlight glows softly through petals
          vec3 sssL = normalize((viewMatrix * vec4(uSunDir, 0.0)).xyz);
          vec3 sssV = normalize(vViewPosition);
          float sssBack = pow(clamp(dot(sssV, -sssL), 0.0, 1.0), 2.8);
          float sssWrap = clamp(dot(normal, sssL) * 0.5 + 0.5, 0.0, 1.0);
          totalEmissiveRadiance += diffuseColor.rgb * uSunColor * (sssBack * 0.95 + sssWrap * 0.18) * ${strength.toFixed(2)};`
        );
    };
  }

  const ginkgoNearMat = new THREE.MeshStandardMaterial({
    map: textures.ginkgoFoliage,
    alphaTest: 0.38,
    side: THREE.DoubleSide,
    roughness: 0.78,
  });
  const sakuraNearMat = new THREE.MeshStandardMaterial({
    map: textures.sakuraFoliage,
    alphaTest: 0.36,
    side: THREE.DoubleSide,
    roughness: 0.72,
  });
  applySubsurfaceScattering(sakuraNearMat, 0.62);
  const broadleafFarMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    roughness: 0.88,
  });

  // Tier-2 ultra-lightweight alpha-cut Cross-Billboard Impostor materials for distant ridges
  const cedarImpostorMat = new THREE.MeshStandardMaterial({
    map: textures.treeImpostors.cedar,
    alphaTest: 0.36,
    side: THREE.DoubleSide,
    roughness: 0.9,
  });
  const broadleafImpostorMat = new THREE.MeshStandardMaterial({
    map: textures.treeImpostors.broadleaf,
    alphaTest: 0.36,
    side: THREE.DoubleSide,
    roughness: 0.88,
  });

  // Build & quantize reusable merged geometries for Near (Tier 0), Mid (Tier 1), and Billboard Impostor (Tier 2)
  const cedarTrunkGeo = new THREE.CylinderGeometry(0.14, 0.4, 8.8, 6);
  cedarTrunkGeo.translate(0, 4.4, 0);
  quantizeGeometry(cedarTrunkGeo);
  const cedarNearGeo = quantizeGeometry(createCedarNeedleCardsGeo());
  const cedarFarGeo = quantizeGeometry(createCedarFarLodGeo());
  const cedarImpostorGeo = quantizeGeometry(createTreeImpostorGeo(6.8, 13.8));

  const broadleafTrunkGeo = quantizeGeometry(createBroadleafTrunkGeo());
  const broadleafNearGeo = quantizeGeometry(createBroadleafCardsGeo());
  const broadleafFarGeo = quantizeGeometry(createBroadleafFarLodGeo());
  const broadleafImpostorGeo = quantizeGeometry(createTreeImpostorGeo(6.4, 8.4));

  // Build 4x4 spatial LOD sector buckets with real Frustum & Terrain-Ridge Occlusion Culling
  const culler = new VisibilityCuller(world);
  const lodSectors = [];
  const halfWorld = WORLD_SIZE / 2;
  const cellSize = WORLD_SIZE / LOD_GRID;

  function buildSectorLOD(transforms, trunkGeo, nearGeo, nearMat, farGeo, farMat, impGeo, impMat, palette) {
    const buckets = new Map();
    for (const item of transforms) {
      const gx = Math.max(0, Math.min(LOD_GRID - 1, Math.floor((item.x + halfWorld) / cellSize)));
      const gz = Math.max(0, Math.min(LOD_GRID - 1, Math.floor((item.z + halfWorld) / cellSize)));
      const k = `${gx},${gz}`;
      let arr = buckets.get(k);
      if (!arr) {
        arr = {
          gx,
          gz,
          cx: -halfWorld + (gx + 0.5) * cellSize,
          cz: -halfWorld + (gz + 0.5) * cellSize,
          minY: Infinity,
          maxY: -Infinity,
          items: [],
        };
        buckets.set(k, arr);
      }
      const py = item.matrix.elements[13];
      if (py < arr.minY) arr.minY = py;
      if (py + 16 > arr.maxY) arr.maxY = py + 16;
      arr.items.push(item);
    }

    const col = new THREE.Color();
    for (const b of buckets.values()) {
      const n = b.items.length;

      const trunkInst = new THREE.InstancedMesh(trunkGeo, trunkMat, n);
      const nearInst = new THREE.InstancedMesh(nearGeo, nearMat, n);
      const farInst = new THREE.InstancedMesh(farGeo, farMat, n);
      const impInst = new THREE.InstancedMesh(impGeo, impMat, n);

      b.items.forEach((item, i) => {
        trunkInst.setMatrixAt(i, item.matrix);
        nearInst.setMatrixAt(i, item.matrix);
        farInst.setMatrixAt(i, item.matrix);
        impInst.setMatrixAt(i, item.matrix);

        col.setHex(palette[Math.floor(item.colorSeed * palette.length) % palette.length]);
        col.offsetHSL((item.colorSeed - 0.5) * 0.03, 0, (item.colorSeed - 0.5) * 0.06);
        nearInst.setColorAt(i, col);
        col.multiplyScalar(0.92);
        farInst.setColorAt(i, col);
        impInst.setColorAt(i, col);
      });

      // Enable hardware frustum culling using accurately computed instanced bounding spheres
      for (const inst of [trunkInst, nearInst, farInst, impInst]) {
        inst.computeBoundingSphere();
        inst.frustumCulled = true;
      }

      trunkInst.castShadow = true;
      trunkInst.receiveShadow = true;
      nearInst.castShadow = true;
      nearInst.receiveShadow = true;
      farInst.castShadow = false;
      farInst.receiveShadow = true;
      impInst.castShadow = false;
      impInst.receiveShadow = false;

      nearInst.visible = true;
      farInst.visible = false;
      impInst.visible = false;

      group.add(trunkInst);
      group.add(nearInst);
      group.add(farInst);
      group.add(impInst);

      const cy = (b.minY + b.maxY) * 0.5;
      const radius = Math.hypot(cellSize * 0.72, (b.maxY - b.minY) * 0.5) + 12;

      lodSectors.push({
        cx: b.cx,
        cy,
        cz: b.cz,
        topY: b.maxY,
        radius,
        trunkInst,
        nearInst,
        farInst,
        impInst,
        tier: 0, // 0 = near alpha-cut, 1 = mid silhouette, 2 = billboard impostor
      });
    }
  }

  buildSectorLOD(
    cedarTransforms,
    cedarTrunkGeo,
    cedarNearGeo,
    cedarNearMat,
    cedarFarGeo,
    cedarFarMat,
    cedarImpostorGeo,
    cedarImpostorMat,
    [0x2b5031, 0x355e38, 0x24422a, 0x3c663c]
  );

  buildSectorLOD(
    mapleTransforms,
    broadleafTrunkGeo,
    broadleafNearGeo,
    mapleNearMat,
    broadleafFarGeo,
    broadleafFarMat,
    broadleafImpostorGeo,
    broadleafImpostorMat,
    [0xc93d26, 0xe05528, 0xd4712a, 0xa82e24, 0xeb8230]
  );

  buildSectorLOD(
    ginkgoTransforms,
    broadleafTrunkGeo,
    broadleafNearGeo,
    ginkgoNearMat,
    broadleafFarGeo,
    broadleafFarMat,
    broadleafImpostorGeo,
    broadleafImpostorMat,
    [0xe4b534, 0xd69f26, 0xf2c849, 0xc49222]
  );

  // Cherry blossom (Sakura) trees with backlit subsurface scattering translucency
  buildSectorLOD(
    sakuraTransforms,
    broadleafTrunkGeo,
    broadleafNearGeo,
    sakuraNearMat,
    broadleafFarGeo,
    broadleafFarMat,
    broadleafImpostorGeo,
    broadleafImpostorMat,
    [0xf8cad6, 0xfde2e8, 0xf2b2c4, 0xffeef2]
  );

  // Mossy basalt boulders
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
    rockInst.computeBoundingSphere();
    rockInst.frustumCulled = false;
    group.add(rockInst);
  }

  // Roadside shrubs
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
    shrubInst.computeBoundingSphere();
    shrubInst.frustumCulled = false;
    group.add(shrubInst);
  }

  // Instanced grass tufts strictly near the road verges & village terrace (never on paved road)
  const grassTransforms = [];
  const roadSamples = world.roadSamples;
  const upVec = new THREE.Vector3(0, 1, 0);

  // Sample densely along road shoulders (both sides, keeping clear of asphalt & bridge)
  for (let i = 0; i < roadSamples.length; i++) {
    const s = roadSamples[i];
    if (s.isBridge) continue;
    const tangent = new THREE.Vector3(s.tx, s.ty, s.tz).normalize();
    const right = new THREE.Vector3().crossVectors(tangent, upVec).normalize();
    for (const side of [-1, 1]) {
      for (let k = 0; k < 2; k++) {
        const out = ROAD_HALF_WIDTH + 1.85 + rand() * 11.5;
        const along = (rand() - 0.5) * 4.5;
        const gx = s.x + right.x * side * out + tangent.x * along;
        const gz = s.z + right.z * side * out + tangent.z * along;
        const rInfo = world.getRoadInfo(gx, gz);
        if (rInfo.dist < ROAD_HALF_WIDTH + 1.45 || rInfo.isBridge) continue;
        const gy = world.getHeightAt(gx, gz);
        if (gy < WATER_LEVEL + 0.45) continue;
        if (1.0 - world.getNormalAt(gx, gz).y > 0.42) continue;

        const sc = 0.72 + rand() * 0.75;
        dummy.position.set(gx, gy - 0.06, gz);
        dummy.rotation.set(0, rand() * Math.PI * 2, 0);
        dummy.scale.set(sc, sc * (0.85 + rand() * 0.45), sc);
        dummy.updateMatrix();
        grassTransforms.push(dummy.matrix.clone());
      }
    }
  }

  // Extra village meadow tufts around houses & plaza (strictly off the road)
  for (let i = 0; i < 650; i++) {
    const a = rand() * Math.PI * 2;
    const r = Math.sqrt(rand()) * 42;
    const gx = VILLAGE_CENTER.x + Math.cos(a) * r;
    const gz = VILLAGE_CENTER.y + Math.sin(a) * r;
    const rInfo = world.getRoadInfo(gx, gz);
    if (rInfo.dist < ROAD_HALF_WIDTH + 1.65 || rInfo.isBridge) continue;
    const gy = world.getHeightAt(gx, gz);
    if (gy < WATER_LEVEL + 0.45) continue;

    const sc = 0.68 + rand() * 0.7;
    dummy.position.set(gx, gy - 0.06, gz);
    dummy.rotation.set(0, rand() * Math.PI * 2, 0);
    dummy.scale.set(sc, sc * (0.8 + rand() * 0.4), sc);
    dummy.updateMatrix();
    grassTransforms.push(dummy.matrix.clone());
  }

  const grassUniforms = { uTime: { value: 0 } };
  if (grassTransforms.length > 0) {
    const grassGeo = createGrassTuftGeo();
    const grassMat = new THREE.MeshStandardMaterial({
      map: textures.grassCard,
      alphaTest: 0.38,
      color: 0xffffff,
      roughness: 0.88,
      metalness: 0.0,
      side: THREE.DoubleSide,
    });
    grassMat.onBeforeCompile = (shader) => {
      shader.uniforms.uTime = grassUniforms.uTime;
      shader.vertexShader = shader.vertexShader
        .replace(
          '#include <common>',
          `#include <common>
          uniform float uTime;`
        )
        .replace(
          '#include <begin_vertex>',
          `#include <begin_vertex>
          float tipWeight = clamp(position.y / 1.05, 0.0, 1.0);
          tipWeight = tipWeight * tipWeight;
          vec3 instPos = vec3(instanceMatrix[3][0], instanceMatrix[3][1], instanceMatrix[3][2]);
          float phase = instPos.x * 0.17 + instPos.z * 0.13;
          float swayX = sin(uTime * 1.65 + phase) * 0.16 + sin(uTime * 2.8 + phase * 1.9) * 0.05;
          float swayZ = cos(uTime * 1.35 + phase * 0.75) * 0.10;
          transformed.x += swayX * tipWeight;
          transformed.z += swayZ * tipWeight;`
        );
    };

    const grassInst = new THREE.InstancedMesh(grassGeo, grassMat, grassTransforms.length);
    const col = new THREE.Color();
    // Rich varied autumn-valley hues blending naturally with the terrain moss & dry grass
    const gPalette = [0x6f8b42, 0x829448, 0x9c964c, 0x5c7a38, 0xb09f56, 0x77893e];
    grassTransforms.forEach((m, i) => {
      grassInst.setMatrixAt(i, m);
      col.setHex(gPalette[Math.floor(rand() * gPalette.length)]);
      col.offsetHSL((rand() - 0.5) * 0.03, (rand() - 0.5) * 0.06, (rand() - 0.5) * 0.08);
      grassInst.setColorAt(i, col);
    });
    grassInst.receiveShadow = true;
    grassInst.castShadow = false;
    grassInst.computeBoundingSphere();
    grassInst.frustumCulled = false;
    group.add(grassInst);
  }

  // Instanced wildflower patches with lightweight backlit subsurface scattering (kept off road/bridge)
  const flowerTransforms = [];
  for (let i = 0; i < roadSamples.length; i++) {
    const s = roadSamples[i];
    if (s.isBridge) continue;
    if (rand() > 0.55) continue;
    const tangent = new THREE.Vector3(s.tx, s.ty, s.tz).normalize();
    const right = new THREE.Vector3().crossVectors(tangent, upVec).normalize();
    const side = rand() < 0.5 ? -1 : 1;
    const out = ROAD_HALF_WIDTH + 2.2 + rand() * 10.5;
    const fx = s.x + right.x * side * out;
    const fz = s.z + right.z * side * out;
    const rInfo = world.getRoadInfo(fx, fz);
    if (rInfo.dist < ROAD_HALF_WIDTH + 1.65 || rInfo.isBridge) continue;
    const fy = world.getHeightAt(fx, fz);
    if (fy < WATER_LEVEL + 0.5 || 1.0 - world.getNormalAt(fx, fz).y > 0.36) continue;
    const sc = 0.8 + rand() * 0.68;
    dummy.position.set(fx, fy - 0.05, fz);
    dummy.rotation.set(0, rand() * Math.PI * 2, 0);
    dummy.scale.set(sc, sc * (0.85 + rand() * 0.35), sc);
    dummy.updateMatrix();
    flowerTransforms.push(dummy.matrix.clone());
  }
  // Extra blooming wildflower clusters around the village plaza & pagoda hillside
  for (let i = 0; i < 320; i++) {
    const a = rand() * Math.PI * 2;
    const r = Math.sqrt(rand()) * 44;
    const fx = VILLAGE_CENTER.x + Math.cos(a) * r;
    const fz = VILLAGE_CENTER.y + Math.sin(a) * r;
    const rInfo = world.getRoadInfo(fx, fz);
    if (rInfo.dist < ROAD_HALF_WIDTH + 1.85 || rInfo.isBridge) continue;
    const fy = world.getHeightAt(fx, fz);
    if (fy < WATER_LEVEL + 0.5) continue;
    const sc = 0.82 + rand() * 0.65;
    dummy.position.set(fx, fy - 0.05, fz);
    dummy.rotation.set(0, rand() * Math.PI * 2, 0);
    dummy.scale.set(sc, sc * (0.85 + rand() * 0.35), sc);
    dummy.updateMatrix();
    flowerTransforms.push(dummy.matrix.clone());
  }
  if (flowerTransforms.length > 0) {
    const flowerGeo = createGrassTuftGeo();
    const flowerMat = new THREE.MeshStandardMaterial({
      map: textures.flowerCard,
      alphaTest: 0.38,
      color: 0xffffff,
      roughness: 0.72,
      side: THREE.DoubleSide,
    });
    applySubsurfaceScattering(flowerMat, 0.56, grassUniforms.uTime);
    const flowerInst = new THREE.InstancedMesh(flowerGeo, flowerMat, flowerTransforms.length);
    const fCol = new THREE.Color();
    const fTint = [0xffffff, 0xffeef2, 0xfff6dc, 0xf7e8ff];
    flowerTransforms.forEach((m, i) => {
      flowerInst.setMatrixAt(i, m);
      fCol.setHex(fTint[i % fTint.length]);
      flowerInst.setColorAt(i, fCol);
    });
    flowerInst.receiveShadow = true;
    flowerInst.castShadow = false;
    flowerInst.computeBoundingSphere();
    flowerInst.frustumCulled = false;
    group.add(flowerInst);
  }

  // Subtle drifting autumn maple leaves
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
  // Soft circular falling autumn leaf sprite (prevents giant orange squares near camera!)
  const leafCanvas = document.createElement('canvas');
  leafCanvas.width = 64;
  leafCanvas.height = 64;
  const lCtx = leafCanvas.getContext('2d');
  const lGrad = lCtx.createRadialGradient(32, 32, 2, 32, 32, 28);
  lGrad.addColorStop(0.0, 'rgba(255, 168, 92, 0.95)');
  lGrad.addColorStop(0.45, 'rgba(232, 108, 48, 0.75)');
  lGrad.addColorStop(1.0, 'rgba(210, 72, 36, 0.0)');
  lCtx.fillStyle = lGrad;
  lCtx.beginPath();
  lCtx.arc(32, 32, 28, 0, Math.PI * 2);
  lCtx.fill();
  const leafTex = new THREE.CanvasTexture(leafCanvas);
  leafTex.colorSpace = THREE.SRGBColorSpace;

  const leafMat = new THREE.PointsMaterial({
    map: leafTex,
    color: 0xffffff,
    size: 0.42,
    transparent: true,
    opacity: 0.72,
    depthWrite: false,
    alphaTest: 0.02,
    sizeAttenuation: true,
  });
  leafMat.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader.replace(
      'gl_PointSize = size * ( scale / - mvPosition.z );',
      'gl_PointSize = min( size * ( scale / - mvPosition.z ), 10.0 );'
    );
  };
  const leafPoints = new THREE.Points(leafGeo, leafMat);
  group.add(leafPoints);

  function updateLOD(camera) {
    if (!camera) return;
    const cameraPos = camera.position;
    culler.beginFrame(camera);

    let nearCount = 0;
    let midCount = 0;
    let impCount = 0;

    for (let i = 0; i < lodSectors.length; i++) {
      const s = lodSectors[i];

      // 1. Frustum + Terrain-Ridge Horizon Occlusion Culling
      const vis = culler.isVisible(cameraPos, s.cx, s.cy, s.cz, s.radius, s.topY);
      if (!vis) {
        s.trunkInst.visible = false;
        s.nearInst.visible = false;
        s.farInst.visible = false;
        s.impInst.visible = false;
        continue;
      }

      // 2. 3-Tier Distance LOD with Hysteresis (0: Alpha-Cut Foliage, 1: Mid Proxy, 2: Billboard Impostor)
      const dist = Math.hypot(cameraPos.x - s.cx, cameraPos.z - s.cz);
      let nextTier = s.tier;
      if (s.tier === 0) {
        if (dist > LOD_IMPOSTOR_DIST + LOD_HYSTERESIS) nextTier = 2;
        else if (dist > LOD_NEAR_DIST + LOD_HYSTERESIS) nextTier = 1;
      } else if (s.tier === 1) {
        if (dist < LOD_NEAR_DIST - LOD_HYSTERESIS) nextTier = 0;
        else if (dist > LOD_IMPOSTOR_DIST + LOD_HYSTERESIS) nextTier = 2;
      } else {
        if (dist < LOD_NEAR_DIST - LOD_HYSTERESIS) nextTier = 0;
        else if (dist < LOD_IMPOSTOR_DIST - LOD_HYSTERESIS) nextTier = 1;
      }
      s.tier = nextTier;

      // Impostor sprite already includes trunk -> saves an entire draw call on distant sectors!
      s.trunkInst.visible = nextTier !== 2;
      s.nearInst.visible = nextTier === 0;
      s.farInst.visible = nextTier === 1;
      s.impInst.visible = nextTier === 2;

      if (nextTier === 0) nearCount++;
      else if (nextTier === 1) midCount++;
      else impCount++;
    }
    return { nearSectors: nearCount, midSectors: midCount, impostorSectors: impCount, culling: culler.stats };
  }

  return {
    group,
    stats: {
      cedars: cedarTransforms.length,
      maples: mapleTransforms.length,
      ginkgos: ginkgoTransforms.length,
      sakuras: sakuraTransforms.length,
      flowers: flowerTransforms.length,
      rocks: rockTransforms.length,
      grassTufts: grassTransforms.length,
      lodSectors: lodSectors.length,
    },
    getCullingStats: () => ({ ...culler.stats }),
    setSun(dir, color) {
      sssUniforms.uSunDir.value.copy(dir);
      sssUniforms.uSunColor.value.copy(color);
    },
    update(dt, elapsed, camera) {
      if (camera) updateLOD(camera);
      grassUniforms.uTime.value = elapsed;

      const p = leafGeo.attributes.position.array;
      for (let i = 0; i < leafCount; i++) {
        const v = leafVel[i];
        p[i * 3] += (v.vx + Math.sin(elapsed * 0.9 + v.phase) * 0.6) * dt;
        p[i * 3 + 1] += v.vy * dt;
        p[i * 3 + 2] += (v.vz + Math.cos(elapsed * 0.7 + v.phase) * 0.5) * dt;
        if (p[i * 3 + 1] < WATER_LEVEL + 1 || p[i * 3] > 140) {
          p[i * 3] = -130 + ((i * 19.3) % 240);
          p[i * 3 + 1] = 44 + ((i * 3.7) % 18);
          p[i * 3 + 2] = -120 + ((i * 23.1) % 240);
        }
      }
      leafGeo.attributes.position.needsUpdate = true;
    },
  };
}

// Layered spiral of alpha-cut needle bough fan cards forming a feathery Japanese Cedar (Sugi)
function createCedarNeedleCardsGeo() {
  const parts = [];
  const tiers = [
    { y: 4.1, r: 3.3, h: 4.4, count: 4, tilt: 0.92 },
    { y: 6.4, r: 2.8, h: 4.1, count: 4, tilt: 0.85 },
    { y: 8.6, r: 2.1, h: 3.6, count: 4, tilt: 0.76 },
    { y: 10.6, r: 1.5, h: 3.2, count: 3, tilt: 0.62 },
  ];

  tiers.forEach((t, ti) => {
    for (let i = 0; i < t.count; i++) {
      const card = new THREE.PlaneGeometry(t.r * 1.45, t.h);
      // Anchor pivot at base of bough spray
      card.translate(0, t.h * 0.48, 0);
      card.rotateX(t.tilt);
      const yaw = (i / t.count) * Math.PI * 2 + ti * 0.78;
      card.rotateY(yaw);
      card.translate(0, t.y, 0);
      parts.push(card);
    }
  });

  // Upright spire crown cross
  for (let i = 0; i < 2; i++) {
    const top = new THREE.PlaneGeometry(2.1, 3.6);
    top.translate(0, 12.6, 0);
    top.rotateY(i * (Math.PI / 2) + 0.35);
    parts.push(top);
  }

  return mergeGeometries(parts, false);
}

function createCedarFarLodGeo() {
  const c1 = new THREE.ConeGeometry(2.9, 6.2, 6);
  c1.translate(0, 5.6, 0);
  const c2 = new THREE.ConeGeometry(2.1, 5.6, 6);
  c2.translate(0, 9.2, 0);
  return mergeGeometries([c1, c2], false);
}

function createBroadleafTrunkGeo() {
  const trunk = new THREE.CylinderGeometry(0.14, 0.32, 4.4, 6);
  trunk.translate(0, 2.2, 0);
  const limb1 = new THREE.CylinderGeometry(0.08, 0.14, 2.5, 5);
  limb1.translate(0, 1.25, 0);
  limb1.rotateZ(0.55);
  limb1.translate(0, 3.1, 0);
  const limb2 = new THREE.CylinderGeometry(0.08, 0.14, 2.4, 5);
  limb2.translate(0, 1.2, 0);
  limb2.rotateZ(-0.52);
  limb2.rotateY(1.2);
  limb2.translate(0, 3.3, 0);
  return mergeGeometries([trunk, limb1, limb2], false);
}

// Intersecting angled alpha-cut leaf sprig cards for feathery sunlit Maple / Ginkgo crowns
function createBroadleafCardsGeo() {
  const parts = [];
  const cards = [
    { w: 4.8, h: 4.4, rx: 0.15, ry: 0.0, rz: 0.1, oy: 5.3, ox: 0.0, oz: 0.0 },
    { w: 4.8, h: 4.4, rx: -0.18, ry: 1.05, rz: -0.1, oy: 5.2, ox: 0.25, oz: 0.15 },
    { w: 4.6, h: 4.2, rx: 0.22, ry: 2.1, rz: 0.12, oy: 5.1, ox: -0.2, oz: -0.2 },
    { w: 3.9, h: 3.6, rx: 0.95, ry: 0.5, rz: 0.0, oy: 6.1, ox: 0.65, oz: 0.35 },
    { w: 3.9, h: 3.6, rx: -0.88, ry: 2.2, rz: 0.1, oy: 5.9, ox: -0.65, oz: -0.3 },
    { w: 3.7, h: 3.4, rx: 0.55, ry: 1.5, rz: -0.2, oy: 4.5, ox: 0.95, oz: -0.45 },
    { w: 3.7, h: 3.4, rx: -0.5, ry: 0.3, rz: 0.2, oy: 4.45, ox: -0.9, oz: 0.5 },
  ];

  for (const c of cards) {
    const p = new THREE.PlaneGeometry(c.w, c.h);
    p.rotateX(c.rx);
    p.rotateY(c.ry);
    p.rotateZ(c.rz);
    p.translate(c.ox, c.oy, c.oz);
    parts.push(p);
  }
  return mergeGeometries(parts, false);
}

function createBroadleafFarLodGeo() {
  const b1 = new THREE.IcosahedronGeometry(2.35, 0);
  b1.scale(1.18, 0.72, 1.12);
  b1.translate(0, 5.1, 0);
  const b2 = new THREE.IcosahedronGeometry(1.65, 0);
  b2.scale(1.1, 0.68, 1.05);
  b2.translate(1.1, 4.5, 0.4);
  return mergeGeometries([b1, b2], false);
}

// 3 crossed alpha-cut curved grass clump cards merged into a single lightweight instanced mesh
function createGrassTuftGeo() {
  const cards = [];
  for (let i = 0; i < 3; i++) {
    const yaw = (i / 3) * Math.PI + 0.18;
    const h = 1.0 + (i === 1 ? 0.14 : 0.0);
    const geo = new THREE.PlaneGeometry(1.55, h, 1, 3);
    // Shift base cleanly to y = 0 and give a gentle organic outward arch
    const pos = geo.attributes.position;
    for (let v = 0; v < pos.count; v++) {
      const vy = pos.getY(v) + h * 0.5;
      const t = vy / h;
      pos.setY(v, vy);
      pos.setZ(v, t * t * 0.16);
    }
    geo.computeVertexNormals();
    geo.rotateY(yaw);
    cards.push(geo);
  }
  return mergeGeometries(cards, false);
}

// Ultra-lightweight 2-card crossed Billboard Impostor geometry (4 tris total per distant tree!)
function createTreeImpostorGeo(width, height) {
  const p1 = new THREE.PlaneGeometry(width, height);
  p1.translate(0, height * 0.48, 0);
  const p2 = new THREE.PlaneGeometry(width, height);
  p2.translate(0, height * 0.48, 0);
  p2.rotateY(Math.PI / 2);
  return mergeGeometries([p1, p2], false);
}
