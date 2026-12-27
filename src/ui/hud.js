export function createHUD({ presets, lightingModes, initialPreset, initialLighting, onSelectPreset, onSelectLighting }) {
  const root = document.getElementById('hud');
  root.innerHTML = '';

  // Minimal Forza-inspired title badge
  const titleBadge = document.createElement('div');
  titleBadge.className = 'title-badge';
  titleBadge.innerHTML = `
    <span class="jp-sub">黒川渓谷 · KUROKAWA VALLEY</span>
    <h1>Japanese Mountain Touge</h1>
    <span class="meta">Map Preview · Free Roam Camera</span>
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

  // Subtle interaction hint
  const hint = document.createElement('div');
  hint.className = 'hint-pill';
  hint.textContent = 'Drag to orbit · Scroll to zoom · Right-drag to pan';
  root.appendChild(hint);

  return {
    setActivePreset(key) {
      camButtons.forEach((b, k) => b.classList.toggle('active', k === key));
    },
    setActiveLighting(key) {
      timeButtons.forEach((b, k) => b.classList.toggle('active', k === key));
    },
  };
}
