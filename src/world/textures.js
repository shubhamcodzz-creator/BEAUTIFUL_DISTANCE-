import * as THREE from 'three';
import { mulberry32 } from './math.js';

function makeCanvas(w, h) {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  return canvas;
}

function finalizeTexture(canvas, { srgb = true, repeat = [1, 1], anisotropy = 8 } = {}) {
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeat[0], repeat[1]);
  tex.anisotropy = anisotropy;
  if (srgb) tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

export function createProceduralTextures() {
  return {
    asphalt: createAsphaltTextures(),
    terrainDetail: createTerrainDetailTexture(),
    roofTile: createKawaraRoofTextures(),
    plasterWall: createPlasterWallTexture(),
    darkTimber: createDarkTimberTexture(),
    shoji: createShojiTexture(),
    stoneWall: createStoneWallTextures(),
    bark: createBarkTexture(),
    chevronSign: createChevronTexture(),
    stopSign: createStopSignTexture(),
    vendingRed: createVendingTexture('#d63b2f'),
    vendingBlue: createVendingTexture('#2f6fb5'),
    vendingWhite: createVendingTexture('#e8edf2'),
    busStopSign: createBusStopSignTexture(),
  };
}

function createAsphaltTextures() {
  const w = 512;
  const h = 512;
  const colorCanvas = makeCanvas(w, h);
  const bumpCanvas = makeCanvas(w, h);
  const roughCanvas = makeCanvas(w, h);
  const cCtx = colorCanvas.getContext('2d');
  const bCtx = bumpCanvas.getContext('2d');
  const rCtx = roughCanvas.getContext('2d');
  const rand = mulberry32(101);

  // Base weathered slate asphalt (brightened slightly for strong sunlit legibility)
  cCtx.fillStyle = '#484c54';
  cCtx.fillRect(0, 0, w, h);
  bCtx.fillStyle = '#808080';
  bCtx.fillRect(0, 0, w, h);
  rCtx.fillStyle = '#c0c0c0';
  rCtx.fillRect(0, 0, w, h);

  // Subtle tire wear lanes (two per lane)
  const laneTracks = [0.22, 0.36, 0.64, 0.78];
  for (const u of laneTracks) {
    const gx = cCtx.createLinearGradient(u * w - 28, 0, u * w + 28, 0);
    gx.addColorStop(0, 'rgba(22,24,28,0)');
    gx.addColorStop(0.5, 'rgba(22,24,28,0.28)');
    gx.addColorStop(1, 'rgba(22,24,28,0)');
    cCtx.fillStyle = gx;
    cCtx.fillRect(u * w - 28, 0, 56, h);

    // Slightly smoother roughness in tire polish tracks
    const rg = rCtx.createLinearGradient(u * w - 26, 0, u * w + 26, 0);
    rg.addColorStop(0, 'rgba(130,130,130,0)');
    rg.addColorStop(0.5, 'rgba(125,125,125,0.45)');
    rg.addColorStop(1, 'rgba(130,130,130,0)');
    rCtx.fillStyle = rg;
    rCtx.fillRect(u * w - 26, 0, 52, h);
  }

  // Asphalt mineral aggregate
  for (let i = 0; i < 18000; i++) {
    const x = rand() * w;
    const y = rand() * h;
    const s = 1 + rand() * 1.8;
    const v = 42 + Math.floor(rand() * 44);
    cCtx.fillStyle = `rgba(${v},${v + 1},${v + 4},0.35)`;
    cCtx.fillRect(x, y, s, s);
    const bv = 90 + Math.floor(rand() * 85);
    bCtx.fillStyle = `rgba(${bv},${bv},${bv},0.45)`;
    bCtx.fillRect(x, y, s, s);
  }

  // Shoulder gravel edge darkening
  const leftEdge = cCtx.createLinearGradient(0, 0, 28, 0);
  leftEdge.addColorStop(0, 'rgba(58,54,48,0.75)');
  leftEdge.addColorStop(1, 'rgba(58,54,48,0)');
  cCtx.fillStyle = leftEdge;
  cCtx.fillRect(0, 0, 28, h);

  const rightEdge = cCtx.createLinearGradient(w - 28, 0, w, 0);
  rightEdge.addColorStop(0, 'rgba(58,54,48,0)');
  rightEdge.addColorStop(1, 'rgba(58,54,48,0.75)');
  cCtx.fillStyle = rightEdge;
  cCtx.fillRect(w - 28, 0, 28, h);

  // Crisp wide white shoulder lines for high visibility from aerial and street views
  cCtx.fillStyle = 'rgba(250, 248, 242, 0.96)';
  cCtx.fillRect(22, 0, 14, h);
  cCtx.fillRect(w - 36, 0, 14, h);

  // Iconic bold Japanese touge amber-yellow double center line
  cCtx.fillStyle = 'rgba(245, 190, 56, 0.98)';
  cCtx.fillRect(w / 2 - 14, 0, 10, h);
  cCtx.fillRect(w / 2 + 4, 0, 10, h);

  // Subtle dashed lane-guide ticks
  cCtx.fillStyle = 'rgba(240, 240, 234, 0.25)';
  cCtx.fillRect(w * 0.25, 0, 4, h * 0.35);
  cCtx.fillRect(w * 0.75, h * 0.5, 4, h * 0.35);

  // Slight paint distress so lines feel real
  for (let i = 0; i < 420; i++) {
    const x = rand() < 0.5 ? w / 2 - 14 + rand() * 28 : rand() < 0.5 ? 22 + rand() * 14 : w - 36 + rand() * 14;
    const y = rand() * h;
    cCtx.fillStyle = 'rgba(72,76,84,0.28)';
    cCtx.fillRect(x, y, 2 + rand() * 3, 2 + rand() * 4);
  }

  return {
    map: finalizeTexture(colorCanvas, { srgb: true, repeat: [1, 1] }),
    bumpMap: finalizeTexture(bumpCanvas, { srgb: false, repeat: [1, 1] }),
    roughnessMap: finalizeTexture(roughCanvas, { srgb: false, repeat: [1, 1] }),
  };
}

function createTerrainDetailTexture() {
  const s = 512;
  const canvas = makeCanvas(s, s);
  const ctx = canvas.getContext('2d');
  const rand = mulberry32(202);
  ctx.fillStyle = '#dadada';
  ctx.fillRect(0, 0, s, s);
  for (let i = 0; i < 24000; i++) {
    const x = rand() * s;
    const y = rand() * s;
    const w = 1 + rand() * 4;
    const h = 1 + rand() * 4;
    const v = 185 + Math.floor(rand() * 68);
    ctx.fillStyle = `rgba(${v},${v + (rand() > 0.5 ? 4 : -4)},${v - 6},0.28)`;
    ctx.fillRect(x, y, w, h);
  }
  return finalizeTexture(canvas, { srgb: true, repeat: [26, 26] });
}

function createKawaraRoofTextures() {
  const s = 256;
  const colorCanvas = makeCanvas(s, s);
  const bumpCanvas = makeCanvas(s, s);
  const cCtx = colorCanvas.getContext('2d');
  const bCtx = bumpCanvas.getContext('2d');
  const rand = mulberry32(303);

  cCtx.fillStyle = '#2d323a';
  cCtx.fillRect(0, 0, s, s);
  bCtx.fillStyle = '#606060';
  bCtx.fillRect(0, 0, s, s);

  const cols = 12;
  const rows = 8;
  const cw = s / cols;
  const rh = s / rows;

  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const x = c * cw;
      const y = r * rh;
      const shade = Math.floor(rand() * 14);
      const grad = cCtx.createLinearGradient(x, y, x + cw, y);
      grad.addColorStop(0, `rgb(${28 + shade},${32 + shade},${39 + shade})`);
      grad.addColorStop(0.5, `rgb(${58 + shade},${63 + shade},${72 + shade})`);
      grad.addColorStop(1, `rgb(${22 + shade},${25 + shade},${31 + shade})`);
      cCtx.fillStyle = grad;
      cCtx.fillRect(x, y, cw, rh - 1);

      cCtx.fillStyle = 'rgba(12,14,18,0.6)';
      cCtx.fillRect(x, y + rh - 3, cw, 3);

      const bGrad = bCtx.createLinearGradient(x, y, x + cw, y);
      bGrad.addColorStop(0, '#303030');
      bGrad.addColorStop(0.5, '#eaeaea');
      bGrad.addColorStop(1, '#303030');
      bCtx.fillStyle = bGrad;
      bCtx.fillRect(x, y, cw, rh - 2);
    }
  }

  return {
    map: finalizeTexture(colorCanvas, { srgb: true, repeat: [2, 2] }),
    bumpMap: finalizeTexture(bumpCanvas, { srgb: false, repeat: [2, 2] }),
  };
}

function createPlasterWallTexture() {
  const s = 256;
  const canvas = makeCanvas(s, s);
  const ctx = canvas.getContext('2d');
  const rand = mulberry32(404);
  ctx.fillStyle = '#e7dfd0';
  ctx.fillRect(0, 0, s, s);
  for (let i = 0; i < 4500; i++) {
    const x = rand() * s;
    const y = rand() * s;
    const v = 212 + Math.floor(rand() * 28);
    ctx.fillStyle = `rgba(${v},${v - 8},${v - 20},0.16)`;
    ctx.fillRect(x, y, 2 + rand() * 5, 2 + rand() * 5);
  }
  // Subtle lower rain weathering
  const g = ctx.createLinearGradient(0, s * 0.6, 0, s);
  g.addColorStop(0, 'rgba(90,78,62,0)');
  g.addColorStop(1, 'rgba(72,62,48,0.22)');
  ctx.fillStyle = g;
  ctx.fillRect(0, s * 0.6, s, s * 0.4);
  return finalizeTexture(canvas, { srgb: true, repeat: [1, 1] });
}

function createDarkTimberTexture() {
  const s = 256;
  const canvas = makeCanvas(s, s);
  const ctx = canvas.getContext('2d');
  const rand = mulberry32(505);
  ctx.fillStyle = '#3b2b20';
  ctx.fillRect(0, 0, s, s);
  for (let x = 0; x < s; x += 2) {
    const v = Math.floor(rand() * 18);
    ctx.fillStyle = `rgba(${42 + v},${30 + v * 0.7},${21 + v * 0.5},0.55)`;
    ctx.fillRect(x, 0, 2, s);
  }
  return finalizeTexture(canvas, { srgb: true, repeat: [1, 1] });
}

function createShojiTexture() {
  const s = 256;
  const canvas = makeCanvas(s, s);
  const ctx = canvas.getContext('2d');
  const grad = ctx.createLinearGradient(0, 0, 0, s);
  grad.addColorStop(0, '#ffe9b8');
  grad.addColorStop(1, '#f4cf86');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, s, s);

  // Dark wooden kumiko lattice
  ctx.fillStyle = '#3a271a';
  const cols = 4;
  const rows = 6;
  for (let c = 0; c <= cols; c++) {
    const x = (c / cols) * s;
    ctx.fillRect(x - 3, 0, 6, s);
  }
  for (let r = 0; r <= rows; r++) {
    const y = (r / rows) * s;
    ctx.fillRect(0, y - 3, s, 6);
  }
  return finalizeTexture(canvas, { srgb: true, repeat: [1, 1] });
}

function createStoneWallTextures() {
  const s = 256;
  const colorCanvas = makeCanvas(s, s);
  const bumpCanvas = makeCanvas(s, s);
  const cCtx = colorCanvas.getContext('2d');
  const bCtx = bumpCanvas.getContext('2d');
  const rand = mulberry32(606);

  cCtx.fillStyle = '#48494c';
  cCtx.fillRect(0, 0, s, s);
  bCtx.fillStyle = '#383838';
  bCtx.fillRect(0, 0, s, s);

  const rows = 6;
  const rh = s / rows;
  for (let r = 0; r < rows; r++) {
    let x = -(rand() * 32);
    while (x < s + 32) {
      const bw = 38 + rand() * 36;
      const tone = 92 + Math.floor(rand() * 44);
      const moss = rand() < 0.22 ? 12 : 0;
      cCtx.fillStyle = `rgb(${tone},${tone + moss},${tone - 4})`;
      cCtx.fillRect(x + 2, r * rh + 2, bw - 4, rh - 4);
      bCtx.fillStyle = `rgb(${150 + rand() * 80},${150 + rand() * 80},${150 + rand() * 80})`;
      bCtx.fillRect(x + 3, r * rh + 3, bw - 6, rh - 6);
      x += bw;
    }
  }

  return {
    map: finalizeTexture(colorCanvas, { srgb: true, repeat: [2, 1] }),
    bumpMap: finalizeTexture(bumpCanvas, { srgb: false, repeat: [2, 1] }),
  };
}

function createBarkTexture() {
  const s = 256;
  const canvas = makeCanvas(s, s);
  const ctx = canvas.getContext('2d');
  const rand = mulberry32(707);
  ctx.fillStyle = '#3e2d22';
  ctx.fillRect(0, 0, s, s);
  for (let i = 0; i < 240; i++) {
    const x = rand() * s;
    const w = 1 + rand() * 4;
    const dark = rand() < 0.5;
    ctx.fillStyle = dark ? 'rgba(26,18,12,0.5)' : 'rgba(92,68,52,0.4)';
    ctx.fillRect(x, 0, w, s);
  }
  return finalizeTexture(canvas, { srgb: true, repeat: [1, 3] });
}

function createChevronTexture() {
  const w = 128;
  const h = 128;
  const canvas = makeCanvas(w, h);
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#c83428';
  ctx.fillRect(0, 0, w, h);
  ctx.strokeStyle = '#f8f6f0';
  ctx.lineWidth = 22;
  ctx.lineCap = 'square';
  ctx.lineJoin = 'miter';
  ctx.beginPath();
  ctx.moveTo(28, 16);
  ctx.lineTo(88, h / 2);
  ctx.lineTo(28, h - 16);
  ctx.stroke();
  return finalizeTexture(canvas, { srgb: true, repeat: [1, 1] });
}

function createStopSignTexture() {
  const s = 128;
  const canvas = makeCanvas(s, s);
  const ctx = canvas.getContext('2d');
  ctx.clearRect(0, 0, s, s);
  ctx.fillStyle = '#c82e26';
  ctx.beginPath();
  ctx.moveTo(64, 118);
  ctx.lineTo(10, 16);
  ctx.lineTo(118, 16);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = '#f8f6f2';
  ctx.lineWidth = 6;
  ctx.stroke();
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 20px sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('止まれ', 64, 52);
  return finalizeTexture(canvas, { srgb: true, repeat: [1, 1] });
}

function createVendingTexture(accentHex) {
  const w = 128;
  const h = 256;
  const canvas = makeCanvas(w, h);
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = accentHex;
  ctx.fillRect(0, 0, w, h);

  // Illuminated glass drink display panel
  ctx.fillStyle = '#fdfaf2';
  ctx.fillRect(10, 18, w - 20, 126);

  const colors = ['#d63a2f', '#2e7ac4', '#3ca35a', '#f2b830', '#4a3525', '#e87a98'];
  for (let r = 0; r < 3; r++) {
    const ry = 28 + r * 38;
    ctx.fillStyle = '#dde2e8';
    ctx.fillRect(12, ry + 26, w - 24, 5);
    for (let c = 0; c < 6; c++) {
      ctx.fillStyle = colors[(r * 3 + c) % colors.length];
      ctx.fillRect(16 + c * 16, ry + 4, 11, 22);
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(16 + c * 16, ry + 28, 11, 3);
    }
  }

  // Dispense slot
  ctx.fillStyle = '#1b1d22';
  ctx.fillRect(14, 178, w - 28, 42);
  // Coin slot & glow panel
  ctx.fillStyle = '#eef4ff';
  ctx.fillRect(86, 152, 24, 16);
  return finalizeTexture(canvas, { srgb: true, repeat: [1, 1] });
}

function createBusStopSignTexture() {
  const s = 128;
  const canvas = makeCanvas(s, s);
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#f8f6f0';
  ctx.fillRect(0, 0, s, s);
  ctx.fillStyle = '#2466a8';
  ctx.fillRect(0, 0, s, 46);
  ctx.fillStyle = '#d63e2d';
  ctx.fillRect(0, 82, s, 46);
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 28px sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('バス', 64, 24);
  ctx.fillStyle = '#1d2229';
  ctx.font = 'bold 24px sans-serif';
  ctx.fillText('黒川', 64, 65);
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 18px sans-serif';
  ctx.fillText('BUS', 64, 106);
  return finalizeTexture(canvas, { srgb: true, repeat: [1, 1] });
}
