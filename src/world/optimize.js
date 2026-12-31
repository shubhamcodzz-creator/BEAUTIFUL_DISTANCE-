import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

// ============================================================================
// 1. MESH QUANTIZATION — packs normals into normalized Int16 (-32767..32767)
//    and strips unused vertex attributes to cut GPU vertex bandwidth & VRAM.
// ============================================================================
export function quantizeGeometry(geo) {
  if (!geo || !geo.attributes || !geo.attributes.position) return geo;

  // Strip unused attributes (tangents, extra UVs) to slim vertex buffers
  for (const attrName of Object.keys(geo.attributes)) {
    if (attrName !== 'position' && attrName !== 'normal' && attrName !== 'uv' && attrName !== 'color') {
      geo.deleteAttribute(attrName);
    }
  }

  // Quantize Float32 normals -> normalized Int16 (50% smaller normal buffer)
  const norm = geo.attributes.normal;
  if (norm && norm.array instanceof Float32Array) {
    const count = norm.count;
    const packed = new Int16Array(count * 3);
    const src = norm.array;
    for (let i = 0; i < count * 3; i++) {
      const v = Math.max(-1, Math.min(1, src[i]));
      packed[i] = Math.round(v * 32767);
    }
    geo.setAttribute('normal', new THREE.BufferAttribute(packed, 3, true));
  }

  // Quantize [0,1] UVs -> normalized Uint16 when safe (50% smaller UV buffer)
  const uv = geo.attributes.uv;
  if (uv && uv.array instanceof Float32Array) {
    const src = uv.array;
    let inUnitRange = true;
    for (let i = 0; i < src.length; i++) {
      if (src[i] < 0 || src[i] > 1) {
        inUnitRange = false;
        break;
      }
    }
    if (inUnitRange) {
      const packedUv = new Uint16Array(src.length);
      for (let i = 0; i < src.length; i++) {
        packedUv[i] = Math.round(src[i] * 65535);
      }
      geo.setAttribute('uv', new THREE.BufferAttribute(packedUv, 2, true));
    }
  }

  geo.computeBoundingBox();
  geo.computeBoundingSphere();
  return geo;
}

// ============================================================================
// 2. STATIC LIGHT BAKING — pre-bakes ambient occlusion & directional sky-ground
//    bounce lighting into vertex colors so static geometry looks grounded with
//    zero per-fragment AO cost!
// ============================================================================
export function bakeStaticVertexLighting(geo, world, sunDir) {
  const pos = geo.attributes.position;
  const norm = geo.attributes.normal;
  if (!pos) return;
  const count = pos.count;
  const colors = new Float32Array(count * 3);
  const existing = geo.attributes.color;

  const sx = sunDir ? sunDir.x : -0.6;
  const sy = sunDir ? sunDir.y : 0.45;
  const sz = sunDir ? sunDir.z : -0.65;

  for (let i = 0; i < count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);

    let nx = 0, ny = 1, nz = 0;
    if (norm) {
      nx = norm.getX(i);
      ny = norm.getY(i);
      nz = norm.getZ(i);
    }

    // Ground proximity AO (darkens foundations/contact joints cleanly)
    let groundAO = 1.0;
    if (world) {
      const gy = world.getHeightAt(x, z);
      const hAbove = y - gy;
      if (hAbove < 1.8) {
        const t = Math.max(0, Math.min(1, (hAbove + 0.3) / 2.1));
        groundAO = 0.72 + 0.28 * t;
      }
    }

    // Soft baked hemispherical sky/ground + subtle sun bounce
    const hemi = 0.84 + 0.16 * (ny * 0.5 + 0.5);
    const sunDot = Math.max(0, nx * sx + ny * sy + nz * sz);
    const bounce = 0.94 + 0.08 * sunDot;
    const shade = Math.min(1.06, groundAO * hemi * bounce);

    const br = existing ? existing.getX(i) : 1.0;
    const bg = existing ? existing.getY(i) : 1.0;
    const bb = existing ? existing.getZ(i) : 1.0;

    colors[i * 3] = br * shade;
    colors[i * 3 + 1] = bg * shade;
    colors[i * 3 + 2] = bb * shade;
  }

  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
}

// ============================================================================
// 3. DRAW CALL BATCHING — merges static meshes sharing a material into minimal
//    batched draw calls (preserving castShadow/receiveShadow/renderOrder).
// ============================================================================
export function batchStaticGroup(sourceGroup, { quantize = true, bakeLight = false, world = null, sunDir = null } = {}) {
  sourceGroup.updateMatrixWorld(true);

  const buckets = new Map();
  const keptUnmerged = [];

  sourceGroup.traverse((obj) => {
    if (!obj.isMesh || !obj.visible || obj.isInstancedMesh) return;
    if (Array.isArray(obj.material)) {
      // Multi-material meshes stay untouched (e.g., vending machines)
      keptUnmerged.push(obj);
      return;
    }
    const mat = obj.material;
    if (!mat) return;

    const bucketKey = `${mat.uuid}|${obj.castShadow ? 1 : 0}|${obj.receiveShadow ? 1 : 0}|${obj.renderOrder}`;
    let bucket = buckets.get(bucketKey);
    if (!bucket) {
      bucket = {
        material: mat,
        castShadow: obj.castShadow,
        receiveShadow: obj.receiveShadow,
        renderOrder: obj.renderOrder,
        geometries: [],
      };
      buckets.set(bucketKey, bucket);
    }

    let g = obj.geometry.index ? obj.geometry.toNonIndexed() : obj.geometry.clone();
    g.applyMatrix4(obj.matrixWorld);

    // Ensure consistent attributes across geometries in the same bucket
    if (!g.attributes.normal) g.computeVertexNormals();
    if (!g.attributes.uv) {
      g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2));
    }

    // Strip extra attributes before merge so mergeGeometries never fails
    for (const k of Object.keys(g.attributes)) {
      if (k !== 'position' && k !== 'normal' && k !== 'uv') {
        g.deleteAttribute(k);
      }
    }

    bucket.geometries.push(g);
  });

  const batchedGroup = new THREE.Group();
  let mergedDrawCalls = 0;

  for (const b of buckets.values()) {
    if (b.geometries.length === 0) continue;
    const merged = mergeGeometries(b.geometries, false);
    for (const g of b.geometries) g.dispose();
    if (!merged) continue;

    if (bakeLight && !b.material.transparent && !b.material.emissiveIntensity) {
      bakeStaticVertexLighting(merged, world, sunDir);
      b.material.vertexColors = true;
      b.material.needsUpdate = true;
    }

    if (quantize) {
      quantizeGeometry(merged);
    } else {
      merged.computeBoundingBox();
      merged.computeBoundingSphere();
    }

    const mesh = new THREE.Mesh(merged, b.material);
    mesh.castShadow = b.castShadow;
    mesh.receiveShadow = b.receiveShadow;
    mesh.renderOrder = b.renderOrder;
    mesh.frustumCulled = true;
    batchedGroup.add(mesh);
    mergedDrawCalls++;
  }

  // Re-attach multi-material meshes directly in world space
  for (const obj of keptUnmerged) {
    obj.updateMatrixWorld(true);
    const clone = new THREE.Mesh(obj.geometry, obj.material);
    clone.matrixAutoUpdate = false;
    clone.matrix.copy(obj.matrixWorld);
    clone.matrixWorld.copy(obj.matrixWorld);
    clone.castShadow = obj.castShadow;
    clone.receiveShadow = obj.receiveShadow;
    clone.frustumCulled = true;
    batchedGroup.add(clone);
    mergedDrawCalls++;
  }

  return { group: batchedGroup, drawCalls: mergedDrawCalls };
}

// ============================================================================
// 4. FRUSTUM & HORIZON OCCLUSION CULLER — zero-GC camera frustum test plus
//    terrain-ridge heightfield occlusion test so sectors hidden behind hills
//    are culled before reaching the GPU!
// ============================================================================
export class VisibilityCuller {
  constructor(world) {
    this.world = world;
    this.frustum = new THREE.Frustum();
    this.projScreenMatrix = new THREE.Matrix4();
    this._sphere = new THREE.Sphere();
    this.stats = { tested: 0, frustumCulled: 0, occluded: 0, visible: 0 };
  }

  beginFrame(camera) {
    camera.updateMatrixWorld();
    this.projScreenMatrix.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    this.frustum.setFromProjectionMatrix(this.projScreenMatrix);
    this.stats.tested = 0;
    this.stats.frustumCulled = 0;
    this.stats.occluded = 0;
    this.stats.visible = 0;
  }

  // Returns true if sphere centered at (cx, cy, cz) with radius r is visible
  isVisible(cameraPos, cx, cy, cz, radius, topY) {
    this.stats.tested++;

    // 1. Hardware-equivalent Frustum Culling on exact sector bounding sphere
    this._sphere.center.set(cx, cy, cz);
    this._sphere.radius = radius;
    if (!this.frustum.intersectsSphere(this._sphere)) {
      this.stats.frustumCulled++;
      return false;
    }

    // 2. Terrain-Ridge Horizon Occlusion Culling for distant sectors
    const dx = cx - cameraPos.x;
    const dz = cz - cameraPos.z;
    const dist = Math.hypot(dx, dz);
    if (dist > 155 && this.world) {
      // Sample 3 intermediate points along camera -> sector line-of-sight;
      // if an intervening mountain ridge clearly rises above the sightline to topY, cull it!
      const margin = 12.0; // conservative margin prevents false occlusion
      const sy = cameraPos.y;
      const ey = topY + margin;
      for (let s = 1; s <= 3; s++) {
        const f = s * 0.25;
        const px = cameraPos.x + dx * f;
        const pz = cameraPos.z + dz * f;
        const sightY = sy + (ey - sy) * f;
        const terrainY = this.world.getHeightAt(px, pz);
        if (terrainY > sightY + 14.0) {
          this.stats.occluded++;
          return false;
        }
      }
    }

    this.stats.visible++;
    return true;
  }
}

// ============================================================================
// 5. OBJECT POOL — zero-allocation runtime pool for dust/drift/leaf particles
// ============================================================================
export class ParticlePool {
  constructor(capacity, { color = 0xd9cbb8, size = 0.65, opacity = 0.42 } = {}) {
    this.capacity = capacity;
    this.cursor = 0;

    // Pre-allocate flat typed arrays (zero garbage collection!)
    this.positions = new Float32Array(capacity * 3);
    this.vx = new Float32Array(capacity);
    this.vy = new Float32Array(capacity);
    this.vz = new Float32Array(capacity);
    this.life = new Float32Array(capacity);
    this.maxLife = new Float32Array(capacity);

    for (let i = 0; i < capacity; i++) {
      this.positions[i * 3 + 1] = -9999; // parked off-screen when inactive
    }

    // Soft circular dust/smoke puff sprite
    const canvas = document.createElement('canvas');
    canvas.width = 64;
    canvas.height = 64;
    const ctx = canvas.getContext('2d');
    const g = ctx.createRadialGradient(32, 32, 2, 32, 32, 30);
    g.addColorStop(0.0, 'rgba(255,255,255,0.85)');
    g.addColorStop(0.45, 'rgba(255,255,255,0.35)');
    g.addColorStop(1.0, 'rgba(255,255,255,0.0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 64, 64);

    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;

    this.geometry = new THREE.BufferGeometry();
    this.geometry.setAttribute('position', new THREE.BufferAttribute(this.positions, 3));
    const mat = new THREE.PointsMaterial({
      map: tex,
      color,
      size,
      transparent: true,
      opacity,
      depthWrite: false,
      sizeAttenuation: true,
    });
    mat.onBeforeCompile = (shader) => {
      shader.vertexShader = shader.vertexShader.replace(
        'gl_PointSize = size * ( scale / - mvPosition.z );',
        'gl_PointSize = min( size * ( scale / - mvPosition.z ), 22.0 );'
      );
    };

    this.points = new THREE.Points(this.geometry, mat);
    this.points.frustumCulled = false;
  }

  spawn(x, y, z, vx, vy, vz, duration = 0.75) {
    const i = this.cursor;
    this.cursor = (this.cursor + 1) % this.capacity;
    this.positions[i * 3] = x;
    this.positions[i * 3 + 1] = y;
    this.positions[i * 3 + 2] = z;
    this.vx[i] = vx;
    this.vy[i] = vy;
    this.vz[i] = vz;
    this.life[i] = duration;
    this.maxLife[i] = duration;
  }

  update(dt) {
    let dirty = false;
    for (let i = 0; i < this.capacity; i++) {
      if (this.life[i] <= 0) continue;
      dirty = true;
      this.life[i] -= dt;
      if (this.life[i] <= 0) {
        this.positions[i * 3 + 1] = -9999;
      } else {
        this.positions[i * 3] += this.vx[i] * dt;
        this.positions[i * 3 + 1] += this.vy[i] * dt;
        this.positions[i * 3 + 2] += this.vz[i] * dt;
        this.vx[i] *= 0.96;
        this.vz[i] *= 0.96;
      }
    }
    if (dirty) {
      this.geometry.attributes.position.needsUpdate = true;
    }
  }
}
