export function createHUD({ presets, lightingModes, initialPreset, initialLighting, onSelectPreset, onSelectLighting, onToggleAudio }) {
  const root = document.getElementById('hud');
  root.innerHTML = '';

  // Minimal Forza-inspired title badge
  const titleBadge = document.createElement('div');
  titleBadge.className = 'title-badge';
  titleBadge.innerHTML = `
    <span class="jp-sub">黒川渓谷 · KUROKAWA VALLEY</span>
    <h1>Japanese Mountain Touge</h1>
    <span class="meta">Drive Mode · Keep Left</span>
  `;
  root.appendChild(titleBadge);

  // Top-right time-of-day switcher
  const timeBar = document.createElement('div');
  timeBar.className = 'time-bar';
  const timeButtons = new Map();

  for (const mode of lightingModes) {
    const btn = document.createElement('button');
    btn.className = `time-btn${mode.key === initialLighting ? ' active' : ''}`;
    btn.textContent = mode.label;
    btn.addEventListener('click', () => {
      timeButtons.forEach((b, k) => b.classList.toggle('active', k === mode.key));
      onSelectLighting(mode.key);
    });
    timeButtons.set(mode.key, btn);
    timeBar.appendChild(btn);
  }
  // Compact procedural audio mute button inside the top-right time bar
  const audioBtn = document.createElement('button');
  audioBtn.className = 'time-btn';
  audioBtn.title = 'Toggle Engine Audio (U)';
  audioBtn.textContent = 'SFX On';
  audioBtn.addEventListener('click', () => {
    if (!onToggleAudio) return;
    const isMuted = onToggleAudio();
    audioBtn.textContent = isMuted ? 'SFX Off' : 'SFX On';
  });
  timeBar.appendChild(audioBtn);
  root.appendChild(timeBar);

  // Bottom camera preset bar
  const camBar = document.createElement('div');
  camBar.className = 'camera-bar';
  const camButtons = new Map();

  for (const p of presets) {
    const btn = document.createElement('button');
    btn.className = `cam-btn${p.key === initialPreset ? ' active' : ''}`;
    btn.textContent = p.label;
    btn.addEventListener('click', () => {
      camButtons.forEach((b, k) => b.classList.toggle('active', k === p.key));
      onSelectPreset(p.key);
    });
    camButtons.set(p.key, btn);
    camBar.appendChild(btn);
  }
  root.appendChild(camBar);

  // Left driving keybind strip
  const controlsPill = document.createElement('div');
  controlsPill.className = 'controls-pill';
  controlsPill.textContent = 'WASD Drive · Space Handbrake · C Cam · M Map · R Reset';
  root.appendChild(controlsPill);

  // Bottom-right digital speedometer card
  const speedo = document.createElement('div');
  speedo.className = 'speedo-card';
  speedo.innerHTML = `
    <div class="speedo-top">
      <span class="speedo-gear" id="speedo-gear">N</span>
      <span class="speedo-val" id="speedo-val">0</span>
    </div>
    <div class="speedo-unit">km/h</div>
    <div class="speedo-bar"><div class="speedo-bar-fill" id="speedo-bar-fill"></div></div>
    <div class="speedo-meta"><span id="speedo-cam">Chase Cam</span><span id="speedo-fps">60 fps</span></div>
  `;
  root.appendChild(speedo);

  const gearEl = speedo.querySelector('#speedo-gear');
  const valEl = speedo.querySelector('#speedo-val');
  const barEl = speedo.querySelector('#speedo-bar-fill');
  const camEl = speedo.querySelector('#speedo-cam');
  const fpsEl = speedo.querySelector('#speedo-fps');

  return {
    setActivePreset(key) {
      camButtons.forEach((b, k) => b.classList.toggle('active', k === key));
    },
    setActiveLighting(key) {
      timeButtons.forEach((b, k) => b.classList.toggle('active', k === key));
    },
    setAudioMuted(isMuted) {
      audioBtn.textContent = isMuted ? 'SFX Off' : 'SFX On';
    },
    updateSpeedometer({ kmh, gear, camLabel, fps, drawCalls }) {
      valEl.textContent = String(kmh);
      gearEl.textContent = gear;
      barEl.style.width = `${Math.min(100, (kmh / 92) * 100)}%`;
      if (camLabel) camEl.textContent = camLabel;
      if (fps !== undefined) {
        fpsEl.textContent = drawCalls !== undefined ? `${fps} fps · ${drawCalls} dc` : `${fps} fps`;
      }
    },
  };
}
