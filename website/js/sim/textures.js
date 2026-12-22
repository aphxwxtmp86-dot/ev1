// VoltCity 3D Simulator — procedural textures (no external image assets, no licence issues).
import * as THREE from 'three';

export function rng(seed) {           // mulberry32
  let a = seed >>> 0;
  return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
function canvas(w, h) { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; }
function tex(c, { srgb = true, repeat = true, aniso = 8 } = {}) {
  const t = new THREE.CanvasTexture(c);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  if (repeat) { t.wrapS = t.wrapT = THREE.RepeatWrapping; }
  t.anisotropy = aniso; t.needsUpdate = true;
  return t;
}
/** tileable value noise height field */
function noiseField(n, seed, octaves = 4) {
  const r = rng(seed), out = new Float32Array(n * n);
  for (let o = 0; o < octaves; o++) {
    const g = 4 << o, grid = new Float32Array(g * g).map(() => r());
    const amp = 1 / (1 << o);
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
      const fx = x / n * g, fy = y / n * g, x0 = Math.floor(fx), y0 = Math.floor(fy), tx = fx - x0, ty = fy - y0;
      const sx = tx * tx * (3 - 2 * tx), sy = ty * ty * (3 - 2 * ty);
      const v = (i, j) => grid[((j % g) * g) + (i % g)];
      const a = v(x0, y0) + (v(x0 + 1, y0) - v(x0, y0)) * sx, b = v(x0, y0 + 1) + (v(x0 + 1, y0 + 1) - v(x0, y0 + 1)) * sx;
      out[y * n + x] += (a + (b - a) * sy) * amp;
    }
  }
  return out;
}
function normalFromHeight(h, n, strength) {
  const c = canvas(n, n), ctx = c.getContext('2d'), img = ctx.createImageData(n, n);
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const l = h[y * n + (x - 1 + n) % n], r = h[y * n + (x + 1) % n], u = h[((y - 1 + n) % n) * n + x], d = h[((y + 1) % n) * n + x];
    let nx = (l - r) * strength, ny = (u - d) * strength, nz = 1; const len = Math.hypot(nx, ny, nz); nx /= len; ny /= len; nz /= len;
    const i = (y * n + x) * 4; img.data[i] = (nx * 0.5 + 0.5) * 255; img.data[i + 1] = (ny * 0.5 + 0.5) * 255; img.data[i + 2] = (nz * 0.5 + 0.5) * 255; img.data[i + 3] = 255;
  }
  ctx.putImageData(img, 0, 0);
  return c;
}

export function makeTextures(aniso = 8, size = 512) {
  const T = {};
  // ---------------- asphalt (colour + normal + roughness)
  {
    const n = size, h = noiseField(n, 11, 5), r = rng(5);
    const c = canvas(n, n), ctx = c.getContext('2d'), img = ctx.createImageData(n, n);
    for (let i = 0; i < n * n; i++) {
      let v = 52 + h[i] * 22 + (r() - 0.5) * 26; if (r() < 0.02) v += 40 * r();
      img.data[i * 4] = v; img.data[i * 4 + 1] = v + 2; img.data[i * 4 + 2] = v + 5; img.data[i * 4 + 3] = 255;
    }
    ctx.putImageData(img, 0, 0);
    T.asphalt = tex(c, { aniso });
    const hn = new Float32Array(n * n).map((_, i) => h[i] + (r() - 0.5) * 0.25);
    T.asphaltN = tex(normalFromHeight(hn, n, 3.0), { srgb: false, aniso });
  }
  // ---------------- concrete pavers (sidewalk): 1 m tiles, tile = 4 m
  {
    const n = size, h = noiseField(n, 21, 4), r = rng(9);
    const c = canvas(n, n), ctx = c.getContext('2d'), img = ctx.createImageData(n, n);
    const hh = new Float32Array(n * n), cell = n / 4;
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
      const i = y * n + x, gx = x % cell, gy = y % cell, groove = gx < 2 || gy < 2;
      const tone = ((Math.floor(x / cell) * 7 + Math.floor(y / cell) * 3) % 5) * 3;
      let v = 168 + tone + h[i] * 16 + (r() - 0.5) * 10; if (groove) v -= 45;
      img.data[i * 4] = v; img.data[i * 4 + 1] = v - 2; img.data[i * 4 + 2] = v - 6; img.data[i * 4 + 3] = 255;
      hh[i] = groove ? -1 : h[i] * 0.3;
    }
    ctx.putImageData(img, 0, 0);
    T.pavers = tex(c, { aniso }); T.paversN = tex(normalFromHeight(hh, n, 1.2), { srgb: false, aniso });
  }
  // ---------------- grass
  {
    const n = size, h = noiseField(n, 31, 5), r = rng(3);
    const c = canvas(n, n), ctx = c.getContext('2d'), img = ctx.createImageData(n, n);
    for (let i = 0; i < n * n; i++) {
      const v = h[i];
      img.data[i * 4] = 52 + v * 40 + r() * 14; img.data[i * 4 + 1] = 92 + v * 46 + r() * 18; img.data[i * 4 + 2] = 40 + v * 18 + r() * 8; img.data[i * 4 + 3] = 255;
    }
    ctx.putImageData(img, 0, 0); T.grass = tex(c, { aniso });
    T.grassN = tex(normalFromHeight(new Float32Array(n * n).map((_, i) => h[i] + r() * 0.4), n, 2.0), { srgb: false, aniso });
  }
  // ---------------- gravel roof
  {
    const n = 256, h = noiseField(n, 41, 4), r = rng(4);
    const c = canvas(n, n), ctx = c.getContext('2d'), img = ctx.createImageData(n, n);
    for (let i = 0; i < n * n; i++) { const v = 112 + h[i] * 30 + (r() - 0.5) * 38; img.data[i * 4] = v; img.data[i * 4 + 1] = v; img.data[i * 4 + 2] = v + 3; img.data[i * 4 + 3] = 255; }
    ctx.putImageData(img, 0, 0); T.roof = tex(c, { aniso });
  }
  // ---------------- facades (8 bays x 8 floors per tile) — colour + emissive (lit windows at night)
  const facade = (seed, bayW, floorH, draw) => {
    const n = 1024, c = canvas(n, n), e = canvas(n, n), ctx = c.getContext('2d'), ex = e.getContext('2d'), r = rng(seed);
    ex.fillStyle = '#000'; ex.fillRect(0, 0, n, n);
    const bw = n / 8, fh = n / 8;
    draw(ctx, ex, r, n, bw, fh);
    const t = tex(c, { aniso }), te = tex(e, { aniso });
    return { map: t, emissive: te, tileW: bayW * 8, tileH: floorH * 8 };
  };
  const lit = (ex, r, x, y, w, h, p = 0.32) => {
    if (r() < p) { const warm = r(); ex.fillStyle = warm < 0.7 ? `rgb(255,${200 + r() * 30 | 0},${130 + r() * 50 | 0})` : `rgb(${190 + r() * 40 | 0},${220 + r() * 30 | 0},255)`; ex.globalAlpha = 0.55 + r() * 0.45; ex.fillRect(x, y, w, h); ex.globalAlpha = 1; }
  };
  T.glass = facade(51, 3.0, 3.8, (ctx, ex, r, n, bw, fh) => {
    const g = ctx.createLinearGradient(0, 0, 0, n); g.addColorStop(0, '#56708a'); g.addColorStop(0.5, '#3a5068'); g.addColorStop(1, '#5d7893');
    ctx.fillStyle = g; ctx.fillRect(0, 0, n, n);
    for (let j = 0; j < 8; j++) for (let i = 0; i < 8; i++) {
      const x = i * bw, y = j * fh, s = r() * 22 - 11;
      ctx.fillStyle = `rgba(${120 + s},${160 + s},${190 + s},0.16)`; ctx.fillRect(x + 4, y + 4, bw - 8, fh - 18);
      lit(ex, r, x + 4, y + 4, bw - 8, fh - 18, 0.28);
    }
    ctx.fillStyle = '#c4ced8'; for (let i = 0; i <= 8; i++) ctx.fillRect(i * bw - 2, 0, 4, n);
    ctx.fillStyle = '#9aa8b5'; for (let j = 0; j <= 8; j++) ctx.fillRect(0, j * fh - 7, n, 12);
  });
  T.office = facade(61, 3.2, 3.6, (ctx, ex, r, n, bw, fh) => {
    ctx.fillStyle = '#c9c4bb'; ctx.fillRect(0, 0, n, n);
    for (let j = 0; j < 8; j++) {
      const y = j * fh;
      ctx.fillStyle = '#2c3a48'; ctx.fillRect(0, y + fh * 0.28, n, fh * 0.52);
      for (let i = 0; i < 8; i++) { lit(ex, r, i * bw + 3, y + fh * 0.28, bw - 6, fh * 0.52, 0.3); ctx.fillStyle = '#8f9aa4'; ctx.fillRect(i * bw - 2, y + fh * 0.28, 4, fh * 0.52); }
      ctx.fillStyle = 'rgba(0,0,0,0.08)'; ctx.fillRect(0, y + fh * 0.8, n, 6);
    }
  });
  T.residential = facade(71, 3.6, 3.1, (ctx, ex, r, n, bw, fh) => {
    ctx.fillStyle = '#e9e1d3'; ctx.fillRect(0, 0, n, n);
    for (let j = 0; j < 8; j++) for (let i = 0; i < 8; i++) {
      const x = i * bw, y = j * fh;
      ctx.fillStyle = '#334253'; ctx.fillRect(x + bw * 0.18, y + fh * 0.16, bw * 0.64, fh * 0.6);
      lit(ex, r, x + bw * 0.18, y + fh * 0.16, bw * 0.64, fh * 0.6, 0.38);
      ctx.fillStyle = '#b9b3a7'; ctx.fillRect(x + bw * 0.1, y + fh * 0.72, bw * 0.8, fh * 0.1);   // balcony slab
      ctx.fillStyle = 'rgba(70,80,90,0.55)'; for (let k = 0; k < 7; k++) ctx.fillRect(x + bw * 0.12 + k * bw * 0.12, y + fh * 0.6, 3, fh * 0.12);
      if (r() < 0.25) { ctx.fillStyle = 'rgba(80,140,90,0.8)'; ctx.fillRect(x + bw * 0.15, y + fh * 0.66, bw * 0.2, fh * 0.07); }
    }
  });
  T.shop = facade(81, 4.0, 3.4, (ctx, ex, r, n, bw, fh) => {
    ctx.fillStyle = '#f1ede6'; ctx.fillRect(0, 0, n, n);
    for (let j = 0; j < 8; j++) for (let i = 0; i < 8; i++) {
      const x = i * bw, y = j * fh;
      ctx.fillStyle = '#d8d2c8'; ctx.fillRect(x, y + fh - 10, bw, 10);
      ctx.fillStyle = '#3c4955'; ctx.fillRect(x + bw * 0.14, y + fh * 0.18, bw * 0.3, fh * 0.55); ctx.fillRect(x + bw * 0.56, y + fh * 0.18, bw * 0.3, fh * 0.55);
      lit(ex, r, x + bw * 0.14, y + fh * 0.18, bw * 0.3, fh * 0.55, 0.4); lit(ex, r, x + bw * 0.56, y + fh * 0.18, bw * 0.3, fh * 0.55, 0.4);
      ctx.fillStyle = '#9b948a'; ctx.fillRect(x - 3, y, 6, fh);
    }
  });
  T.civic = facade(91, 4.5, 5.0, (ctx, ex, r, n, bw, fh) => {
    ctx.fillStyle = '#ddd6c8'; ctx.fillRect(0, 0, n, n);
    for (let j = 0; j < 8; j++) for (let i = 0; i < 8; i++) {
      const x = i * bw, y = j * fh;
      ctx.fillStyle = '#2f3b47'; ctx.fillRect(x + bw * 0.3, y + fh * 0.12, bw * 0.4, fh * 0.72);
      lit(ex, r, x + bw * 0.3, y + fh * 0.12, bw * 0.4, fh * 0.72, 0.25);
      ctx.fillStyle = '#c8c0b0'; ctx.fillRect(x + bw * 0.06, y, bw * 0.12, fh);
    }
  });
  // ---------------- cable flow (charging animation strip)
  {
    const c = canvas(128, 16), ctx = c.getContext('2d');
    ctx.fillStyle = '#063038'; ctx.fillRect(0, 0, 128, 16);
    for (let i = 0; i < 4; i++) { const g = ctx.createLinearGradient(i * 32, 0, i * 32 + 32, 0); g.addColorStop(0, 'rgba(47,243,255,0)'); g.addColorStop(0.7, 'rgba(160,255,255,1)'); g.addColorStop(1, 'rgba(47,243,255,0)'); ctx.fillStyle = g; ctx.fillRect(i * 32, 0, 32, 16); }
    T.flow = tex(c, { aniso: 1 });
  }
  // ---------------- soft radial glow (lamp light pools, selection)
  {
    const c = canvas(128, 128), ctx = c.getContext('2d'), g = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
    g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(0.45, 'rgba(255,255,255,0.35)'); g.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = g; ctx.fillRect(0, 0, 128, 128); T.glow = tex(c, { repeat: false, aniso: 1 });
  }
  // ---------------- water
  {
    const n = 256, h = noiseField(n, 77, 4);
    T.waterN = tex(normalFromHeight(h, n, 6), { srgb: false, aniso });
  }
  return T;
}

/** text texture for signs */
export function textTexture(lines, { w = 512, h = 128, bg = '#0b2233', fg = '#ffffff', accent = null, font = 'Manrope, "IBM Plex Sans Thai", sans-serif', border = null, align = 'center' } = {}) {
  const c = canvas(w, h), ctx = c.getContext('2d');
  ctx.fillStyle = bg; ctx.fillRect(0, 0, w, h);
  if (border) { ctx.strokeStyle = border; ctx.lineWidth = Math.max(4, h * 0.05); ctx.strokeRect(ctx.lineWidth / 2, ctx.lineWidth / 2, w - ctx.lineWidth, h - ctx.lineWidth); }
  if (accent) { ctx.fillStyle = accent; ctx.fillRect(0, h - h * 0.1, w, h * 0.1); }
  const L = Array.isArray(lines) ? lines : [lines];
  L.forEach((ln, i) => {
    const size = ln.size || (L.length === 1 ? h * 0.52 : (i === 0 ? h * 0.36 : h * 0.24));
    ctx.font = `${ln.weight || (i === 0 ? 800 : 600)} ${size}px ${font}`; ctx.fillStyle = ln.color || fg; ctx.textBaseline = 'middle';
    ctx.textAlign = align; const x = align === 'center' ? w / 2 : w * 0.06;
    const y = L.length === 1 ? h / 2 : h * (0.32 + i * 0.36);
    ctx.fillText(ln.text ?? ln, x, y, w * 0.9);
  });
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t;
}
