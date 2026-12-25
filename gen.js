// Générateur de patchs de MODULAWRECKED v5.
// Aléatoire construit un rack complet : modules, câbles, réglages et motifs,
// selon le style. Chaque partie (kick, basse, nappe…) est un petit patch
// branché sur l'horloge et sur une voie du mélangeur.

import { DEFS, SCALES, defaultParams, fromNorm } from './engine/defs.js?v=510';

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

// Lignes de basse par famille : elles évitent le kick et tournent autour de la tonique.
const BASS_FAMILY = {
  techno: { rolling: 3, offbeat: 3, syncop: 3 }, hardtechno: { rolling: 4, offbeat: 3 }, berlin: { rolling: 2, offbeat: 2, syncop: 2, sub: 1 },
  hardgroove: { rolling: 2, syncop: 3 }, schranz: { rolling: 3, offbeat: 2 }, acid: { rolling: 1, syncop: 1 },
  house: { offbeat: 3, syncop: 3, melodic: 2 }, chicago: { offbeat: 2, syncop: 3 }, detroit: { syncop: 3, melodic: 2, offbeat: 1 },
  garage: { syncop: 3, melodic: 2 }, italo: { offbeat: 3, melodic: 1 }, electro: { syncop: 3, melodic: 2, rolling: 1 },
  breaks: { syncop: 3, melodic: 2 }, ebm: { rolling: 3, offbeat: 2 }, dnb: { sub: 3, syncop: 2, melodic: 1 }, jungle: { sub: 3, syncop: 2 },
  dub: { sub: 3, melodic: 2 }, downtempo: { sub: 2, melodic: 3 }, ambient: { sub: 2, melodic: 2 }, synthwave: { offbeat: 2, rolling: 2, melodic: 1 },
  trance: { offbeat: 4, rolling: 2 }, psytrance: { rolling: 4 }, idm: { melodic: 3, syncop: 2 }, industrial: { syncop: 2, rolling: 2 },
  grime: { sub: 2, syncop: 2 }, footwork: { syncop: 2, sub: 2 },
};
const SYNCOP = ['..x...x...x..x.x', '...x..x...x..x..', '..xx..x...xx..x.', 'x..x..x...x..x..', '..x..x....x..x..', 'x.....x.x.....x.'];

function bassPattern(r, scale, style) {
  const fam = style.chaos ? pick(r, ['rolling', 'offbeat', 'syncop', 'melodic', 'sub']) : weighted(r, BASS_FAMILY[style.id] || { syncop: 1, melodic: 1 });
  if (fam === 'melodic') return { ...melody(r, scale, { dens: 0.5, spread: 4 }), fam };
  const note = Array(16).fill(0);
  const gate = Array(16).fill(0);
  const vel = Array(16).fill(0.8);
  const rat = Array(16).fill(1);
  const alt = degreeToSemi(scale, pick(r, [2, 3, 4, 5, -2]));
  const tpl = fam === 'syncop' ? pick(r, SYNCOP) : null;
  for (let i = 0; i < 16; i++) {
    const beat = i % 4;
    if (fam === 'rolling') gate[i] = beat !== 0 && chance(r, beat === 2 ? 0.95 : 0.75) ? 1 : 0;
    else if (fam === 'offbeat') gate[i] = beat === 2 || (beat === 3 && chance(r, 0.25)) ? 1 : 0;
    else if (fam === 'syncop') gate[i] = tpl[i] === 'x' ? 1 : 0;
    else gate[i] = i === 0 || (i === 10 && chance(r, 0.7)) || (i === 6 && chance(r, 0.4)) ? 1 : 0;
    vel[i] = round2(beat === 2 ? between(r, 0.85, 1) : between(r, 0.6, 0.85));
    if (gate[i]) {
      if (i >= 12 && chance(r, 0.35)) note[i] = alt;
      else if (beat === 2 && chance(r, 0.15)) note[i] = 12;
      else if (chance(r, 0.08)) note[i] = alt;
    }
  }
  if (!gate.some(Boolean)) gate[2] = 1;
  return { note, gate, vel, rat, fam };
}

// Réglages tirés dans des plages musicales (unités réelles) au lieu de toute la course du bouton.
function setRange(m, spec, r) {
  for (const [k, v] of Object.entries(spec)) {
    const d = DEFS[m.type].params[k];
    if (!d) continue;
    if (!Array.isArray(v)) {
      m.params[k] = v;
      continue;
    }
    const [lo, hi] = v;
    let x = d.curve === 'exp' ? lo * Math.pow(hi / lo, r()) : between(r, lo, hi);
    if (d.step) x = Math.round(x / d.step) * d.step;
    m.params[k] = round2(Math.min(d.max, Math.max(d.min, x)));
  }
}

// Recettes par module et par rôle : de quoi sonner juste à chaque tirage.
const RECIPES = {
  bass: {
    adsr: { a: [0.001, 0.006], d: [0.08, 0.35], s: [0.15, 0.6], r: [0.02, 0.12] },
    vcf: { res: [0.05, 0.45], amt: [0.25, 0.7], drive: [0, 0.35], freq: [180, 900] },
    vco: { fine: [-0.05, 0.05], pw: [0.3, 0.5], fm: 0 },
    fmosc: { index: [0.4, 2.5], fb: [0, 0.25], amt: [0.3, 0.7] },
    unison: { spread: [0.1, 0.3], width: [0.3, 0.7], sub: [0.4, 0.7] },
    wavetable: { pos: [0, 0.6], crush: [0, 0.08], sub: [0.3, 0.6], amt: [0.2, 0.6] },
    acid: { cutoff: [0.15, 0.5], res: [0.45, 0.85], env: [0.35, 0.85], decay: [0.2, 0.6], accent: [0.5, 1], drive: [0.1, 0.6], glide: [0.25, 0.6] },
    pluck: { decay: [0.4, 0.8], tone: [0.3, 0.7] },
  },
  lead: {
    adsr: { a: [0.002, 0.03], d: [0.12, 0.6], s: [0.25, 0.75], r: [0.08, 0.45] },
    vcf: { res: [0.05, 0.6], amt: [0.2, 0.7], drive: [0, 0.3], freq: [600, 4000] },
    vco: { fine: [-0.08, 0.08], fm: [0, 0.05] },
    fmosc: { index: [0.5, 4], fb: [0, 0.3], amt: [0.2, 0.8] },
    unison: { spread: [0.2, 0.55], width: [0.5, 1], sub: [0, 0.3] },
    wavetable: { crush: [0, 0.15], amt: [0.3, 0.9] },
    fold: { amt: [0.05, 0.45], cvamt: [0.1, 0.5] },
    ring: { mix: [0.3, 0.8] },
    lpg: { decay: [0.15, 0.6], res: [0, 0.5], bright: [0.4, 0.9] },
    acid: { cutoff: [0.25, 0.6], res: [0.4, 0.8], env: [0.3, 0.8], decay: [0.2, 0.6], drive: [0.1, 0.5] },
    pluck: { decay: [0.3, 0.8], tone: [0.35, 0.9] },
    chorus: { rate: [0.2, 1.2], depth: [0.3, 0.8], mix: [0.3, 0.6] },
  },
  pad: { pad: { attack: [0.2, 0.7], release: [0.4, 0.9], cutoff: [0.25, 0.6], detune: [0.15, 0.6], color: [0.2, 0.8] }, chorus: { rate: [0.15, 0.8], depth: [0.3, 0.8], mix: [0.3, 0.6] } },
  kick: { kick: { tune: [0.25, 0.6], decay: [0.3, 0.6], click: [0.15, 0.6], drive: [0.05, 0.45] } },
  snare: { snare: { tune: [0.25, 0.65], decay: [0.25, 0.6], snappy: [0.4, 0.9], tone: [0.3, 0.8] } },
  clap: { clap: { decay: [0.25, 0.6], tone: [0.35, 0.8], spread: [0.3, 0.8], body: [0.1, 0.5] } },
  hat: { hats: { tune: [0.3, 0.75], decay: [0.08, 0.35], tone: [0.45, 0.95] } },
  cymbal: { hats: { tune: [0.3, 0.7], decay: [0.2, 0.5], odec: [0.4, 0.9], tone: [0.4, 0.9] } },
  perc: { perc: { tune: [0.15, 0.85], ratio: [0.5, 7], index: [0.05, 0.7], decay: [0.08, 0.45], bend: [0, 0.6], noise: [0, 0.4] }, sampler: { decay: [0.4, 1] } },
  atmos: { texture: { dens: [0.15, 0.7], tone: [0.25, 0.75] } },
  any: { dist: { drive: [0.1, 0.5], mix: [0.5, 1], tone: [0.4, 0.9] } },
};
// Kick plus long ou plus saturé selon le style.
const KICK_STYLE = {
  hardtechno: { decay: [0.45, 0.8], drive: [0.4, 0.8] }, schranz: { decay: [0.4, 0.75], drive: [0.45, 0.85] }, industrial: { drive: [0.3, 0.8] },
  house: { decay: [0.3, 0.55], drive: [0, 0.3] }, ambient: { decay: [0.4, 0.8], drive: [0, 0.2], click: [0.05, 0.3] }, dub: { decay: [0.45, 0.8], drive: [0, 0.25] },
  dnb: { decay: [0.25, 0.5] }, jungle: { decay: [0.25, 0.5] }, berlin: { decay: [0.45, 0.75], drive: [0.1, 0.5] },
};

function recipe(b, id, part) {
  const m = b.rack.modules.find((x) => x.id === id);
  if (!m) return;
  const book = RECIPES[part] || {};
  const spec = book[m.type] || RECIPES.any[m.type];
  if (spec) setRange(m, spec, b.r);
  if (m.type === 'kick' && KICK_STYLE[b.style.id]) setRange(m, KICK_STYLE[b.style.id], b.r);
}

// Équilibre visé par partie, en dB sous la référence du mixage automatique.
const PART_DB = { kick: 0, bass: -3, snare: -5, clap: -6, hat: -11, cymbal: -13, perc: -9, lead: -6, pad: -9, atmos: -14 };
const STYLE_DB = {
  ambient: { pad: -4, lead: -5, atmos: -8, bass: -6, perc: -10 }, dub: { bass: 0, snare: -4, pad: -10 }, downtempo: { pad: -7, lead: -5, snare: -4 },
  dnb: { bass: -2, snare: -3, hat: -12 }, jungle: { bass: -2, snare: -3, perc: -8 }, trance: { lead: -4, pad: -8 }, synthwave: { lead: -4, pad: -7, snare: -4 },
  hardtechno: { kick: 1, bass: -5, hat: -10 }, schranz: { kick: 1, bass: -6, hat: -10, perc: -8 }, acid: { bass: -2, lead: -7 },
  house: { hat: -10, pad: -8, clap: -5 }, garage: { snare: -4, hat: -10 }, idm: { perc: -7, lead: -5 }, industrial: { perc: -7, snare: -4 },
};
// Départ effet par partie (écho + réverbération).
const PART_SEND = { kick: [0, 0], bass: [0, 0.03], snare: [0.08, 0.25], clap: [0.12, 0.3], hat: [0.03, 0.15], cymbal: [0.08, 0.25], perc: [0.1, 0.3], lead: [0.15, 0.4], pad: [0.2, 0.45], atmos: [0.3, 0.55] };
const STYLE_SEND = { dub: 1.4, ambient: 1.25, downtempo: 1.2, idm: 1.15, trance: 1.2, hardtechno: 0.7, schranz: 0.6, house: 0.9, garage: 0.9 };

function partLevel(b, part) {
  const dbs = { ...PART_DB, ...(STYLE_DB[b.style.id] || {}) };
  const db = (dbs[part] ?? -8) + between(b.r, -1, 1);
  return Math.min(1.2, Math.pow(10, db / 20));
}

function partSend(b, part) {
  const [lo, hi] = PART_SEND[part] || [0.1, 0.3];
  return Math.min(1, between(b.r, lo, hi) * (STYLE_SEND[b.style.id] || 1));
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
  // Styles structurés : kick, caisse claire et clap restent sur la grille (contretemps
  // et backbeat garantis) ; l'aléatoire rythmique va surtout aux percussions.
  const structured = !style.chaos && style.d !== 'random';
  const pGrid = structured
    ? { kick: 0.95, snare: 0.9, clap: 0.9, hat: 0.75, cymbal: 0.6, perc: 0.4 }[part] ?? 0.6
    : style.chaos ? 0.4 : part === 'kick' ? 0.85 : part === 'perc' ? 0.35 : 0.7;
  if (chance(r, pGrid) && ids.dseq) {
    const dmod = rack.modules.find((m) => m.id === ids.dseq);
    const t = DRUM_TRACK[part];
    dmod.data.steps[t] = drumPattern(r, style, part);
    return [ids.dseq, 'abcdef'[t]];
  }
  if (chance(r, structured ? (part === 'perc' || part === 'cymbal' ? 0.6 : 1) : 0.6)) {
    let hits;
    let rot;
    if (structured && part === 'kick') [hits, rot] = style.d === 'four' ? [4, 0] : pick(r, [[3, 0], [5, 0]]);
    else if (structured && (part === 'snare' || part === 'clap')) [hits, rot] = [2, 4];
    else if (structured && part === 'hat') [hits, rot] = pick(r, [[4, 2], [8, 0], [8, 1], [16, 0]]);
    else {
      hits = part === 'kick' ? pick(r, [4, 4, 3, 5]) : part === 'hat' ? pick(r, [8, 7, 9, 11, 5]) : pick(r, [2, 3, 5, 7]);
      rot = Math.floor(r() * 4) * (part === 'hat' ? 1 : 2);
    }
    const e = b.mod('euclid', part, { steps: 16, hits, rot, prob: round2(structured && part !== 'perc' ? 1 : between(r, 0.8, 1)) });
    b.cable(ids.clock, part === 'hat' && !structured && chance(r, 0.2) ? 't16' : 's16', e, 'clk');
    b.cable(ids.clock, 'reset', e, 'reset');
    return [e, 'trig'];
  }
  const c = b.mod('chance', part, { len: pick(r, [4, 8, 16]), dens: round2(between(r, 0.25, 0.6)), change: round2(between(r, 0, 0.2)) });
  b.cable(ids.clock, pick(r, ['s16', 's16', 's8']), c, 'clk');
  b.cable(ids.clock, 'reset', c, 'reset');
  return [c, 'gate'];
}

function toMixer(b, ids, src, part, pan = 0) {
  const ch = freeChannel(b.rack, ids.mixer);
  if (!ch) return 0;
  const duckP = { bass: 1, pad: 0.6, lead: 0.3, atmos: 0.4 }[part] || 0;
  if (duckP && b.style.fx?.duck && chance(b.r, Math.min(1, b.style.fx.duck * 1.4) * duckP)) {
    const d = b.mod('duck', part);
    const m = b.rack.modules.find((x) => x.id === d);
    setRange(m, part === 'bass' ? { amt: [0.45, 0.85], rel: [0.08, 0.2] } : { amt: [0.25, 0.6], rel: [0.12, 0.35] }, b.r);
    b.cable(src[0], src[1], d, 'l');
    if (src[2]) b.cable(src[3] || src[0], src[2], d, 'r');
    src = src[2] ? [d, 'l', 'r'] : [d, 'l'];
  }
  b.cable(src[0], src[1], ids.mixer, `in${ch}`);
  if (src[2]) b.cable(src[3] || src[0], src[2], ids.mixer, `r${ch}`);
  const mx = b.rack.modules.find((m) => m.id === ids.mixer);
  mx.params[`lv${ch}`] = round2(partLevel(b, part));
  mx.params[`pan${ch}`] = round2(pan);
  mx.params[`snd${ch}`] = round2(partSend(b, part));
  mx.params[`mu${ch}`] = 0;
  mx.params[`so${ch}`] = 0;
  mx.params[`tr${ch}`] = 0;
  return ch;
}

// Relie chaque duck sans sidechain au déclenchement du kick.
export function wireDucks(rack) {
  const kickTrig = rack.cables.find((c) => {
    const m = rack.modules.find((x) => x.id === c[2]);
    return m && m.type === 'kick' && c[3] === 'trig';
  });
  if (!kickTrig) return;
  for (const m of rack.modules) {
    if (m.type !== 'duck' || !m.part) continue;
    if (rack.cables.some((c) => c[2] === m.id && c[3] === 'sc')) continue;
    rack.cables.push([kickTrig[0], kickTrig[1], m.id, 'sc']);
  }
}

function modSource(b, part, depth = [0.2, 0.7]) {
  const { r } = b;
  const type = weighted(r, { lfo: 3, wander: 2, func: 1 });
  const id = b.mod(type, part);
  b.jitter(id);
  const m = b.rack.modules.find((x) => x.id === id);
  if (type === 'func') m.params.cycle = 1;
  else if (!b.style.chaos) setRange(m, { amp: depth }, r);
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
  let data;
  let glen;
  if (kind === 'offbeat') data = offbeatBass(r, scale);
  else if (kind === 'prog') data = progression(r, scale);
  else if (part === 'bass') data = bassPattern(r, scale, b.style);
  else data = melody(r, scale, { dens: b.style.chaos ? 0.5 : between(r, 0.3, 0.5), spread: 9 });
  if (kind === 'prog') glen = 0.97;
  else if (part === 'bass') glen = data.fam === 'sub' ? between(r, 0.85, 0.97) : data.fam === 'rolling' ? between(r, 0.35, 0.65) : between(r, 0.45, 0.8);
  else glen = between(r, 0.25, 0.75);
  delete data.fam;
  const s = b.mod('stepseq', part, { root, scale: b.scaleIdx, glen: round2(glen), human: round2(between(r, 0, 0.25)), chance: kind === 'prog' || part === 'bass' ? 1 : round2(between(r, 0.85, 1)) }, data);
  b.cable(ids.clock, clk, s, 'clk');
  b.cable(ids.clock, 'reset', s, 'reset');
  return { id: s, cv: 'cv', gate: 'gate', vel: 'vel' };
}

// Voix soustractive : oscillateur → filtre → VCA, avec enveloppe.
function subVoice(b, part, seq, oscType, extra = {}) {
  const { r } = b;
  const osc = b.mod(oscType, part, extra.osc || {});
  if (oscType !== 'pluck') b.jitter(osc, 1, ['oct']);
  if (!b.style.chaos) recipe(b, osc, part);
  if (oscType === 'wavetable' && !b.style.chaos && part === 'bass') b.rack.modules.find((x) => x.id === osc).params.bank = pick(r, [0, 1, 3, 8]);
  if (oscType === 'fmosc' && !b.style.chaos && part === 'bass') b.rack.modules.find((x) => x.id === osc).params.ratio = pick(r, [0, 1, 1, 3]);
  b.cable(seq.id, seq.cv, osc, 'pitch');
  const out = oscType === 'vco' ? pick(r, ['saw', 'saw', 'sq']) : oscType === 'unison' ? 'l' : 'out';
  let src = [osc, out];
  if (oscType === 'wavetable') {
    const m = modSource(b, part, [0.3, 0.9]);
    b.cable(m[0], m[1], osc, 'pos');
  }
  if (extra.fold) {
    const f = b.mod('fold', part);
    b.jitter(f);
    if (!b.style.chaos) recipe(b, f, part);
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
    if (!b.style.chaos) recipe(b, rg, part);
    b.cable(src[0], src[1], rg, 'a');
    b.cable(o2, 'sin', rg, 'b');
    src = [rg, 'out'];
  }
  const env = b.mod('adsr', part);
  b.jitter(env);
  if (!b.style.chaos) recipe(b, env, part);
  b.cable(seq.id, seq.gate, env, 'gate');
  if (oscType === 'fmosc') b.cable(env, 'env', osc, 'index');
  const f = b.mod('vcf', part, { type: extra.ftype ?? 0, freq: Math.round(between(r, 250, 2400)) });
  b.jitter(f, 1, ['freq', 'type']);
  if (!b.style.chaos) recipe(b, f, part);
  b.cable(src[0], src[1], f, 'in');
  b.cable(env, 'env', f, 'cv');
  if (chance(r, 0.5)) {
    const m = modSource(b, part, [0.1, 0.4]);
    b.cable(m[0], m[1], f, 'cv');
  }
  const v = b.mod('vca', part);
  b.cable(f, 'out', v, 'in');
  b.cable(env, 'env', v, 'cv');
  if (oscType === 'unison' && part !== 'bass') {
    // Unison stéréo (pas pour la basse, qui reste mono) : la voix droite a son filtre et son VCA.
    const f2 = b.mod('vcf', part, { ...b.rack.modules.find((x) => x.id === f).params });
    b.cable(osc, 'r', f2, 'in');
    b.cable(env, 'env', f2, 'cv');
    const v2 = b.mod('vca', part);
    b.cable(f2, 'out', v2, 'in');
    b.cable(env, 'env', v2, 'cv');
    return [v, 'out', 'out', v2];
  }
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
      if (!style.chaos) recipe(b, voice, part);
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
      if (!style.chaos) recipe(b, voice, part);
      b.cable(trig[0], trig[1], voice, 'trig');
      src = [voice, 'out'];
    } else if (part === 'clap') {
      voice = b.mod('clap', part);
      b.jitter(voice);
      if (!style.chaos) recipe(b, voice, part);
      b.cable(trig[0], trig[1], voice, 'trig');
      src = [voice, 'out'];
    } else if (part === 'hat' || part === 'cymbal') {
      const models = style.chaos ? [0, 1, 2, 3] : part === 'cymbal' ? [2, 0] : style.h;
      voice = b.mod('hats', part, { model: pick(r, models) });
      b.jitter(voice, 1, ['model']);
      if (!style.chaos) recipe(b, voice, part);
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
      if (!style.chaos) recipe(b, voice, part);
      b.cable(trig[0], trig[1], voice, 'trig');
      src = [voice, 'out'];
    } else {
      voice = b.mod('perc', part);
      b.jitter(voice);
      if (!style.chaos) recipe(b, voice, part);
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
      if (!style.chaos) recipe(b, d, part);
      b.cable(src[0], src[1], d, 'l');
      src = [d, 'l'];
    }
    const pan = part === 'kick' ? 0 : part === 'snare' || part === 'clap' ? between(r, -0.12, 0.12) : between(r, -0.45, 0.45);
    toMixer(b, ids, src, part, pan);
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
      if (!style.chaos) recipe(b, v, part);
      for (const k of ['cv:pitch', 'gate:gate', 'acc:acc', 'slide:slide']) {
        const [o, i] = k.split(':');
        b.cable(s, o, v, i);
      }
      if (chance(r, 0.6)) {
        const m = modSource(b, part, [0.15, 0.5]);
        b.cable(m[0], m[1], v, 'cut');
      }
      src = [v, 'out'];
    } else if (kind === 'pluck') {
      const seq = seqFor(b, part, ids, 'step', b.scale, root);
      const p = b.mod('pluck', part, { oct: 0 });
      b.jitter(p, 1, ['oct']);
      if (!style.chaos) recipe(b, p, part);
      b.cable(seq.id, seq.cv, p, 'pitch');
      b.cable(seq.id, seq.gate, p, 'trig');
      src = [p, 'out'];
    } else {
      const seq = seqFor(b, part, ids, kind === 'offbeat' ? 'offbeat' : chance(r, 0.2) ? 'chance' : 'step', b.scale, root);
      const osc = kind === 'fm' ? 'fmosc' : kind === 'reese' ? 'unison' : kind === 'wt' ? 'wavetable' : 'vco';
      src = subVoice(b, part, seq, osc, { osc: osc === 'unison' ? { spread: round2(between(r, 0.15, 0.4)), sub: 0.5 } : osc === 'wavetable' ? { sub: 0.5, oct: -1 } : {} });
    }
    toMixer(b, ids, src, part, 0);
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
      if (!style.chaos) recipe(b, v, part);
      for (const k of ['cv:pitch', 'gate:gate', 'acc:acc', 'slide:slide']) {
        const [o, i] = k.split(':');
        b.cable(s, o, v, i);
      }
      src = [v, 'out'];
    } else if (kind === 'pluck') {
      const seq = seqFor(b, part, ids, chance(r, 0.5) ? 'chance' : 'step', b.scale, root, chance(r, 0.2) ? 't16' : 's16');
      const p = b.mod('pluck', part);
      b.jitter(p, 1, ['oct']);
      if (!style.chaos) recipe(b, p, part);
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
      if (!style.chaos) recipe(b, f, part);
      b.cable(o, pick(r, ['sin', 'tri']), f, 'in');
      const m = modSource(b, part);
      b.cable(m[0], m[1], f, 'cv');
      const g = b.mod('lpg', part);
      b.jitter(g);
      if (!style.chaos) recipe(b, g, part);
      b.cable(f, 'out', g, 'in');
      b.cable(seq.id, seq.gate, g, 'trig');
      src = [g, 'out'];
    } else {
      const seq = seqFor(b, part, ids, chance(r, 0.35) ? 'chance' : 'step', b.scale, root, chance(r, 0.15) ? 's8' : 's16');
      const osc = kind === 'fm' ? 'fmosc' : kind === 'unison' ? 'unison' : kind === 'wavetable' ? 'wavetable' : 'vco';
      src = subVoice(b, part, seq, osc, { fold: kind === 'fold', ring: kind === 'ring', ftype: chance(r, 0.2) ? 1 : 0 });
      if (chance(r, 0.3) && !src[2]) {
        const ch = b.mod('chorus', part);
        b.jitter(ch);
        if (!style.chaos) recipe(b, ch, part);
        b.cable(src[0], src[1], ch, 'l');
        src = [ch, 'l', 'r'];
      }
    }
    toMixer(b, ids, src, part, src[2] ? 0 : between(r, -0.3, 0.3));
  },

  pad(b, part, ids) {
    const { r, style } = b;
    const seq = seqFor(b, part, ids, 'prog', b.scale, b.root + 12, 'bar');
    const models = style.chaos ? [0, 1, 2, 3, 4] : style.pad || [0];
    const p = b.mod('pad', part, { model: pick(r, models) });
    b.jitter(p, 1, ['model']);
    if (!style.chaos) recipe(b, p, part);
    const m = b.rack.modules.find((x) => x.id === p);
    m.params.chord = pick(r, b.scaleIdx === 1 || b.scaleIdx === 5 ? [1, 3, 4] : [0, 2, 6, 4]);
    b.cable(seq.id, seq.cv, p, 'pitch');
    b.cable(seq.id, seq.gate, p, 'gate');
    if (chance(r, 0.7)) {
      const ms = modSource(b, part, [0.15, 0.5]);
      b.cable(ms[0], ms[1], p, 'cut');
    }
    let src = [p, 'l', 'r'];
    if (chance(r, 0.35)) {
      const ch = b.mod('chorus', part);
      b.jitter(ch);
      if (!style.chaos) recipe(b, ch, part);
      b.cable(p, 'l', ch, 'l');
      b.cable(p, 'r', ch, 'r');
      src = [ch, 'l', 'r'];
    }
    toMixer(b, ids, src, part, between(r, -0.15, 0.15));
  },

  atmos(b, part, ids) {
    const { r } = b;
    let src;
    if (chance(r, 0.6)) {
      const t = b.mod('texture', part);
      b.jitter(t);
      if (!b.style.chaos) recipe(b, t, part);
      src = [t, 'l', 'r'];
      if (chance(r, 0.3)) {
        const g = b.mod('grains', part, { mix: 0.7 });
        b.jitter(g, 1, ['mix', 'freeze']);
        b.cable(t, 'l', g, 'l');
        b.cable(t, 'r', g, 'r');
        src = [g, 'l', 'r'];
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
    toMixer(b, ids, src, part, src[2] ? 0 : between(r, -0.5, 0.5));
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
  wireDucks(rack);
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
  const { r, rack, style } = b;
  const targets = [];
  const keys = style.chaos ? ['cv', 'cut', 'index', 'pwm', 'fm', 'rate'] : ['cv', 'cut', 'index', 'pwm', 'rate'];
  for (const m of rack.modules) {
    // Un VCA modulé en plus de son enveloppe ne se referme plus : la note devient un bourdon.
    if (!style.chaos && (m.type === 'vca' || m.type === 'duck' || m.type === 'mixer')) continue;
    for (const [k] of DEFS[m.type].ins) {
      if (!keys.includes(k)) continue;
      if (!style.chaos && rack.cables.some((c) => c[2] === m.id && c[3] === k && /^(lfo|wander|func)-/.test(c[0]))) continue;
      targets.push([m.id, k, m.part]);
    }
  }
  for (let i = 0; i < count && targets.length; i++) {
    const t = pick(r, targets);
    const src = modSource(b, t[2], [0.1, 0.45]);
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
  const mixer = b.mod('mixer', null, { master: 0.9, auto: 1 });
  const out = b.mod('output', null);

  // Chaîne master sobre : mélangeur → (compression de bus) → (EQ) → (saturation) → (crush) → sortie.
  // Écho et réverbération sont en départ/retour : le kick et la basse restent secs.
  const fx = style.fx || {};
  let chain = [mixer, 'l', mixer, 'r'];
  const link = (id) => {
    b.cable(chain[0], chain[1], id, 'l');
    b.cable(chain[2], chain[3], id, 'r');
    chain = [id, 'l', id, 'r'];
  };
  const setM = (id, spec) => setRange(rack.modules.find((m) => m.id === id), spec, r);
  const punchy = ['techno', 'hardtechno', 'hardgroove', 'schranz', 'house', 'trance', 'dnb', 'breaks', 'berlin', 'acid', 'electro', 'ebm', 'psytrance', 'jungle'].includes(style.id);
  if (chance(r, style.chaos ? 0.3 : punchy ? 0.75 : 0.4)) {
    const c = b.mod('comp', null);
    if (style.chaos) b.jitter(c);
    else setM(c, { thr: [-18, -10], ratio: [1.8, 3.5], atk: [0.006, 0.03], rel: [0.08, 0.3], gain: [1.5, 4], mix: [0.7, 1] });
    link(c);
  }
  if (chance(r, style.chaos ? 0.3 : 0.25)) {
    const e = b.mod('eq', null);
    if (style.chaos) b.jitter(e);
    else setM(e, { low: [-1.5, 3], mid: [-2.5, 1], freq: [300, 3000], high: [-1, 2.5] });
    link(e);
  }
  if (chance(r, style.chaos ? 0.4 : (fx.dist ?? 0.1) * 0.5)) {
    const d = b.mod('dist', null);
    setM(d, { mix: [0.2, 0.5], drive: [0.05, 0.35], tone: [0.5, 0.9], curve: pick(r, [0, 0, 3]) });
    link(d);
  }
  if (chance(r, style.chaos ? 0.4 : (fx.crush ?? 0.05) * 0.5)) {
    const c = b.mod('crush', null);
    setM(c, { bits: [8, 12], rate: [1, 4], mix: [0.15, 0.4] });
    link(c);
  }
  b.cable(chain[0], chain[1], out, 'l');
  b.cable(chain[2], chain[3], out, 'r');

  // Retours d'effets : écho (ou grains) et réverbération, tous deux 100 % mouillés.
  const ambientish = ['ambient', 'dub', 'downtempo', 'idm'].includes(style.id);
  const echoType = chance(r, style.chaos || style.id === 'ambient' || style.id === 'idm' ? 0.3 : 0.06) ? 'grains' : 'delay';
  const echo = b.mod(echoType, null, { mix: 1 });
  b.jitter(echo, 1, ['mix', 'freeze']);
  if (echoType === 'delay' && !style.chaos) {
    const dub = style.id === 'dub';
    setM(echo, { time: pick(r, dub ? [2, 3, 4] : [2, 2, 3, 4, 1]), fb: dub ? [0.5, 0.72] : [0.25, 0.55], tone: [0.25, 0.6], wow: [0, dub ? 0.5 : 0.25] });
  }
  b.cable(mixer, 'send', echo, 'l');
  b.cable(echo, 'l', out, 'l');
  b.cable(echo, 'r', out, 'r');
  const verb = b.mod('reverb', null, { mix: 1 });
  b.jitter(verb, 1, ['mix', 'freeze']);
  if (!style.chaos) {
    setM(verb, ambientish ? { type: pick(r, [1, 2, 2]), decay: [0.65, 0.92], damp: [0.25, 0.55], pre: [0.05, 0.3] } : { type: pick(r, [0, 1, 1]), decay: [0.4, 0.75], damp: [0.3, 0.6], pre: [0.05, 0.3] });
  }
  b.cable(mixer, 'send', verb, 'l');
  if (chance(r, 0.6)) b.cable(echo, 'l', verb, 'l');
  b.cable(verb, 'l', out, 'l');
  b.cable(verb, 'r', out, 'r');

  // Parties.
  let parts;
  if (opts.parts && opts.parts.length) parts = opts.parts.slice(0, 8);
  else if (style.chaos) parts = PARTS.map((p) => p[0]).filter(() => chance(r, 0.55)).slice(0, 8);
  // Kick et basse toujours là quand le style les prévoit ; les autres parties à 85 %.
  else parts = style.parts.filter((p, i) => i < 3 || p === 'kick' || p === 'bass' || chance(r, 0.85)).slice(0, 8);
  if (!parts.length) parts = ['kick', 'bass'];
  if (opts.exclude) parts = parts.filter((p) => !opts.exclude.includes(p));
  const ids = { clock, mixer, dseq };
  for (const part of parts) {
    builderFor(part)(b, part, ids);
    rack.parts.push(part);
  }
  wireDucks(rack);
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
    if (m.type !== 'mixer' && m.type !== 'output') randomizeParams(m, r, amount * 0.6, ['model', 'type', 'curve', 'wave', 'sync', 'time', 'chord', 'scale', 'freeze', 'cycle', 'ping', 'mix']);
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
