import * as THREE from 'three';
import { ROAD_HALF_WIDTH, WATER_LEVEL } from './terrain.js';
import { applyTrimBandUV, TRIM_BANDS } from './textures.js';
import { batchStaticGroup } from './optimize.js';

export function buildVillageAndLandmarks(world, textures) {
  const rawGroup = new THREE.Group();
  const group = rawGroup;
  const colliders = [];

  // Shared soft radial AO grounding blob for buildings & pagoda
  const aoC = document.createElement('canvas');
  aoC.width = 64;
  aoC.height = 64;
  const aoCtx = aoC.getContext('2d');
  const aoG = aoCtx.createRadialGradient(32, 32, 8, 32, 32, 31);
  aoG.addColorStop(0.0, 'rgba(8, 10, 14, 0.45)');
  aoG.addColorStop(0.65, 'rgba(8, 10, 14, 0.22)');
  aoG.addColorStop(1.0, 'rgba(8, 10, 14, 0.0)');
  aoCtx.fillStyle = aoG;
  aoCtx.fillRect(0, 0, 64, 64);
  const bAoMat = new THREE.MeshBasicMaterial({
    map: new THREE.CanvasTexture(aoC),
    transparent: true,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  });

  // Unified Trim Sheet material shared across Stone, Plaster, Timber, Kawara Roof, Vermilion & Lantern Stone!
  // Every architectural surface maps its UVs to a band of the single 1024x1024 trim sheet -> 1 batched draw call!
  const trimSheetMat = new THREE.MeshStandardMaterial({
    map: textures.archTrimSheet.map,
    bumpMap: textures.archTrimSheet.bumpMap,
    bumpScale: 0.14,
    roughness: 0.78,
    metalness: 0.06,
  });

  // Tag helper wraps material + trim band so mesh factories stay clean and readable
  const makeTrimRef = (band) => ({ mat: trimSheetMat, band });
  const stoneMat = makeTrimRef(TRIM_BANDS.STONE);
  const plasterMat = makeTrimRef(TRIM_BANDS.PLASTER);
  const timberMat = makeTrimRef(TRIM_BANDS.TIMBER);
  const roofMat = makeTrimRef(TRIM_BANDS.ROOF);
  const vermilionMat = makeTrimRef(TRIM_BANDS.VERMILION);
  const stoneLightMat = makeTrimRef(TRIM_BANDS.GOLD_STONE);

  const goldMat = new THREE.MeshStandardMaterial({
    color: 0xd9a84e,
    roughness: 0.34,
    metalness: 0.78,
  });

  const shojiMat = new THREE.MeshStandardMaterial({
    map: textures.shoji,
    emissive: 0xffc66e,
    emissiveMap: textures.shoji,
    emissiveIntensity: 0.55,
    roughness: 0.75,
  });

  const lanternMat = new THREE.MeshStandardMaterial({
    color: 0xfff0cc,
    emissive: 0xffaa44,
    emissiveIntensity: 1.15,
    roughness: 0.3,
  });

  // Align village houses directly relative to the road curve so ZERO houses overlap the asphalt.
  // Each house sits cleanly off the shoulder (offset >= ROAD_HALF_WIDTH + d/2 + 4.4) facing the road.
  const up = new THREE.Vector3(0, 1, 0);
  const villageLayout = [
    // Left (west / hillside) row facing the road
    { t: 0.015, side: -1, extra: 3.6, w: 9.0, d: 6.0, h: 4.1, floors: 1 },
    { t: 0.042, side: -1, extra: 3.8, w: 10.2, d: 6.4, h: 4.4, floors: 2 },
    { t: 0.070, side: -1, extra: 4.0, w: 8.6, d: 5.8, h: 4.0, floors: 1 },
    { t: 0.098, side: -1, extra: 4.4, w: 9.4, d: 6.0, h: 4.2, floors: 1 },
    { t: 0.126, side: -1, extra: 4.8, w: 8.4, d: 5.6, h: 3.8, floors: 1 },
    // Back hillside tier (second row further west)
    { t: 0.032, side: -1, extra: 13.8, w: 8.8, d: 5.8, h: 4.0, floors: 1 },
    { t: 0.062, side: -1, extra: 14.5, w: 9.8, d: 6.2, h: 4.2, floors: 2 },
    { t: 0.090, side: -1, extra: 14.0, w: 8.2, d: 5.6, h: 3.9, floors: 1 },
    // Right (east / lakeside) row tucked neatly off the shoulder
    { t: 0.022, side: 1, extra: 4.2, w: 8.6, d: 5.8, h: 3.9, floors: 1 },
    { t: 0.052, side: 1, extra: 4.4, w: 9.4, d: 6.0, h: 4.2, floors: 2 },
  ];

  for (const spec of villageLayout) {
    const p = world.roadCurve.getPointAt(spec.t);
    const tangent = world.roadCurve.getTangentAt(spec.t).normalize();
    const right = new THREE.Vector3().crossVectors(tangent, up).normalize();
    const offset = ROAD_HALF_WIDTH + spec.d / 2 + spec.extra;
    const hx = p.x + right.x * spec.side * offset;
    const hz = p.z + right.z * spec.side * offset;
    const gy = world.getHeightAt(hx, hz);

    // Face the house front (+Z local) toward the road centerline
    const toRoadX = -right.x * spec.side;
    const toRoadZ = -right.z * spec.side;
    const yaw = Math.atan2(toRoadX, toRoadZ);

    const house = createJapaneseHouse(spec, { stoneMat, plasterMat, timberMat, roofMat, shojiMat, lanternMat });
    const hAo = new THREE.Mesh(new THREE.PlaneGeometry(spec.w + 3.2, spec.d + 3.2), bAoMat);
    hAo.rotation.x = -Math.PI / 2;
    hAo.position.y = 0.08;
    house.add(hAo);
    house.position.set(hx, gy, hz);
    house.rotation.y = yaw;
    group.add(house);

    colliders.push({
      x: hx,
      y: gy + spec.h * 0.65,
      z: hz,
      yaw,
      hx: spec.w * 0.52,
      hy: spec.h * (spec.floors === 2 ? 1.15 : 0.78) + 1.2,
      hz: spec.d * 0.52,
    });
  }

  // Hero 3-tiered pagoda crowning the forested knoll above the village
  const pagodaX = -116;
  const pagodaZ = 36;
  const pagodaY = world.getHeightAt(pagodaX, pagodaZ);
  const pagoda = createPagoda({ stoneMat, vermilionMat, plasterMat, roofMat, goldMat, shojiMat, lanternMat });
  pagoda.position.set(pagodaX, pagodaY, pagodaZ);
  pagoda.rotation.y = 0.72;
  group.add(pagoda);
  colliders.push({
    x: pagodaX,
    y: pagodaY + 6.0,
    z: pagodaZ,
    yaw: 0.72,
    hx: 5.8,
    hy: 7.5,
    hz: 5.8,
  });

  // Iconic floating lakeside vermilion Torii gate in the calm shallows
  const lakeTorii = createToriiGate(12.4, 10.6, { vermilionMat, timberMat, stoneLightMat });
  lakeTorii.position.set(-34, WATER_LEVEL - 1.2, 22);
  lakeTorii.rotation.y = Math.atan2(-62 - (-34), 38 - 22);
  group.add(lakeTorii);

  // Alpine crest overlook Torii gate framing the valley & distant Mt. Fuji
  const ovX = 68;
  const ovZ = -138;
  const ovY = world.getHeightAt(ovX, ovZ);
  const overlookTorii = createToriiGate(9.2, 8.2, { vermilionMat, timberMat, stoneLightMat });
  overlookTorii.position.set(ovX, ovY - 0.35, ovZ);
  overlookTorii.rotation.y = Math.atan2(-34 - ovX, 22 - ovZ);
  group.add(overlookTorii);

  // Wooden lakeside pier & moored rowboats near the village edge
  const pier = createLakesidePier({ timberMat, lanternMat, vermilionMat });
  pier.position.set(-48, WATER_LEVEL, 32);
  pier.rotation.y = 0.62;
  group.add(pier);

  // Stone lanterns (toro) lining the village plaza and shrine approach
  const lanternCoords = [
    [-60, 48],
    [-68, 59],
    [-76, 48],
    [-88, 50],
    [-96, 65],
    [-106, 40],
    [-110, 38],
    [-53, 36],
    [61, -138],
    [76, -135],
  ];
  for (const [lx, lz] of lanternCoords) {
    // Never drop a stone lantern onto the paved asphalt road
    if (world.getRoadInfo(lx, lz).dist < ROAD_HALF_WIDTH + 2.4) continue;
    const ly = world.getHeightAt(lx, lz);
    const toro = createStoneLantern({ stoneLightMat, lanternMat });
    toro.position.set(lx, ly - 0.1, lz);
    group.add(toro);
  }

  // Remap trim-tagged meshes onto the shared 1024x1024 trim sheet, then batch + quantize + bake static AO!
  rawGroup.traverse((obj) => {
    if (obj.isMesh && obj.material && obj.material.band !== undefined) {
      const { mat, band } = obj.material;
      obj.geometry = applyTrimBandUV(obj.geometry.clone(), band);
      obj.material = mat;
    }
  });

  const batched = batchStaticGroup(rawGroup, { quantize: true, bakeLight: true, world });
  return { group: batched.group, lanternMat, shojiMat, colliders, drawCalls: batched.drawCalls };
}

function createJapaneseHouse(spec, mats) {
  const g = new THREE.Group();
  const { w, d, h, floors } = spec;

  // Deep raised stone foundation so zero corners float on gentle slopes
  const foundH = 3.2;
  const found = new THREE.Mesh(new THREE.BoxGeometry(w + 0.8, foundH, d + 0.8), mats.stoneMat);
  found.position.y = -foundH / 2 + 0.85;
  found.castShadow = true;
  found.receiveShadow = true;
  g.add(found);

  // Ground floor body
  const baseY = 0.85;
  const body = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mats.plasterMat);
  body.position.y = baseY + h / 2;
  body.castShadow = true;
  body.receiveShadow = true;
  g.add(body);

  // Dark timber corner columns & wainscot trim
  const colGeo = new THREE.BoxGeometry(0.32, h + 0.1, 0.32);
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      const col = new THREE.Mesh(colGeo, mats.timberMat);
      col.position.set(sx * (w / 2 - 0.06), baseY + h / 2, sz * (d / 2 - 0.06));
      g.add(col);
    }
  }
  const wainscot = new THREE.Mesh(new THREE.BoxGeometry(w + 0.14, h * 0.32, d + 0.14), mats.timberMat);
  wainscot.position.y = baseY + h * 0.16;
  g.add(wainscot);

  // Glowing shoji sliding doors / windows on front & back
  const winW = Math.min(w * 0.44, 4.2);
  const winH = h * 0.56;
  const winFront = new THREE.Mesh(new THREE.BoxGeometry(winW, winH, 0.12), mats.shojiMat);
  winFront.position.set(0, baseY + h * 0.42, d / 2 + 0.03);
  g.add(winFront);

  const winBack = new THREE.Mesh(new THREE.BoxGeometry(winW * 0.8, winH * 0.8, 0.12), mats.shojiMat);
  winBack.position.set(0, baseY + h * 0.48, -d / 2 - 0.03);
  g.add(winBack);

  // Small wooden porch awning & glowing hanging paper lantern
  const porchRoof = new THREE.Mesh(new THREE.BoxGeometry(w * 0.56, 0.18, 1.8), mats.roofMat);
  porchRoof.position.set(0, baseY + h * 0.72, d / 2 + 0.75);
  porchRoof.rotation.x = 0.22;
  porchRoof.castShadow = true;
  g.add(porchRoof);

  const chochin = new THREE.Mesh(new THREE.SphereGeometry(0.24, 8, 8), mats.lanternMat);
  chochin.scale.set(0.85, 1.25, 0.85);
  chochin.position.set(w * 0.24, baseY + h * 0.58, d / 2 + 1.25);
  g.add(chochin);

  let topY = baseY + h;

  // Optional 2nd story machiya upper level
  if (floors === 2) {
    // Mid-level skirt eave
    const skirtRoof = createGableRoof(w + 2.4, d + 2.4, 0.9, mats.roofMat, mats.timberMat);
    skirtRoof.position.y = topY - 0.1;
    g.add(skirtRoof);

    const h2 = h * 0.72;
    const w2 = w * 0.82;
    const d2 = d * 0.82;
    const upper = new THREE.Mesh(new THREE.BoxGeometry(w2, h2, d2), mats.plasterMat);
    upper.position.y = topY + h2 / 2;
    upper.castShadow = true;
    upper.receiveShadow = true;
    g.add(upper);

    const upWin = new THREE.Mesh(new THREE.BoxGeometry(w2 * 0.52, h2 * 0.55, 0.12), mats.shojiMat);
    upWin.position.set(0, topY + h2 * 0.45, d2 / 2 + 0.03);
    g.add(upWin);

    topY += h2;
    const mainRoof = createGableRoof(w2 + 2.8, d2 + 2.6, 2.75, mats.roofMat, mats.timberMat);
    mainRoof.position.y = topY - 0.1;
    g.add(mainRoof);
  } else {
    const mainRoof = createGableRoof(w + 2.8, d + 2.6, 2.65, mats.roofMat, mats.timberMat);
    mainRoof.position.y = topY - 0.1;
    g.add(mainRoof);
  }

  return g;
}

function createGableRoof(width, depth, height, roofMat, timberMat) {
  const g = new THREE.Group();
  const shape = new THREE.Shape();
  shape.moveTo(-depth / 2, 0);
  shape.lineTo(0, height);
  shape.lineTo(depth / 2, 0);
  shape.lineTo(depth / 2 - 0.35, -0.18);
  shape.lineTo(0, height - 0.35);
  shape.lineTo(-depth / 2 + 0.35, -0.18);
  shape.closePath();

  const roofGeo = new THREE.ExtrudeGeometry(shape, { depth: width, bevelEnabled: false });
  roofGeo.rotateY(Math.PI / 2);
  roofGeo.translate(-width / 2, 0, 0);
  const roof = new THREE.Mesh(roofGeo, roofMat);
  roof.castShadow = true;
  roof.receiveShadow = true;
  g.add(roof);

  // Sculptural ridge beam
  const ridge = new THREE.Mesh(new THREE.BoxGeometry(width + 0.4, 0.38, 0.44), timberMat);
  ridge.position.y = height - 0.02;
  ridge.castShadow = true;
  g.add(ridge);

  return g;
}

function createPagoda(mats) {
  const g = new THREE.Group();

  // Raised stone sanctuary terrace
  const base = new THREE.Mesh(new THREE.BoxGeometry(11.6, 3.8, 11.6), mats.stoneMat);
  base.position.y = -0.7;
  base.castShadow = true;
  base.receiveShadow = true;
  g.add(base);

  let y = 1.2;
  const tiers = [
    { size: 7.4, h: 4.1, roof: 11.2, rh: 1.55 },
    { size: 5.9, h: 3.4, roof: 9.2, rh: 1.35 },
    { size: 4.5, h: 3.0, roof: 7.4, rh: 1.3 },
  ];

  tiers.forEach((t, idx) => {
    const core = new THREE.Mesh(new THREE.BoxGeometry(t.size, t.h, t.size), mats.vermilionMat);
    core.position.y = y + t.h / 2;
    core.castShadow = true;
    core.receiveShadow = true;
    g.add(core);

    const door = new THREE.Mesh(new THREE.BoxGeometry(t.size * 0.42, t.h * 0.58, t.size + 0.14), mats.shojiMat);
    door.position.y = y + t.h * 0.45;
    g.add(door);

    const doorSide = new THREE.Mesh(new THREE.BoxGeometry(t.size + 0.14, t.h * 0.58, t.size * 0.42), mats.shojiMat);
    doorSide.position.y = y + t.h * 0.45;
    g.add(doorSide);

    // Sweeping pyramid roof
    const roofGeo = new THREE.ConeGeometry(t.roof * 0.76, t.rh, 4);
    roofGeo.rotateY(Math.PI / 4);
    const roof = new THREE.Mesh(roofGeo, mats.roofMat);
    roof.position.y = y + t.h + t.rh * 0.42;
    roof.castShadow = true;
    roof.receiveShadow = true;
    g.add(roof);

    if (idx === 0) {
      for (const sx of [-1, 1]) {
        for (const sz of [-1, 1]) {
          const glow = new THREE.Mesh(new THREE.SphereGeometry(0.24, 8, 8), mats.lanternMat);
          glow.position.set(sx * (t.roof * 0.44), y + t.h - 0.1, sz * (t.roof * 0.44));
          g.add(glow);
        }
      }
    }

    y += t.h + t.rh * 0.72;
  });

  // Ornate bronze spire (sorin)
  const spire = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.24, 4.4, 8), mats.goldMat);
  spire.position.y = y + 2.2;
  spire.castShadow = true;
  g.add(spire);

  const finial = new THREE.Mesh(new THREE.SphereGeometry(0.38, 10, 8), mats.goldMat);
  finial.position.y = y + 4.4;
  g.add(finial);

  return g;
}

function createToriiGate(width, height, mats) {
  const g = new THREE.Group();
  const half = width / 2;

  // Stone pillar bases
  for (const side of [-1, 1]) {
    const base = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.72, 1.35, 10), mats.stoneLightMat);
    base.position.set(side * half, 0.65, 0);
    g.add(base);

    const pillar = new THREE.Mesh(new THREE.CylinderGeometry(0.38, 0.46, height, 10), mats.vermilionMat);
    pillar.position.set(side * half, height / 2 + 0.2, 0);
    pillar.rotation.z = side * 0.04;
    pillar.castShadow = true;
    pillar.receiveShadow = true;
    g.add(pillar);
  }

  // Lower crossbeam (nuki)
  const nuki = new THREE.Mesh(new THREE.BoxGeometry(width + 3.0, 0.56, 0.46), mats.vermilionMat);
  nuki.position.y = height * 0.78;
  nuki.castShadow = true;
  g.add(nuki);

  // Upper lintel (kasagi) + dark cap
  const kasagi = new THREE.Mesh(new THREE.BoxGeometry(width + 4.4, 0.78, 0.76), mats.vermilionMat);
  kasagi.position.y = height + 0.15;
  kasagi.castShadow = true;
  g.add(kasagi);

  const cap = new THREE.Mesh(new THREE.BoxGeometry(width + 4.9, 0.34, 0.92), mats.timberMat);
  cap.position.y = height + 0.68;
  cap.castShadow = true;
  g.add(cap);

  // Center name plaque (gakuzuka)
  const plaque = new THREE.Mesh(new THREE.BoxGeometry(1.15, 1.55, 0.22), mats.timberMat);
  plaque.position.y = height * 0.89;
  g.add(plaque);

  return g;
}

function createLakesidePier(mats) {
  const g = new THREE.Group();
  const len = 18;
  const deck = new THREE.Mesh(new THREE.BoxGeometry(3.6, 0.28, len), mats.timberMat);
  deck.position.set(0, 0.58, len / 2);
  deck.castShadow = true;
  deck.receiveShadow = true;
  g.add(deck);

  for (let z = 2; z <= len; z += 4) {
    for (const side of [-1, 1]) {
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.2, 3.6, 7), mats.timberMat);
      post.position.set(side * 1.55, -0.35, z);
      post.castShadow = true;
      g.add(post);

      if (z === len - 2) {
        const lantern = new THREE.Mesh(new THREE.SphereGeometry(0.26, 8, 8), mats.lanternMat);
        lantern.position.set(side * 1.55, 1.65, z);
        g.add(lantern);
      }
    }
  }

  // Two small moored traditional wooden rowboats
  const boatOffsets = [
    { x: 3.4, z: 12.5, yaw: 0.12 },
    { x: -3.2, z: 15.2, yaw: -0.18 },
  ];
  for (const b of boatOffsets) {
    const boat = new THREE.Group();
    const hull = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.55, 4.4), mats.timberMat);
    hull.position.y = 0.18;
    hull.castShadow = true;
    boat.add(hull);
    const accent = new THREE.Mesh(new THREE.BoxGeometry(1.6, 0.14, 4.5), mats.vermilionMat);
    accent.position.y = 0.44;
    boat.add(accent);
    boat.position.set(b.x, 0.05, b.z);
    boat.rotation.y = b.yaw;
    g.add(boat);
  }

  return g;
}

function createStoneLantern(mats) {
  const g = new THREE.Group();
  const base = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.45, 0.95), mats.stoneLightMat);
  base.position.y = 0.22;
  base.castShadow = true;
  g.add(base);

  const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.24, 1.15, 6), mats.stoneLightMat);
  shaft.position.y = 0.95;
  shaft.castShadow = true;
  g.add(shaft);

  const box = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.52, 0.56), mats.lanternMat);
  box.position.y = 1.72;
  g.add(box);

  const roof = new THREE.Mesh(new THREE.ConeGeometry(0.76, 0.42, 4), mats.stoneLightMat);
  roof.rotation.y = Math.PI / 4;
  roof.position.y = 2.18;
  roof.castShadow = true;
  g.add(roof);

  return g;
}
