// Générateur de patchs de MODULAWRECKED v5.
// Aléatoire construit un rack complet : modules, câbles, réglages et motifs,
// selon le style. Chaque partie (kick, basse, nappe…) est un petit patch
// branché sur l'horloge et sur une voie du mélangeur.

import { DEFS, SCALES, defaultParams, fromNorm } from './engine/defs.js';

export function mulberry32(a) {
  return function rnd() {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export const newSeed = () => (Math.random() * 0xffffffff) >>> 0;

const pick = (r, list) => list[Math.floor(r() * list.length)];
const chance = (r, p) => r() < p;
const between = (r, a, b) => a + r() * (b - a);
const round2 = (x) => Math.round(x * 1000) / 1000;

function weighted(r, table) {
  const entries = Object.entries(table);
  const total = entries.reduce((s, [, w]) => s + w, 0);
  let x = r() * total;
  for (const [k, w] of entries) {
    x -= w;
    if (x <= 0) return k;
  }
  return entries[0][0];
}

// ---------------------------------------------------------------------------
// Parties et styles
// ---------------------------------------------------------------------------

export const PARTS = [
  ['kick', 'Kick'], ['snare', 'Snare'], ['clap', 'Clap'], ['hat', 'Hat'], ['cymbal', 'Cymbal'],
  ['perc', 'Perc'], ['bass', 'Bass'], ['lead', 'Lead'], ['pad', 'Pad'], ['atmos', 'Atmos'],
];
export const PART_LABEL = Object.fromEntries(PARTS);
export const PART_COLOR = {
  kick: '#e5372a', snare: '#d98a2b', clap: '#58b7c9', hat: '#d8c24a', cymbal: '#9b8bd6',
  perc: '#7cc576', bass: '#e0703a', lead: '#5fae6e', pad: '#c55a9a', atmos: '#8a8f99',
};

// d : famille de batterie ; k : modèles de kick ; h : modèles de hats ;
// bass / lead / pad : modèles possibles (pondérés) ; fx : probabilités ;
// mod : nombre de modulations en plus ; sc : gammes possibles.
const S = (id, label, bpm, o) => ({ id, label, bpm, swing: 0, sc: [0], root: [33, 40], mod: 2, ...o });

export const STYLES = [
  S('techno', 'Techno', [124, 132], { d: 'four', k: [0, 2, 1], h: [0, 1], parts: ['kick', 'clap', 'hat', 'perc', 'bass', 'lead', 'pad'], bass: { acid: 1, sub: 2, fm: 1, reese: 1 }, lead: { fold: 2, fm: 1, ring: 1, unison: 1 , wavetable: 1}, pad: [4, 0, 3], fx: { duck: 0.5, dist: 0.3, crush: 0.1 }, mod: 3, sc: [0, 3, 2] }),
  S('hardgroove', 'Hard groove', [132, 140], { d: 'four', k: [1, 0], h: [0, 1], swing: 0.08, parts: ['kick', 'clap', 'hat', 'cymbal', 'perc', 'bass'], bass: { sub: 2, fm: 1 }, lead: { fold: 1, ring: 1 }, pad: [4], fx: { duck: 0.4, dist: 0.4 }, mod: 3, sc: [0, 2] }),
  S('hardtechno', 'Hard techno', [145, 155], { d: 'four', k: [3, 2], h: [1, 0], parts: ['kick', 'clap', 'hat', 'perc', 'bass', 'lead', 'atmos'], bass: { fm: 2, sub: 1, reese: 1 , wt: 1}, lead: { fold: 2, ring: 1 , wavetable: 1}, pad: [4], fx: { duck: 0.6, dist: 0.7, crush: 0.3 }, mod: 3, sc: [3, 0] }),
  S('berlin', 'Berlin', [126, 134], { d: 'four', k: [2, 0], h: [0, 1], parts: ['kick', 'hat', 'perc', 'bass', 'pad', 'atmos'], bass: { sub: 2, acid: 1 , wt: 1}, lead: { fold: 1, fm: 1 , wavetable: 2}, pad: [4, 3], fx: { duck: 0.5, dist: 0.2 }, mod: 4, sc: [0, 3] }),
  S('acid', 'Acid', [126, 136], { d: 'four', k: [0, 1], h: [0, 1], parts: ['kick', 'clap', 'hat', 'bass', 'lead', 'pad'], bass: { acid: 5, sub: 1 }, lead: { acidlead: 2, fold: 1 }, pad: [0, 4], fx: { duck: 0.3, dist: 0.4 }, mod: 3, sc: [0, 3, 2] }),
  S('dub', 'Dub', [112, 122], { d: 'four', k: [0, 2], h: [1, 3], swing: 0.1, parts: ['kick', 'snare', 'hat', 'bass', 'pad', 'atmos'], bass: { sub: 3, pluck: 1 }, lead: { pluck: 2 }, pad: [0, 1, 4], fx: { duck: 0.3, send: 1 }, mod: 3, sc: [0, 2] }),
  S('ambient', 'Ambient', [70, 96], { d: 'sparse', k: [0], h: [3, 2], parts: ['perc', 'lead', 'pad', 'atmos', 'bass'], bass: { sub: 1, pluck: 1 }, lead: { pluck: 3, fm: 1 , wavetable: 1}, pad: [2, 4, 3, 0], fx: { send: 1 }, mod: 4, sc: [1, 5, 2] }),
  S('house', 'House', [120, 126], { d: 'four', k: [1, 0], h: [0, 1, 3], swing: 0.12, parts: ['kick', 'clap', 'hat', 'cymbal', 'bass', 'lead', 'pad'], bass: { sub: 2, pluck: 1, fm: 1 }, lead: { pluck: 2, unison: 1 }, pad: [1, 0, 3], fx: { duck: 0.5 }, mod: 2, sc: [2, 0, 1] }),
  S('electro', 'Electro', [124, 132], { d: 'broken', k: [1, 0], h: [0, 1], parts: ['kick', 'snare', 'clap', 'hat', 'bass', 'lead', 'pad'], bass: { sub: 1, fm: 2, acid: 1 }, lead: { fm: 2, ring: 1 , wavetable: 1}, pad: [0, 2], fx: { dist: 0.2, crush: 0.2 }, mod: 3, sc: [0, 3] }),
  S('breaks', 'Breaks', [128, 138], { d: 'broken', k: [1, 0], h: [1, 0, 3], swing: 0.08, parts: ['kick', 'snare', 'hat', 'perc', 'bass', 'lead', 'pad'], bass: { reese: 2, sub: 1 }, lead: { fm: 1, pluck: 1 }, pad: [0, 4], fx: { dist: 0.3, crush: 0.2 }, mod: 3, sc: [0, 2] }),
  S('idm', 'IDM', [96, 140], { d: 'random', k: [0, 1, 2], h: [1, 3, 0], parts: ['kick', 'snare', 'hat', 'perc', 'lead', 'pad', 'bass', 'atmos'], bass: { fm: 2, pluck: 1 , wt: 1}, lead: { fm: 2, fold: 1, pluck: 1, ring: 1 , wavetable: 2}, pad: [2, 3, 4], fx: { crush: 0.4, send: 0.6 }, mod: 5, sc: [8, 0, 3, 7] }),
  S('trance', 'Trance', [136, 142], { d: 'four', k: [1, 0], h: [0, 1], parts: ['kick', 'clap', 'hat', 'cymbal', 'bass', 'lead', 'pad'], bass: { sub: 3, unison: 1 }, lead: { unison: 4, pluck: 1 , wavetable: 2}, pad: [0, 3], fx: { duck: 0.7, send: 0.6 }, mod: 2, sc: [0, 6] }),
  S('industrial', 'Industrial', [110, 135], { d: 'broken', k: [3, 2], h: [1, 0], parts: ['kick', 'snare', 'perc', 'hat', 'bass', 'lead', 'atmos'], bass: { fm: 2, reese: 1 }, lead: { fold: 2, ring: 2 }, pad: [4, 3], fx: { dist: 0.8, crush: 0.5 }, mod: 4, sc: [3, 8] }),
  S('garage', 'Garage', [130, 136], { d: 'broken', k: [1, 0], h: [3, 1], swing: 0.22, parts: ['kick', 'snare', 'clap', 'hat', 'bass', 'lead', 'pad'], bass: { fm: 2, reese: 1 }, lead: { pluck: 2, unison: 1 }, pad: [1, 0], fx: { duck: 0.3 }, mod: 2, sc: [2, 0] }),
  S('downtempo', 'Downtempo', [84, 100], { d: 'half', k: [0], h: [3, 1], swing: 0.1, parts: ['kick', 'snare', 'hat', 'bass', 'lead', 'pad', 'atmos'], bass: { sub: 2, pluck: 1 }, lead: { pluck: 2, fm: 1 }, pad: [3, 1, 0], fx: { send: 0.8 }, mod: 3, sc: [2, 4] }),
  S('schranz', 'Schranz', [148, 158], { d: 'four', k: [3], h: [1, 0], parts: ['kick', 'clap', 'hat', 'perc', 'cymbal', 'bass'], bass: { fm: 1, sub: 1 }, lead: { fold: 1, ring: 1 }, pad: [4], fx: { duck: 0.4, dist: 0.8, crush: 0.3 }, mod: 3, sc: [3] }),
  S('psytrance', 'Psytrance', [140, 146], { d: 'four', k: [1, 0], h: [1, 0], parts: ['kick', 'hat', 'clap', 'bass', 'lead', 'atmos'], bass: { offbeat: 4 }, lead: { fm: 2, fold: 1 , wavetable: 1}, pad: [4, 2], fx: { duck: 0.3, send: 0.7 }, mod: 4, sc: [3, 7] }),
  S('jungle', 'Jungle', [160, 172], { d: 'dnb', k: [0, 1], h: [1, 2], parts: ['kick', 'snare', 'hat', 'perc', 'bass', 'pad', 'atmos'], bass: { reese: 2, sub: 2 , wt: 1}, lead: { pluck: 1 }, pad: [0, 3], fx: { send: 0.7 }, mod: 3, sc: [0, 2] }),
  S('dnb', 'Drum & bass', [170, 176], { d: 'dnb', k: [1, 0], h: [1, 0], parts: ['kick', 'snare', 'hat', 'cymbal', 'bass', 'lead', 'pad'], bass: { reese: 4, fm: 1 , wt: 2}, lead: { unison: 1, pluck: 1 , wavetable: 1}, pad: [0, 4], fx: { dist: 0.3 }, mod: 3, sc: [0, 2] }),
  S('footwork', 'Footwork', [158, 162], { d: 'foot', k: [0, 2], h: [1, 3], parts: ['kick', 'clap', 'hat', 'perc', 'bass', 'lead'], bass: { sub: 2 }, lead: { pluck: 1, fm: 1 }, pad: [3, 0], fx: { crush: 0.3 }, mod: 2, sc: [0, 4] }),
  S('grime', 'Grime', [138, 142], { d: 'half', k: [0, 3], h: [1, 0], parts: ['kick', 'snare', 'hat', 'bass', 'lead', 'perc'], bass: { fm: 1, sub: 1, reese: 1 }, lead: { ring: 1, fm: 1, pluck: 1 }, pad: [0, 3], fx: { crush: 0.2 }, mod: 2, sc: [3, 0] }),
  S('detroit', 'Detroit', [122, 130], { d: 'four', k: [1, 0], h: [0, 2], parts: ['kick', 'clap', 'hat', 'cymbal', 'bass', 'lead', 'pad'], bass: { sub: 2, acid: 1 }, lead: { unison: 1, fm: 1 , wavetable: 1}, pad: [0, 1], fx: { send: 0.5 }, mod: 3, sc: [2, 0] }),
  S('chicago', 'Chicago', [120, 128], { d: 'four', k: [1, 0], h: [0, 3], swing: 0.14, parts: ['kick', 'clap', 'hat', 'bass', 'lead', 'pad'], bass: { sub: 1, acid: 1 }, lead: { pluck: 1, acidlead: 1 }, pad: [1, 0], fx: { duck: 0.3 }, mod: 2, sc: [2, 1] }),
  S('italo', 'Italo', [112, 122], { d: 'four', k: [0, 1], h: [0, 1], parts: ['kick', 'snare', 'hat', 'bass', 'lead', 'pad'], bass: { offbeat: 2, sub: 1 }, lead: { unison: 2, pluck: 1 }, pad: [0, 3], fx: { send: 0.6 }, mod: 2, sc: [0, 1] }),
  S('synthwave', 'Synthwave', [96, 112], { d: 'half', k: [0, 1], h: [0, 1], parts: ['kick', 'snare', 'hat', 'bass', 'lead', 'pad'], bass: { offbeat: 2, sub: 1 }, lead: { unison: 3 , wavetable: 1}, pad: [0, 3], fx: { send: 0.8 }, mod: 2, sc: [0, 1] }),
  S('ebm', 'EBM', [118, 128], { d: 'four', k: [1, 3], h: [1, 0], parts: ['kick', 'snare', 'hat', 'bass', 'lead', 'perc'], bass: { offbeat: 3, fm: 1 }, lead: { fold: 1, ring: 1 }, pad: [4, 3], fx: { dist: 0.5 }, mod: 2, sc: [3, 0] }),
];

export const STYLE_BY_ID = Object.fromEntries(STYLES.map((s) => [s.id, s]));
export const NORULES = { id: 'norules', label: 'Sans règles', chaos: true };

export function resolveStyle(id, r) {
  if (id === 'norules') return NORULES;
  if (id === 'any' || !STYLE_BY_ID[id]) return pick(r, STYLES);
  return STYLE_BY_ID[id];
}

// ---------------------------------------------------------------------------
// Motifs de batterie : X accent, x coup, o une fois sur deux, - rare, . rien
// ---------------------------------------------------------------------------

const DRUMS = {
  four: {
    kick: ['X...x...x...x...', 'X...x...x...x..-', 'X...x...x..-x...', 'X..-x...x...x.o.'],
    snare: ['....x.......x...', '....x..-....x..o', '....x.......x.-.'],
    clap: ['....X.......X...', '....X.......X..-', '....x...-...X...'],
    hat: ['..x...x...x...x.', 'x-x-x-x-x-x-x-x-', '-.x.-.x.-.x.-.xo', 'xxXxxxXxxxXxxxXx', '..x.o.x...x.o.x.'],
    cymbal: ['..x...x...x...x.', 'x...x...x...x...', '..o...x...o...x.'],
    perc: ['..-.x..-..x.-..o', '-..x..x...-.x...', 'o.-.o.-.o.-.o.-.'],
  },
  broken: {
    kick: ['X.....x...x.....', 'X.....x.-.x...o.', 'X..x......x..-..', 'X.-...x...x..x..'],
    snare: ['....X.......X...', '....X..-....X.o.', '....X.......X..x'],
    clap: ['....x.......x...', '....-.......x...'],
    hat: ['x.x.x.x.x.x.x.x.', 'xoxoxoxoxoxoxoxo', 'x-x-xxx-x-x-xxx-'],
    cymbal: ['x.......x.......', '..x.....-.x.....'],
    perc: ['-..o..x...-..o..', '..o.-..x..o.-..x'],
  },
  dnb: {
    kick: ['X.........x.....', 'X.....-...x.....', 'X.-.......x..-..'],
    snare: ['....X.......X...', '....X.....-.X..o', '....X..o....X...'],
    clap: ['....x.......x...'],
    hat: ['x.x.x.x.x.x.x.x.', 'x-xox-xox-xox-xo', 'xxxoxxxoxxxoxxxo'],
    cymbal: ['x.......x.......', 'x...............'],
    perc: ['..o...-...o...-.', '-.o.-...-.o.-...'],
  },
  half: {
    kick: ['X.........x.....', 'X.....-...x.....', 'X..-......x.....'],
    snare: ['........X.......', '........X......o', '........X.....-.'],
    clap: ['........X.......'],
    hat: ['x.x.x.x.x.x.x.x.', 'x...x...x...x...', 'x-x-x-x-x-x-x-x-'],
    cymbal: ['x...............', '........x.......'],
    perc: ['..o.....-.o.....', '-....o....-..o..'],
  },
  foot: {
    kick: ['X..x..x...x..x..', 'X..x..x..x..x...', 'X.-x..x...x..x.-'],
    snare: ['....x.......x...'],
    clap: ['....X.......X...', '....X..o....X..o'],
    hat: ['x.xxx.xxx.xxx.xx', 'xoxxxoxxxoxxxoxx'],
    cymbal: ['x.......x.......'],
    perc: ['-x-.-x-.-x-.-x-.', 'o.ox.o.ox.o.ox.o'],
  },
  sparse: {
    kick: ['X...............', 'X.......-.......', '................'],
    snare: ['........-.......'],
    clap: ['........o.......'],
    hat: ['--..--..--..--..', '-.-.-.-.-.-.-.-.'],
    cymbal: ['x...............'],
    perc: ['-..-..o..-..-..o', 'o...-...o...-...'],
  },
};

function drumRow(r, tpl) {
  return Array.from(tpl, (c) => {
    if (c === 'X') return 2;
    if (c === 'x') return chance(r, 0.95) ? 1 : 0;
    if (c === 'o') return chance(r, 0.5) ? 1 : 0;
    if (c === '-') return chance(r, 0.18) ? 1 : 0;
    return 0;
  });
}

function randomRow(r, dens) {
  return Array.from({ length: 16 }, (_, i) => (chance(r, i % 4 === 0 ? dens * 1.6 : dens) ? (chance(r, 0.25) ? 2 : 1) : 0));
}

function drumPattern(r, style, part) {
  const fam = style.chaos || style.d === 'random' ? null : DRUMS[style.d] || DRUMS.four;
  const key = part === 'snare' || part === 'clap' || part === 'hat' || part === 'cymbal' || part === 'perc' || part === 'kick' ? part : 'perc';
  if (!fam) return randomRow(r, key === 'kick' ? 0.25 : key === 'hat' ? 0.5 : 0.2);
  return drumRow(r, pick(r, fam[key]));
}

// ---------------------------------------------------------------------------
// Mélodies
// ---------------------------------------------------------------------------

function scaleOf(idx) {
  return (SCALES[idx] || SCALES[0])[1];
}

function degreeToSemi(scale, deg) {
  const n = scale.length;
  const oct = Math.floor(deg / n);
  return scale[((deg % n) + n) % n] + 12 * oct;
}

function melody(r, scale, opts = {}) {
  const dens = opts.dens ?? 0.6;
  const spread = opts.spread ?? 7;
  const note = [];
  const gate = [];
  const vel = [];
  const rat = [];
  let deg = 0;
  const motif = Array.from({ length: 4 }, () => Math.floor(between(r, -2, spread)));
  for (let i = 0; i < 16; i++) {
    if (chance(r, 0.55)) deg = motif[i % 4];
    else if (chance(r, 0.5)) deg += pick(r, [-2, -1, 1, 2]);
    deg = Math.max(-3, Math.min(spread + 3, deg));
    note.push(degreeToSemi(scale, deg));
    const strong = i % 4 === 0;
    gate.push(chance(r, strong ? Math.min(1, dens * 1.4) : dens) ? 1 : 0);
    vel.push(round2(strong ? between(r, 0.75, 1) : between(r, 0.45, 0.9)));
    rat.push(chance(r, opts.ratchet ?? 0.05) ? pick(r, [2, 2, 3]) : 1);
  }
  if (!gate.some(Boolean)) gate[0] = 1;
  return { note, gate, vel, rat };
}

function acidPattern(r, scale) {
  const note = [];
  const oct = [];
  const acc = [];
  const slide = [];
  const gate = [];
  for (let i = 0; i < 16; i++) {
    note.push(degreeToSemi(scale, pick(r, [0, 0, 0, 1, 2, 3, 4, 5, 7])));
    oct.push(chance(r, 0.2) ? 1 : chance(r, 0.1) ? -1 : 0);
    acc.push(chance(r, 0.28) ? 1 : 0);
    slide.push(chance(r, 0.22) ? 1 : 0);
    gate.push(chance(r, i % 4 === 0 ? 0.9 : 0.68) ? 1 : 0);
  }
  return { note, oct, acc, slide, gate };
}

function offbeatBass(r, scale) {
  const m = melody(r, scale, { dens: 0, spread: 3 });
  const root = pick(r, [0, 0, degreeToSemi(scale, 3), degreeToSemi(scale, 4)]);
  for (let i = 0; i < 16; i++) {
    m.gate[i] = i % 4 === 0 ? 0 : 1;
    m.note[i] = i % 8 === 6 && chance(r, 0.3) ? root + 12 : root;
    m.vel[i] = i % 2 ? 0.95 : 0.7;
  }
  return m;
}

// Progression d'accords : un pas par mesure.
function progression(r, scale) {
  const prog = pick(r, [[0, 5, 2, 6], [0, 3, 4, 0], [0, 6, 5, 6], [0, 0, 5, 5], [0, 2, 5, 4], [0, 4, 3, 3]]);
  const note = [];
  for (let i = 0; i < 16; i++) note.push(degreeToSemi(scale, prog[Math.floor(i / 2) % 4]) - (chance(r, 0.15) ? 12 : 0));
  return { note, gate: Array(16).fill(1), vel: Array(16).fill(0.8), rat: Array(16).fill(1) };
}

// ---------------------------------------------------------------------------
// Construction du patch
// ---------------------------------------------------------------------------

class Builder {
  constructor(rack, r, style) {
    this.rack = rack;
    this.r = r;
    this.style = style;
    this.n = 0;
    for (const m of rack.modules) {
      const k = Number(String(m.id).split('-').pop());
      if (Number.isFinite(k)) this.n = Math.max(this.n, k);
    }
  }

  mod(type, part, params = {}, data = null) {
    const id = `${type}-${++this.n}`;
    const m = { id, type, part: part || null, params: { ...defaultParams(type), ...params } };
    if (data) m.data = data;
    this.rack.modules.push(m);
    return id;
  }

  cable(a, ak, b, bk) {
    this.rack.cables.push([a, ak, b, bk]);
  }

  // Tire au hasard les réglages marqués « rnd » d'un module.
  jitter(id, amount = 1, keep = []) {
    const m = this.rack.modules.find((x) => x.id === id);
    randomizeParams(m, this.r, amount, keep);
  }
}

export function randomizeParams(m, r, amount = 1, keep = []) {
  const defs = DEFS[m.type].params;
  for (const [k, d] of Object.entries(defs)) {
    if (keep.includes(k) || !d.rnd) continue;
    const [lo, hi] = d.rnd;
    const target = fromNorm(d, between(r, lo, hi));
    if (amount >= 1) m.params[k] = target;
    else {
      const cur = Number(m.params[k] ?? d.def);
      let v = cur + (target - cur) * amount;
      if (d.step) v = Math.round(v / d.step) * d.step;
      m.params[k] = round2(v);
    }
  }
}

function coreIds(rack) {
  const find = (t) => (rack.modules.find((m) => m.type === t && !m.part) || {}).id;
  return { clock: find('clock'), mixer: find('mixer'), dseq: (rack.modules.find((m) => m.type === 'drumseq' && m.core) || {}).id };
}

function freeChannel(rack, mixer) {
  const used = new Set(rack.cables.filter((c) => c[2] === mixer).map((c) => c[3]));
  for (let i = 1; i <= 8; i++) if (!used.has(`in${i}`)) return i;
  return 0;
}

const DRUM_TRACK = { kick: 0, snare: 1, clap: 2, hat: 3, cymbal: 4, perc: 5 };
const DRUM_PARTS = new Set(Object.keys(DRUM_TRACK));

// Choisit la source de déclenchement d'une partie de batterie.
function drumTrigger(b, part, ids) {
  const { r, style } = b;
  const rack = b.rack;
  const viaGrid = style.chaos ? chance(r, 0.4) : chance(r, part === 'kick' ? 0.85 : part === 'perc' ? 0.35 : 0.7);
  if (viaGrid && ids.dseq) {
    const dmod = rack.modules.find((m) => m.id === ids.dseq);
    const t = DRUM_TRACK[part];
    dmod.data.steps[t] = drumPattern(r, style, part);
    return [ids.dseq, 'abcdef'[t]];
  }
  if (chance(r, 0.6)) {
    const hits = part === 'kick' ? pick(r, [4, 4, 3, 5]) : part === 'hat' ? pick(r, [8, 7, 9, 11, 5]) : pick(r, [2, 3, 5, 7]);
    const e = b.mod('euclid', part, { steps: 16, hits, rot: Math.floor(r() * 4) * (part === 'hat' ? 1 : 2), prob: round2(between(r, 0.8, 1)) });
    b.cable(ids.clock, part === 'hat' && chance(r, 0.2) ? 't16' : 's16', e, 'clk');
    b.cable(ids.clock, 'reset', e, 'reset');
    return [e, 'trig'];
  }
  const c = b.mod('chance', part, { len: pick(r, [4, 8, 16]), dens: round2(between(r, 0.25, 0.6)), change: round2(between(r, 0, 0.2)) });
  b.cable(ids.clock, pick(r, ['s16', 's16', 's8']), c, 'clk');
  b.cable(ids.clock, 'reset', c, 'reset');
  return [c, 'gate'];
}

function toMixer(b, ids, src, part, level = 0.8, pan = 0, send = 0) {
  const ch = freeChannel(b.rack, ids.mixer);
  if (!ch) return 0;
  b.cable(src[0], src[1], ids.mixer, `in${ch}`);
  const mx = b.rack.modules.find((m) => m.id === ids.mixer);
  mx.params[`lv${ch}`] = round2(level);
  mx.params[`pan${ch}`] = round2(pan);
  mx.params[`snd${ch}`] = round2(send);
  mx.params[`mu${ch}`] = 0;
  mx.params[`so${ch}`] = 0;
  return ch;
}

function modSource(b, part) {
  const { r } = b;
  const type = weighted(r, { lfo: 3, wander: 2, func: 1 });
  const id = b.mod(type, part);
  b.jitter(id);
  if (type === 'func') {
    const m = b.rack.modules.find((x) => x.id === id);
    m.params.cycle = 1;
  }
  const out = type === 'lfo' ? pick(b.r, ['sin', 'tri', 'saw', 'sin']) : type === 'wander' ? 'a' : 'out';
  return [id, out];
}

function seqFor(b, part, ids, kind, scale, root, clk = 's16') {
  const { r } = b;
  if (kind === 'chance') {
    const c = b.mod('chance', part, { root, scale: b.scaleIdx, len: pick(r, [4, 8, 8, 16]), dens: round2(between(r, 0.35, 0.8)), range: round2(between(r, 0.5, 2)), change: round2(between(r, 0, 0.25)) });
    b.cable(ids.clock, clk, c, 'clk');
    b.cable(ids.clock, 'reset', c, 'reset');
    return { id: c, cv: 'cv', gate: 'gate', vel: null };
  }
  const data = kind === 'offbeat' ? offbeatBass(r, scale) : kind === 'prog' ? progression(r, scale) : melody(r, scale, { dens: part === 'bass' ? 0.55 : 0.45, spread: part === 'bass' ? 5 : 9 });
  const s = b.mod('stepseq', part, { root, scale: b.scaleIdx, glen: round2(kind === 'prog' ? 0.97 : between(r, 0.2, 0.7)), human: round2(between(r, 0, 0.3)), chance: kind === 'prog' ? 1 : round2(between(r, 0.8, 1)) }, data);
  b.cable(ids.clock, clk, s, 'clk');
  b.cable(ids.clock, 'reset', s, 'reset');
  return { id: s, cv: 'cv', gate: 'gate', vel: 'vel' };
}

// Voix soustractive : oscillateur → filtre → VCA, avec enveloppe.
function subVoice(b, part, seq, oscType, extra = {}) {
  const { r } = b;
  const osc = b.mod(oscType, part, extra.osc || {});
  if (oscType !== 'pluck') b.jitter(osc, 1, ['oct']);
  b.cable(seq.id, seq.cv, osc, 'pitch');
  const out = oscType === 'vco' ? pick(r, ['saw', 'saw', 'sq']) : oscType === 'unison' ? 'l' : 'out';
  let src = [osc, out];
  if (oscType === 'wavetable') {
    const m = modSource(b, part);
    b.cable(m[0], m[1], osc, 'pos');
  }
  if (extra.fold) {
    const f = b.mod('fold', part);
    b.jitter(f);
    b.cable(src[0], src[1], f, 'in');
    src = [f, 'out'];
    const m = modSource(b, part);
    b.cable(m[0], m[1], f, 'cv');
  }
  if (extra.ring) {
    const o2 = b.mod('vco', part, { oct: pick(r, [0, 1, 2]), tune: pick(r, [0, 7, 5, -5]) });
    b.cable(seq.id, seq.cv, o2, 'pitch');
    const rg = b.mod('ring', part);
    b.jitter(rg);
    b.cable(src[0], src[1], rg, 'a');
    b.cable(o2, 'sin', rg, 'b');
    src = [rg, 'out'];
  }
  const env = b.mod('adsr', part);
  b.jitter(env);
  b.cable(seq.id, seq.gate, env, 'gate');
  if (oscType === 'fmosc') b.cable(env, 'env', osc, 'index');
  const f = b.mod('vcf', part, { type: extra.ftype ?? 0, freq: Math.round(between(r, 250, 2400)) });
  b.jitter(f, 1, ['freq', 'type']);
  b.cable(src[0], src[1], f, 'in');
  b.cable(env, 'env', f, 'cv');
  if (chance(r, 0.5)) {
    const m = modSource(b, part);
    b.cable(m[0], m[1], f, 'cv');
  }
  const v = b.mod('vca', part);
  b.cable(f, 'out', v, 'in');
  b.cable(env, 'env', v, 'cv');
  return [v, 'out'];
}

const PART_BUILDERS = {
  drum(b, part, ids) {
    const { r, style } = b;
    const trig = drumTrigger(b, part, ids);
    let voice;
    let src;
    if (part === 'kick') {
      const models = style.chaos ? [0, 1, 2, 3] : style.k;
      voice = b.mod('kick', part, { model: pick(r, models) });
      b.jitter(voice, 1, ['model']);
      b.cable(trig[0], trig[1], voice, 'trig');
      src = [voice, 'out'];
      if (chance(r, 0.25)) {
        const fn = b.mod('func', part, { rise: 0.001, fall: round2(between(r, 0.02, 0.2)) });
        b.cable(trig[0], trig[1], fn, 'trig');
        b.cable(fn, 'out', voice, 'pitch');
      }
    } else if (part === 'snare') {
      voice = b.mod('snare', part, { model: chance(r, 0.75) ? 0 : pick(r, [1, 2]) });
      b.jitter(voice, 1, ['model']);
      b.cable(trig[0], trig[1], voice, 'trig');
      src = [voice, 'out'];
    } else if (part === 'clap') {
      voice = b.mod('clap', part);
      b.jitter(voice);
      b.cable(trig[0], trig[1], voice, 'trig');
      src = [voice, 'out'];
    } else if (part === 'hat' || part === 'cymbal') {
      const models = style.chaos ? [0, 1, 2, 3] : part === 'cymbal' ? [2, 0] : style.h;
      voice = b.mod('hats', part, { model: pick(r, models) });
      b.jitter(voice, 1, ['model']);
      b.cable(trig[0], trig[1], voice, part === 'cymbal' && chance(r, 0.6) ? 'open' : 'trig');
      src = [voice, 'out'];
      if (chance(r, 0.35)) {
        const f = b.mod('vcf', part, { type: 2, freq: Math.round(between(r, 2000, 7000)) });
        b.cable(src[0], src[1], f, 'in');
        const m = modSource(b, part);
        b.cable(m[0], m[1], f, 'cv');
        src = [f, 'out'];
      }
    } else if (chance(r, style.chaos || ['idm', 'breaks', 'footwork', 'jungle', 'industrial'].includes(style.id) ? 0.45 : 0.12)) {
      voice = b.mod('sampler', part, { chop: round2(between(r, 0.4, 1)), slices: pick(r, [4, 8, 8, 16]) });
      b.jitter(voice, 1, ['chop', 'slices']);
      b.cable(trig[0], trig[1], voice, 'trig');
      src = [voice, 'out'];
    } else {
      voice = b.mod('perc', part);
      b.jitter(voice);
      b.cable(trig[0], trig[1], voice, 'trig');
      src = [voice, 'out'];
      if (chance(r, 0.6)) {
        const nz = b.mod('noise', part);
        b.cable(trig[0], trig[1], nz, 'trig');
        b.cable(nz, 'sh', voice, 'pitch');
      }
    }
    if (chance(r, style.fx?.dist ? style.fx.dist * 0.4 : 0.08)) {
      const d = b.mod('dist', part);
      b.jitter(d);
      b.cable(src[0], src[1], d, 'l');
      src = [d, 'l'];
    }
    const lvl = { kick: 0.95, snare: 0.75, clap: 0.7, hat: 0.55, cymbal: 0.45, perc: 0.6 }[part];
    const pan = part === 'kick' ? 0 : between(r, -0.4, 0.4);
    toMixer(b, ids, src, part, lvl, pan, part === 'kick' ? 0 : between(r, 0, 0.35));
  },

  bass(b, part, ids) {
    const { r, style } = b;
    const kind = style.chaos ? pick(r, ['acid', 'sub', 'fm', 'reese', 'pluck', 'offbeat', 'wt']) : weighted(r, style.bass || { sub: 1 });
    const root = b.root;
    let src;
    if (kind === 'acid') {
      const s = b.mod('acidseq', part, { root, transp: 0 }, acidPattern(r, b.scale));
      b.cable(ids.clock, 's16', s, 'clk');
      b.cable(ids.clock, 'reset', s, 'reset');
      const v = b.mod('acid', part);
      b.jitter(v, 1, ['tune']);
      for (const k of ['cv:pitch', 'gate:gate', 'acc:acc', 'slide:slide']) {
        const [o, i] = k.split(':');
        b.cable(s, o, v, i);
      }
      if (chance(r, 0.6)) {
        const m = modSource(b, part);
        b.cable(m[0], m[1], v, 'cut');
      }
      src = [v, 'out'];
    } else if (kind === 'pluck') {
      const seq = seqFor(b, part, ids, 'step', b.scale, root);
      const p = b.mod('pluck', part, { oct: 0 });
      b.jitter(p, 1, ['oct']);
      b.cable(seq.id, seq.cv, p, 'pitch');
      b.cable(seq.id, seq.gate, p, 'trig');
      src = [p, 'out'];
    } else {
      const seq = seqFor(b, part, ids, kind === 'offbeat' ? 'offbeat' : chance(r, 0.2) ? 'chance' : 'step', b.scale, root);
      const osc = kind === 'fm' ? 'fmosc' : kind === 'reese' ? 'unison' : kind === 'wt' ? 'wavetable' : 'vco';
      src = subVoice(b, part, seq, osc, { osc: osc === 'unison' ? { spread: round2(between(r, 0.15, 0.4)), sub: 0.5 } : osc === 'wavetable' ? { sub: 0.5, oct: -1 } : {} });
    }
    toMixer(b, ids, src, part, 0.8, 0, between(r, 0, 0.15));
  },

  lead(b, part, ids) {
    const { r, style } = b;
    const kind = style.chaos ? pick(r, ['fold', 'fm', 'unison', 'pluck', 'ring', 'acidlead', 'wavetable']) : weighted(r, style.lead || { pluck: 1 });
    const root = b.root + 24;
    let src;
    if (kind === 'acidlead') {
      const s = b.mod('acidseq', part, { root: b.root + 12 }, acidPattern(r, b.scale));
      b.cable(ids.clock, 's16', s, 'clk');
      b.cable(ids.clock, 'reset', s, 'reset');
      const v = b.mod('acid', part, { tune: 12 });
      b.jitter(v, 1, ['tune']);
      for (const k of ['cv:pitch', 'gate:gate', 'acc:acc', 'slide:slide']) {
        const [o, i] = k.split(':');
        b.cable(s, o, v, i);
      }
      src = [v, 'out'];
    } else if (kind === 'pluck') {
      const seq = seqFor(b, part, ids, chance(r, 0.5) ? 'chance' : 'step', b.scale, root, chance(r, 0.2) ? 't16' : 's16');
      const p = b.mod('pluck', part);
      b.jitter(p, 1, ['oct']);
      b.cable(seq.id, seq.cv, p, 'pitch');
      b.cable(seq.id, seq.gate, p, 'trig');
      src = [p, 'out'];
    } else if (kind === 'fold' && chance(r, 0.5)) {
      // Voix « west coast » : oscillateur → fold → low pass gate.
      const seq = seqFor(b, part, ids, 'chance', b.scale, root);
      const o = b.mod('vco', part);
      b.cable(seq.id, seq.cv, o, 'pitch');
      const f = b.mod('fold', part);
      b.jitter(f);
      b.cable(o, pick(r, ['sin', 'tri']), f, 'in');
      const m = modSource(b, part);
      b.cable(m[0], m[1], f, 'cv');
      const g = b.mod('lpg', part);
      b.jitter(g);
      b.cable(f, 'out', g, 'in');
      b.cable(seq.id, seq.gate, g, 'trig');
      src = [g, 'out'];
    } else {
      const seq = seqFor(b, part, ids, chance(r, 0.35) ? 'chance' : 'step', b.scale, root, chance(r, 0.15) ? 's8' : 's16');
      const osc = kind === 'fm' ? 'fmosc' : kind === 'unison' ? 'unison' : kind === 'wavetable' ? 'wavetable' : 'vco';
      src = subVoice(b, part, seq, osc, { fold: kind === 'fold', ring: kind === 'ring', ftype: chance(r, 0.2) ? 1 : 0 });
      if (chance(r, 0.3)) {
        const ch = b.mod('chorus', part);
        b.jitter(ch);
        b.cable(src[0], src[1], ch, 'l');
        src = [ch, 'l'];
      }
    }
    toMixer(b, ids, src, part, 0.55, between(r, -0.3, 0.3), between(r, 0.2, 0.6));
  },

  pad(b, part, ids) {
    const { r, style } = b;
    const seq = seqFor(b, part, ids, 'prog', b.scale, b.root + 12, 'bar');
    const models = style.chaos ? [0, 1, 2, 3, 4] : style.pad || [0];
    const p = b.mod('pad', part, { model: pick(r, models) });
    b.jitter(p, 1, ['model']);
    const m = b.rack.modules.find((x) => x.id === p);
    m.params.chord = pick(r, b.scaleIdx === 1 || b.scaleIdx === 5 ? [1, 3, 4] : [0, 2, 6, 4]);
    b.cable(seq.id, seq.cv, p, 'pitch');
    b.cable(seq.id, seq.gate, p, 'gate');
    if (chance(r, 0.7)) {
      const ms = modSource(b, part);
      b.cable(ms[0], ms[1], p, 'cut');
    }
    let src = [p, 'l'];
    if (chance(r, 0.35)) {
      const ch = b.mod('chorus', part);
      b.jitter(ch);
      b.cable(p, 'l', ch, 'l');
      b.cable(p, 'r', ch, 'r');
      src = [ch, 'l'];
    }
    toMixer(b, ids, src, part, 0.7, between(r, -0.2, 0.2), between(r, 0.3, 0.7));
  },

  atmos(b, part, ids) {
    const { r } = b;
    let src;
    if (chance(r, 0.6)) {
      const t = b.mod('texture', part);
      b.jitter(t);
      src = [t, 'l'];
      if (chance(r, 0.3)) {
        const g = b.mod('grains', part, { mix: 0.7 });
        b.jitter(g, 1, ['mix', 'freeze']);
        b.cable(t, 'l', g, 'l');
        b.cable(t, 'r', g, 'r');
        src = [g, 'l'];
      }
      if (chance(r, 0.5)) {
        const f = b.mod('vcf', part, { type: pick(r, [0, 1]), freq: Math.round(between(r, 600, 5000)) });
        b.cable(t, 'l', f, 'in');
        const m = modSource(b, part);
        b.cable(m[0], m[1], f, 'cv');
        src = [f, 'out'];
      }
    } else {
      const nz = b.mod('noise', part);
      const f = b.mod('vcf', part, { type: 1, res: round2(between(r, 0.5, 0.9)), freq: Math.round(between(r, 300, 3000)) });
      b.cable(nz, pick(r, ['pink', 'white']), f, 'in');
      const m = modSource(b, part);
      b.cable(m[0], m[1], f, 'cv');
      const v = b.mod('vca', part, { gain: 0.6 });
      b.cable(f, 'out', v, 'in');
      const m2 = b.mod('lfo', part, { rate: round2(between(r, 0.05, 0.4)), amp: 0.5 });
      const cm = b.mod('cvmix', part, { k1: 1, off: 0.5 });
      b.cable(m2, 'sin', cm, 'a');
      b.cable(cm, 'out', v, 'cv');
      src = [v, 'out'];
    }
    toMixer(b, ids, src, part, 0.5, between(r, -0.5, 0.5), between(r, 0.3, 0.8));
  },
};

function builderFor(part) {
  if (DRUM_PARTS.has(part)) return PART_BUILDERS.drum;
  return PART_BUILDERS[part];
}

// Ajoute une partie au rack (modules + câbles + voie de mélangeur).
export function addPart(rack, part, seed = newSeed()) {
  const r = mulberry32(seed);
  const style = rack.styleId === 'norules' ? NORULES : STYLE_BY_ID[rack.styleId] || STYLES[0];
  const b = new Builder(rack, r, style);
  b.scaleIdx = rack.scale ?? 0;
  b.scale = scaleOf(b.scaleIdx);
  b.root = rack.root ?? 36;
  const ids = coreIds(rack);
  if (!ids.mixer || !freeChannel(rack, ids.mixer)) return false;
  builderFor(part)(b, part, ids);
  if (!rack.parts.includes(part)) rack.parts.push(part);
  return true;
}

export function removePart(rack, part) {
  const gone = new Set(rack.modules.filter((m) => m.part === part).map((m) => m.id));
  rack.modules = rack.modules.filter((m) => !gone.has(m.id));
  rack.cables = rack.cables.filter((c) => !gone.has(c[0]) && !gone.has(c[2]));
  const ids = coreIds(rack);
  if (ids.dseq && DRUM_PARTS.has(part)) {
    const d = rack.modules.find((m) => m.id === ids.dseq);
    if (d && d.data) d.data.steps[DRUM_TRACK[part]] = Array(16).fill(0);
  }
  rack.parts = rack.parts.filter((p) => p !== part);
}

// Modulations « sans règles » : relie des sources de modulation à des entrées libres.
function extraMods(b, count) {
  const { r, rack } = b;
  const targets = [];
  for (const m of rack.modules) {
    for (const [k] of DEFS[m.type].ins) {
      if (['cv', 'cut', 'index', 'pwm', 'fm', 'rate'].includes(k)) targets.push([m.id, k, m.part]);
    }
  }
  for (let i = 0; i < count && targets.length; i++) {
    const t = pick(r, targets);
    const src = modSource(b, t[2]);
    b.cable(src[0], src[1], t[0], t[1]);
  }
}

// Génère un rack complet.
export function generateRack(styleId, seed = newSeed(), opts = {}) {
  const r = mulberry32(seed);
  const style = resolveStyle(styleId, r);
  const rack = { styleId: style.id, seed, modules: [], cables: [], parts: [] };
  const b = new Builder(rack, r, style);
  rack.bpm = style.chaos ? Math.round(between(r, 80, 170)) : Math.round(between(r, style.bpm[0], style.bpm[1]));
  rack.swing = style.chaos ? round2(between(r, 0, 0.3)) : round2(style.swing + between(r, 0, 0.05));
  b.scaleIdx = style.chaos ? Math.floor(r() * SCALES.length) : pick(r, style.sc);
  b.scale = scaleOf(b.scaleIdx);
  b.root = style.chaos ? Math.round(between(r, 28, 43)) : Math.round(between(r, style.root[0], style.root[1]));
  rack.scale = b.scaleIdx;
  rack.root = b.root;

  const clock = b.mod('clock', null);
  const dseq = b.mod('drumseq', null, { fill: round2(between(r, 0, 0.3)), drop: round2(between(r, 0, 0.1)), ratch: round2(between(r, 0, style.chaos ? 0.6 : 0.25)) }, { steps: Array.from({ length: 6 }, () => Array(16).fill(0)) });
  rack.modules.find((m) => m.id === dseq).core = true;
  b.cable(clock, 's16', dseq, 'clk');
  b.cable(clock, 'reset', dseq, 'reset');
  const mixer = b.mod('mixer', null, { master: 0.65 });
  const out = b.mod('output', null);

  // Chaîne master : mélangeur → (duck) → (saturation) → delay → réverb → (crush) → sortie.
  const fx = style.fx || {};
  let chain = [mixer, 'l', mixer, 'r'];
  const link = (id) => {
    b.cable(chain[0], chain[1], id, 'l');
    b.cable(chain[2], chain[3], id, 'r');
    chain = [id, 'l', id, 'r'];
  };
  let duck = null;
  if (chance(r, style.chaos ? 0.4 : fx.duck ?? 0.2)) {
    duck = b.mod('duck', null);
    b.jitter(duck);
    link(duck);
  }
  if (chance(r, style.chaos ? 0.4 : (fx.dist ?? 0.1) * 0.6)) {
    const d = b.mod('dist', null, { mix: round2(between(r, 0.3, 0.7)), drive: round2(between(r, 0.1, 0.5)) });
    link(d);
  }
  if (chance(r, style.chaos ? 0.3 : ['techno', 'hardtechno', 'hardgroove', 'schranz', 'house', 'trance', 'dnb', 'breaks'].includes(style.id) ? 0.45 : 0.2)) {
    const c = b.mod('comp', null);
    b.jitter(c);
    link(c);
  }
  if (chance(r, style.chaos ? 0.3 : 0.2)) {
    const e = b.mod('eq', null);
    b.jitter(e);
    link(e);
  }
  const dl = b.mod('delay', null);
  b.jitter(dl);
  link(dl);
  const rv = b.mod('reverb', null);
  b.jitter(rv, 1, ['freeze']);
  link(rv);
  if (chance(r, style.chaos ? 0.4 : (fx.crush ?? 0.05) * 0.6)) {
    const c = b.mod('crush', null, { mix: round2(between(r, 0.2, 0.6)) });
    b.jitter(c, 0.6, ['mix']);
    link(c);
  }
  b.cable(chain[0], chain[1], out, 'l');
  b.cable(chain[2], chain[3], out, 'r');
  // Départ effet : un deuxième écho ou une grande réverbération, renvoyés dans la sortie.
  if (chance(r, style.chaos ? 0.6 : 0.35 + (fx.send ?? 0) * 0.5)) {
    const t = chance(r, style.chaos || style.id === 'ambient' || style.id === 'idm' ? 0.3 : 0.1) ? 'grains' : chance(r, 0.5) ? 'reverb' : 'delay';
    const s = b.mod(t, null, { mix: 1 });
    b.jitter(s, 1, ['mix', 'freeze']);
    b.cable(mixer, 'send', s, 'l');
    b.cable(s, 'l', out, 'l');
    b.cable(s, 'r', out, 'r');
  }

  // Parties.
  let parts;
  if (opts.parts && opts.parts.length) parts = opts.parts.slice(0, 8);
  else if (style.chaos) parts = PARTS.map((p) => p[0]).filter(() => chance(r, 0.55)).slice(0, 8);
  else parts = style.parts.filter((p, i) => i < 3 || chance(r, 0.85)).slice(0, 8);
  if (!parts.length) parts = ['kick', 'bass'];
  if (opts.exclude) parts = parts.filter((p) => !opts.exclude.includes(p));
  const ids = { clock, mixer, dseq };
  for (const part of parts) {
    builderFor(part)(b, part, ids);
    rack.parts.push(part);
  }
  if (duck) {
    const kickTrig = rack.cables.find((c) => {
      const m = rack.modules.find((x) => x.id === c[2]);
      return m && m.type === 'kick' && c[3] === 'trig';
    });
    if (kickTrig) b.cable(kickTrig[0], kickTrig[1], duck, 'sc');
  }
  extraMods(b, style.chaos ? Math.floor(between(r, 3, 9)) : Math.floor(between(r, 0, style.mod + 1)));
  if (style.chaos) {
    // Quelques câbles vraiment au hasard entre sorties et entrées.
    const outs = [];
    const ins = [];
    for (const m of rack.modules) {
      for (const [k] of DEFS[m.type].outs) outs.push([m.id, k]);
      for (const [k] of DEFS[m.type].ins) if (!['clk', 'reset', 'l', 'r', 'in'].includes(k)) ins.push([m.id, k]);
    }
    for (let i = 0; i < 4; i++) {
      const o = pick(r, outs);
      const t = pick(r, ins);
      if (o[0] !== t[0]) b.cable(o[0], o[1], t[0], t[1]);
    }
  }
  return rack;
}

// Variation : garde le patch, change les motifs et quelques réglages.
export function variation(rack, amount = 0.25, seed = newSeed(), locked = []) {
  const r = mulberry32(seed);
  const scale = scaleOf(rack.scale ?? 0);
  const style = STYLE_BY_ID[rack.styleId] || NORULES;
  for (const m of rack.modules) {
    if (m.part && locked.includes(m.part)) continue;
    const d = m.data;
    if (m.type === 'drumseq' && d) {
      d.steps = d.steps.map((row, t) => {
        const part = Object.keys(DRUM_TRACK).find((k) => DRUM_TRACK[k] === t);
        if (locked.includes(part) || !row.some(Boolean)) return row;
        if (chance(r, amount * 0.8)) return drumPattern(r, style, part);
        return row.map((v, i) => (chance(r, amount * 0.25) && i % 4 !== 0 ? (v ? 0 : 1) : v));
      });
    } else if (m.type === 'stepseq' && d) {
      const fresh = melody(r, scale, { dens: 0.5 });
      for (let i = 0; i < 16; i++) {
        if (chance(r, amount * 0.6)) d.note[i] = fresh.note[i];
        if (m.params.glen < 0.95 && chance(r, amount * 0.4)) d.gate[i] = fresh.gate[i];
      }
    } else if (m.type === 'acidseq' && d) {
      const fresh = acidPattern(r, scale);
      for (const k of ['note', 'oct', 'acc', 'slide', 'gate']) for (let i = 0; i < 16; i++) if (chance(r, amount * 0.6)) d[k][i] = fresh[k][i];
    }
    if (m.type !== 'mixer' && m.type !== 'output') randomizeParams(m, r, amount * 0.6, ['model', 'type', 'curve', 'wave', 'sync', 'time', 'chord', 'scale', 'freeze', 'cycle', 'ping']);
  }
}

export function randomKnobs(rack, seed = newSeed(), locked = []) {
  const r = mulberry32(seed);
  for (const m of rack.modules) {
    if (m.part && locked.includes(m.part)) continue;
    if (m.type === 'mixer' || m.type === 'output') continue;
    randomizeParams(m, r, 1, ['scale', 'freeze']);
  }
}

// ---------------------------------------------------------------------------
// Disposition automatique : une rangée par étage du signal.
// ---------------------------------------------------------------------------

const STAGE = { seq: 0, src: 1, drum: 1, filt: 2, mod: 2, fx: 3, mix: 3 };
export const MOD_H = 300;

export function autoLayout(rack, maxW = 1700) {
  const rows = [[], [], [], []];
  const partOrder = PARTS.map((p) => p[0]);
  const sorted = rack.modules.slice().sort((a, b) => {
    const pa = a.part ? partOrder.indexOf(a.part) : -1;
    const pb = b.part ? partOrder.indexOf(b.part) : -1;
    return pa - pb;
  });
  for (const m of sorted) {
    let st = STAGE[DEFS[m.type].cat];
    if (m.type === 'output' || m.type === 'mixer') st = 3;
    rows[st].push(m);
  }
  // Mélangeur, effets et sortie dans l'ordre du signal.
  rows[3].sort((a, b) => (a.type === 'mixer' ? -1 : b.type === 'mixer' ? 1 : a.type === 'output' ? 1 : b.type === 'output' ? -1 : 0));
  let y = 30;
  for (const row of rows) {
    if (!row.length) continue;
    let x = 30;
    for (const m of row) {
      const w = DEFS[m.type].w;
      if (x + w > maxW) {
        x = 30;
        y += MOD_H + 36;
      }
      m.x = x;
      m.y = y;
      x += w + 14;
    }
    y += MOD_H + 36;
  }
}
