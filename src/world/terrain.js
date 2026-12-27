import * as THREE from 'three';
import { clamp, fbm2D, ridged2D, lerp, smoothstep } from './math.js';

export const WATER_LEVEL = 4.0;
export const WORLD_SIZE = 740;
export const ROAD_HALF_WIDTH = 5.4; // 10.8m wide two-lane Japanese mountain touge
export const VILLAGE_CENTER = new THREE.Vector2(-82, 54);
export const BRIDGE_CENTER = new THREE.Vector2(-24, -66);

// Hand-crafted Forza Horizon-inspired closed touge loop:
// - Lakeside straight passing the traditional village
// - Sweep north over the scenic cove stone arch bridge
// - Climbing alpine pass to the panoramic crest overlook (torii landmark)
// - Dramatic eastern ridge hairpin switchbacks (touge descent)
// - Sweeping southern pine forest S-curve back to the village
const ROAD_CONTROL_POINTS = [
  // Village high street (south-west terrace)
  [-102, 18, 92],
  [-86, 12.2, 62],
  [-62, 10.6, 32],
  [-58, 9.8, -8],
  // Scenic bridge crossing north cove inlet
  [-48, 9.8, -42],
  [-24, 11.4, -66], // Bridge apex over water inlet
  [4, 11.8, -88],
  // Climbing toward the alpine overlook
  [-18, 22.0, -130],
  [22, 34.5, -158],
  [74, 42.0, -150], // Crest Overlook (grand view of lake, village, & Mt. Fuji!)
  [124, 38.0, -124],
  // Eastern touge hairpin switchbacks
  [164, 31.0, -82],
  [172, 26.0, -34],
  [122, 22.0, -12], // Switchback 1 inner apex
  [128, 19.5, 32],
  [180, 18.0, 68],  // Switchback 2 outer sweep
  [152, 14.5, 118],
  // Southern forest fast sweep back to village
  [92, 12.2, 146],
  [24, 11.2, 152],
  [-38, 12.5, 142],
  [-84, 14.0, 122],
];

export function createRoadCurve() {
  const pts = ROAD_CONTROL_POINTS.map(([x, y, z]) => new THREE.Vector3(x, y, z));
  return new THREE.CatmullRomCurve3(pts, true, 'catmullrom', 0.48);
}

// Fast spatial lookup grid for distance-to-road queries
function buildRoadLookup(curve, sampleCount = 480) {
  const samples = [];
  for (let i = 0; i < sampleCount; i++) {
    const t = i / sampleCount;
    const p = curve.getPointAt(t);
    const tangent = curve.getTangentAt(t).normalize();
    const isBridge = Math.hypot(p.x - BRIDGE_CENTER.x, p.z - BRIDGE_CENTER.y) < 22;
    samples.push({ x: p.x, y: p.y, z: p.z, t, tx: tangent.x, ty: tangent.y, tz: tangent.z, isBridge });
  }

  const cellSize = 18;
  const grid = new Map();
  const key = (cx, cz) => `${cx},${cz}`;

  for (let i = 0; i < samples.length; i++) {
    const s = samples[i];
    const minX = Math.floor((s.x - 28) / cellSize);
    const maxX = Math.floor((s.x + 28) / cellSize);
    const minZ = Math.floor((s.z - 28) / cellSize);
    const maxZ = Math.floor((s.z + 28) / cellSize);
    for (let cx = minX; cx <= maxX; cx++) {
      for (let cz = minZ; cz <= maxZ; cz++) {
        const k = key(cx, cz);
        let arr = grid.get(k);
        if (!arr) {
          arr = [];
          grid.set(k, arr);
        }
        arr.push(i);
      }
    }
  }

  function query(x, z) {
    const cx = Math.floor(x / cellSize);
    const cz = Math.floor(z / cellSize);
    const bucket = grid.get(key(cx, cz));
    if (!bucket) return { dist: 999, y: 0, t: 0, isBridge: false, sample: null };

    let bestDistSq = Infinity;
    let best = null;
    for (let i = 0; i < bucket.length; i++) {
      const s = samples[bucket[i]];
      const dx = x - s.x;
      const dz = z - s.z;
      const dSq = dx * dx + dz * dz;
      if (dSq < bestDistSq) {
        bestDistSq = dSq;
        best = s;
      }
    }
    return {
      dist: Math.sqrt(bestDistSq),
      y: best.y,
      t: best.t,
      isBridge: best.isBridge,
      sample: best,
    };
  }

  return { samples, query };
}

export function createWorldHeightSystem() {
  const roadCurve = createRoadCurve();
  const roadLookup = buildRoadLookup(roadCurve, 520);

  // Raw organic valley shape before road grading
  function getBaseHeight(x, z) {
    const distFromCenter = Math.hypot(x, z);

    // 1. Caldera basin: low central lake bowl rising into sweeping mountain walls
    const rimRise = smoothstep(78, 310, distFromCenter) * 98;
    const outerPeak = smoothstep(210, 390, distFromCenter) * 65;

    // 2. Multi-scale mountain ridge noise
    const macroNoise = fbm2D(x * 0.0042 + 12.3, z * 0.0042 - 7.1, 5);
    const ridgeNoise = ridged2D(x * 0.0068 - 4.2, z * 0.0068 + 9.4, 4);
    const detailNoise = fbm2D(x * 0.025, z * 0.025, 3);

    let h = 11.0 + (macroNoise - 0.45) * 32.0 + rimRise * (0.65 + ridgeNoise * 0.85) + outerPeak * ridgeNoise + (detailNoise - 0.5) * 2.4;

    // 3. Carve organic central caldera lake
    const lakeWarpX = (fbm2D(x * 0.015 + 3.1, z * 0.015, 3) - 0.5) * 26;
    const lakeWarpZ = (fbm2D(x * 0.015, z * 0.015 + 8.4, 3) - 0.5) * 24;
    const lx = (x - 2 + lakeWarpX) / 68;
    const lz = (z - 12 + lakeWarpZ) / 62;
    const lakeDist = Math.hypot(lx, lz);
    const lakeMask = 1.0 - smoothstep(0.45, 1.24, lakeDist);
    h = lerp(h, -4.8 + detailNoise * 1.4, lakeMask);

    // 4. Carve scenic north-west cove inlet under the stone arch bridge
    const inletDist = Math.hypot((x - BRIDGE_CENTER.x) / 28, (z - BRIDGE_CENTER.y) / 36);
    const inletMask = 1.0 - smoothstep(0.28, 1.05, inletDist);
    h = lerp(h, -2.5, inletMask * 0.92);

    // 5. Flatten a gentle terraced plateau for the Japanese village on the southwest shore
    const vx = (x - VILLAGE_CENTER.x) / 36;
    const vz = (z - VILLAGE_CENTER.y) / 34;
    const villageDist = Math.hypot(vx, vz);
    const villageMask = 1.0 - smoothstep(0.48, 1.12, villageDist);
    h = lerp(h, 8.2 + (detailNoise - 0.5) * 0.45, villageMask * 0.92);

    // 6. Sculpt a prominent shrine knoll just behind the village
    const knollDist = Math.hypot((x - (-116)) / 24, (z - 36) / 24);
    const knollMask = 1.0 - smoothstep(0.0, 1.0, knollDist);
    h += knollMask * knollMask * 14.5;

    // 7. Carve a slight dramatic notch in the northwest horizon so the distant Fuji peak reads cleanly
    const notchAngle = Math.atan2(x, z);
    const nwDiff = Math.abs(Math.atan2(Math.sin(notchAngle - (-2.38)), Math.cos(notchAngle - (-2.38))));
    const notchMask = (1.0 - smoothstep(0.0, 0.48, nwDiff)) * smoothstep(190, 320, distFromCenter);
    h -= notchMask * 44;

    return h;
  }

  function getHeightAt(x, z) {
    let h = getBaseHeight(x, z);
    const info = roadLookup.query(x, z);

    // Keep the road corridor smoothly graded, except directly over the bridge span
    // where water flows cleanly underneath the arch!
    if (info.dist < 22 && !info.isBridge) {
      const targetY = info.y - 0.12;
      const flatBlend = 1.0 - smoothstep(ROAD_HALF_WIDTH + 1.0, ROAD_HALF_WIDTH + 13.5, info.dist);
      // Slight gentle pull under the roadbed itself so terrain never pokes through asphalt
      const bedFactor = info.dist < ROAD_HALF_WIDTH + 0.6 ? 1.0 : flatBlend;
      h = lerp(h, targetY, bedFactor);
    }

    return h;
  }

  function getRoadInfo(x, z) {
    return roadLookup.query(x, z);
  }

  function getNormalAt(x, z, eps = 0.8) {
    const hl = getHeightAt(x - eps, z);
    const hr = getHeightAt(x + eps, z);
    const hd = getHeightAt(x, z - eps);
    const hu = getHeightAt(x, z + eps);
    return new THREE.Vector3(hl - hr, 2 * eps, hd - hu).normalize();
  }

  return {
    roadCurve,
    roadSamples: roadLookup.samples,
    getHeightAt,
    getBaseHeight,
    getRoadInfo,
    getNormalAt,
  };
}

export function buildTerrainMesh(world, textures) {
  const segments = 240;
  const geo = new THREE.PlaneGeometry(WORLD_SIZE, WORLD_SIZE, segments, segments);
  geo.rotateX(-Math.PI / 2);

  const pos = geo.attributes.position;
  const colors = new Float32Array(pos.count * 3);
  const c = new THREE.Color();

  const colorSand = new THREE.Color(0xb0a082);
  const colorMud = new THREE.Color(0x5c5548);
  const colorGrassLow = new THREE.Color(0x647f45);
  const colorGrassAutumn = new THREE.Color(0x9a8848);
  const colorForestFloor = new THREE.Color(0x4c6138);
  const colorCliff = new THREE.Color(0x6c6b70);
  const colorCliffDark = new THREE.Color(0x4d4c52);
  const colorGravel = new THREE.Color(0x888176);
  const colorSnow = new THREE.Color(0xe6ebf2);

  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const z = pos.getZ(i);
    const y = world.getHeightAt(x, z);
    pos.setY(i, y);
  }

  geo.computeVertexNormals();
  const norm = geo.attributes.normal;

  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const z = pos.getZ(i);
    const y = pos.getY(i);
    const ny = norm.getY(i);
    const slope = 1.0 - clamp(ny, 0, 1);

    const n = fbm2D(x * 0.02 + 5.2, z * 0.02 - 2.9, 3);

    // Base biome grass mix (autumn valley moss + warm dry grass patches)
    c.copy(colorGrassLow).lerp(colorGrassAutumn, smoothstep(0.32, 0.78, n));
    c.lerp(colorForestFloor, smoothstep(14, 48, y) * 0.45);

    // Shoreline pebbles & submerged bed
    if (y < WATER_LEVEL + 2.2) {
      const shore = 1.0 - smoothstep(WATER_LEVEL - 1.5, WATER_LEVEL + 2.2, y);
      c.lerp(colorSand, shore * 0.85);
    }
    if (y < WATER_LEVEL - 0.6) {
      c.lerp(colorMud, smoothstep(WATER_LEVEL - 0.6, WATER_LEVEL - 4.0, y) * 0.7);
    }

    // Steep basalt cliffs
    const rockMask = smoothstep(0.18, 0.42, slope);
    const rockTone = colorCliff.clone().lerp(colorCliffDark, n * 0.6);
    c.lerp(rockTone, rockMask);

    // Road shoulder gravel blend
    const rInfo = world.getRoadInfo(x, z);
    if (!rInfo.isBridge && rInfo.dist < ROAD_HALF_WIDTH + 6.5) {
      const gravelMask = 1.0 - smoothstep(ROAD_HALF_WIDTH, ROAD_HALF_WIDTH + 6.5, rInfo.dist);
      c.lerp(colorGravel, gravelMask * 0.72);
    }

    // High-altitude snow dusting on the highest jagged peaks
    if (y > 112) {
      const snowMask = smoothstep(112, 138, y) * (1.0 - smoothstep(0.35, 0.62, slope));
      c.lerp(colorSnow, snowMask * 0.72);
    }

    colors[i * 3] = c.r;
    colors[i * 3 + 1] = c.g;
    colors[i * 3 + 2] = c.b;
  }

  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));

  const mat = new THREE.MeshStandardMaterial({
    vertexColors: true,
    map: textures.terrainDetail,
    roughness: 0.94,
    metalness: 0.0,
  });

  const mesh = new THREE.Mesh(geo, mat);
  mesh.receiveShadow = true;
  mesh.castShadow = false;
  return mesh;
}

// Distant panoramic outer mountain ring + iconic Mt. Fuji volcanic peak
export function buildDistantMountains() {
  const group = new THREE.Group();

  // Outer silhouette mountain range
  const ringSegs = 128;
  const ringGeo = new THREE.RingGeometry(330, 1080, ringSegs, 14);
  ringGeo.rotateX(-Math.PI / 2);
  const pos = ringGeo.attributes.position;
  const colors = new Float32Array(pos.count * 3);
  const c = new THREE.Color();

  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const z = pos.getZ(i);
    const d = Math.hypot(x, z);
    const radial = smoothstep(330, 760, d) * (1.0 - smoothstep(820, 1080, d));
    const ridge = ridged2D(x * 0.0028 + 1.4, z * 0.0028 - 2.1, 4);
    const base = fbm2D(x * 0.0018, z * 0.0018, 3);
    let y = 18 + radial * (95 + ridge * 195 + base * 60);

    // Keep northwest corridor slightly lower to frame the Fuji cone heroically
    const angle = Math.atan2(x, z);
    const nwDiff = Math.abs(Math.atan2(Math.sin(angle - (-2.38)), Math.cos(angle - (-2.38))));
    if (nwDiff < 0.55) {
      y *= lerp(0.45, 1.0, smoothstep(0.08, 0.55, nwDiff));
    }

    pos.setY(i, y);
    c.setRGB(0.24, 0.28, 0.34).lerp(new THREE.Color(0x6f7c8f), smoothstep(90, 240, y));
    colors[i * 3] = c.r;
    colors[i * 3 + 1] = c.g;
    colors[i * 3 + 2] = c.b;
  }

  ringGeo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  ringGeo.computeVertexNormals();
  const ringMat = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.96,
    metalness: 0.0,
  });
  const ringMesh = new THREE.Mesh(ringGeo, ringMat);
  group.add(ringMesh);

  // Iconic distant snow-capped volcanic peak (inspired by Mt. Fuji)
  const fujiGroup = new THREE.Group();
  const fujiGeo = new THREE.ConeGeometry(440, 345, 72, 24, true);
  const fPos = fujiGeo.attributes.position;
  const fCol = new Float32Array(fPos.count * 3);
  const rockCol = new THREE.Color(0x3a4254);
  const snowCol = new THREE.Color(0xeef1f7);

  for (let i = 0; i < fPos.count; i++) {
    let x = fPos.getX(i);
    let y = fPos.getY(i);
    let z = fPos.getZ(i);

    // Classic concave stratovolcano profile
    const hNorm = clamp((y + 172.5) / 345, 0, 1);
    const flare = Math.pow(1.0 - hNorm, 0.72) / Math.max(0.08, 1.0 - hNorm);
    const scale = lerp(1.0, Math.min(flare, 1.45), 0.42);
    const radialNoise = 0.94 + ridged2D(x * 0.012, z * 0.012, 3) * 0.14;
    if (hNorm > 0.94) {
      // Truncated volcanic crater rim
      y = 172.5 * 0.94 - (hNorm - 0.94) * 32;
      x *= 1.65;
      z *= 1.65;
    } else {
      x *= scale * radialNoise;
      z *= scale * radialNoise;
    }

    fPos.setXYZ(i, x, y, z);

    // Jagged snow line curving down gullies
    const snowJitter = (fbm2D(x * 0.018 + 2.0, z * 0.018 - 1.5, 3) - 0.5) * 0.14;
    const snowMask = smoothstep(0.56 + snowJitter, 0.68 + snowJitter, hNorm);
    c.copy(rockCol).lerp(snowCol, snowMask);
    fCol[i * 3] = c.r;
    fCol[i * 3 + 1] = c.g;
    fCol[i * 3 + 2] = c.b;
  }
  fujiGeo.setAttribute('color', new THREE.BufferAttribute(fCol, 3));
  fujiGeo.computeVertexNormals();

  const fujiMat = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.9,
    metalness: 0.0,
  });
  const fujiMesh = new THREE.Mesh(fujiGeo, fujiMat);
  fujiGroup.add(fujiMesh);
  fujiGroup.position.set(-640, 140, -690);
  group.add(fujiGroup);

  return group;
}
