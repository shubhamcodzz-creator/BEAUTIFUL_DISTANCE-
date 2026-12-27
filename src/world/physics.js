import RAPIER from '@dimforge/rapier3d-compat';
import * as THREE from 'three';

// Bit-packed Rapier collision groups: (membership << 16) | filter
// - Group 1 (0x0001): Road & terrain trimesh (no horizontal snagging against car chassis)
// - Group 2 (0x0002): Solid walls & obstacles (guardrails, parapets, houses, pagoda, traffic)
// - Group 4 (0x0004): Player car chassis (collides solidly with Group 2 only; ground comes from exact surface query)
const CG_GROUND = (0x0001 << 16) | 0x0001;
const CG_OBSTACLE = (0x0002 << 16) | 0x0004;
export const CG_CAR = (0x0004 << 16) | 0x0002;

function quatFromYaw(yaw) {
  const half = yaw * 0.5;
  return { x: 0, y: Math.sin(half), z: 0, w: Math.cos(half) };
}

export async function createPhysicsWorld({ world, road, village, traffic }) {
  await RAPIER.init();

  const physicsWorld = new RAPIER.World({ x: 0.0, y: -14.5, z: 0.0 });

  // 1. Solid Road & Bridge Ribbon Trimesh (exact drivable road surface including the bridge)
  if (road.roadGeo) {
    const pos = road.roadGeo.attributes.position.array;
    const idx = road.roadGeo.index.array;
    const vertices = new Float32Array(pos);
    const indices = new Uint32Array(idx);
    const roadBody = physicsWorld.createRigidBody(RAPIER.RigidBodyDesc.fixed());
    const roadCol = RAPIER.ColliderDesc.trimesh(vertices, indices)
      .setFriction(0.0)
      .setRestitution(0.0)
      .setCollisionGroups(CG_GROUND);
    physicsWorld.createCollider(roadCol, roadBody);
  }

  // 2. Solid Terrain Trimesh (120x120 lightweight grid matching getHeightAt)
  const terrainSize = 740;
  const segs = 120;
  const tGeo = new THREE.PlaneGeometry(terrainSize, terrainSize, segs, segs);
  tGeo.rotateX(-Math.PI / 2);
  const tPos = tGeo.attributes.position;
  for (let i = 0; i < tPos.count; i++) {
    const x = tPos.getX(i);
    const z = tPos.getZ(i);
    tPos.setY(i, world.getHeightAt(x, z));
  }
  const terrainBody = physicsWorld.createRigidBody(RAPIER.RigidBodyDesc.fixed());
  const terrainCol = RAPIER.ColliderDesc.trimesh(
    new Float32Array(tPos.array),
    new Uint32Array(tGeo.index.array)
  )
    .setFriction(0.0)
    .setCollisionGroups(CG_GROUND);
  physicsWorld.createCollider(terrainCol, terrainBody);
  tGeo.dispose();

  // 3. Tall Continuous Low-Friction Guardrail & Bridge Parapet Barriers (clean sliding, no snagging/bounce)
  for (const g of road.guardrailColliders || []) {
    const body = physicsWorld.createRigidBody(
      RAPIER.RigidBodyDesc.fixed().setTranslation(g.x, g.y, g.z).setRotation(quatFromYaw(g.yaw))
    );
    physicsWorld.createCollider(
      RAPIER.ColliderDesc.cuboid(g.hx, Math.max(g.hy, 4.0), g.hz)
        .setFriction(0.0)
        .setRestitution(0.03)
        .setCollisionGroups(CG_OBSTACLE),
      body
    );
  }

  // 4. Solid Village House & Pagoda Colliders
  for (const b of village.colliders || []) {
    const body = physicsWorld.createRigidBody(
      RAPIER.RigidBodyDesc.fixed().setTranslation(b.x, b.y, b.z).setRotation(quatFromYaw(b.yaw))
    );
    physicsWorld.createCollider(
      RAPIER.ColliderDesc.cuboid(b.hx, b.hy, b.hz)
        .setFriction(0.25)
        .setRestitution(0.15)
        .setCollisionGroups(CG_OBSTACLE),
      body
    );
  }

  // 5. Kinematic Solid Traffic Colliders synced with moving village vehicles
  const trafficBodies = [];
  for (const v of traffic.vehicles || []) {
    const dims =
      v.type === 'bus'
        ? { hx: 1.15, hy: 1.6, hz: 3.15 }
        : v.type === 'keiTruck'
          ? { hx: 0.9, hy: 1.4, hz: 1.85 }
          : { hx: 0.48, hy: 1.2, hz: 0.9 };

    const body = physicsWorld.createRigidBody(
      RAPIER.RigidBodyDesc.kinematicPositionBased().setTranslation(
        v.mesh.position.x,
        v.mesh.position.y + dims.hy,
        v.mesh.position.z
      )
    );
    physicsWorld.createCollider(
      RAPIER.ColliderDesc.cuboid(dims.hx, dims.hy, dims.hz)
        .setFriction(0.15)
        .setRestitution(0.25)
        .setCollisionGroups(CG_OBSTACLE),
      body
    );
    trafficBodies.push({ vehicle: v, body, halfY: dims.hy });
  }

  function syncTraffic() {
    for (const tb of trafficBodies) {
      const m = tb.vehicle.mesh;
      tb.body.setNextKinematicTranslation({
        x: m.position.x,
        y: m.position.y + tb.halfY,
        z: m.position.z,
      });
      tb.body.setNextKinematicRotation({
        x: m.quaternion.x,
        y: m.quaternion.y,
        z: m.quaternion.z,
        w: m.quaternion.w,
      });
    }
  }

  return {
    RAPIER,
    world: physicsWorld,
    syncTraffic,
    step(dt) {
      syncTraffic();
      physicsWorld.timestep = Math.min(Math.max(dt, 1 / 120), 1 / 30);
      physicsWorld.step();
    },
  };
}
