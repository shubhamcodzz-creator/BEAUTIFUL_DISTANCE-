import * as THREE from 'three';
import { BRIDGE_CENTER, ROAD_HALF_WIDTH, WATER_LEVEL } from './terrain.js';
import { batchStaticGroup } from './optimize.js';

export function buildRoadAndBridge(world, textures) {
  const group = new THREE.Group();
  const curve = world.roadCurve;
  const segments = 560;
  const halfW = ROAD_HALF_WIDTH;
  const up = new THREE.Vector3(0, 1, 0);

  // Build main asphalt ribbon + sloping roadbed skirts so zero gaps appear
  const positions = [];
  const normals = [];
  const uvs = [];
  const indices = [];

  const apronPos = [];
  const apronNorm = [];
  const apronUvs = [];
  const apronIdx = [];

  const curveFrames = [];
  const curveLength = curve.getLength();

  for (let i = 0; i <= segments; i++) {
    const t = (i % segments) / segments;
    const p = curve.getPointAt(t);
    const tangent = curve.getTangentAt(t).normalize();
    const right = new THREE.Vector3().crossVectors(tangent, up).normalize();
    const normal = new THREE.Vector3().crossVectors(right, tangent).normalize();
    const isBridge = Math.hypot(p.x - BRIDGE_CENTER.x, p.z - BRIDGE_CENTER.y) < 22;

    curveFrames.push({ p, tangent, right, normal, t, isBridge });

    // Lift cleanly above graded terrain with polygonOffset so markings stay razor sharp on curves
    const lift = 0.42;
    const lx = p.x - right.x * halfW;
    const ly = p.y - right.y * halfW + lift;
    const lz = p.z - right.z * halfW;

    const rx = p.x + right.x * halfW;
    const ry = p.y + right.y * halfW + lift;
    const rz = p.z + right.z * halfW;

    positions.push(lx, ly, lz, rx, ry, rz);
    normals.push(normal.x, normal.y, normal.z, normal.x, normal.y, normal.z);
    const vCoord = (i / segments) * (curveLength / 18);
    uvs.push(0, vCoord, 1, vCoord);

    // Apron skirts dipping down into the terrain embankment
    const skirtW = 1.65;
    const skirtDrop = isBridge ? 0.65 : 2.1;
    apronPos.push(
      lx, ly - 0.03, lz,
      lx - right.x * skirtW, ly - skirtDrop, lz - right.z * skirtW,
      rx, ry - 0.03, rz,
      rx + right.x * skirtW, ry - skirtDrop, rz + right.z * skirtW
    );
    apronNorm.push(
      -right.x, 0.45, -right.z,
      -right.x, 0.45, -right.z,
      right.x, 0.45, right.z,
      right.x, 0.45, right.z
    );
    const gv = (i / segments) * (curveLength / 6);
    apronUvs.push(0, gv, 1, gv, 0, gv, 1, gv);

    if (i < segments) {
      const a = i * 2;
      const b = a + 1;
      const c = a + 2;
      const d = a + 3;
      // Upward-facing (+Y) winding: (b - a) x (c - a) = right x tangent = +up
      indices.push(a, b, c, b, d, c);

      const s = i * 4;
      apronIdx.push(s, s + 1, s + 4, s + 1, s + 5, s + 4);
      apronIdx.push(s + 2, s + 6, s + 3, s + 3, s + 6, s + 7);
    }
  }

  const roadGeo = new THREE.BufferGeometry();
  roadGeo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  roadGeo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  roadGeo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  roadGeo.setIndex(indices);

  // Real Poly Haven 1K CC0 PBR Asphalt (tarmac grain + normal micro-bumps + matte roughness)
  const asphaltPBR = textures.asphaltPBR || textures.asphalt;
  const roadMat = new THREE.MeshStandardMaterial({
    map: asphaltPBR.map,
    normalMap: asphaltPBR.normalMap,
    normalScale: new THREE.Vector2(1.25, 1.25),
    roughnessMap: asphaltPBR.roughnessMap,
    roughness: 0.9,
    metalness: 0.0,
    color: 0xb8bcc2,
    emissive: 0x10141a,
    emissiveIntensity: 0.18,
    side: THREE.DoubleSide,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  });

  const roadMesh = new THREE.Mesh(roadGeo, roadMat);
  roadMesh.receiveShadow = true;
  roadMesh.castShadow = false;
  group.add(roadMesh);

  // Crisp painted Japanese lane markings ribbon layered cleanly over the real PBR tarmac
  if (textures.roadMarkings) {
    const markingsMat = new THREE.MeshStandardMaterial({
      map: textures.roadMarkings,
      transparent: true,
      depthWrite: false,
      roughness: 0.78,
      metalness: 0.0,
      polygonOffset: true,
      polygonOffsetFactor: -4,
      polygonOffsetUnits: -4,
    });
    const markingsMesh = new THREE.Mesh(roadGeo, markingsMat);
    markingsMesh.position.y = 0.025;
    markingsMesh.receiveShadow = true;
    markingsMesh.renderOrder = 1;
    group.add(markingsMesh);
  }

  const apronGeo = new THREE.BufferGeometry();
  apronGeo.setAttribute('position', new THREE.Float32BufferAttribute(apronPos, 3));
  apronGeo.setAttribute('normal', new THREE.Float32BufferAttribute(apronNorm, 3));
  apronGeo.setAttribute('uv', new THREE.Float32BufferAttribute(apronUvs, 2));
  apronGeo.setIndex(apronIdx);
  const gravelPBR = textures.gravelPBR;
  const apronMat = new THREE.MeshStandardMaterial({
    map: gravelPBR ? gravelPBR.map : undefined,
    normalMap: gravelPBR ? gravelPBR.normalMap : undefined,
    normalScale: new THREE.Vector2(1.1, 1.1),
    roughnessMap: gravelPBR ? gravelPBR.roughnessMap : undefined,
    color: gravelPBR ? 0xffffff : 0x5c5750,
    roughness: 0.96,
    metalness: 0.0,
    side: THREE.DoubleSide,
  });
  const apronMesh = new THREE.Mesh(apronGeo, apronMat);
  apronMesh.receiveShadow = true;
  group.add(apronMesh);

  // Build instanced guardrails on drop-offs & sharp curves
  const postGeo = new THREE.CylinderGeometry(0.08, 0.08, 0.95, 6);
  const railGeo = new THREE.BoxGeometry(0.16, 0.34, 5.2);
  const railMat = new THREE.MeshStandardMaterial({
    color: 0xf4f5f7,
    roughness: 0.38,
    metalness: 0.32,
  });
  const postMat = new THREE.MeshStandardMaterial({
    color: 0x9aa0a8,
    roughness: 0.55,
    metalness: 0.45,
  });

  const postMatrices = [];
  const railMatrices = [];
  const chevronMatrices = [];
  const lampPositions = [];
  const guardrailColliders = [];

  const dummy = new THREE.Object3D();
  const stepStride = 2;

  for (let i = 0; i < segments; i += stepStride) {
    const f = curveFrames[i];
    const fNext = curveFrames[(i + stepStride) % segments];
    const fPrev = curveFrames[(i - stepStride + segments) % segments];

    if (f.isBridge) continue;
    // Skip guardrails directly inside the village high street so houses & bus stop stay open
    if (Math.hypot(f.p.x - (-78), f.p.z - 54) < 30) continue;

    // Estimate signed curvature
    const cross = new THREE.Vector3().crossVectors(fPrev.tangent, fNext.tangent);
    const curvature = cross.y; // > 0 turning left, < 0 turning right
    const absCurv = Math.abs(curvature);

    for (const side of [-1, 1]) {
      const checkDist = halfW + 4.8;
      const cx = f.p.x + f.right.x * side * checkDist;
      const cz = f.p.z + f.right.z * side * checkDist;
      const terrainDrop = f.p.y - world.getHeightAt(cx, cz);

      const isOuterSharp = absCurv > 0.065 && Math.sign(curvature) === side;
      const needsRail = terrainDrop > 0.55 || isOuterSharp || absCurv > 0.04;

      if (needsRail) {
        const px = f.p.x + f.right.x * side * (halfW + 0.55);
        const py = f.p.y + 0.22;
        const pz = f.p.z + f.right.z * side * (halfW + 0.55);
        const yaw = Math.atan2(f.tangent.x, f.tangent.z);

        dummy.position.set(px, py + 0.45, pz);
        dummy.rotation.set(0, yaw, 0);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        postMatrices.push(dummy.matrix.clone());

        dummy.position.set(px, py + 0.72, pz);
        dummy.rotation.set(0, yaw, 0);
        dummy.updateMatrix();
        railMatrices.push(dummy.matrix.clone());

        // Add iconic red/white touge chevron signs on sharp outer curves
        if (isOuterSharp && i % 9 === 0) {
          const sx = f.p.x + f.right.x * side * (halfW + 1.15);
          const sz = f.p.z + f.right.z * side * (halfW + 1.15);
          dummy.position.set(sx, py + 1.35, sz);
          // Face oncoming driver
          const faceYaw = Math.atan2(-f.tangent.x, -f.tangent.z);
          dummy.rotation.set(0, faceYaw, 0);
          dummy.updateMatrix();
          chevronMatrices.push(dummy.matrix.clone());
        }
      }
    }

    // Place warm touge streetlamps sporadically along the loop
    if (i % 24 === 0) {
      const side = (i / 24) % 2 === 0 ? -1 : 1;
      const lx = f.p.x + f.right.x * side * (halfW + 1.3);
      const lz = f.p.z + f.right.z * side * (halfW + 1.3);
      const ly = f.p.y + 0.15;
      lampPositions.push({ x: lx, y: ly, z: lz, side, right: f.right.clone(), tangent: f.tangent.clone() });
    }
  }

  if (postMatrices.length > 0) {
    const postInst = new THREE.InstancedMesh(postGeo, postMat, postMatrices.length);
    postMatrices.forEach((m, idx) => postInst.setMatrixAt(idx, m));
    postInst.castShadow = true;
    postInst.receiveShadow = true;
    postInst.computeBoundingSphere();
    postInst.frustumCulled = false;
    group.add(postInst);

    const railInst = new THREE.InstancedMesh(railGeo, railMat, railMatrices.length);
    railMatrices.forEach((m, idx) => railInst.setMatrixAt(idx, m));
    railInst.castShadow = true;
    railInst.receiveShadow = true;
    railInst.computeBoundingSphere();
    railInst.frustumCulled = false;
    group.add(railInst);
  }

  if (chevronMatrices.length > 0) {
    const signGeo = new THREE.BoxGeometry(0.95, 0.95, 0.08);
    const signMat = new THREE.MeshStandardMaterial({
      map: textures.chevronSign,
      roughness: 0.42,
      metalness: 0.08,
    });
    const signInst = new THREE.InstancedMesh(signGeo, signMat, chevronMatrices.length);
    chevronMatrices.forEach((m, idx) => signInst.setMatrixAt(idx, m));
    signInst.castShadow = true;
    signInst.computeBoundingSphere();
    signInst.frustumCulled = false;
    group.add(signInst);

    const poleGeo = new THREE.CylinderGeometry(0.055, 0.055, 1.35, 6);
    const poleInst = new THREE.InstancedMesh(poleGeo, postMat, chevronMatrices.length);
    const pMat4 = new THREE.Matrix4();
    const posTmp = new THREE.Vector3();
    const qTmp = new THREE.Quaternion();
    const sTmp = new THREE.Vector3();
    chevronMatrices.forEach((m, idx) => {
      m.decompose(posTmp, qTmp, sTmp);
      posTmp.y -= 0.68;
      pMat4.compose(posTmp, qTmp, sTmp);
      poleInst.setMatrixAt(idx, pMat4);
    });
    poleInst.computeBoundingSphere();
    poleInst.frustumCulled = false;
    group.add(poleInst);
  }

  // Roadside streetlamps
  const lampBulbMat = new THREE.MeshStandardMaterial({
    color: 0xffe4b5,
    emissive: 0xffb85c,
    emissiveIntensity: 1.15,
    roughness: 0.2,
  });
  const lampPoleMat = new THREE.MeshStandardMaterial({
    color: 0x383a3e,
    roughness: 0.55,
    metalness: 0.65,
  });
  const lampPoleGeo = new THREE.CylinderGeometry(0.09, 0.14, 5.2, 7);
  const lampArmGeo = new THREE.BoxGeometry(1.6, 0.11, 0.11);
  const lampBulbGeo = new THREE.BoxGeometry(0.55, 0.16, 0.28);

  const lampGroup = new THREE.Group();
  for (const lp of lampPositions) {
    const yaw = Math.atan2(lp.right.x * -lp.side, lp.right.z * -lp.side);
    const g = new THREE.Group();
    g.position.set(lp.x, lp.y, lp.z);
    g.rotation.y = yaw + Math.PI / 2;

    const pole = new THREE.Mesh(lampPoleGeo, lampPoleMat);
    pole.position.y = 2.6;
    pole.castShadow = true;
    g.add(pole);

    const arm = new THREE.Mesh(lampArmGeo, lampPoleMat);
    arm.position.set(0.75, 5.1, 0);
    g.add(arm);

    const bulb = new THREE.Mesh(lampBulbGeo, lampBulbMat);
    bulb.position.set(1.38, 4.98, 0);
    g.add(bulb);

    lampGroup.add(g);
  }

  // Build tall, continuous, overlapping invisible guardrail walls along BOTH sides of the entire loop
  // so the car slides cleanly along them and can NEVER snag, launch over, or fall off the road!
  for (let i = 0; i < segments; i += 2) {
    const fA = curveFrames[i];
    const fB = curveFrames[(i + 2) % segments];
    const segLen = fA.p.distanceTo(fB.p);
    const midX = (fA.p.x + fB.p.x) * 0.5;
    const midY = (fA.p.y + fB.p.y) * 0.5;
    const midZ = (fA.p.z + fB.p.z) * 0.5;
    const dirX = fB.p.x - fA.p.x;
    const dirZ = fB.p.z - fA.p.z;
    const yaw = Math.atan2(dirX, dirZ);
    const rX = (fA.right.x + fB.right.x) * 0.5;
    const rZ = (fA.right.z + fB.right.z) * 0.5;
    const rLen = Math.hypot(rX, rZ) || 1;
    const isVillage = Math.hypot(midX - (-78), midZ - 54) < 30;
    const wallOffset = isVillage ? halfW + 1.35 : halfW + 0.72;

    for (const side of [-1, 1]) {
      guardrailColliders.push({
        x: midX + (rX / rLen) * side * wallOffset,
        y: midY + 2.2,
        z: midZ + (rZ / rLen) * side * wallOffset,
        yaw,
        hx: 0.65,
        hy: 4.5, // tall wall so car can never launch over
        hz: segLen * 0.72, // generous overlap eliminates gaps on curves
      });
    }
  }

  // Batch & quantize streetlamps + cove bridge meshes (~97 meshes -> ~4 draw calls!)
  const staticExtras = new THREE.Group();
  staticExtras.add(lampGroup);
  const bridge = buildCoveBridge(curveFrames, textures, lampBulbMat, guardrailColliders);
  staticExtras.add(bridge);
  const batchedExtras = batchStaticGroup(staticExtras, { quantize: true });
  group.add(batchedExtras.group);

  return { group, lampBulbMat, curveFrames, roadGeo, guardrailColliders };
}

function buildCoveBridge(curveFrames, textures, lampBulbMat, guardrailColliders) {
  const bridgeGroup = new THREE.Group();
  const bridgeFrames = curveFrames.filter((f) => f.isBridge);
  if (bridgeFrames.length < 4) return bridgeGroup;

  const width = ROAD_HALF_WIDTH * 2 + 2.2;
  const halfRail = ROAD_HALF_WIDTH + 0.85;
  const roadLift = 0.42;

  const stoneMat = new THREE.MeshStandardMaterial({
    map: textures.stoneWall.map,
    bumpMap: textures.stoneWall.bumpMap,
    bumpScale: 0.18,
    roughness: 0.88,
  });

  const deckSlabMat = new THREE.MeshStandardMaterial({
    color: 0x4a4d54,
    roughness: 0.9,
  });

  const vermilionMat = new THREE.MeshStandardMaterial({
    color: 0xc83726,
    roughness: 0.42,
    metalness: 0.08,
  });

  const trimStoneMat = new THREE.MeshStandardMaterial({
    color: 0x86888e,
    roughness: 0.85,
  });

  // 1. Curved, slope-matched structural concrete deck underside & curbs following EVERY bridgeFrame!
  // Deck top sits at p.y + 0.34 — strictly BELOW the asphalt surface (p.y + 0.42) so ZERO stone/slab ever pokes through!
  for (let i = 0; i < bridgeFrames.length - 1; i++) {
    const fA = bridgeFrames[i];
    const fB = bridgeFrames[i + 1];
    const segLen = fA.p.distanceTo(fB.p);
    if (segLen < 0.01) continue;

    const midX = (fA.p.x + fB.p.x) * 0.5;
    const midY = (fA.p.y + fB.p.y) * 0.5;
    const midZ = (fA.p.z + fB.p.z) * 0.5;
    const dir = new THREE.Vector3().subVectors(fB.p, fA.p).normalize();
    const yaw = Math.atan2(dir.x, dir.z);
    const pitch = -Math.asin(THREE.MathUtils.clamp(dir.y, -0.5, 0.5));

    const segGroup = new THREE.Group();
    segGroup.position.set(midX, midY, midZ);
    segGroup.rotation.order = 'YXZ';
    segGroup.rotation.y = yaw;
    segGroup.rotation.x = pitch;

    // Structural deck beam strictly underneath the asphalt ribbon
    const slab = new THREE.Mesh(new THREE.BoxGeometry(width, 0.7, segLen + 0.35), deckSlabMat);
    slab.position.y = roadLift - 0.44;
    slab.castShadow = true;
    slab.receiveShadow = true;
    segGroup.add(slab);

    // Side concrete curbs + vermilion parapet rails tracking the exact road curve & slope
    for (const side of [-1, 1]) {
      const curb = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.38, segLen + 0.35), trimStoneMat);
      curb.position.set(side * halfRail, roadLift + 0.08, 0);
      curb.receiveShadow = true;
      segGroup.add(curb);

      const railTop = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.2, segLen + 0.35), vermilionMat);
      railTop.position.set(side * halfRail, roadLift + 1.12, 0);
      railTop.castShadow = true;
      segGroup.add(railTop);

      const railMid = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.14, segLen + 0.35), vermilionMat);
      railMid.position.set(side * halfRail, roadLift + 0.64, 0);
      segGroup.add(railMid);
    }

    bridgeGroup.add(segGroup);
  }

  // 2. Baluster posts & glowing lantern finials spaced cleanly along the curved bridge edges
  const postStep = Math.max(1, Math.floor((bridgeFrames.length - 1) / 6));
  for (let i = 0; i < bridgeFrames.length; i += postStep) {
    const f = bridgeFrames[i];
    const yaw = Math.atan2(f.tangent.x, f.tangent.z);
    const isEndOrMid = i === 0 || i + postStep >= bridgeFrames.length || Math.abs(i - bridgeFrames.length / 2) <= postStep * 0.6;

    for (const side of [-1, 1]) {
      const px = f.p.x + f.right.x * side * halfRail;
      const pz = f.p.z + f.right.z * side * halfRail;
      const py = f.p.y + roadLift;

      const post = new THREE.Mesh(new THREE.BoxGeometry(0.42, 1.32, 0.42), vermilionMat);
      post.position.set(px, py + 0.64, pz);
      post.rotation.y = yaw;
      post.castShadow = true;
      bridgeGroup.add(post);

      if (isEndOrMid) {
        const cap = new THREE.Mesh(new THREE.SphereGeometry(0.24, 10, 8), lampBulbMat);
        cap.position.set(px, py + 1.44, pz);
        bridgeGroup.add(cap);
      }
    }
  }

  // 3. Grounded Stone Abutment Piers at both ends — TOP strictly BELOW asphalt (p.y - 0.15) so ZERO stone blocks the road!
  const endIndices = [0, bridgeFrames.length - 1];
  for (const idx of endIndices) {
    const f = bridgeFrames[idx];
    const yaw = Math.atan2(f.tangent.x, f.tangent.z);
    const pierTop = f.p.y - 0.18;
    const pierBottom = WATER_LEVEL - 5.5;
    const pierH = Math.max(2.0, pierTop - pierBottom);
    const pier = new THREE.Mesh(new THREE.BoxGeometry(width + 1.2, pierH, 6.2), stoneMat);
    pier.position.set(f.p.x, pierBottom + pierH * 0.5, f.p.z);
    pier.rotation.y = yaw;
    pier.castShadow = true;
    pier.receiveShadow = true;
    bridgeGroup.add(pier);
  }

  // 4. Graceful steel-vermilion structural arch ribs spanning cleanly underneath the deck
  const fStart = bridgeFrames[0];
  const fEnd = bridgeFrames[bridgeFrames.length - 1];
  const fMid = bridgeFrames[Math.floor(bridgeFrames.length / 2)];
  const spanDist = Math.hypot(fEnd.p.x - fStart.p.x, fEnd.p.z - fStart.p.z);
  const archYaw = Math.atan2(fEnd.p.x - fStart.p.x, fEnd.p.z - fStart.p.z);
  const archCenterX = (fStart.p.x + fEnd.p.x) * 0.5;
  const archCenterZ = (fStart.p.z + fEnd.p.z) * 0.5;
  const archTopY = fMid.p.y - 0.15;

  const archShape = new THREE.Shape();
  const halfSpan = spanDist * 0.46;
  archShape.moveTo(-halfSpan, WATER_LEVEL + 0.5);
  archShape.quadraticCurveTo(0, archTopY + 1.1, halfSpan, WATER_LEVEL + 0.5);
  archShape.lineTo(halfSpan, WATER_LEVEL - 0.9);
  archShape.quadraticCurveTo(0, archTopY - 0.6, -halfSpan, WATER_LEVEL - 0.9);
  archShape.closePath();

  const archGeo = new THREE.ExtrudeGeometry(archShape, { depth: 0.78, bevelEnabled: false });
  archGeo.rotateY(Math.PI / 2);
  archGeo.translate(-0.39, 0, 0);

  const archRoot = new THREE.Group();
  archRoot.position.set(archCenterX, 0, archCenterZ);
  archRoot.rotation.y = archYaw;

  for (const side of [-1, 1]) {
    const arch = new THREE.Mesh(archGeo, vermilionMat);
    arch.position.x = side * (halfRail - 0.2);
    arch.castShadow = true;
    arch.receiveShadow = true;
    archRoot.add(arch);
  }
  bridgeGroup.add(archRoot);

  return bridgeGroup;
}
