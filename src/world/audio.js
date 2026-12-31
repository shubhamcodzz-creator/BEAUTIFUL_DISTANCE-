// Zero-asset Web Audio API procedural sound synthesizer:
// - Warm compact Japanese engine (dual detuned oscillators + low-pass exhaust resonance)
// - Tire scrub / drift squeal under corner slip or Space handbrake
// - Gentle speed-scaled aerodynamic wind rush
// Unlocks cleanly on first user interaction, suspends when muted or tab hidden (0% CPU when paused).

export function createAudioSynth() {
  let ctx = null;
  let masterGain = null;
  let engineOsc1 = null;
  let engineOsc2 = null;
  let engineFilter = null;
  let engineGain = null;
  let windFilter = null;
  let windGain = null;
  let tireFilter = null;
  let tireGain = null;
  let initialized = false;
  let muted = false;

  function initAudio() {
    if (initialized) return;
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;

    ctx = new AudioCtx();
    masterGain = ctx.createGain();
    masterGain.gain.value = muted ? 0.0 : 0.24;
    masterGain.connect(ctx.destination);

    // 1. Compact Japanese car engine synth (warm fundamental + harmonic overtone)
    engineOsc1 = ctx.createOscillator();
    engineOsc1.type = 'sawtooth';
    engineOsc1.frequency.value = 54;

    engineOsc2 = ctx.createOscillator();
    engineOsc2.type = 'triangle';
    engineOsc2.frequency.value = 108;

    engineFilter = ctx.createBiquadFilter();
    engineFilter.type = 'lowpass';
    engineFilter.frequency.value = 240;
    engineFilter.Q.value = 2.2;

    engineGain = ctx.createGain();
    engineGain.gain.value = 0.26;

    engineOsc1.connect(engineFilter);
    engineOsc2.connect(engineFilter);
    engineFilter.connect(engineGain);
    engineGain.connect(masterGain);

    engineOsc1.start();
    engineOsc2.start();

    // Shared 2-second procedural noise buffer for wind & tire scrub
    const sampleRate = ctx.sampleRate;
    const noiseLen = sampleRate * 2;
    const noiseBuffer = ctx.createBuffer(1, noiseLen, sampleRate);
    const data = noiseBuffer.getChannelData(0);
    let lastOut = 0;
    for (let i = 0; i < noiseLen; i++) {
      const white = Math.random() * 2 - 1;
      lastOut = (lastOut + 0.06 * white) / 1.06;
      data[i] = lastOut * 2.4;
    }

    // 2. Aerodynamic wind rush
    const windSrc = ctx.createBufferSource();
    windSrc.buffer = noiseBuffer;
    windSrc.loop = true;

    windFilter = ctx.createBiquadFilter();
    windFilter.type = 'bandpass';
    windFilter.frequency.value = 420;
    windFilter.Q.value = 0.9;

    windGain = ctx.createGain();
    windGain.gain.value = 0.0;

    windSrc.connect(windFilter);
    windFilter.connect(windGain);
    windGain.connect(masterGain);
    windSrc.start();

    // 3. Tire scrub / drift squeal
    const tireSrc = ctx.createBufferSource();
    tireSrc.buffer = noiseBuffer;
    tireSrc.loop = true;

    tireFilter = ctx.createBiquadFilter();
    tireFilter.type = 'bandpass';
    tireFilter.frequency.value = 1150;
    tireFilter.Q.value = 6.5;

    tireGain = ctx.createGain();
    tireGain.gain.value = 0.0;

    tireSrc.connect(tireFilter);
    tireFilter.connect(tireGain);
    tireGain.connect(masterGain);
    tireSrc.start();

    initialized = true;
  }

  // Unlock smoothly on first pointer or keyboard gesture
  const unlock = () => {
    initAudio();
    if (ctx && ctx.state === 'suspended' && !muted) {
      ctx.resume().catch(() => {});
    }
  };
  window.addEventListener('pointerdown', unlock, { once: true });
  window.addEventListener('keydown', unlock, { once: true });

  return {
    isMuted: () => muted,
    toggleMute() {
      muted = !muted;
      if (!initialized && !muted) initAudio();
      if (ctx && masterGain) {
        const now = ctx.currentTime;
        masterGain.gain.setTargetAtTime(muted ? 0.0 : 0.24, now, 0.05);
        if (!muted && ctx.state === 'suspended') ctx.resume().catch(() => {});
      }
      return muted;
    },
    setPaused(paused) {
      if (!ctx) return;
      if (paused && ctx.state === 'running') {
        ctx.suspend().catch(() => {});
      } else if (!paused && !muted && ctx.state === 'suspended') {
        ctx.resume().catch(() => {});
      }
    },
    update({ kmh = 0, gear = 'N', throttle = 0, slip = 0 }) {
      if (!initialized || !ctx || ctx.state !== 'running' || muted) return;
      const now = ctx.currentTime;

      // Map speed + gear into realistic rev band (compact N600 revs eagerly!)
      const gearNum = gear === 'R' ? 1 : gear === 'N' ? 1 : Number(gear) || 1;
      const speedNorm = Math.min(kmh / 92, 1);
      const gearBands = [0, 18, 34, 50, 66, 80, 96];
      const low = gearBands[Math.max(0, gearNum - 1)] || 0;
      const high = gearBands[Math.min(6, gearNum)] || 96;
      const inGear = Math.max(0, Math.min(1, (kmh - low * 0.72) / Math.max(10, high - low * 0.72)));

      const baseFreq = 46 + inGear * 92 + throttle * 16;
      engineOsc1.frequency.setTargetAtTime(baseFreq, now, 0.04);
      engineOsc2.frequency.setTargetAtTime(baseFreq * 2.01, now, 0.04);
      engineFilter.frequency.setTargetAtTime(210 + inGear * 480 + throttle * 260, now, 0.05);
      engineGain.gain.setTargetAtTime(0.18 + throttle * 0.14 + speedNorm * 0.1, now, 0.05);

      // Wind rush scales smoothly with speed^2
      const windLevel = speedNorm * speedNorm * 0.28;
      windGain.gain.setTargetAtTime(windLevel, now, 0.08);
      windFilter.frequency.setTargetAtTime(320 + speedNorm * 680, now, 0.08);

      // Tire squeal when slipping / handbrake drifting at speed
      const squeal = kmh > 10 ? Math.min(1, Math.max(0, slip - 0.18) * 1.4) * 0.22 : 0.0;
      tireGain.gain.setTargetAtTime(squeal, now, 0.04);
      tireFilter.frequency.setTargetAtTime(980 + speedNorm * 420, now, 0.05);
    },
  };
}
