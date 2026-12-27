# Kurokawa Valley — Japanese Mountain Touge

A 3D drivable Japanese mountain valley map inspired by Forza Horizon, built with **Vite**, **Three.js**, and **Rapier Physics**.

## Features
- Winding two-lane Japanese mountain *touge* road loop with double-yellow centerlines, guardrails, chevron corner markers, convex curve mirrors, concrete utility poles with sagging catenary wires, and a vermilion arched cove bridge.
- Sculpted caldera valley with ridged mountains, basalt cliffs, triplanar procedural PBR terrain textures (rock on steep slopes, damp-shade moss, snow on high peaks), distant snow-capped volcanic peak, and soft baked sun shadows.
- Half-resolution planar lake reflection with animated ripples, depth absorption, shoreline foam, and layered volumetric golden-hour mist.
- Alpha-cut botanical forest with 4×4 spatial sector LOD (Japanese cedars, crimson maples, golden ginkgos, cherry blossoms with backlit subsurface scattering), swaying wildflower patches, and curved grass clump cards.
- Traditional Japanese lakeside village with *machiya* houses, a 3-tiered hillside pagoda, floating and overlook *torii* gates, pier with rowboats, bus stop, glowing vending machines, local *yatai* vendor stalls, and emissive windows/lanterns with HDR selective bloom.
- Slow left-lane Japanese village traffic (*kei* trucks, shuttle buses, scooters) with solid kinematic colliders.
- Low-poly procedural Japanese compact car matching the village traffic style, powered by **Rapier** (`@dimforge/rapier3d-compat`) with solid road, bridge, guardrail, building, and traffic collisions, spinning and steering wheels, dynamic brake lights, stable easy handling, and a digital `km/h` speedometer.

## Controls
- `W` / `A` / `S` / `D` or **Arrow Keys**: Drive & steer
- `Space`: Handbrake (drift)
- `R`: Reset car onto the nearest road lane
- `C`: Cycle driving cameras (`Chase`, `Close Chase`, `Hood`, `Free Orbit`)
- `M`: Toggle `Overview` map camera

## Run Locally
```bash
npm install
npm run dev
```

Build for production:
```bash
npm run build
```

## Notes
- All 3D geometry, terrain, foliage, village architecture, traffic, drivable compact car, sky, water, and procedural textures are generated in code with no external asset dependencies.
