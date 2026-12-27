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

function loadPBRSet(basePath, { repeat = [1, 1], anisotropy = 6 } = {}) {
  const loader = new THREE.TextureLoader();
  const setup = (file, srgb) => {
    const tex = loader.load(`${basePath}/${file}`);
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(repeat[0], repeat[1]);
    tex.generateMipmaps = true;
    tex.minFilter = THREE.LinearMipmapLinearFilter;
    tex.magFilter = THREE.LinearFilter;
    tex.anisotropy = anisotropy;
    if (srgb) tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  };
  return {
    map: setup('albedo.jpg', true),
    normalMap: setup('normal.jpg', false),
    roughnessMap: setup('roughness.jpg', false),
  };
}

function createRoadMarkingsOverlay() {
  const w = 512;
  const h = 512;
  const canvas = makeCanvas(w, h);
  const ctx = canvas.getContext('2d');
  const rand = mulberry32(4141);
  ctx.clearRect(0, 0, w, h);

  // Crisp wide white shoulder lines
  ctx.fillStyle = 'rgba(246, 244, 238, 0.94)';
  ctx.fillRect(22, 0, 14, h);
  ctx.fillRect(w - 36, 0, 14, h);

  // Bold Japanese touge double-yellow center line
  ctx.fillStyle = 'rgba(242, 186, 52, 0.96)';
  ctx.fillRect(w / 2 - 14, 0, 10, h);
  ctx.fillRect(w / 2 + 4, 0, 10, h);

  // Subtle realistic paint wear flecks
  ctx.globalCompositeOperation = 'destination-out';
  for (let i = 0; i < 420; i++) {
    const x = rand() < 0.5 ? w / 2 - 14 + rand() * 28 : rand() < 0.5 ? 22 + rand() * 14 : w - 36 + rand() * 14;
    const y = rand() * h;
    ctx.fillStyle = `rgba(0,0,0,${0.12 + rand() * 0.25})`;
    ctx.fillRect(x, y, 2 + rand() * 3, 2 + rand() * 4);
  }
  ctx.globalCompositeOperation = 'source-over';

  return finalizeTexture(canvas, { srgb: true, repeat: [1, 1], anisotropy: 4 });
}

export function createProceduralTextures() {
  return {
    asphalt: createAsphaltTextures(),
    asphaltPBR: loadPBRSet('./assets/textures/asphalt', { repeat: [1, 1], anisotropy: 4 }),
    gravelPBR: loadPBRSet('./assets/textures/gravel', { repeat: [1, 1], anisotropy: 4 }),
    rockPBR: loadPBRSet('./assets/textures/rock', { repeat: [1, 1], anisotropy: 4 }),
    groundPBR: loadPBRSet('./assets/textures/ground', { repeat: [1, 1], anisotropy: 4 }),
    roadMarkings: createRoadMarkingsOverlay(),
    terrainDetail: createTerrainDetailTexture(),
    terrainRock: createTerrainRockTexture(),
    terrainMoss: createTerrainMossTexture(),
    terrainSnow: createTerrainSnowTexture(),
    cedarFoliage: createCedarFoliageAlphaTexture(),
    mapleFoliage: createMapleFoliageAlphaTexture(),
    ginkgoFoliage: createGinkgoFoliageAlphaTexture(),
    grassCard: createGrassCardAlphaTexture(),
    sakuraFoliage: createSakuraFoliageAlphaTexture(),
    flowerCard: createFlowerPatchAlphaTexture(),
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

  // Base weathered matte slate asphalt (rough, non-glossy)
  cCtx.fillStyle = '#484c54';
  cCtx.fillRect(0, 0, w, h);
  bCtx.fillStyle = '#808080';
  bCtx.fillRect(0, 0, w, h);
  rCtx.fillStyle = '#eaeaea';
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

// Tileable procedural volcanic basalt rock with horizontal strata cracks for steep cliffs
function createTerrainRockTexture() {
  const s = 512;
  const canvas = makeCanvas(s, s);
  const ctx = canvas.getContext('2d');
  const rand = mulberry32(808);

  ctx.fillStyle = '#5c5b60';
  ctx.fillRect(0, 0, s, s);

  // Layered sedimentary / volcanic horizontal strata bands
  for (let y = 0; y < s; y += 6) {
    const shade = 70 + Math.floor(rand() * 44);
    const warm = Math.floor((rand() - 0.5) * 14);
    ctx.fillStyle = `rgba(${shade + warm},${shade},${shade - warm * 0.5},0.55)`;
    ctx.fillRect(0, y, s, 4 + rand() * 8);
  }

  // Fractured angular rock facets
  for (let i = 0; i < 420; i++) {
    const x = rand() * s;
    const y = rand() * s;
    const w = 14 + rand() * 42;
    const h = 8 + rand() * 24;
    const v = 54 + Math.floor(rand() * 68);
    ctx.fillStyle = `rgba(${v},${v - 1},${v + 2},0.34)`;
    ctx.fillRect(x, y, w, h);
    if (x + w > s) ctx.fillRect(x - s, y, w, h);
  }

  // Dark horizontal & vertical fracture lines
  ctx.strokeStyle = 'rgba(26, 26, 30, 0.55)';
  for (let i = 0; i < 90; i++) {
    const y = rand() * s;
    ctx.lineWidth = 1 + rand() * 2.2;
    ctx.beginPath();
    ctx.moveTo(0, y);
    for (let x = 32; x <= s; x += 32) {
      ctx.lineTo(x, y + (rand() - 0.5) * 10);
    }
    ctx.stroke();
  }

  // Mineral quartz speckles
  for (let i = 0; i < 14000; i++) {
    const x = rand() * s;
    const y = rand() * s;
    const v = 120 + Math.floor(rand() * 75);
    ctx.fillStyle = `rgba(${v},${v - 2},${v - 5},0.16)`;
    ctx.fillRect(x, y, 2, 2);
  }

  return finalizeTexture(canvas, { srgb: true, repeat: [1, 1] });
}

// Tileable velvety deep forest moss with clumped damp patches and warm lichen specks
function createTerrainMossTexture() {
  const s = 512;
  const canvas = makeCanvas(s, s);
  const ctx = canvas.getContext('2d');
  const rand = mulberry32(909);

  ctx.fillStyle = '#364f2a';
  ctx.fillRect(0, 0, s, s);

  // Overlapping soft moss pillows
  for (let i = 0; i < 1800; i++) {
    const x = rand() * s;
    const y = rand() * s;
    const r = 6 + rand() * 18;
    const g = 74 + Math.floor(rand() * 52);
    const rv = 42 + Math.floor(rand() * 34);
    const b = 28 + Math.floor(rand() * 20);
    ctx.fillStyle = `rgba(${rv},${g},${b},0.32)`;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
    if (x + r > s) {
      ctx.beginPath();
      ctx.arc(x - s, y, r, 0, Math.PI * 2);
      ctx.fill();
    }
    if (y + r > s) {
      ctx.beginPath();
      ctx.arc(x, y - s, r, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // Fine velvety bryophyte tufts
  for (let i = 0; i < 16000; i++) {
    const x = rand() * s;
    const y = rand() * s;
    const bright = rand() > 0.45;
    ctx.fillStyle = bright ? 'rgba(112, 148, 66, 0.25)' : 'rgba(28, 44, 22, 0.28)';
    ctx.fillRect(x, y, 2 + rand() * 2, 2 + rand() * 2);
  }

  return finalizeTexture(canvas, { srgb: true, repeat: [1, 1] });
}

// Tileable crisp alpine snow with subtle wind-scoured cool-blue drifts & frost grain
function createTerrainSnowTexture() {
  const s = 512;
  const canvas = makeCanvas(s, s);
  const ctx = canvas.getContext('2d');
  const rand = mulberry32(1010);

  ctx.fillStyle = '#e8eef5';
  ctx.fillRect(0, 0, s, s);

  // Subtle sculpted wind-drift shadow bands
  for (let i = 0; i < 65; i++) {
    const x = rand() * s;
    const y = rand() * s;
    const w = 60 + rand() * 140;
    const h = 14 + rand() * 34;
    const grad = ctx.createLinearGradient(x, y, x, y + h);
    grad.addColorStop(0, 'rgba(182, 200, 224, 0)');
    grad.addColorStop(0.5, 'rgba(176, 196, 222, 0.28)');
    grad.addColorStop(1, 'rgba(255, 255, 255, 0.25)');
    ctx.fillStyle = grad;
    ctx.fillRect(x, y, w, h);
    if (x + w > s) ctx.fillRect(x - s, y, w, h);
  }

  // Sparkling fine snow crystal grain
  for (let i = 0; i < 16000; i++) {
    const x = rand() * s;
    const y = rand() * s;
    ctx.fillStyle = rand() > 0.3 ? 'rgba(255, 255, 255, 0.42)' : 'rgba(186, 204, 226, 0.22)';
    ctx.fillRect(x, y, 2, 2);
  }

  return finalizeTexture(canvas, { srgb: true, repeat: [1, 1] });
}

// Alpha-cut feathery Japanese cedar (sugi) needle bough spray
function createCedarFoliageAlphaTexture() {
  const s = 512;
  const canvas = makeCanvas(s, s);
  const ctx = canvas.getContext('2d');
  const rand = mulberry32(1111);
  ctx.clearRect(0, 0, s, s);

  // Draw a layered fan of woody twigs lined with crisp needles
  function drawTwig(x0, y0, angle, len, width, depth) {
    const x1 = x0 + Math.cos(angle) * len;
    const y1 = y0 + Math.sin(angle) * len;
    ctx.strokeStyle = depth === 0 ? '#4d3a2c' : '#3a4a2b';
    ctx.lineWidth = width;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(x0, y0);
    ctx.lineTo(x1, y1);
    ctx.stroke();

    const needleCount = Math.floor(len / 5.5);
    for (let i = 1; i <= needleCount; i++) {
      const t = i / needleCount;
      const nx = x0 + (x1 - x0) * t;
      const ny = y0 + (y1 - y0) * t;
      const nLen = (14 + rand() * 14) * (1.0 - t * 0.42);
      for (const side of [-1, 1]) {
        const na = angle + side * (0.62 + rand() * 0.25);
        const shade = 185 + Math.floor(rand() * 70);
        // Light neutral green so per-instance vertex/instance color tints naturally
        ctx.strokeStyle = `rgb(${Math.floor(shade * 0.72)},${shade},${Math.floor(shade * 0.68)})`;
        ctx.lineWidth = 3.2;
        ctx.beginPath();
        ctx.moveTo(nx, ny);
        ctx.lineTo(nx + Math.cos(na) * nLen, ny + Math.sin(na) * nLen);
        ctx.stroke();
      }
    }

    if (depth > 0) {
      const subCount = 5;
      for (let i = 1; i <= subCount; i++) {
        const t = 0.2 + (i / subCount) * 0.72;
        const sx = x0 + (x1 - x0) * t;
        const sy = y0 + (y1 - y0) * t;
        for (const side of [-1, 1]) {
          drawTwig(sx, sy, angle + side * (0.58 + rand() * 0.2), len * (0.48 - t * 0.16), width * 0.65, depth - 1);
        }
      }
    }
  }

  // Central upward-radiating bough spray anchored at bottom center
  drawTwig(s * 0.5, s * 0.94, -Math.PI / 2, s * 0.8, 9, 2);
  drawTwig(s * 0.5, s * 0.88, -Math.PI / 2 - 0.52, s * 0.58, 7, 1);
  drawTwig(s * 0.5, s * 0.88, -Math.PI / 2 + 0.52, s * 0.58, 7, 1);
  drawTwig(s * 0.5, s * 0.82, -Math.PI / 2 - 0.92, s * 0.42, 6, 1);
  drawTwig(s * 0.5, s * 0.82, -Math.PI / 2 + 0.92, s * 0.42, 6, 1);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  tex.needsUpdate = true;
  return tex;
}

// Alpha-cut Japanese maple (momiji) multi-lobed leaf sprig cluster
function createMapleFoliageAlphaTexture() {
  const s = 512;
  const canvas = makeCanvas(s, s);
  const ctx = canvas.getContext('2d');
  const rand = mulberry32(1212);
  ctx.clearRect(0, 0, s, s);

  function drawMapleLeaf(cx, cy, radius, rot, shade) {
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(rot);
    ctx.fillStyle = `rgb(${shade},${Math.floor(shade * 0.94)},${Math.floor(shade * 0.9)})`;
    ctx.beginPath();
    const lobes = 7;
    for (let i = 0; i < lobes * 2; i++) {
      const a = (i / (lobes * 2)) * Math.PI * 2 - Math.PI / 2;
      const isTip = i % 2 === 0;
      const lobeLen = i === 0 ? radius * 1.15 : isTip ? radius * (0.72 + (lobes - Math.abs(i / 2 - 3)) * 0.06) : radius * 0.28;
      const px = Math.cos(a) * lobeLen;
      const py = Math.sin(a) * lobeLen;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  // Slender dark twigs radiating through the cluster
  ctx.strokeStyle = 'rgba(72, 54, 44, 0.92)';
  ctx.lineWidth = 4;
  for (let i = 0; i < 6; i++) {
    const a = -Math.PI * 0.88 + (i / 5) * Math.PI * 0.76;
    ctx.beginPath();
    ctx.moveTo(s * 0.5, s * 0.86);
    ctx.lineTo(s * 0.5 + Math.cos(a) * (160 + rand() * 90), s * 0.86 + Math.sin(a) * (160 + rand() * 90));
    ctx.stroke();
  }

  // Dense airy cloud of palmate leaves with transparent sky gaps
  for (let i = 0; i < 48; i++) {
    const a = rand() * Math.PI * 2;
    const dist = Math.sqrt(rand()) * 175;
    const cx = s * 0.5 + Math.cos(a) * dist;
    const cy = s * 0.48 + Math.sin(a) * dist * 0.9;
    const r = 28 + rand() * 24;
    const shade = 205 + Math.floor(rand() * 50);
    drawMapleLeaf(cx, cy, r, rand() * Math.PI * 2, shade);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  tex.needsUpdate = true;
  return tex;
}

// Alpha-cut golden ginkgo fan-shaped leaf sprig cluster
function createGinkgoFoliageAlphaTexture() {
  const s = 512;
  const canvas = makeCanvas(s, s);
  const ctx = canvas.getContext('2d');
  const rand = mulberry32(1313);
  ctx.clearRect(0, 0, s, s);

  function drawFanLeaf(cx, cy, r, rot, shade) {
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(rot);
    ctx.fillStyle = `rgb(${shade},${shade},${Math.floor(shade * 0.85)})`;
    ctx.beginPath();
    ctx.moveTo(0, r * 0.35);
    ctx.arc(0, 0, r, Math.PI * 0.16, Math.PI * 0.84, true);
    ctx.closePath();
    ctx.fill();
    // Classic ginkgo center notch
    ctx.globalCompositeOperation = 'destination-out';
    ctx.beginPath();
    ctx.moveTo(0, -r * 0.35);
    ctx.lineTo(-r * 0.1, -r * 1.05);
    ctx.lineTo(r * 0.1, -r * 1.05);
    ctx.closePath();
    ctx.fill();
    ctx.globalCompositeOperation = 'source-over';
    ctx.restore();
  }

  ctx.strokeStyle = 'rgba(84, 68, 48, 0.9)';
  ctx.lineWidth = 4;
  for (let i = 0; i < 5; i++) {
    const a = -Math.PI * 0.82 + (i / 4) * Math.PI * 0.64;
    ctx.beginPath();
    ctx.moveTo(s * 0.5, s * 0.86);
    ctx.lineTo(s * 0.5 + Math.cos(a) * (150 + rand() * 85), s * 0.86 + Math.sin(a) * (150 + rand() * 85));
    ctx.stroke();
  }

  for (let i = 0; i < 52; i++) {
    const a = rand() * Math.PI * 2;
    const dist = Math.sqrt(rand()) * 175;
    const cx = s * 0.5 + Math.cos(a) * dist;
    const cy = s * 0.48 + Math.sin(a) * dist * 0.9;
    const r = 26 + rand() * 22;
    const shade = 205 + Math.floor(rand() * 50);
    drawFanLeaf(cx, cy, r, rand() * Math.PI * 2, shade);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  tex.needsUpdate = true;
  return tex;
}

// High-res alpha-cut natural grass clump card: thin gracefully curved blades of varied heights & tones
function createGrassCardAlphaTexture() {
  const w = 512;
  const h = 512;
  const canvas = makeCanvas(w, h);
  const ctx = canvas.getContext('2d');
  const rand = mulberry32(1414);
  ctx.clearRect(0, 0, w, h);

  const bladeCount = 30;
  for (let i = 0; i < bladeCount; i++) {
    // Cluster roots organically around bottom center
    const rootSpread = (rand() - 0.5) * 230;
    const x0 = w * 0.5 + rootSpread;
    const y0 = h + 8;

    const bladeH = 145 + Math.pow(rand(), 0.72) * 330;
    const lean = (rootSpread / 115) * (65 + rand() * 85) + (rand() - 0.5) * 90;
    const cx = x0 + lean * 0.25;
    const cy = y0 - bladeH * 0.55;
    const x1 = x0 + lean;
    const y1 = y0 - bladeH;

    const halfBase = 5.5 + rand() * 6.5;

    // Neutral-bright botanical gradient so per-instance color tints cleanly while darker root blends with ground
    const grad = ctx.createLinearGradient(x0, y0, x1, y1);
    const isDryTip = rand() < 0.28;
    const rBase = Math.floor(88 + rand() * 24);
    const gBase = Math.floor(104 + rand() * 28);
    const bBase = Math.floor(62 + rand() * 18);
    grad.addColorStop(0.0, `rgb(${rBase},${gBase},${bBase})`);
    grad.addColorStop(0.45, `rgb(${Math.floor(rBase + 58)},${Math.floor(gBase + 72)},${Math.floor(bBase + 38)})`);
    if (isDryTip) {
      grad.addColorStop(1.0, `rgb(245, 226, 152)`);
    } else {
      grad.addColorStop(1.0, `rgb(218, 240, 166)`);
    }

    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.moveTo(x0 - halfBase, y0);
    ctx.quadraticCurveTo(cx - halfBase * 0.48, cy, x1, y1);
    ctx.quadraticCurveTo(cx + halfBase * 0.48, cy, x0 + halfBase, y0);
    ctx.closePath();
    ctx.fill();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.needsUpdate = true;
  return tex;
}

// Delicate alpha-cut Japanese cherry blossom (sakura) twig cluster
function createSakuraFoliageAlphaTexture() {
  const s = 512;
  const canvas = makeCanvas(s, s);
  const ctx = canvas.getContext('2d');
  const rand = mulberry32(1515);
  ctx.clearRect(0, 0, s, s);

  function drawBlossom(cx, cy, r, rot, pinkBias) {
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(rot);
    const rv = 250;
    const gv = Math.floor(206 + (1 - pinkBias) * 32);
    const bv = Math.floor(218 + (1 - pinkBias) * 26);
    ctx.fillStyle = `rgb(${rv},${gv},${bv})`;
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * Math.PI * 2;
      ctx.beginPath();
      ctx.ellipse(Math.cos(a) * r * 0.56, Math.sin(a) * r * 0.56, r * 0.52, r * 0.34, a, 0, Math.PI * 2);
      ctx.fill();
    }
    // Delicate warm rose-gold stamen center
    ctx.fillStyle = '#e88ea0';
    ctx.beginPath();
    ctx.arc(0, 0, r * 0.22, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  // Slender dark cherry twigs
  ctx.strokeStyle = 'rgba(68, 46, 44, 0.92)';
  ctx.lineWidth = 4.5;
  for (let i = 0; i < 6; i++) {
    const a = -Math.PI * 0.88 + (i / 5) * Math.PI * 0.76;
    ctx.beginPath();
    ctx.moveTo(s * 0.5, s * 0.88);
    ctx.lineTo(s * 0.5 + Math.cos(a) * (155 + rand() * 88), s * 0.88 + Math.sin(a) * (155 + rand() * 88));
    ctx.stroke();
  }

  // Airy clusters of 5-petal sakura blossoms
  for (let i = 0; i < 56; i++) {
    const a = rand() * Math.PI * 2;
    const dist = Math.sqrt(rand()) * 172;
    const cx = s * 0.5 + Math.cos(a) * dist;
    const cy = s * 0.48 + Math.sin(a) * dist * 0.88;
    drawBlossom(cx, cy, 20 + rand() * 18, rand() * Math.PI * 2, rand());
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  tex.needsUpdate = true;
  return tex;
}

// Feathery alpha-cut wildflower patch card (slender stems + pink, white, cream & golden blooms)
function createFlowerPatchAlphaTexture() {
  const s = 512;
  const canvas = makeCanvas(s, s);
  const ctx = canvas.getContext('2d');
  const rand = mulberry32(1616);
  ctx.clearRect(0, 0, s, s);

  const stemColors = ['#4d6b34', '#5c7a3a', '#3f5c2d'];
  const petalColors = ['#f6b3c2', '#fff7eb', '#ffd872', '#e890ab', '#f2e0ff'];

  // Slender green stems fanning upward
  const count = 24;
  const heads = [];
  for (let i = 0; i < count; i++) {
    const spread = (rand() - 0.5) * 260;
    const x0 = s * 0.5 + spread;
    const y0 = s + 6;
    const h = 155 + rand() * 255;
    const lean = (spread / 130) * 55 + (rand() - 0.5) * 70;
    const x1 = x0 + lean;
    const y1 = y0 - h;
    ctx.strokeStyle = stemColors[Math.floor(rand() * stemColors.length)];
    ctx.lineWidth = 4.5 + rand() * 2.5;
    ctx.beginPath();
    ctx.moveTo(x0, y0);
    ctx.quadraticCurveTo(x0 + lean * 0.35, y0 - h * 0.55, x1, y1);
    ctx.stroke();
    heads.push({ x: x1, y: y1, r: 16 + rand() * 14, color: petalColors[Math.floor(rand() * petalColors.length)] });
  }

  // Delicate multi-petal blooms on top of each stem
  for (const fl of heads) {
    ctx.save();
    ctx.translate(fl.x, fl.y);
    ctx.rotate(rand() * Math.PI * 2);
    ctx.fillStyle = fl.color;
    const petals = 5 + Math.floor(rand() * 3);
    for (let p = 0; p < petals; p++) {
      const a = (p / petals) * Math.PI * 2;
      ctx.beginPath();
      ctx.ellipse(Math.cos(a) * fl.r * 0.58, Math.sin(a) * fl.r * 0.58, fl.r * 0.54, fl.r * 0.34, a, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.fillStyle = '#f2b838';
    ctx.beginPath();
    ctx.arc(0, 0, fl.r * 0.28, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.needsUpdate = true;
  return tex;
}
