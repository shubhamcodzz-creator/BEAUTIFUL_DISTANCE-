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
    // Project smoothly onto the nearest road sample tangent so height never steps like stairs
    const dx = x - best.x;
    const dz = z - best.z;
    const hLen = Math.hypot(best.tx, best.tz);
    const smoothY = hLen > 0.0001 ? best.y + ((dx * best.tx + dz * best.tz) / hLen) * (best.ty / hLen) : best.y;
    return {
      dist: Math.sqrt(bestDistSq),
      y: smoothY,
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

    // 2. Multi-scale domain-warped mountain ridge & cliff displacement
    const warpX = (fbm2D(x * 0.0045 + 3.4, z * 0.0045 - 8.2, 3) - 0.5) * 48;
    const warpZ = (fbm2D(x * 0.0045 - 6.1, z * 0.0045 + 4.7, 3) - 0.5) * 48;
    const wx = x + warpX;
    const wz = z + warpZ;

    const macroNoise = fbm2D(x * 0.0042 + 12.3, z * 0.0042 - 7.1, 5);
    const ridgeMain = ridged2D(wx * 0.0068 - 4.2, wz * 0.0068 + 9.4, 5);
    const ridgeSharp = Math.pow(ridgeMain, 1.85);
    const cliffGully = ridged2D(wx * 0.017 + 1.9, wz * 0.017 - 3.6, 4);
    const cragNoise = ridged2D(x * 0.032 - 2.3, z * 0.032 + 5.1, 3);
    const detailNoise = fbm2D(x * 0.025, z * 0.025, 3);

    // Sculpt real knife-edge ridges & steep walls outside the central valley bowl
    const ridgeMask = smoothstep(82, 185, distFromCenter);
    const steepRim = smoothstep(140, 290, distFromCenter);

    let h =
      11.0 +
      (macroNoise - 0.45) * 28.0 +
      rimRise * (0.48 + ridgeSharp * 1.18) +
      outerPeak * (ridgeSharp * 1.15 + cliffGully * 0.42) +
      ridgeMask * (cliffGully * 26.0 - Math.pow(1.0 - cliffGully, 2.2) * 14.0) +
      steepRim * (cragNoise - 0.42) * 18.0 +
      (detailNoise - 0.5) * 2.6;

    // Subtle volcanic rock strata ledges on mid-to-upper cliff flanks
    if (ridgeMask > 0.01 && h > 28) {
      const strataPhase = h * 0.24 + macroNoise * 4.5;
      const strataStep = Math.sin(strataPhase) * 0.65 + Math.sin(strataPhase * 2.1) * 0.22;
      h += strataStep * ridgeMask * smoothstep(28, 65, h) * 3.1;
    }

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

    // Keep the road corridor smoothly graded & soften sheer cliff walls next to the road
    if (info.dist < 30 && !info.isBridge) {
      const targetY = info.y - 0.12;
      const flatBlend = 1.0 - smoothstep(ROAD_HALF_WIDTH + 1.2, ROAD_HALF_WIDTH + 21.5, info.dist);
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

  const colorSand = new THREE.Color(0x9b8b72);
  const colorMud = new THREE.Color(0x4f493f);
  const colorGrassLow = new THREE.Color(0x4d6238);
  const colorGrassAutumn = new THREE.Color(0x7c6f3e);
  const colorForestFloor = new THREE.Color(0x3a4a2d);
  const colorCliff = new THREE.Color(0x565558);
  const colorCliffDark = new THREE.Color(0x3c3b40);
  const colorGravel = new THREE.Color(0x6e685f);
  const colorSnow = new THREE.Color(0xdce2ea);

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

    // Exposed craggy basalt cliffs & rock strata ledges
    const strataColor = new THREE.Color(0x696461);
    const rockMask = smoothstep(0.13, 0.34, slope);
    const rockBand = smoothstep(0.25, 0.75, Math.sin(y * 0.32 + n * 3.4) * 0.5 + 0.5);
    const rockTone = colorCliff.clone().lerp(colorCliffDark, n * 0.65).lerp(strataColor, rockBand * 0.35);
    c.lerp(rockTone, rockMask);

    // Road shoulder gravel blend
    const rInfo = world.getRoadInfo(x, z);
    if (!rInfo.isBridge && rInfo.dist < ROAD_HALF_WIDTH + 6.5) {
      const gravelMask = 1.0 - smoothstep(ROAD_HALF_WIDTH, ROAD_HALF_WIDTH + 6.5, rInfo.dist);
      c.lerp(colorGravel, gravelMask * 0.72);
    }

    // High-altitude snow clinging to upper ridges and gullies
    if (y > 96) {
      const snowMask = smoothstep(96, 134, y) * (1.0 - smoothstep(0.32, 0.58, slope));
      c.lerp(colorSnow, snowMask * 0.82);
    }

    colors[i * 3] = c.r;
    colors[i * 3 + 1] = c.g;
    colors[i * 3 + 2] = c.b;
  }

  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));

  const mat = new THREE.MeshStandardMaterial({
    vertexColors: true,
    map: textures.terrainDetail,
    roughness: 0.92,
    metalness: 0.0,
  });

  // Real Poly Haven 1K CC0 PBR textures with dual-scale anti-tiling & triplanar cliff projection
  const rockPBR = textures.rockPBR;
  const groundPBR = textures.groundPBR;
  const shaderUniforms = {
    uRockTex: { value: rockPBR ? rockPBR.map : textures.terrainRock },
    uRockNorm: { value: rockPBR ? rockPBR.normalMap : null },
    uRockRough: { value: rockPBR ? rockPBR.roughnessMap : null },
    uGroundTex: { value: groundPBR ? groundPBR.map : textures.terrainMoss },
    uGroundRough: { value: groundPBR ? groundPBR.roughnessMap : null },
    uMossTex: { value: textures.terrainMoss },
    uSnowTex: { value: textures.terrainSnow },
    uSunDir: { value: new THREE.Vector3(-0.7, 0.42, -0.58).normalize() },
  };
  mat.userData.uniforms = shaderUniforms;

  // Inject world-space dual-scale triplanar blending for crisp cliff rock, forest soil/grass & peak snow
  mat.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, shaderUniforms);

    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
        varying vec3 vTerrainWorldPos;
        varying vec3 vTerrainWorldNorm;`
      )
      .replace(
        '#include <worldpos_vertex>',
        `#include <worldpos_vertex>
        vTerrainWorldPos = (modelMatrix * vec4(transformed, 1.0)).xyz;
        vTerrainWorldNorm = normalize(mat3(modelMatrix) * objectNormal);`
      );

    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        uniform sampler2D uRockTex;
        uniform sampler2D uRockRough;
        uniform sampler2D uGroundTex;
        uniform sampler2D uGroundRough;
        uniform sampler2D uMossTex;
        uniform sampler2D uSnowTex;
        uniform vec3 uSunDir;
        varying vec3 vTerrainWorldPos;
        varying vec3 vTerrainWorldNorm;

        float tHash(vec2 p) {
          return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
        }
        float tNoise(vec2 p) {
          vec2 i = floor(p);
          vec2 f = fract(p);
          vec2 u = f * f * (3.0 - 2.0 * f);
          return mix(
            mix(tHash(i), tHash(i + vec2(1.0, 0.0)), u.x),
            mix(tHash(i + vec2(0.0, 1.0)), tHash(i + vec2(1.0, 1.0)), u.x),
            u.y
          );
        }

        // Triplanar sample so steep vertical cliffs never stretch UVs
        vec3 sampleTriplanar(sampler2D tex, vec3 wp, vec3 wn, float scale) {
          vec3 w = abs(wn);
          w = pow(w, vec3(4.0));
          w /= max(w.x + w.y + w.z, 0.0001);
          vec3 tx = texture2D(tex, wp.zy * scale).rgb;
          vec3 ty = texture2D(tex, wp.xz * scale).rgb;
          vec3 tz = texture2D(tex, wp.xy * scale).rgb;
          return tx * w.x + ty * w.y + tz * w.z;
        }`
      )
      .replace(
        '#include <map_fragment>',
        `#include <map_fragment>
        vec3 tN = normalize(vTerrainWorldNorm);
        float tSlope = 1.0 - clamp(tN.y, 0.0, 1.0);
        float tY = vTerrainWorldPos.y;
        float tPatch = tNoise(vTerrainWorldPos.xz * 0.032) * 0.65 + tNoise(vTerrainWorldPos.xz * 0.10) * 0.35;

        // 0. Dual-scale Poly Haven forest ground/soil on gentle slopes (breaks any repeating grid)
        vec3 gClose = sampleTriplanar(uGroundTex, vTerrainWorldPos, tN, 0.068);
        vec3 gMacro = sampleTriplanar(uGroundTex, vTerrainWorldPos + vec3(19.3, 0.0, 11.7), tN, 0.019);
        vec3 groundCol = mix(gClose, gMacro, 0.42);
        diffuseColor.rgb = mix(diffuseColor.rgb, groundCol * vec3(0.95, 1.04, 0.85), 0.72);

        // 1. Real Poly Haven cliff rock (dual-scale triplanar projected — zero stretching on sheer walls)
        vec3 rockTex = sampleTriplanar(uRockTex, vTerrainWorldPos, tN, 0.036);
        vec3 rockFine = sampleTriplanar(uRockTex, vTerrainWorldPos + vec3(7.1, 3.4, 5.2), tN, 0.092);
        vec3 rockCol = mix(rockTex, rockFine, 0.38);
        float rockBlend = smoothstep(0.14, 0.34, tSlope + (tPatch - 0.5) * 0.07);
        diffuseColor.rgb = mix(diffuseColor.rgb, rockCol, rockBlend * 0.94);

        // 2. Velvety damp moss in shaded hollows, north-facing & away-from-sun slopes
        float shadeAspect = clamp(-dot(normalize(tN.xz + vec2(0.0001)), normalize(uSunDir.xz + vec2(0.0001))) * 0.5 + 0.5, 0.0, 1.0);
        float dampElev = 1.0 - smoothstep(18.0, 72.0, tY);
        float dampSlope = smoothstep(0.04, 0.22, tSlope) * (1.0 - smoothstep(0.42, 0.66, tSlope));
        float valleyFloorMoss = (1.0 - smoothstep(4.5, 22.0, tY)) * smoothstep(0.42, 0.78, tPatch);
        float mossMask = clamp((shadeAspect * dampElev * 0.72 + dampSlope * shadeAspect * 0.45 + valleyFloorMoss * 0.45) * smoothstep(0.32, 0.72, tPatch), 0.0, 1.0);
        vec3 mossCol = sampleTriplanar(uMossTex, vTerrainWorldPos, tN, 0.055);
        diffuseColor.rgb = mix(diffuseColor.rgb, mossCol, mossMask * 0.78);

        // 3. Crisp wind-scoured snow clinging to high peaks, ledges & cold gullies
        float snowLine = 86.0 + (tPatch - 0.5) * 24.0 + (shadeAspect - 0.5) * -10.0;
        float snowElev = smoothstep(snowLine, snowLine + 24.0, tY);
        float snowHold = 1.0 - smoothstep(0.32, 0.60, tSlope);
        float snowMask = snowElev * snowHold;
        vec3 snowCol = sampleTriplanar(uSnowTex, vTerrainWorldPos, tN, 0.032);
        diffuseColor.rgb = mix(diffuseColor.rgb, snowCol, snowMask * 0.96);`
      )
      .replace(
        '#include <roughnessmap_fragment>',
        `#include <roughnessmap_fragment>
        float rGround = sampleTriplanar(uGroundRough, vTerrainWorldPos, tN, 0.068).g;
        float rRock = sampleTriplanar(uRockRough, vTerrainWorldPos, tN, 0.04).g;
        roughnessFactor = mix(rGround, rRock, rockBlend);
        roughnessFactor = mix(roughnessFactor, 0.72, mossMask * 0.6);
        roughnessFactor = mix(roughnessFactor, 0.58, snowMask * 0.85);`
      );
  };

  const mesh = new THREE.Mesh(geo, mat);
  mesh.receiveShadow = true;
  // Disable redundant terrain self-cast inside the tight 150m car shadow frustum for smooth 60 FPS
  mesh.castShadow = false;
  return mesh;
}

// Distant panoramic outer mountain ranges + iconic Mt. Fuji volcanic peak + solid base floor
export function buildDistantMountains() {
  const group = new THREE.Group();

  // Solid deep ground apron below the entire horizon so zero sky void can ever appear under the map
  const apronGeo = new THREE.CircleGeometry(2100, 64);
  apronGeo.rotateX(-Math.PI / 2);
  const apronMat = new THREE.MeshStandardMaterial({
    color: 0x3b4147,
    roughness: 1.0,
    metalness: 0.0,
    side: THREE.DoubleSide,
  });
  const apronMesh = new THREE.Mesh(apronGeo, apronMat);
  apronMesh.position.y = -6.5;
  group.add(apronMesh);

  function buildMountainRing({ innerR, outerR, segs, rings, heightScale, baseDip, snowStart, snowFull, seedOffset }) {
    const ringGeo = new THREE.RingGeometry(innerR, outerR, segs, rings);
    ringGeo.rotateX(-Math.PI / 2);
    const pos = ringGeo.attributes.position;
    const colors = new Float32Array(pos.count * 3);
    const c = new THREE.Color();

    const colLow = new THREE.Color(0x3a4738);
    const colRock = new THREE.Color(0x4b515c);
    const colSnow = new THREE.Color(0xdfe6f0);

    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const z = pos.getZ(i);
      const d = Math.hypot(x, z);
      const tNorm = clamp((d - innerR) / (outerR - innerR), 0, 1);

      // Smoothly dip inner and outer edges down below ground so zero floating seams exist!
      const riseIn = smoothstep(0.0, 0.22, tNorm);
      const fallOut = 1.0 - smoothstep(0.76, 1.0, tNorm);
      const radial = riseIn * fallOut;

      const wx = x + (fbm2D(x * 0.0018 + seedOffset, z * 0.0018, 3) - 0.5) * 110;
      const wz = z + (fbm2D(x * 0.0018 + 4.1, z * 0.0018 + seedOffset, 3) - 0.5) * 110;
      const ridge = Math.pow(ridged2D(wx * 0.0029 + 1.4, wz * 0.0029 - 2.1, 5), 1.42);
      const gully = ridged2D(wx * 0.007 - 1.7, wz * 0.007 + 2.9, 3);
      const macro = fbm2D(x * 0.0016 + seedOffset, z * 0.0016, 3);

      let y = -baseDip + radial * (heightScale * (0.34 + ridge * 0.92 + gully * 0.22 + macro * 0.25));

      // Keep northwest corridor slightly lower to frame the Fuji cone heroically
      const angle = Math.atan2(x, z);
      const nwDiff = Math.abs(Math.atan2(Math.sin(angle - (-2.38)), Math.cos(angle - (-2.38))));
      if (nwDiff < 0.58) {
        y = lerp(y, -baseDip + radial * heightScale * 0.36, 1.0 - smoothstep(0.08, 0.58, nwDiff));
      }

      pos.setY(i, y);

      // Blend forest floor → alpine rock → snow-capped peaks
      c.copy(colLow).lerp(colRock, smoothstep(26, 98, y));
      const snowJitter = (fbm2D(x * 0.009 + 1.2, z * 0.009 - 0.8, 3) - 0.5) * 28;
      c.lerp(colSnow, smoothstep(snowStart + snowJitter, snowFull + snowJitter, y));
      colors[i * 3] = c.r;
      colors[i * 3 + 1] = c.g;
      colors[i * 3 + 2] = c.b;
    }

    ringGeo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    ringGeo.computeVertexNormals();
    const ringMat = new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.94,
      metalness: 0.0,
      side: THREE.DoubleSide,
    });
    return new THREE.Mesh(ringGeo, ringMat);
  }

  // Layer 1: Near-outer alpine ridge overlapping cleanly under the playable valley edges
  group.add(
    buildMountainRing({
      innerR: 270,
      outerR: 920,
      segs: 180,
      rings: 26,
      heightScale: 240,
      baseDip: 14,
      snowStart: 125,
      snowFull: 205,
      seedOffset: 0.0,
    })
  );

  // Layer 2: Distant soaring horizon mountain range so the background always feels deep & epic
  group.add(
    buildMountainRing({
      innerR: 720,
      outerR: 1580,
      segs: 140,
      rings: 20,
      heightScale: 375,
      baseDip: 18,
      snowStart: 165,
      snowFull: 275,
      seedOffset: 17.3,
    })
  );

  // Iconic distant snow-capped volcanic peak (grounded deeply into the terrain skirt, closed base)
  const fujiGroup = new THREE.Group();
  const fujiGeo = new THREE.ConeGeometry(490, 410, 72, 26, false);
  const fPos = fujiGeo.attributes.position;
  const fCol = new Float32Array(fPos.count * 3);
  const rockCol = new THREE.Color(0x3a4254);
  const snowCol = new THREE.Color(0xeef1f7);
  const c = new THREE.Color();

  for (let i = 0; i < fPos.count; i++) {
    let x = fPos.getX(i);
    let y = fPos.getY(i);
    let z = fPos.getZ(i);

    const hNorm = clamp((y + 205) / 410, 0, 1);
    const flare = Math.pow(1.0 - hNorm, 0.72) / Math.max(0.08, 1.0 - hNorm);
    const scale = lerp(1.0, Math.min(flare, 1.48), 0.44);
    const radialNoise = 0.93 + ridged2D(x * 0.011, z * 0.011, 3) * 0.14;
    if (hNorm > 0.94) {
      y = 205 * 0.94 - (hNorm - 0.94) * 38;
      x *= 1.65;
      z *= 1.65;
    } else if (hNorm > 0.02) {
      x *= scale * radialNoise;
      z *= scale * radialNoise;
    }

    fPos.setXYZ(i, x, y, z);

    const snowJitter = (fbm2D(x * 0.016 + 2.0, z * 0.016 - 1.5, 3) - 0.5) * 0.15;
    const snowMask = smoothstep(0.54 + snowJitter, 0.68 + snowJitter, hNorm);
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
    side: THREE.DoubleSide,
  });
  const fujiMesh = new THREE.Mesh(fujiGeo, fujiMat);
  fujiGroup.add(fujiMesh);
  fujiGroup.position.set(-690, 155, -740);
  group.add(fujiGroup);

  return group;
}
