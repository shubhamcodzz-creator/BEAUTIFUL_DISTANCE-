import * as THREE from 'three';
import { WATER_LEVEL } from './terrain.js';

export function buildLakeWater(world, sky) {
  const size = 250;
  const segs = 128;
  const geo = new THREE.PlaneGeometry(size, size, segs, segs);
  geo.rotateX(-Math.PI / 2);

  // Bake exact terrain water depth into a vertex attribute for shoreline foam & beer-lambert absorption
  const pos = geo.attributes.position;
  const depths = new Float32Array(pos.count);
  for (let i = 0; i < pos.count; i++) {
    const wx = pos.getX(i) + 2;
    const wz = pos.getZ(i) - 6;
    const groundY = world.getBaseHeight(wx, wz);
    depths[i] = Math.max(0.0, WATER_LEVEL - groundY);
  }
  geo.setAttribute('aDepth', new THREE.BufferAttribute(depths, 1));

  const uniforms = {
    uTime: { value: 0 },
    uSunDir: { value: sky.sunDir.clone() },
    uSunColor: { value: new THREE.Color(0xffe0b2) },
    uShallowColor: { value: new THREE.Color(0x3a8d8a) },
    uDeepColor: { value: new THREE.Color(0x0f2d3e) },
    uSkyColor: { value: new THREE.Color(0x7ca2cc) },
    uFogColor: { value: sky.fog.color.clone() },
    uFogDensity: { value: sky.fog.density },
  };

  const mat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms,
    vertexShader: /* glsl */ `
      attribute float aDepth;
      uniform float uTime;
      varying float vDepth;
      varying vec3 vWorldPos;
      varying float vFogDepth;

      void main() {
        vec3 p = position;
        // Very gentle capillary wave swell
        float wave = sin(p.x * 0.14 + uTime * 1.1) * 0.055 + cos(p.z * 0.18 + uTime * 0.85) * 0.045;
        p.y += wave * smoothstep(0.0, 1.2, aDepth);

        vec4 wp = modelMatrix * vec4(p, 1.0);
        vWorldPos = wp.xyz;
        vDepth = aDepth;

        vec4 mv = viewMatrix * wp;
        vFogDepth = -mv.z;
        gl_Position = projectionMatrix * mv;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform vec3 uSunDir;
      uniform vec3 uSunColor;
      uniform vec3 uShallowColor;
      uniform vec3 uDeepColor;
      uniform vec3 uSkyColor;
      uniform vec3 uFogColor;
      uniform float uFogDensity;

      varying float vDepth;
      varying vec3 vWorldPos;
      varying float vFogDepth;

      float waveH(vec2 p) {
        float w = 0.0;
        w += sin(p.x * 0.55 + uTime * 1.35 + cos(p.y * 0.42 - uTime * 0.7)) * 0.35;
        w += sin(p.y * 0.92 - uTime * 1.15 + p.x * 0.31) * 0.25;
        w += sin((p.x + p.y) * 1.7 + uTime * 2.1) * 0.12;
        return w;
      }

      void main() {
        if (vDepth <= 0.02) discard;

        // Analytic-like finite difference normal from layered ripples
        float e = 0.18;
        vec2 uv = vWorldPos.xz;
        float hL = waveH(uv - vec2(e, 0.0));
        float hR = waveH(uv + vec2(e, 0.0));
        float hD = waveH(uv - vec2(0.0, e));
        float hU = waveH(uv + vec2(0.0, e));
        vec3 N = normalize(vec3((hL - hR) * 0.14, 1.0, (hD - hU) * 0.14));

        vec3 V = normalize(cameraPosition - vWorldPos);
        vec3 L = normalize(uSunDir);
        vec3 H = normalize(L + V);

        float fresnel = pow(1.0 - max(dot(N, V), 0.0), 4.0);
        fresnel = clamp(0.12 + fresnel * 0.85, 0.0, 1.0);

        // Beer-Lambert depth tint
        float depthFactor = 1.0 - exp(-vDepth * 0.42);
        vec3 waterCol = mix(uShallowColor, uDeepColor, depthFactor);

        // Sky reflection blend
        vec3 reflCol = mix(uSkyColor, uFogColor, 0.25);
        vec3 col = mix(waterCol, reflCol, fresnel * 0.72);

        // Crisp sun specular sparkle
        float spec = pow(max(dot(N, H), 0.0), 220.0);
        float sheen = pow(max(dot(N, H), 0.0), 24.0);
        col += uSunColor * spec * 1.65;
        col += uSunColor * sheen * 0.18;

        // Subtle shoreline foam ring
        float foamWave = sin(vDepth * 14.0 - uTime * 2.2 + uv.x * 0.35 + uv.y * 0.28) * 0.5 + 0.5;
        float foam = (1.0 - smoothstep(0.04, 0.72, vDepth)) * smoothstep(0.35, 0.85, foamWave);
        col = mix(col, vec3(0.92, 0.94, 0.96), foam * 0.42);

        // Soft shoreline transparency fade
        float alpha = smoothstep(0.02, 0.65, vDepth) * 0.92;
        alpha = clamp(alpha + fresnel * 0.15, 0.0, 0.96);

        // Match exponential scene fog
        float fogFactor = 1.0 - exp(-uFogDensity * uFogDensity * vFogDepth * vFogDepth);
        col = mix(col, uFogColor, clamp(fogFactor, 0.0, 1.0));

        gl_FragColor = vec4(col, alpha);
      }
    `,
  });

  const mesh = new THREE.Mesh(geo, mat);
  mesh.position.set(2, WATER_LEVEL, -6);
  mesh.renderOrder = 2;

  return {
    mesh,
    uniforms,
    update(elapsed, skyState) {
      uniforms.uTime.value = elapsed;
      uniforms.uSunDir.value.copy(skyState.sunDir);
      uniforms.uSunColor.value.copy(skyState.sunLight.color);
      uniforms.uSkyColor.value.copy(skyState.hemiLight.color);
      uniforms.uFogColor.value.copy(skyState.fog.color);
      uniforms.uFogDensity.value = skyState.fog.density;
    },
  };
}
