import * as THREE from 'three';

export const LIGHTING_PRESETS = {
  golden: {
    label: 'Golden Hour',
    sunElevation: 31,
    sunAzimuth: -118,
    sunColor: 0xffe2ba,
    sunIntensity: 3.65,
    hemiSky: 0x9ec8f2,
    hemiGround: 0x766a58,
    hemiIntensity: 1.42,
    fillColor: 0xa2c8ed,
    fillIntensity: 0.58,
    skyZenith: 0x2c64ad,
    skyHorizon: 0xf7d6ae,
    sunGlow: 0xffeed0,
    fogColor: 0xe6d4be,
    fogDensity: 0.00105,
    exposure: 1.22,
    cloudTint: 0xfff0dc,
    cloudShadow: 0x9cb0c9,
    lanternGlow: 1.0,
    shojiGlow: 0.55,
  },
  morning: {
    label: 'Morning Mist',
    sunElevation: 42,
    sunAzimuth: -58,
    sunColor: 0xfff7e6,
    sunIntensity: 3.35,
    hemiSky: 0xbfe0fa,
    hemiGround: 0x78846e,
    hemiIntensity: 1.48,
    fillColor: 0xb4d5f2,
    fillIntensity: 0.52,
    skyZenith: 0x4288cc,
    skyHorizon: 0xe4eff5,
    sunGlow: 0xffffff,
    fogColor: 0xd8e5ec,
    fogDensity: 0.00125,
    exposure: 1.16,
    cloudTint: 0xfafcff,
    cloudShadow: 0xa8bfd2,
    lanternGlow: 0.35,
    shojiGlow: 0.2,
  },
  twilight: {
    label: 'Twilight',
    sunElevation: 11,
    sunAzimuth: -140,
    sunColor: 0xff9f73,
    sunIntensity: 2.25,
    hemiSky: 0x6c84bd,
    hemiGround: 0x4b425c,
    hemiIntensity: 1.28,
    fillColor: 0x6e88c4,
    fillIntensity: 0.62,
    skyZenith: 0x1b2e5e,
    skyHorizon: 0xdc8872,
    sunGlow: 0xffbe8a,
    fogColor: 0x5c5478,
    fogDensity: 0.00125,
    exposure: 1.24,
    cloudTint: 0xebaa96,
    cloudShadow: 0x3e4972,
    lanternGlow: 3.1,
    shojiGlow: 2.0,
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

        // Below horizon match fog color smoothly
        if (d.y < 0.0) {
          col = mix(uHorizonColor, uCloudShadow * 0.55, clamp(-d.y * 4.0, 0.0, 1.0));
        }

        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });

  const skyMesh = new THREE.Mesh(skyGeo, skyMat);
  skyMesh.frustumCulled = false;
  scene.add(skyMesh);

  // Authoritative single sun directional light with tight valley shadow frustum
  const sunLight = new THREE.DirectionalLight(preset.sunColor, preset.sunIntensity);
  sunLight.position.copy(sunDir).multiplyScalar(320);
  sunLight.castShadow = true;
  sunLight.shadow.mapSize.set(2048, 2048);
  sunLight.shadow.camera.near = 60;
  sunLight.shadow.camera.far = 760;
  const sBound = 240;
  sunLight.shadow.camera.left = -sBound;
  sunLight.shadow.camera.right = sBound;
  sunLight.shadow.camera.top = sBound;
  sunLight.shadow.camera.bottom = -sBound;
  sunLight.shadow.bias = -0.00025;
  sunLight.shadow.normalBias = 0.32;
  scene.add(sunLight);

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

  const state = {
    presetKey: initialPresetKey,
    sunDir: sunDir.clone(),
    skyMesh,
    sunLight,
    hemiLight,
    fog,
    uniforms,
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
      sunLight.position.copy(nd).multiplyScalar(320);

      hemiLight.color.setHex(p.hemiSky);
      hemiLight.groundColor.setHex(p.hemiGround);
      hemiLight.intensity = p.hemiIntensity;

      fillLight.color.setHex(p.fillColor);
      fillLight.intensity = p.fillIntensity;
      fillLight.position.copy(nd).multiplyScalar(-180);
      fillLight.position.y = Math.max(fillLight.position.y, 90);

      fog.color.setHex(p.fogColor);
      fog.density = p.fogDensity;
      if (renderer) renderer.toneMappingExposure = p.exposure;
      if (onUpdate) onUpdate(p);
    },
    update(elapsed) {
      uniforms.uTime.value = elapsed;
    },
  };

  return state;
}
