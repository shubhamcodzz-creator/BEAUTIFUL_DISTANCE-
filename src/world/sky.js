import * as THREE from 'three';

export const LIGHTING_PRESETS = {
  golden: {
    label: 'Golden Hour',
    sunElevation: 19,
    sunAzimuth: -116,
    sunColor: 0xffc682,
    sunIntensity: 4.1,
    hemiSky: 0x8cbef0,
    hemiGround: 0x6b5d4c,
    hemiIntensity: 1.45,
    fillColor: 0x7eb0e8,
    fillIntensity: 0.72,
    skyZenith: 0x1b4c99,
    skyHorizon: 0xffba78,
    sunGlow: 0xffe6b3,
    fogColor: 0xe3ccb2,
    fogDensity: 0.00095,
    exposure: 1.12,
    envIntensity: 0.92,
    cloudTint: 0xffe8c8,
    cloudShadow: 0x7c92b8,
    lanternGlow: 1.95,
    shojiGlow: 1.25,
  },
  morning: {
    label: 'Morning Mist',
    sunElevation: 38,
    sunAzimuth: -60,
    sunColor: 0xfff8ea,
    sunIntensity: 3.35,
    hemiSky: 0xaad4f8,
    hemiGround: 0x687862,
    hemiIntensity: 1.58,
    fillColor: 0xa5ccf0,
    fillIntensity: 0.65,
    skyZenith: 0x2a72c4,
    skyHorizon: 0xdcebf4,
    sunGlow: 0xffffff,
    fogColor: 0xd4e4ee,
    fogDensity: 0.00112,
    exposure: 1.08,
    envIntensity: 0.95,
    cloudTint: 0xffffff,
    cloudShadow: 0x94b2cc,
    lanternGlow: 0.65,
    shojiGlow: 0.35,
  },
  twilight: {
    label: 'Twilight',
    sunElevation: 7.5,
    sunAzimuth: -140,
    sunColor: 0xff8252,
    sunIntensity: 2.35,
    hemiSky: 0x5c7bc2,
    hemiGround: 0x423859,
    hemiIntensity: 1.32,
    fillColor: 0x5f7fc7,
    fillIntensity: 0.68,
    skyZenith: 0x101e4a,
    skyHorizon: 0xe07662,
    sunGlow: 0xffad73,
    fogColor: 0x50496b,
    fogDensity: 0.00105,
    exposure: 1.22,
    envIntensity: 0.62,
    cloudTint: 0xeb9b86,
    cloudShadow: 0x2d3760,
    lanternGlow: 3.6,
    shojiGlow: 2.45,
  },
};

export function directionFromAngles(elevationDeg, azimuthDeg) {
  const el = THREE.MathUtils.degToRad(elevationDeg);
  const az = THREE.MathUtils.degToRad(azimuthDeg);
  return new THREE.Vector3(
    Math.cos(el) * Math.sin(az),
    Math.sin(el),
    Math.cos(el) * Math.cos(az)
  ).normalize();
}

export function createSkySystem(scene, initialPresetKey = 'golden') {
  const preset = LIGHTING_PRESETS[initialPresetKey];
  const sunDir = directionFromAngles(preset.sunElevation, preset.sunAzimuth);

  const uniforms = {
    uSunDir: { value: sunDir.clone() },
    uZenithColor: { value: new THREE.Color(preset.skyZenith) },
    uHorizonColor: { value: new THREE.Color(preset.skyHorizon) },
    uSunGlowColor: { value: new THREE.Color(preset.sunGlow) },
    uCloudTint: { value: new THREE.Color(preset.cloudTint) },
    uCloudShadow: { value: new THREE.Color(preset.cloudShadow) },
    uTime: { value: 0 },
  };

  const skyGeo = new THREE.SphereGeometry(2200, 48, 32);
  const skyMat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
    uniforms,
    vertexShader: /* glsl */ `
      varying vec3 vWorldDir;
      void main() {
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorldDir = normalize(position);
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uSunDir;
      uniform vec3 uZenithColor;
      uniform vec3 uHorizonColor;
      uniform vec3 uSunGlowColor;
      uniform vec3 uCloudTint;
      uniform vec3 uCloudShadow;
      uniform float uTime;
      varying vec3 vWorldDir;

      float hash(vec2 p) {
        return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
      }

      float vnoise(vec2 p) {
        vec2 i = floor(p);
        vec2 f = fract(p);
        vec2 u = f * f * (3.0 - 2.0 * f);
        return mix(
          mix(hash(i + vec2(0.0, 0.0)), hash(i + vec2(1.0, 0.0)), u.x),
          mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x),
          u.y
        );
      }

      float fbm(vec2 p) {
        float v = 0.0;
        float a = 0.5;
        mat2 rot = mat2(0.8, 0.6, -0.6, 0.8);
        for (int i = 0; i < 4; i++) {
          v += a * vnoise(p);
          p = rot * p * 2.04;
          a *= 0.5;
        }
        return v;
      }

      void main() {
        vec3 d = normalize(vWorldDir);
        float h = clamp(d.y, 0.0, 1.0);

        // Smooth Rayleigh-style vertical gradient
        float grad = pow(h, 0.48);
        vec3 col = mix(uHorizonColor, uZenithColor, grad);

        // Warm horizon atmospheric band
        float band = exp(-abs(d.y) * 7.5);
        col = mix(col, mix(uHorizonColor, uSunGlowColor, 0.28), band * 0.45);

        // Mie forward scattering aureole & crisp limb-darkened sun disc
        float sunAmt = max(dot(d, normalize(uSunDir)), 0.0);
        col += uSunGlowColor * pow(sunAmt, 6.0) * 0.26;
        col += uSunGlowColor * pow(sunAmt, 42.0) * 0.42;
        float sunDisc = smoothstep(0.9991, 0.99965, sunAmt);
        col += uSunGlowColor * sunDisc * 3.8;

        // Soft drifting stylized alpine clouds
        if (d.y > 0.02) {
          vec2 uv = d.xz / (d.y + 0.16) * 1.45 + vec2(uTime * 0.008, uTime * 0.004);
          float n = fbm(uv);
          float n2 = fbm(uv * 2.1 + vec2(3.7, 1.9));
          float cloudMask = smoothstep(0.50, 0.78, n * 0.78 + n2 * 0.22);
          float fade = smoothstep(0.02, 0.22, d.y);
          float lit = smoothstep(0.32, 0.82, n2 + sunAmt * 0.35);
          vec3 cloudCol = mix(uCloudShadow, uCloudTint, lit);
          cloudCol += uSunGlowColor * pow(sunAmt, 8.0) * 0.22;
          col = mix(col, cloudCol, cloudMask * fade * 0.62);
        }

        // Below horizon match muted distant mountain/fog tone cleanly
        if (d.y < 0.0) {
          col = mix(uHorizonColor, uCloudShadow * 0.42, clamp(-d.y * 2.2, 0.0, 1.0));
        }

        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });

  const skyMesh = new THREE.Mesh(skyGeo, skyMat);
  skyMesh.frustumCulled = false;
  scene.add(skyMesh);

  // Authoritative single sun directional light with tight 100m x 100m texel-snapped shadow frustum
  const sunLight = new THREE.DirectionalLight(preset.sunColor, preset.sunIntensity);
  sunLight.position.copy(sunDir).multiplyScalar(190);
  sunLight.castShadow = true;
  sunLight.shadow.mapSize.set(1024, 1024);
  sunLight.shadow.radius = 2.6;
  sunLight.shadow.camera.near = 25;
  sunLight.shadow.camera.far = 420;
  const sBound = 50; // 100m x 100m tight frustum centered on active car/camera target
  sunLight.shadow.camera.left = -sBound;
  sunLight.shadow.camera.right = sBound;
  sunLight.shadow.camera.top = sBound;
  sunLight.shadow.camera.bottom = -sBound;
  sunLight.shadow.bias = -0.0004;
  sunLight.shadow.normalBias = 0.28;
  scene.add(sunLight);
  scene.add(sunLight.target);

  // Calibrated sky/ground hemisphere fill
  const hemiLight = new THREE.HemisphereLight(preset.hemiSky, preset.hemiGround, preset.hemiIntensity);
  scene.add(hemiLight);

  // Subtle shadowless cool sky-bounce fill opposite the sun so shadowed foliage stays rich
  const fillLight = new THREE.DirectionalLight(preset.fillColor, preset.fillIntensity);
  fillLight.position.copy(sunDir).multiplyScalar(-180);
  fillLight.position.y = Math.max(fillLight.position.y, 90);
  scene.add(fillLight);

  // Aerial perspective fog matched to horizon
  const fog = new THREE.FogExp2(preset.fogColor, preset.fogDensity);
  scene.fog = fog;

  // Bake physically coherent scene.environment IBL from the procedural sky (sun-stripped to avoid double-sun)
  let pmrem = null;
  let currentEnvRT = null;
  function bakeEnvironmentIBL(renderer, p) {
    if (!renderer) return;
    if (!pmrem) {
      pmrem = new THREE.PMREMGenerator(renderer);
      pmrem.compileEquirectangularShader();
    }
    const envScene = new THREE.Scene();
    const envGeo = new THREE.SphereGeometry(50, 24, 16);
    const envMat = new THREE.ShaderMaterial({
      side: THREE.BackSide,
      uniforms: {
        uZenith: { value: new THREE.Color(p.skyZenith) },
        uHorizon: { value: new THREE.Color(p.skyHorizon) },
        uGround: { value: new THREE.Color(p.hemiGround) },
      },
      vertexShader: `varying vec3 vDir; void main() { vDir = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
      fragmentShader: `
        uniform vec3 uZenith; uniform vec3 uHorizon; uniform vec3 uGround;
        varying vec3 vDir;
        void main() {
          float y = vDir.y;
          vec3 col = y >= 0.0
            ? mix(uHorizon, uZenith, pow(clamp(y, 0.0, 1.0), 0.55))
            : mix(uHorizon, uGround, clamp(-y * 2.5, 0.0, 1.0));
          gl_FragColor = vec4(col, 1.0);
        }
      `,
    });
    const envDome = new THREE.Mesh(envGeo, envMat);
    envScene.add(envDome);

    const nextRT = pmrem.fromScene(envScene, 0.04);
    if (currentEnvRT) currentEnvRT.dispose();
    currentEnvRT = nextRT;
    scene.environment = nextRT.texture;
    if ('environmentIntensity' in scene) {
      scene.environmentIntensity = p.envIntensity ?? 0.6;
    }
    envGeo.dispose();
    envMat.dispose();
  }

  const state = {
    presetKey: initialPresetKey,
    sunDir: sunDir.clone(),
    skyMesh,
    sunLight,
    hemiLight,
    fog,
    uniforms,
    bakeEnvironmentIBL(renderer) {
      bakeEnvironmentIBL(renderer, LIGHTING_PRESETS[state.presetKey]);
    },
    applyPreset(key, renderer, onUpdate) {
      const p = LIGHTING_PRESETS[key];
      if (!p) return;
      state.presetKey = key;
      const nd = directionFromAngles(p.sunElevation, p.sunAzimuth);
      state.sunDir.copy(nd);
      uniforms.uSunDir.value.copy(nd);
      uniforms.uZenithColor.value.setHex(p.skyZenith);
      uniforms.uHorizonColor.value.setHex(p.skyHorizon);
      uniforms.uSunGlowColor.value.setHex(p.sunGlow);
      uniforms.uCloudTint.value.setHex(p.cloudTint);
      uniforms.uCloudShadow.value.setHex(p.cloudShadow);

      sunLight.color.setHex(p.sunColor);
      sunLight.intensity = p.sunIntensity;
      sunLight.position.copy(nd).multiplyScalar(190).add(sunLight.target.position);

      hemiLight.color.setHex(p.hemiSky);
      hemiLight.groundColor.setHex(p.hemiGround);
      hemiLight.intensity = p.hemiIntensity;

      fillLight.color.setHex(p.fillColor);
      fillLight.intensity = p.fillIntensity;
      fillLight.position.copy(nd).multiplyScalar(-180);
      fillLight.position.y = Math.max(fillLight.position.y, 90);

      fog.color.setHex(p.fogColor);
      fog.density = p.fogDensity;
      if (renderer) {
        renderer.toneMappingExposure = p.exposure;
        bakeEnvironmentIBL(renderer, p);
      }
      if (onUpdate) onUpdate(p);
    },
    update(elapsed) {
      uniforms.uTime.value = elapsed;
    },
  };

  return state;
}
