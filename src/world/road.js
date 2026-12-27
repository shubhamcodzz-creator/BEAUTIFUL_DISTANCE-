import * as THREE from 'three';
import { BRIDGE_CENTER, ROAD_HALF_WIDTH, WATER_LEVEL } from './terrain.js';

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

    // Lift slightly above graded terrain with polygonOffset so markings stay razor sharp
    const lift = 0.28;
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

    if (i < segments) {
      const a = i * 2;
      const b = a + 1;
      const c = a + 2;
      const d = a + 3;
      indices.push(a, c, b, b, c, d);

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

  const roadMat = new THREE.MeshStandardMaterial({
    map: textures.asphalt.map,
    bumpMap: textures.asphalt.bumpMap,
    bumpScale: 0.05,
    roughnessMap: textures.asphalt.roughnessMap,
    roughness: 0.84,
    metalness: 0.05,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });

  const roadMesh = new THREE.Mesh(roadGeo, roadMat);
  roadMesh.receiveShadow = true;
  roadMesh.castShadow = false;
  group.add(roadMesh);

  const apronGeo = new THREE.BufferGeometry();
  apronGeo.setAttribute('position', new THREE.Float32BufferAttribute(apronPos, 3));
  apronGeo.setAttribute('normal', new THREE.Float32BufferAttribute(apronNorm, 3));
  apronGeo.setIndex(apronIdx);
  const apronMat = new THREE.MeshStandardMaterial({
    color: 0x4f4b46,
    roughness: 0.96,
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

  const dummy = new THREE.Object3D();
  const stepStride = 2;

  for (let i = 0; i < segments; i += stepStride) {
    const f = curveFrames[i];
    const fNext = curveFrames[(i + stepStride) % segments];
    const fPrev = curveFrames[(i - stepStride + segments) % segments];

    if (f.isBridge) continue;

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
    group.add(postInst);

    const railInst = new THREE.InstancedMesh(railGeo, railMat, railMatrices.length);
    railMatrices.forEach((m, idx) => railInst.setMatrixAt(idx, m));
    railInst.castShadow = true;
    railInst.receiveShadow = true;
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
  group.add(lampGroup);

  // Build scenic arched stone & vermilion bridge across the north cove inlet
  const bridge = buildCoveBridge(curveFrames, textures, lampBulbMat);
  group.add(bridge);

  return { group, lampBulbMat, curveFrames };
}

function buildCoveBridge(curveFrames, textures, lampBulbMat) {
  const bridgeGroup = new THREE.Group();
  const bridgeFrames = curveFrames.filter((f) => f.isBridge);
  if (bridgeFrames.length < 4) return bridgeGroup;

  // Find center frame & orientation
  let midIdx = Math.floor(bridgeFrames.length / 2);
  let bestDist = Infinity;
  for (let i = 0; i < bridgeFrames.length; i++) {
    const d = Math.hypot(bridgeFrames[i].p.x - BRIDGE_CENTER.x, bridgeFrames[i].p.z - BRIDGE_CENTER.y);
    if (d < bestDist) {
      bestDist = d;
      midIdx = i;
    }
  }
  const mid = bridgeFrames[midIdx];
  const yaw = Math.atan2(mid.tangent.x, mid.tangent.z);

  bridgeGroup.position.set(mid.p.x, 0, mid.p.z);
  bridgeGroup.rotation.y = yaw;

  const span = 38;
  const width = ROAD_HALF_WIDTH * 2 + 2.4;
  const deckY = mid.p.y - 0.1;

  const stoneMat = new THREE.MeshStandardMaterial({
    map: textures.stoneWall.map,
    bumpMap: textures.stoneWall.bumpMap,
    bumpScale: 0.18,
    roughness: 0.88,
  });

  const vermilionMat = new THREE.MeshStandardMaterial({
    color: 0xc23526,
    roughness: 0.45,
    metalness: 0.08,
  });

  // Stone abutments plunging down below waterline
  for (const dir of [-1, 1]) {
    const pier = new THREE.Mesh(new THREE.BoxGeometry(width + 1.4, deckY + 4, 7.5), stoneMat);
    pier.position.set(0, (deckY - 4) / 2, dir * (span * 0.44));
    pier.castShadow = true;
    pier.receiveShadow = true;
    bridgeGroup.add(pier);
  }

  // Dramatic steel-vermilion arch rib beneath deck
  const archShape = new THREE.Shape();
  archShape.moveTo(-span * 0.42, WATER_LEVEL + 0.6);
  archShape.quadraticCurveTo(0, deckY + 1.2, span * 0.42, WATER_LEVEL + 0.6);
  archShape.lineTo(span * 0.42, WATER_LEVEL - 0.8);
  archShape.quadraticCurveTo(0, deckY - 0.8, -span * 0.42, WATER_LEVEL - 0.8);
  archShape.closePath();

  const archGeo = new THREE.ExtrudeGeometry(archShape, { depth: 0.9, bevelEnabled: false });
  archGeo.rotateY(Math.PI / 2);
  archGeo.translate(-0.45, 0, 0);

  for (const side of [-1, 1]) {
    const arch = new THREE.Mesh(archGeo, vermilionMat);
    arch.position.x = side * (width * 0.46);
    arch.castShadow = true;
    arch.receiveShadow = true;
    bridgeGroup.add(arch);

    // Classic Japanese bridge side parapet railing
    const railTop = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.24, span + 2), vermilionMat);
    railTop.position.set(side * (width * 0.48), deckY + 1.15, 0);
    railTop.castShadow = true;
    bridgeGroup.add(railTop);

    const railMid = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.16, span + 2), vermilionMat);
    railMid.position.set(side * (width * 0.48), deckY + 0.65, 0);
    bridgeGroup.add(railMid);

    // Baluster posts + glowing bridge finials
    for (let z = -span * 0.48; z <= span * 0.48 + 0.1; z += span * 0.16) {
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.48, 1.35, 0.48), vermilionMat);
      post.position.set(side * (width * 0.48), deckY + 0.72, z);
      post.castShadow = true;
      bridgeGroup.add(post);

      if (Math.abs(z) > span * 0.38 || Math.abs(z) < 2) {
        const cap = new THREE.Mesh(new THREE.SphereGeometry(0.28, 10, 8), lampBulbMat);
        cap.position.set(side * (width * 0.48), deckY + 1.55, z);
        bridgeGroup.add(cap);
      }
    }
  }

  return bridgeGroup;
}
