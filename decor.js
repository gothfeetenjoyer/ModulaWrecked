// Décor Blame! de MODULAWRECKED : mégastructure, règles, oscilloscope,
// bandeau, écran de démarrage, textures de papier et de trame.
import { mulberry32 } from './gen.js?v=510';

const $ = (s, r = document) => r.querySelector(s);
const clamp = (x, a, b) => Math.min(b, Math.max(a, x));

// Contexte fourni par l'application : éléments, préférences, état du rack.
export const D = { els: {}, ui: {}, state: () => ({}) };

function buildMega() {
  const box = $('#mega');
  if (!box) return;
  const r = mulberry32(0x0b1a3e03);
  const W = 1600;
  const H = 1000;
  const vx = 830;
  const vy = 420;
  const f = (n) => n.toFixed(1);
  let back = '';
  let mid = '';
  let front = '';
  // couloirs en perspective vers le point de fuite
  for (let i = 0; i < 36; i++) {
    const a = (i / 36) * Math.PI * 2;
    back += `<line x1="${vx}" y1="${vy}" x2="${f(vx + Math.cos(a) * 1500)}" y2="${f(vy + Math.sin(a) * 1500)}" class="mg-p"/>`;
  }
  for (let k = 1; k < 9; k++) {
    const s = Math.pow(1.55, k) * 14;
    back += `<rect x="${f(vx - s * 1.6)}" y="${f(vy - s)}" width="${f(s * 3.2)}" height="${f(s * 2)}" class="mg-p"/>`;
  }
  // tours et parois sans fin
  for (let i = 0; i < 46; i++) {
    const w = 18 + r() * 120;
    const x = r() * (W + 100) - 50;
    const top = -20 + r() * 560;
    const far = Math.abs(x + w / 2 - vx) < 260 && r() < 0.7;
    const cls = far ? 'mg-far' : 'mg-t';
    mid += `<rect x="${f(x)}" y="${f(top)}" width="${f(w)}" height="${f(H - top + 20)}" class="${cls}"/>`;
    const step = 6 + Math.floor(r() * 16);
    let floors = '';
    for (let y = top + step; y < H; y += step) floors += `M${f(x)} ${f(y)}h${f(w)}`;
    mid += `<path d="${floors}" class="mg-f"/>`;
    if (r() < 0.55) {
      let win = '';
      for (let y = top + 10; y < H; y += step * 2) for (let xx = x + 4; xx < x + w - 4; xx += 9) if (r() < 0.22) win += `M${f(xx)} ${f(y)}h3v2h-3z`;
      mid += `<path d="${win}" class="${r() < 0.08 ? 'mg-wr' : 'mg-w'}"/>`;
    }
  }
  // poutres colossales hachurées
  for (let i = 0; i < 5; i++) {
    const y = 120 + r() * 760;
    const h = 14 + r() * 40;
    front += `<rect x="-10" y="${f(y)}" width="${W + 20}" height="${f(h)}" class="mg-b"/><rect x="-10" y="${f(y)}" width="${W + 20}" height="${f(h)}" fill="url(#mg-hatch)" class="mg-bh"/>`;
    for (let x = r() * 80; x < W; x += 60 + r() * 120) front += `<rect x="${f(x)}" y="${f(y - 4)}" width="6" height="${f(h + 8)}" class="mg-b"/>`;
  }
  // conduits et câbles géants
  for (let i = 0; i < 9; i++) {
    const x1 = r() * W;
    const x2 = r() * W;
    const y1 = r() * 300;
    const y2 = 500 + r() * 500;
    const sag = 200 + r() * 400;
    front += `<path d="M${f(x1)} ${f(y1)} C${f(x1)} ${f(y1 + sag)} ${f(x2)} ${f(y2 - sag * 0.3)} ${f(x2)} ${f(y2)}" class="mg-c" style="stroke-width:${f(2 + r() * 9)}"/>`;
  }
  // silhouette minuscule sur une poutre : l'échelle de la structure
  const hx = 1180;
  const hy = 612;
  front += `<path d="M${hx} ${hy}h2v-2h-2zM${hx - 1} ${hy + 2}h4v6h-4zM${hx - 1} ${hy + 8}h1v6h-1zM${hx + 2} ${hy + 8}h1v6h-1z" class="mg-man"/><rect x="${hx - 40}" y="${hy + 14}" width="140" height="3" class="mg-b"/>`;
  box.innerHTML = `<svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="xMidYMid slice"><defs><pattern id="mg-hatch" width="7" height="7" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><line x1="0" y1="0" x2="0" y2="7" class="mg-hl"/></pattern></defs><g class="mg-back">${back}</g><g class="mg-mid">${mid}</g><g class="mg-front">${front}</g><text x="1560" y="960" text-anchor="end" class="mg-kanji">超構造体</text><text x="1560" y="990" text-anchor="end" class="mg-label">MEGASTRUCTURE // NIVEAU 03 // SECTEUR MW-7</text><text x="40" y="980" class="mg-goth">Modula Wrecked</text></svg>`;
}

function updateRulers() {
  const rx = $('#ruler-x');
  const ry = $('#ruler-y');
  if (!rx || !ry || D.ui.theme !== 'dark') return;
  const z = D.ui.zoom || 1;
  const step = 120;
  const sx = D.els.rack.scrollLeft / z;
  const sy = D.els.rack.scrollTop / z;
  const wpx = D.els.rack.clientWidth / z;
  const hpx = D.els.rack.clientHeight / z;
  let hx = '';
  for (let v = Math.floor(sx / step) * step; v < sx + wpx; v += step) hx += `<span style="left:${((v - sx) * z).toFixed(1)}px">${String(v).padStart(4, '0')}</span>`;
  let hy = '';
  for (let v = Math.floor(sy / step) * step; v < sy + hpx; v += step) hy += `<span style="top:${((v - sy) * z).toFixed(1)}px">${String(v).padStart(4, '0')}</span>`;
  rx.innerHTML = hx;
  ry.innerHTML = hy;
  rx.style.setProperty('--off', `${(-(sx % 12) * z).toFixed(1)}px`);
  ry.style.setProperty('--off', `${(-(sy % 12) * z).toFixed(1)}px`);
  rx.style.setProperty('--tick', `${(12 * z).toFixed(2)}px`);
  ry.style.setProperty('--tick', `${(12 * z).toFixed(2)}px`);
}

let scopeBuf = null;
function paintScope() {
  const line = $('#scope-line');
  if (!line || D.ui.theme !== 'dark') return;
  const n = 60;
  let pts = '';
  const an = D.analyser && D.analyser();
  if (an && D.playing()) {
    if (!scopeBuf || scopeBuf.length !== an.fftSize) scopeBuf = new Float32Array(an.fftSize);
    an.getFloatTimeDomainData(scopeBuf);
    const stepN = Math.floor(scopeBuf.length / n);
    for (let i = 0; i < n; i++) pts += `${((i / (n - 1)) * 120).toFixed(1)},${(14 - clamp(scopeBuf[i * stepN] * 26, -13, 13)).toFixed(1)} `;
  } else {
    for (let i = 0; i < n; i++) pts += `${((i / (n - 1)) * 120).toFixed(1)},${(14 + (Math.random() - 0.5) * 0.8).toFixed(1)} `;
  }
  line.setAttribute('points', pts.trim());
}

function flickerNetGene(any) {
  const el = $('#netgene');
  if (!el || D.ui.theme !== 'dark') return;
  const blocks = '░▒▓█';
  let t = '';
  for (let i = 0; i < 6; i++) t += blocks[Math.floor(Math.random() * (any ? 4 : 2))];
  el.textContent = t;
}

function renderTicker() {
  const el = $('#ticker');
  if (!el) return;
  const st = D.state();
  const parts = [
    st.rackLabel || 'RACK_01',
    `${(st.styleLabel || '').toUpperCase()} ${st.bpm || ''} BPM`,
    (st.keyLabel || '').toUpperCase(),
    `GRAINE ${st.seedHex || ''}`,
    `${st.modules || 0} MODULES · ${st.cables || 0} CÂBLES`,
    'NET TERMINAL GENE : NON DÉTECTÉ',
    'SAFEGUARD : VEILLE',
    'ÉMETTEUR GRAVITATIONNEL : HORS LIGNE',
    'NIVEAU 03 · SECTEUR MW-7 · 超構造体',
    'MOTEUR TEMPS RÉEL · AUDIOWORKLET · WAV 24 BITS',
    'OPEN SOURCE · MIT · AUCUNE IMAGE GÉNÉRÉE',
  ];
  const line = parts.map((t) => `<span>${t}</span><i>▓</i>`).join('');
  el.innerHTML = line + line;
}

function hideBoot() {
  const boot = $('#boot');
  if (!boot || boot.classList.contains('gone')) return;
  boot.classList.add('gone');
  setTimeout(() => boot.remove(), 700);
}

// -------------------------------------------------------------------------
// Textures du thème Blame! générées dans le navigateur (aucune image) :
// papier sombre plié et granuleux, trame de points façon photocopie.
// -------------------------------------------------------------------------

function noiseField(w, h, cell, seed) {
  const rnd = mulberry32(seed);
  const gw = Math.ceil(w / cell) + 2;
  const gh = Math.ceil(h / cell) + 2;
  const g = new Float32Array(gw * gh);
  for (let i = 0; i < g.length; i++) g[i] = rnd();
  const out = new Float32Array(w * h);
  for (let y = 0; y < h; y++) {
    const fy = y / cell;
    const iy = Math.floor(fy);
    let ty = fy - iy;
    ty = ty * ty * (3 - 2 * ty);
    for (let x = 0; x < w; x++) {
      const fx = x / cell;
      const ix = Math.floor(fx);
      let tx = fx - ix;
      tx = tx * tx * (3 - 2 * tx);
      const a = g[iy * gw + ix];
      const b = g[iy * gw + ix + 1];
      const c = g[(iy + 1) * gw + ix];
      const d = g[(iy + 1) * gw + ix + 1];
      out[y * w + x] = (a + (b - a) * tx) + ((c + (d - c) * tx) - (a + (b - a) * tx)) * ty;
    }
  }
  return out;
}

function paperCanvas(w, h, base, range, seed) {
  const cv = document.createElement('canvas');
  cv.width = w;
  cv.height = h;
  const ctx = cv.getContext('2d');
  const img = ctx.createImageData(w, h);
  const n1 = noiseField(w, h, 240, seed);
  const n2 = noiseField(w, h, 64, seed + 1);
  const n3 = noiseField(w, h, 14, seed + 2);
  const rnd = mulberry32(seed + 3);
  const fx = Math.round(w * 0.67);
  const fy = Math.round(h * 0.5);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = y * w + x;
      let v = 0.58 * n1[i] + 0.27 * n2[i] + 0.15 * n3[i];
      v = (v - 0.5) * 1.6 + 0.5;
      // plis du papier : arête claire, côté éclairé, côté dans l'ombre
      const dx = x - fx;
      const dy = y - fy;
      if (dx === 0) v += 0.5;
      else if (Math.abs(dx) < 60) v += (dx < 0 ? 0.1 : -0.12) * (1 - Math.abs(dx) / 60);
      if (dy === 0) v += 0.42;
      else if (Math.abs(dy) < 50) v += (dy < 0 ? -0.1 : 0.08) * (1 - Math.abs(dy) / 50);
      // grain et poussière
      v += (rnd() - 0.5) * 0.34;
      if (rnd() < 0.0016) v += 0.6;
      const ex = Math.min(x, w - x) / (w * 0.5);
      const ey = Math.min(y, h - y) / (h * 0.5);
      v *= 0.72 + 0.28 * Math.min(1, Math.min(ex, ey) * 2.2);
      const l = clamp(base + range * v, 0, 255);
      const o = i * 4;
      img.data[o] = l;
      img.data[o + 1] = l;
      img.data[o + 2] = clamp(l - 2, 0, 255);
      img.data[o + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  return cv;
}

function halftoneCanvas(w, h, seed) {
  const cv = document.createElement('canvas');
  cv.width = w;
  cv.height = h;
  const ctx = cv.getContext('2d');
  const f1 = noiseField(w, h, 300, seed);
  const f2 = noiseField(w, h, 110, seed + 7);
  const rnd = mulberry32(seed + 11);
  const step = 11;
  const ang = Math.PI / 4;
  const ca = Math.cos(ang);
  const sa = Math.sin(ang);
  const span = Math.hypot(w, h);
  ctx.fillStyle = '#fff';
  for (let u = -span; u < span; u += step) {
    for (let v = -span; v < span; v += step) {
      const x = w / 2 + u * ca - v * sa;
      const y = h / 2 + u * sa + v * ca;
      if (x < -6 || y < -6 || x > w + 6 || y > h + 6) continue;
      const i = clamp(Math.round(y), 0, h - 1) * w + clamp(Math.round(x), 0, w - 1);
      let t = 0.7 * f1[i] + 0.3 * f2[i];
      t = clamp((t - 0.32) * 1.9, 0, 1);
      t = Math.pow(t, 1.35);
      const r = (step * 0.56) * t * (0.85 + rnd() * 0.3);
      if (r < 0.45) {
        if (rnd() < 0.05) ctx.fillRect(x, y, 1, 1);
        continue;
      }
      ctx.beginPath();
      ctx.ellipse(x, y, r * 0.82, r * 1.12, 0.35, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  return cv;
}

function canvasUrl(cv, type, q) {
  return new Promise((resolve) => {
    if (!cv.toBlob) {
      resolve(cv.toDataURL(type, q));
      return;
    }
    cv.toBlob((b) => resolve(b ? URL.createObjectURL(b) : cv.toDataURL(type, q)), type, q);
  });
}

let texturesDone = false;
async function buildTextures() {
  if (texturesDone || D.ui.theme !== 'dark') return;
  texturesDone = true;
  try {
    const root = document.documentElement.style;
    const set = (k, url) => root.setProperty(k, `url("${url}")`);
    set('--tex-paper', await canvasUrl(paperCanvas(900, 700, 34, 62, 0x7a5e1), 'image/jpeg', 0.82));
    await new Promise((r) => setTimeout(r, 0));
    set('--tex-paper-dark', await canvasUrl(paperCanvas(700, 560, 12, 36, 0x91c03), 'image/jpeg', 0.82));
    await new Promise((r) => setTimeout(r, 0));
    set('--tex-paper-light', await canvasUrl(paperCanvas(700, 420, 150, 80, 0x3b2d7), 'image/jpeg', 0.85));
    await new Promise((r) => setTimeout(r, 0));
    set('--tex-dots', await canvasUrl(halftoneCanvas(900, 900, 0x2f11a), 'image/png'));
    set('--tex-dots-2', await canvasUrl(halftoneCanvas(700, 700, 0x5ad07), 'image/png'));
    document.documentElement.classList.add('tex-ready');
    placeButtonStain();
  } catch (err) {
    console.warn('textures indisponibles', err);
  }
}

// Tache de trame qui déborde autour du bouton Aléatoire.
function placeButtonStain() {
  const el = $('#ht-d');
  if (!el || !D.els.randomBtn) return;
  const r = D.els.randomBtn.getBoundingClientRect();
  if (!r.width) return;
  el.style.left = `${Math.round(r.left - 120)}px`;
  el.style.top = `${Math.round(r.top - 80)}px`;
  el.style.width = `${Math.round(r.width + 260)}px`;
  el.style.height = `${Math.round(r.height + 160)}px`;
}

let orbPhase = 0;
function paintOrb(lvl) {
  const g = document.querySelector('.mod .orb-g');
  if (!g) return;
  if (D.playing()) orbPhase += 0.012 + lvl * 0.03;
  const ms = g.querySelectorAll('.orb-m');
  ms.forEach((m, k) => {
    const a = orbPhase + (k * Math.PI) / ms.length;
    m.setAttribute('rx', (Math.abs(Math.cos(a)) * 44).toFixed(2));
  });
  g.setAttribute('transform', `translate(50 50) scale(${(0.86 + lvl * 0.14).toFixed(3)}) translate(-50 -50)`);
}

export { buildMega, updateRulers, paintScope, flickerNetGene, renderTicker, hideBoot, noiseField, paperCanvas, halftoneCanvas, canvasUrl, buildTextures, placeButtonStain, paintOrb };
