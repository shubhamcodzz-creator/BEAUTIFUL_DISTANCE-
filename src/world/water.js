import * as THREE from 'three';
import { WATER_LEVEL } from './terrain.js';

export function buildLakeWater(world, sky, renderer) {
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

  // Lightweight 0.4x planar reflection render target for smooth 60 FPS
  const getReflectSize = () => {
    const w = renderer ? renderer.domElement.width : window.innerWidth;
    const h = renderer ? renderer.domElement.height : window.innerHeight;
    return [Math.max(2, Math.floor(w * 0.4)), Math.max(2, Math.floor(h * 0.4))];
  };
  const [rw, rh] = getReflectSize();
  const reflectionRT = new THREE.WebGLRenderTarget(rw, rh, {
    minFilter: THREE.LinearFilter,
    magFilter: THREE.LinearFilter,
    format: THREE.RGBAFormat,
    depthBuffer: true,
    stencilBuffer: false,
  });

  const virtualCam = new THREE.PerspectiveCamera();
  const textureMatrix = new THREE.Matrix4();
  const biasMatrix = new THREE.Matrix4().set(
    0.5, 0.0, 0.0, 0.5,
    0.0, 0.5, 0.0, 0.5,
    0.0, 0.0, 0.5, 0.5,
    0.0, 0.0, 0.0, 1.0
  );
  const clipPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -(WATER_LEVEL - 0.25));

  const camForward = new THREE.Vector3();
  const camUp = new THREE.Vector3();
  const lookTarget = new THREE.Vector3();

  const uniforms = {
    uTime: { value: 0 },
    uSunDir: { value: sky.sunDir.clone() },
    uSunColor: { value: new THREE.Color(0xffe0b2) },
    uShallowColor: { value: new THREE.Color(0x3a8d8a) },
    uDeepColor: { value: new THREE.Color(0x0f2d3e) },
    uSkyColor: { value: new THREE.Color(0x7ca2cc) },
    uFogColor: { value: sky.fog.color.clone() },
    uFogDensity: { value: sky.fog.density },
    uReflectionMap: { value: reflectionRT.texture },
    uTextureMatrix: { value: textureMatrix },
    uHasReflection: { value: 1.0 },
  };

  const mat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms,
    vertexShader: /* glsl */ `
      attribute float aDepth;
      uniform float uTime;
      uniform mat4 uTextureMatrix;
      varying float vDepth;
      varying vec3 vWorldPos;
      varying float vFogDepth;
      varying vec4 vReflectUv;

      void main() {
        vec3 p = position;
        float wave = sin(p.x * 0.14 + uTime * 1.1) * 0.045 + cos(p.z * 0.18 + uTime * 0.85) * 0.035;
        p.y += wave * smoothstep(0.0, 1.2, aDepth);

        vec4 wp = modelMatrix * vec4(p, 1.0);
        vWorldPos = wp.xyz;
        vDepth = aDepth;
        vReflectUv = uTextureMatrix * wp;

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
      uniform sampler2D uReflectionMap;
      uniform float uHasReflection;

      varying float vDepth;
      varying vec3 vWorldPos;
      varying float vFogDepth;
      varying vec4 vReflectUv;

      float waveH(vec2 p) {
        float w = 0.0;
        w += sin(p.x * 0.55 + uTime * 1.35 + cos(p.y * 0.42 - uTime * 0.7)) * 0.35;
        w += sin(p.y * 0.92 - uTime * 1.15 + p.x * 0.31) * 0.25;
        w += sin((p.x + p.y) * 1.7 + uTime * 2.1) * 0.12;
        return w;
      }

      void main() {
        if (vDepth <= 0.02) discard;

        // Analytic finite-difference normal from layered capillary ripples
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

        float fresnel = pow(1.0 - max(dot(N, V), 0.0), 3.6);
        fresnel = clamp(0.16 + fresnel * 0.80, 0.0, 1.0);

        // Beer-Lambert depth tint
        float depthFactor = 1.0 - exp(-vDepth * 0.42);
        vec3 waterCol = mix(uShallowColor, uDeepColor, depthFactor);

        // Sample half-resolution planar reflection with subtle ripple distortion
        vec3 fallbackRefl = mix(uSkyColor, uFogColor, 0.25);
        vec3 reflCol = fallbackRefl;
        if (uHasReflection > 0.5 && vReflectUv.w > 0.001) {
          vec2 rUv = vReflectUv.xy / vReflectUv.w;
          vec2 distort = N.xz * (0.028 + 0.018 * smoothstep(0.0, 4.0, vDepth));
          vec2 sampleUv = clamp(rUv + distort, vec2(0.003), vec2(0.997));
          reflCol = texture2D(uReflectionMap, sampleUv).rgb;
        }

        // Blend water absorption color with real planar reflection via Fresnel
        vec3 col = mix(waterCol, reflCol, fresnel * 0.82);

        // Crisp sun specular sparkle
        float spec = pow(max(dot(N, H), 0.0), 220.0);
        float sheen = pow(max(dot(N, H), 0.0), 26.0);
        col += uSunColor * spec * 1.45;
        col += uSunColor * sheen * 0.16;

        // Subtle shoreline foam ring
        float foamWave = sin(vDepth * 14.0 - uTime * 2.2 + uv.x * 0.35 + uv.y * 0.28) * 0.5 + 0.5;
        float foam = (1.0 - smoothstep(0.04, 0.72, vDepth)) * smoothstep(0.35, 0.85, foamWave);
        col = mix(col, vec3(0.92, 0.94, 0.96), foam * 0.40);

        // Soft shoreline transparency fade
        float alpha = smoothstep(0.02, 0.65, vDepth) * 0.94;
        alpha = clamp(alpha + fresnel * 0.14, 0.0, 0.98);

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

  // Lightweight layered volumetric mist drifting over the caldera lake at golden hour
  const mistGroup = new THREE.Group();
  const mistUniforms = {
    uTime: { value: 0 },
    uSunDir: { value: sky.sunDir.clone() },
    uMistColor: { value: new THREE.Color(0xffe0b8) },
    uSunGlow: { value: new THREE.Color(0xffcfa0) },
    uOpacity: { value: 0.78 },
  };
  const mistMat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    uniforms: mistUniforms,
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      varying vec3 vWorldPos;
      void main() {
        vUv = uv;
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorldPos = wp.xyz;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform vec3 uSunDir;
      uniform vec3 uMistColor;
      uniform vec3 uSunGlow;
      uniform float uOpacity;
      varying vec2 vUv;
      varying vec3 vWorldPos;

      float mHash(vec2 p) {
        return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
      }
      float mNoise(vec2 p) {
        vec2 i = floor(p);
        vec2 f = fract(p);
        vec2 u = f * f * (3.0 - 2.0 * f);
        return mix(
          mix(mHash(i), mHash(i + vec2(1.0, 0.0)), u.x),
          mix(mHash(i + vec2(0.0, 1.0)), mHash(i + vec2(1.0, 1.0)), u.x),
          u.y
        );
      }
      float mFbm(vec2 p) {
        float v = 0.0;
        float a = 0.5;
        mat2 rot = mat2(0.8, 0.6, -0.6, 0.8);
        for (int i = 0; i < 4; i++) {
          v += a * mNoise(p);
          p = rot * p * 2.03;
          a *= 0.5;
        }
        return v;
      }

      void main() {
        if (uOpacity <= 0.01) discard;
        // Soft elliptical mask keeping mist gently inside the lake caldera basin
        vec2 c = (vUv - 0.5) * 2.0;
        float radial = 1.0 - smoothstep(0.28, 0.96, length(c));
        if (radial <= 0.001) discard;

        // Animated billowing wisps drifting lazily across the water
        vec2 drift1 = vWorldPos.xz * 0.022 + vec2(uTime * 0.018, -uTime * 0.011);
        vec2 drift2 = vWorldPos.xz * 0.041 + vec2(-uTime * 0.013, uTime * 0.015);
        float n = mFbm(drift1) * 0.65 + mFbm(drift2) * 0.35;
        float wisp = smoothstep(0.36, 0.78, n);

        // Soft fade when viewed dead-on horizontally (prevents sharp card edges)
        vec3 viewVec = cameraPosition - vWorldPos;
        float camDist = length(viewVec);
        vec3 V = viewVec / max(camDist, 0.001);
        float edgeFade = smoothstep(0.04, 0.24, abs(V.y));
        float distFade = smoothstep(6.0, 22.0, camDist);

        // Forward Mie sun scattering so golden sunlight glows through the mist
        vec3 L = normalize(uSunDir);
        float fwdScatter = pow(clamp(dot(-V, L), 0.0, 1.0), 3.0);
        vec3 col = mix(uMistColor, uSunGlow, fwdScatter * 0.68);

        float alpha = radial * wisp * edgeFade * distFade * uOpacity * 0.14;
        if (alpha <= 0.002) discard;
        gl_FragColor = vec4(col, alpha);
      }
    `,
  });

  // 5 stacked horizontal volumetric strata hovering gently above the lake surface
  const layerGeo = new THREE.PlaneGeometry(176, 152, 1, 1);
  layerGeo.rotateX(-Math.PI / 2);
  const heights = [1.0, 2.5, 4.2, 6.1, 8.2];
  for (let i = 0; i < heights.length; i++) {
    const slice = new THREE.Mesh(layerGeo, mistMat);
    slice.position.set(2 + (i - 2) * 4.5, WATER_LEVEL + heights[i], 8 + (i % 2 === 0 ? -4 : 5));
    slice.rotation.y = i * 0.48;
    slice.renderOrder = 3 + i;
    mistGroup.add(slice);
  }
  mesh.add(mistGroup);
  // Shift mist back to world height relative to mesh.position (WATER_LEVEL)
  mistGroup.position.set(-2, -WATER_LEVEL, 6);

  function renderReflection(activeRenderer, scene, camera) {
    if (!activeRenderer || !camera || camera.position.y <= WATER_LEVEL + 0.2) {
      uniforms.uHasReflection.value = 0.0;
      return;
    }

    // Mirror camera position, forward, and up across horizontal plane y = WATER_LEVEL
    virtualCam.fov = camera.fov;
    virtualCam.aspect = camera.aspect;
    virtualCam.near = camera.near;
    virtualCam.far = camera.far;
    virtualCam.position.set(
      camera.position.x,
      2.0 * WATER_LEVEL - camera.position.y,
      camera.position.z
    );

    camera.getWorldDirection(camForward);
    camForward.y = -camForward.y;
    camUp.copy(camera.up).applyQuaternion(camera.quaternion);
    camUp.y = -camUp.y;

    lookTarget.copy(virtualCam.position).add(camForward);
    virtualCam.up.copy(camUp);
    virtualCam.lookAt(lookTarget);
    virtualCam.updateMatrixWorld();
    virtualCam.updateProjectionMatrix();

    textureMatrix.copy(biasMatrix);
    textureMatrix.multiply(virtualCam.projectionMatrix);
    textureMatrix.multiply(virtualCam.matrixWorldInverse);

    // Render reflected scene into half-res target with below-water clipping
    const prevTarget = activeRenderer.getRenderTarget();
    const prevClip = activeRenderer.clippingPlanes;
    const prevLocalClip = activeRenderer.localClippingEnabled;
    const prevShadowAuto = activeRenderer.shadowMap.autoUpdate;

    mesh.visible = false;
    activeRenderer.shadowMap.autoUpdate = false;
    activeRenderer.clippingPlanes = [clipPlane];
    activeRenderer.setRenderTarget(reflectionRT);
    activeRenderer.clear();
    activeRenderer.render(scene, virtualCam);

    // Restore renderer state cleanly
    activeRenderer.setRenderTarget(prevTarget);
    activeRenderer.clippingPlanes = prevClip;
    activeRenderer.localClippingEnabled = prevLocalClip;
    activeRenderer.shadowMap.autoUpdate = prevShadowAuto;
    mesh.visible = true;
    uniforms.uHasReflection.value = 1.0;
  }

  function resize() {
    const [nw, nh] = getReflectSize();
    reflectionRT.setSize(nw, nh);
  }

  return {
    mesh,
    uniforms,
    reflectionRT,
    renderReflection,
    resize,
    setLightingMode(key) {
      if (key === 'golden') {
        mistUniforms.uOpacity.value = 0.85;
        mistUniforms.uMistColor.value.setHex(0xffdfc0);
        mistUniforms.uSunGlow.value.setHex(0xffc98a);
      } else if (key === 'morning') {
        mistUniforms.uOpacity.value = 1.05;
        mistUniforms.uMistColor.value.setHex(0xe6eff5);
        mistUniforms.uSunGlow.value.setHex(0xffffff);
      } else {
        mistUniforms.uOpacity.value = 0.25;
        mistUniforms.uMistColor.value.setHex(0x8882ad);
        mistUniforms.uSunGlow.value.setHex(0xd48e78);
      }
    },
    update(elapsed, skyState) {
      uniforms.uTime.value = elapsed;
      uniforms.uSunDir.value.copy(skyState.sunDir);
      uniforms.uSunColor.value.copy(skyState.sunLight.color);
      uniforms.uSkyColor.value.copy(skyState.hemiLight.color);
      uniforms.uFogColor.value.copy(skyState.fog.color);
      uniforms.uFogDensity.value = skyState.fog.density;
      mistUniforms.uTime.value = elapsed;
      mistUniforms.uSunDir.value.copy(skyState.sunDir);
    },
  };
}
