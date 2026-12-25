// Moteur temps réel de MODULAWRECKED v5 (AudioWorklet).
// Chaque rack est un graphe de modules calculé par blocs de 128 échantillons.
// Les câbles relient librement une sortie à une entrée ; plusieurs câbles sur
// une même entrée s'additionnent ; une boucle de rétroaction prend un bloc de retard.

import { DEFS, SCALES, CHORDS, SYNC_DIVS, DELAY_DIVS } from './defs.js?v=510';

const SR = sampleRate;
const N = 128;
const TAU = Math.PI * 2;
const C4 = 261.6255653005986;
const ZERO = new Float32Array(N);
const constBufs = new Map();
// Division des sorties de l'horloge, en doubles croches.
const CLK_DIV = { s16: 1, s8: 2, s4: 4, t16: 2 / 3, t8: 4 / 3, bar: 16 };
const XF_LEN = 240;

function constBuf(v) {
  let b = constBufs.get(v);
  if (!b) {
    b = new Float32Array(N).fill(v);
    constBufs.set(v, b);
  }
  return b;
}

const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
const hz = (cv) => C4 * Math.pow(2, cv);

// Table de sinus (phase 0..1) : bien plus rapide que Math.sin dans les boucles.
const ST_N = 4096;
const SIN_T = new Float32Array(ST_N + 1);
for (let i = 0; i <= ST_N; i++) SIN_T[i] = Math.sin((TAU * i) / ST_N);
function fsin(ph) {
  const x = (ph - Math.floor(ph)) * ST_N;
  const i = x | 0;
  const a = SIN_T[i];
  return a + (SIN_T[i + 1] - a) * (x - i);
}
const frac = (x) => x - Math.floor(x);
const coefT = (seconds) => 1 - Math.exp(-1 / Math.max(1, seconds * SR));
const bi = () => Math.random() * 2 - 1;

function blep(t, dt) {
  if (t < dt) {
    t /= dt;
    return t + t - t * t - 1;
  }
  if (t > 1 - dt) {
    t = (t - 1) / dt;
    return t * t + t + t + 1;
  }
  return 0;
}

const sawB = (p, dt) => 2 * p - 1 - blep(p, dt);

function sqB(p, dt, pw) {
  let v = p < pw ? 1 : -1;
  v += blep(p, dt);
  v -= blep(frac(p - pw + 1), dt);
  return v;
}

// Filtre d'état variable (TPT). run() recalcule les coefficients,
// coef() + tick() les garde quand la fréquence ne bouge pas.
class Svf {
  constructor() {
    this.s1 = 0;
    this.s2 = 0;
    this.lp = 0;
    this.bp = 0;
    this.hp = 0;
    this.k = 2;
    this.a1 = 1;
    this.a2 = 0;
    this.a3 = 0;
    this.cnt = 0;
  }

  coef(f, k) {
    const g = Math.tan(Math.PI * clamp(f, 10, SR * 0.45) / SR);
    this.k = k;
    this.a1 = 1 / (1 + g * (g + k));
    this.a2 = g * this.a1;
    this.a3 = g * this.a2;
  }

  tick(x) {
    const v3 = x - this.s2;
    const v1 = this.a1 * this.s1 + this.a2 * v3;
    const v2 = this.s2 + this.a2 * this.s1 + this.a3 * v3;
    this.s1 = 2 * v1 - this.s1;
    this.s2 = 2 * v2 - this.s2;
    this.lp = v2;
    this.bp = v1;
    this.hp = x - this.k * v1 - v2;
    return v2;
  }

  // Fréquence modulée : coefficients recalculés tous les 4 échantillons
  // (la tangente coûte cher ; l'écart est inaudible à cette cadence).
  run(x, f, k) {
    if (--this.cnt <= 0 || k !== this.k) {
      this.coef(f, k);
      this.cnt = 4;
    }
    return this.tick(x);
  }
}

function snap(semi, scale, root) {
  const rel = semi - root;
  const oct = Math.floor(rel / 12);
  const r = rel - oct * 12;
  let best = scale[0];
  let bd = 99;
  for (const s of scale) {
    const d = Math.abs(s - r);
    if (d < bd) {
      bd = d;
      best = s;
    }
  }
  if (Math.abs(12 - r) < bd) best = 12;
  return root + oct * 12 + best;
}

// ---------------------------------------------------------------------------
// Module de base
// ---------------------------------------------------------------------------

class Mod {
  constructor(eng, spec) {
    this.eng = eng;
    this.id = spec.id;
    this.type = spec.type;
    this.def = DEFS[spec.type];
    this.p = {};
    for (const k in this.def.params) this.p[k] = this.def.params[k].def;
    if (spec.params) for (const k in spec.params) if (k in this.p) this.p[k] = Number(spec.params[k]);
    this.data = spec.data || null;
    this.in = {};
    this.out = {};
    this.pv = {};
    this.sums = null;
    for (const [k] of this.def.outs) this.out[k] = new Float32Array(N);
    this.init();
  }

  init() {}

  set(spec) {
    if (spec.params) for (const k in spec.params) if (k in this.p) this.p[k] = Number(spec.params[k]);
    if (spec.data !== undefined) this.data = spec.data;
  }

  edge(k, v) {
    const pv = this.pv[k] || 0;
    this.pv[k] = v;
    return v > 0.1 && pv <= 0.1;
  }

  process() {}
}

// ---------------------------------------------------------------------------
// Séquenceurs
// ---------------------------------------------------------------------------

class Clock extends Mod {
  process(n) {
    const e = this.eng;
    const P = e.pos16;
    const o = this.out;
    const w = e.pw16;
    const sw = e.swing * 0.33;
    for (let i = 0; i < n; i++) {
      if (!e.playing) {
        o.s16[i] = o.s8[i] = o.s4[i] = o.t16[i] = o.t8[i] = o.bar[i] = o.reset[i] = 0;
        continue;
      }
      const p = P[i];
      const k = Math.floor(p);
      const f = k & 1 ? p - k - sw : p - k;
      o.s16[i] = f >= 0 && f < w ? 1 : 0;
      o.s8[i] = frac(p / 2) < w / 2 ? 1 : 0;
      o.s4[i] = frac(p / 4) < w / 4 ? 1 : 0;
      o.t16[i] = frac(p * 1.5) < w * 1.5 ? 1 : 0;
      o.t8[i] = frac(p * 0.75) < w * 0.75 ? 1 : 0;
      o.bar[i] = frac(p / 16) < w / 16 ? 1 : 0;
      o.reset[i] = p < w ? 1 : 0;
    }
  }
}

class ClockedSeq extends Mod {
  init() {
    this.step = -1;
    this.since = 0;
    this.period = Math.round(SR * 60 / 124 / 4);
    this.pos = -1;
    this.setup();
  }

  setup() {}

  onPlay() {
    this.step = -1;
  }

  seqLen() {
    return Math.max(1, Math.round(this.p.len));
  }

  // Recale le pas sur la position du transport (module créé ou rack
  // reconstruit pendant la lecture) : sans ça, un nouveau séquenceur
  // repart du pas 1 au milieu de la mesure et le groove se décale.
  syncTo(pos, swing) {
    const d = this.clkDiv;
    if (!d) return;
    let k = Math.floor(pos / d + 1e-9);
    // Double croche impaire retardée par le swing : pas encore jouée.
    if (d === 1 && k & 1 && pos - k < swing * 0.33) k--;
    const len = this.seqLen();
    this.step = (((k % len) + len) % len);
    this.pv.clk = 1;
    this.pv.reset = 1;
    this.period = Math.round((d * SR * 60) / Math.max(40, this.eng.bpm) / 4);
  }

  // Renvoie true au front d'horloge, après avoir traité le reset.
  clocked(i) {
    this.since++;
    if (this.in.reset && this.edge('reset', this.in.reset[i])) this.step = -1;
    if (this.edge('clk', this.in.clk[i])) {
      if (this.since > 16) this.period = this.since;
      this.since = 0;
      return true;
    }
    return false;
  }
}

const DRUM_KEYS = ['a', 'b', 'c', 'd', 'e', 'f'];

class DrumSeq extends ClockedSeq {
  setup() {
    this.pw = Math.max(2, Math.round(0.002 * SR));
    this.tr = DRUM_KEYS.map(() => ({ timer: 0, vel: 0, left: 0, every: 0, next: 0 }));
  }

  process(n) {
    const d = this.data || {};
    const steps = d.steps || [];
    const rat = d.rat || [];
    const len = Math.max(1, Math.round(this.p.len));
    for (let i = 0; i < n; i++) {
      if (this.clocked(i)) {
        this.step = (this.step + 1) % len;
        for (let t = 0; t < 6; t++) {
          let v = steps[t] ? steps[t][this.step] | 0 : 0;
          if (v > 0 && Math.random() < this.p.drop * 0.5) v = 0;
          let vel = v === 2 ? 1 : v === 1 ? 0.72 : 0;
          if (v === 0 && steps[t] && Math.random() < this.p.fill * 0.12) vel = 0.42;
          if (vel > 0) {
            const tr = this.tr[t];
            let r = rat[t] ? rat[t][this.step] | 0 : 1;
            if (r < 1) r = 1;
            if (r === 1 && Math.random() < this.p.ratch * 0.08) r = Math.random() < 0.7 ? 2 : 3;
            tr.timer = this.pw;
            tr.vel = vel;
            tr.left = r - 1;
            tr.every = Math.floor(this.period / r);
            tr.next = tr.every;
          }
        }
      }
      for (let t = 0; t < 6; t++) {
        const tr = this.tr[t];
        const o = this.out[DRUM_KEYS[t]];
        if (tr.left > 0 && --tr.next <= 0) {
          tr.left--;
          tr.next = tr.every;
          tr.timer = this.pw;
          tr.vel *= 0.86;
        }
        if (tr.timer > 0) {
          o[i] = tr.vel;
          tr.timer--;
        } else o[i] = 0;
      }
    }
    this.pos = this.step;
  }
}

class StepSeq extends ClockedSeq {
  setup() {
    this.cv = 0;
    this.vel = 0.8;
    this.acc = 0;
    this.gateLeft = 0;
    this.gateLen = 0;
    this.ratLeft = 0;
    this.ratEvery = 0;
    this.ratNext = 0;
    this.gap = 0;
  }

  process(n) {
    const d = this.data || {};
    const o = this.out;
    const tr = this.in.trans;
    const scale = (SCALES[this.p.scale | 0] || SCALES[0])[1];
    const len = Math.max(1, Math.round(this.p.len));
    const minGate = Math.round(0.004 * SR);
    for (let i = 0; i < n; i++) {
      if (this.clocked(i)) {
        this.step = (this.step + 1) % len;
        const s = this.step;
        if (d.gate && d.gate[s] && Math.random() < this.p.chance) {
          const semi = snap(this.p.root + (d.note ? d.note[s] : 0), scale, this.p.root);
          this.cv = (semi - 60) / 12;
          const v = clamp((d.vel ? d.vel[s] : 0.8) + bi() * this.p.human * 0.3, 0.05, 1);
          this.vel = v;
          this.acc = v > 0.85 ? 1 : 0;
          const r = Math.max(1, d.rat ? d.rat[s] | 0 : 1);
          this.ratEvery = Math.floor(this.period / r);
          this.ratLeft = r - 1;
          this.ratNext = this.ratEvery;
          this.gateLen = clamp(Math.floor(this.ratEvery * this.p.glen), minGate, this.ratEvery - minGate);
          this.gap = this.gateLeft > 0 ? 1 : 0;
          this.gateLeft = this.gateLen;
        }
      }
      if (this.ratLeft > 0 && --this.ratNext <= 0) {
        this.ratLeft--;
        this.ratNext = this.ratEvery;
        this.gap = 1;
        this.gateLeft = this.gateLen;
      }
      let g = 0;
      if (this.gap > 0) this.gap--;
      else if (this.gateLeft > 0) {
        g = 1;
        this.gateLeft--;
      }
      o.gate[i] = g;
      o.cv[i] = this.cv + tr[i];
      o.vel[i] = this.vel;
      o.acc[i] = g ? this.acc : 0;
    }
    this.pos = this.step;
  }
}

class AcidSeq extends ClockedSeq {
  setup() {
    this.cv = -1;
    this.gate = 0;
    this.gateLeft = 0;
    this.accOut = 0;
    this.slideOut = 0;
    this.prevSlide = false;
    this.gap = 0;
  }

  onStop() {
    this.gateLeft = 0;
    this.prevSlide = false;
  }

  process(n) {
    const d = this.data || {};
    const o = this.out;
    const len = Math.max(1, Math.round(this.p.len));
    for (let i = 0; i < n; i++) {
      if (this.clocked(i)) {
        this.step = (this.step + 1) % len;
        const s = this.step;
        const on = d.gate ? !!d.gate[s] : false;
        if (on) {
          const semi = this.p.root + this.p.transp + (d.note ? d.note[s] : 0) + 12 * (d.oct ? d.oct[s] : 0);
          this.cv = (semi - 60) / 12;
          const legato = this.prevSlide && this.gateLeft > 0;
          const slideHere = d.slide ? !!d.slide[s] : false;
          this.gateLeft = slideHere ? Math.round(this.period * 1.05) : Math.round(this.period * 0.5);
          if (!legato) this.gap = 1;
          this.slideOut = legato ? 1 : 0;
          this.accOut = d.acc && d.acc[s] ? 1 : 0;
          this.prevSlide = slideHere;
        } else {
          this.prevSlide = false;
          this.gateLeft = 0;
          this.slideOut = 0;
        }
      }
      let g = 0;
      if (this.gap > 0) this.gap--;
      else if (this.gateLeft > 0) {
        g = 1;
        this.gateLeft--;
      }
      o.gate[i] = g;
      o.cv[i] = this.cv;
      o.acc[i] = g ? this.accOut : 0;
      o.slide[i] = this.slideOut;
    }
    this.pos = this.step;
  }
}

class Euclid extends ClockedSeq {
  seqLen() {
    return Math.max(1, Math.round(this.p.steps));
  }

  setup() {
    this.pw = Math.max(2, Math.round(0.002 * SR));
    this.t1 = 0;
    this.t2 = 0;
  }

  process(n) {
    const steps = Math.max(1, Math.round(this.p.steps));
    const hits = clamp(Math.round(this.p.hits), 0, steps);
    const rot = Math.round(this.p.rot);
    for (let i = 0; i < n; i++) {
      if (this.clocked(i)) {
        this.step = (this.step + 1) % steps;
        const idx = (this.step + rot) % steps;
        const hit = (idx * hits) % steps < hits;
        if (hit && Math.random() < this.p.prob) this.t1 = this.pw;
        else if (!hit) this.t2 = this.pw;
      }
      this.out.trig[i] = this.t1 > 0 ? 0.85 : 0;
      this.out.inv[i] = this.t2 > 0 ? 0.7 : 0;
      if (this.t1 > 0) this.t1--;
      if (this.t2 > 0) this.t2--;
    }
    this.pos = this.step;
  }
}

class Chance extends ClockedSeq {
  seqLen() {
    return Math.max(2, Math.round(this.p.len));
  }

  setup() {
    this.mem = Array.from({ length: 16 }, () => Math.random());
    this.gm = Array.from({ length: 16 }, () => Math.random());
    this.cv = 0;
    this.r = 0;
    this.gateLeft = 0;
    this.gap = 0;
  }

  process(n) {
    const len = Math.max(2, Math.round(this.p.len));
    const scale = (SCALES[this.p.scale | 0] || SCALES[0])[1];
    for (let i = 0; i < n; i++) {
      if (this.clocked(i)) {
        this.step = (this.step + 1) % len;
        const s = this.step;
        if (Math.random() < this.p.change * 0.5) {
          this.mem[s] = Math.random();
          this.gm[s] = Math.random();
        }
        this.r = this.mem[s];
        if (this.gm[s] < this.p.dens) {
          const semi = snap(this.p.root + Math.floor(this.mem[s] * this.p.range * 12), scale, this.p.root);
          this.cv = (semi - 60) / 12;
          this.gap = this.gateLeft > 0 ? 1 : 0;
          this.gateLeft = Math.floor(this.period * 0.5);
        }
      }
      let g = 0;
      if (this.gap > 0) this.gap--;
      else if (this.gateLeft > 0) {
        g = 1;
        this.gateLeft--;
      }
      this.out.gate[i] = g;
      this.out.cv[i] = this.cv;
      this.out.rnd[i] = this.r;
    }
    this.pos = this.step;
  }
}

class Quant extends Mod {
  init() {
    this.last = NaN;
    this.lastOut = 0;
  }

  process(n) {
    const scale = (SCALES[this.p.scale | 0] || SCALES[0])[1];
    const root = Math.round(this.p.root);
    const inp = this.in.in;
    for (let i = 0; i < n; i++) {
      const v = inp[i];
      if (v !== this.last) {
        this.last = v;
        const semi = snap(Math.round(v * 12 + 60), scale, root);
        this.lastOut = (semi + this.p.trans - 60) / 12;
      }
      this.out.out[i] = this.lastOut;
    }
  }
}

// ---------------------------------------------------------------------------
// Sources
// ---------------------------------------------------------------------------

class Vco extends Mod {
  init() {
    this.ph = Math.random();
  }

  process(n) {
    const { pitch, fm, pwm } = this.in;
    const o = this.out;
    const base = this.p.oct + (this.p.tune + this.p.fine) / 12;
    for (let i = 0; i < n; i++) {
      const f = hz(pitch[i] + base + fm[i] * this.p.fm * 2);
      const dt = Math.min(0.45, f / SR);
      this.ph += dt;
      if (this.ph >= 1) this.ph -= 1;
      const p = this.ph;
      const pw = clamp(this.p.pw + pwm[i] * 0.4, 0.05, 0.95);
      o.saw[i] = sawB(p, dt);
      // Sans composante continue (sinon le VCA en fait un « toc » à chaque note).
      o.sq[i] = (sqB(p, dt, pw) - (2 * pw - 1)) / (1 + Math.abs(2 * pw - 1));
      o.tri[i] = 1 - 4 * Math.abs(p - 0.5);
      o.sin[i] = fsin(p);
    }
  }
}

const UNI_OFF = [-1, -0.64, -0.3, 0, 0.3, 0.64, 1];

class Unison extends Mod {
  init() {
    this.ph = UNI_OFF.map(() => Math.random());
    this.sub = 0;
  }

  process(n) {
    const pitch = this.in.pitch;
    const spread = 0.04 + this.p.spread * 0.6;
    const w = this.p.width;
    const ratio = this.ratio || (this.ratio = new Float64Array(7));
    for (let j = 0; j < 7; j++) ratio[j] = Math.pow(2, (UNI_OFF[j] * spread) / 12) / SR;
    for (let i = 0; i < n; i++) {
      const f = hz(pitch[i] + this.p.oct);
      let l = 0;
      let r = 0;
      for (let j = 0; j < 7; j++) {
        const dt = Math.min(0.45, f * ratio[j]);
        this.ph[j] += dt;
        if (this.ph[j] >= 1) this.ph[j] -= 1;
        const s = sawB(this.ph[j], dt) * (j === 3 ? 1 : 0.75);
        const side = j === 3 ? 0 : (j & 1 ? -1 : 1) * w;
        l += s * (1 - side) * 0.5;
        r += s * (1 + side) * 0.5;
      }
      this.sub += f * 0.5 / SR;
      if (this.sub >= 1) this.sub -= 1;
      const sub = fsin(this.sub) * this.p.sub * 0.8;
      this.out.l[i] = l * 0.36 + sub;
      this.out.r[i] = r * 0.36 + sub;
    }
  }
}

const FM_RATIOS = [0.5, 1, 1.5, 2, 3, 3.5, 4, 5, 7];

class FmOsc extends Mod {
  init() {
    this.pc = 0;
    this.pm = 0;
    this.prev = 0;
  }

  process(n) {
    const { pitch, index } = this.in;
    const ratio = FM_RATIOS[this.p.ratio | 0] || 2;
    for (let i = 0; i < n; i++) {
      const f = hz(pitch[i] + this.p.oct);
      this.pc += f / SR;
      this.pm += f * ratio / SR;
      if (this.pc >= 1) this.pc -= 1;
      if (this.pm >= 1) this.pm -= 1;
      const idx = clamp(this.p.index + index[i] * this.p.amt * 6, 0, 16);
      const m = Math.sin(TAU * this.pm + this.p.fb * 2.5 * this.prev);
      this.prev = m;
      this.out.out[i] = Math.sin(TAU * this.pc + idx * m) * 0.8;
    }
  }
}

class Noise extends Mod {
  init() {
    this.b = [0, 0, 0, 0, 0, 0, 0];
    this.red = 0;
    this.held = 0;
    this.sh = 0;
  }

  process(n) {
    const o = this.out;
    const trig = this.in.trig;
    const sl = this.p.slew > 0.001 ? coefT(this.p.slew * 0.3) : 1;
    const b = this.b;
    for (let i = 0; i < n; i++) {
      const w = bi();
      o.white[i] = w * 0.7;
      b[0] = 0.99886 * b[0] + w * 0.0555179;
      b[1] = 0.99332 * b[1] + w * 0.0750759;
      b[2] = 0.969 * b[2] + w * 0.153852;
      b[3] = 0.8665 * b[3] + w * 0.3104856;
      b[4] = 0.55 * b[4] + w * 0.5329522;
      b[5] = -0.7616 * b[5] - w * 0.016898;
      o.pink[i] = (b[0] + b[1] + b[2] + b[3] + b[4] + b[5] + b[6] + w * 0.5362) * 0.11;
      b[6] = w * 0.115926;
      this.red = this.red * 0.995 + w * 0.05;
      o.red[i] = this.red * 2.2;
      if (this.edge('trig', trig[i])) this.held = bi();
      this.sh += (this.held - this.sh) * sl;
      o.sh[i] = this.sh;
    }
  }
}

// Voix acide : oscillateur, filtre résonant, enveloppes, accent, glissé.
class Acid extends Mod {
  init() {
    this.ph = 0;
    this.f1 = new Svf();
    this.f2 = new Svf();
    this.amp = 0;
    this.fenv = 0;
    this.gate = false;
    this.accHit = 0;
    this.cv = -2;
  }

  process(n) {
    const { pitch, gate, acc, slide, cut } = this.in;
    const p = this.p;
    const glideC = coefT(0.012 + p.glide * 0.12);
    const atk = coefT(0.003);
    const rel = coefT(0.012);
    const hold = coefT(1.6);
    const drive = 1 + p.drive * 7;
    const dn = Math.tanh(drive);
    const k = 2 - 1.92 * p.res;
    for (let i = 0; i < n; i++) {
      const g = gate[i] > 0.1;
      if (g && !this.gate) {
        this.fenv = 1;
        this.accHit = acc[i] > 0.1 ? 1 : 0;
        if (slide[i] <= 0.1) this.cv = pitch[i];
      }
      this.gate = g;
      if (slide[i] > 0.1 && g) this.cv += (pitch[i] - this.cv) * glideC;
      else if (g) this.cv = pitch[i];
      const a = this.accHit * p.accent;
      const ftau = (0.04 + p.decay * 0.9) * (1 - 0.45 * a);
      this.fenv *= 1 - coefT(ftau);
      if (g) {
        this.amp += ((1 + 0.5 * a) - this.amp) * atk;
        this.amp *= 1 - hold * 0.02;
      } else this.amp += (0 - this.amp) * rel;
      const f = hz(this.cv + p.tune / 12);
      const dt = Math.min(0.45, f / SR);
      this.ph += dt;
      if (this.ph >= 1) this.ph -= 1;
      const osc = p.wave >= 0.5 ? sqB(this.ph, dt, 0.5) * 0.8 : sawB(this.ph, dt);
      const oct = p.cutoff * 7 + this.fenv * (p.env * 5 + a * 2) + cut[i] * 3;
      const fc = 55 * Math.pow(2, oct);
      this.f1.run(osc, fc, 1.4);
      const y = this.f2.run(this.f1.lp, fc, k);
      const s = Math.tanh(y * drive) / dn;
      this.out.out[i] = s * this.amp * p.level * 0.9;
    }
  }
}

// Corde pincée de Karplus-Strong.
class Pluck extends Mod {
  init() {
    this.buf = new Float32Array(4096);
    this.w = 0;
    this.d = 100;
    this.g = 0.99;
    this.s = 0.5;
    this.prev = 0;
  }

  process(n) {
    const { pitch, trig } = this.in;
    const p = this.p;
    for (let i = 0; i < n; i++) {
      const v = trig[i];
      if (this.edge('trig', v)) {
        const f = clamp(hz(pitch[i] + p.oct), 30, 4000);
        const period = SR / f;
        this.s = 0.5 - 0.36 * p.tone;
        this.d = clamp(period - this.s, 2, 4000);
        const t60 = 0.2 + p.decay * 3.5;
        this.g = Math.pow(10, -3 / (t60 * f));
        const c = 0.12 + 0.85 * p.tone;
        let lp = 0;
        const size = Math.ceil(this.d) + 2;
        for (let j = 1; j <= size; j++) {
          lp += (bi() - lp) * c;
          this.buf[(this.w - j + 4096) & 4095] = lp * 1.6 * v;
        }
      }
      let rp = this.w - this.d;
      if (rp < 0) rp += 4096;
      const i0 = Math.floor(rp);
      const fr = rp - i0;
      const y = this.buf[i0 & 4095] * (1 - fr) + this.buf[(i0 + 1) & 4095] * fr;
      const nx = this.g * ((1 - this.s) * y + this.s * this.prev);
      this.prev = y;
      this.buf[this.w] = nx;
      this.w = (this.w + 1) & 4095;
      this.out.out[i] = y * p.level * 0.8;
    }
  }
}

const ORGAN_R = [0.5, 1, 1.5, 2, 3, 4, 6];
const ORGAN_FLUTE = [0.35, 1, 0.25, 0.55, 0.12, 0.22, 0];
const ORGAN_FULL = [0.65, 1, 0.55, 0.85, 0.6, 0.55, 0.4];
const VOWELS = [[800, 1150, 2900], [400, 1600, 2700], [350, 1700, 2700], [450, 800, 2830], [325, 700, 2530]];
const GLASS_R = [1, 2, 3.5, 5];

// Nappe d'accords à cinq moteurs.
class Pad extends Mod {
  init() {
    this.env = 0;
    this.gate = false;
    this.tOn = 0;
    this.vib = 0;
    this.v = Array.from({ length: 5 }, (_, j) => ({
      ph: [Math.random(), Math.random(), Math.random()],
      parts: Array.from({ length: 8 }, () => Math.random()),
      lfo: Array.from({ length: 8 }, () => Math.random()),
      lrate: Array.from({ length: 8 }, () => (0.05 + 0.25 * Math.random()) / SR),
      fl: new Svf(),
      fr: new Svf(),
      fm: [new Svf(), new Svf(), new Svf()],
      fmr: [new Svf(), new Svf(), new Svf()],
      seed: j,
    }));
  }

  process(n) {
    const { pitch, gate, cut } = this.in;
    const p = this.p;
    const model = p.model | 0;
    const chord = (CHORDS[p.chord | 0] || CHORDS[0])[1];
    const nv = Math.min(5, chord.length);
    const cutoff = 300 * Math.pow(2, p.cutoff * 3.5 + cut[0] * 2);
    const det = Math.pow(2, (3 + 16 * p.detune) / 1200);
    const atk = coefT(0.05 + p.attack * 2.5);
    const rel = coefT(0.15 + p.release * 3);
    const gain = (0.3 / Math.sqrt(nv)) * p.level * [1, 0.87, 0.87, 0.6, 1.4][model];
    const color = p.color;
    const L = this.out.l;
    const R = this.out.r;
    L.fill(0);
    R.fill(0);
    // Coefficients calculés une fois par bloc.
    for (let j = 0; j < nv; j++) {
      const v = this.v[j];
      if (model === 0) {
        v.fl.coef(cutoff, 1.75);
        v.fr.coef(cutoff, 1.75);
      } else if (model === 1) {
        v.fl.coef(cutoff * 3, 1.4);
      } else if (model === 3) {
        const vp = color * 3.999;
        const vi = Math.floor(vp);
        const vf = vp - vi;
        for (let q = 0; q < 3; q++) {
          const fq = VOWELS[vi][q] * (1 - vf) + VOWELS[vi + 1][q] * vf;
          v.fm[q].coef(fq, 0.14);
          v.fmr[q].coef(fq * 1.01, 0.14);
        }
        v.fl.coef(cutoff * 4, 1.6);
        v.fr.coef(cutoff * 4, 1.6);
      }
    }
    const glassR = GLASS_R[Math.min(3, Math.floor(color * 3.999))];
    const vibDepth = 0.0012 + 0.004 * p.detune;
    // Hauteurs, vibrato et ondulations calculés une fois par bloc : la nappe
    // était le module le plus gourmand (12 % d'un cœur par instance).
    const vibS = fsin(this.vib);
    const base = pitch[0];
    const fv = this.fv || (this.fv = new Float64Array(5));
    for (let j = 0; j < nv; j++) fv[j] = hz(base + chord[j] / 12);
    if (model === 4) {
      const stretch = 0.004 * color;
      const tiltK = (1.15 - p.cutoff) * 0.45;
      for (let j = 0; j < nv; j++) {
        const v = this.v[j];
        if (!v.inc) {
          v.inc = new Float64Array(8);
          v.wl = new Float64Array(8);
          v.wr = new Float64Array(8);
        }
        for (let q = 0; q < 8; q++) {
          const kf = q + 1;
          v.inc[q] = (fv[j] * kf * (1 + stretch * Math.pow(kf, 1.3))) / SR;
          v.lfo[q] += v.lrate[q] * n;
          if (v.lfo[q] >= 1) v.lfo[q] -= 1;
          const tilt = (Math.exp(-(kf - 1) * tiltK) / Math.sqrt(kf)) * 0.42;
          const wob = fsin(v.lfo[q]);
          v.wl[q] = tilt * (0.55 + 0.45 * wob);
          v.wr[q] = tilt * (0.55 - 0.45 * wob);
        }
      }
    }
    const vb = 1 + vibDepth * vibS;
    const trem = 0.22 * fsin(this.vib * 0.92);
    for (let i = 0; i < n; i++) {
      const g = gate[i] > 0.1;
      if (g && !this.gate) this.tOn = 0;
      this.gate = g;
      this.env += ((g ? 1 : 0) - this.env) * (g ? atk : rel);
      this.tOn++;
      this.vib += 5.6 / SR;
      if (this.vib >= 1) this.vib -= 1;
      if (this.env < 0.00002 && !g) continue;
      let sl = 0;
      let sr = 0;
      const glassIdx = model === 2 ? 0.6 + 2.4 * Math.exp(-this.tOn / (0.9 * SR)) + 0.6 * p.cutoff : 0;
      for (let j = 0; j < nv; j++) {
        const v = this.v[j];
        const f = fv[j];
        const dtl = Math.min(0.45, (f * det) / SR);
        const dtr = Math.min(0.45, f / det / SR);
        if (model === 0) {
          v.ph[0] += dtl;
          v.ph[1] += dtr;
          v.ph[2] += f * 0.5 / SR;
          for (let q = 0; q < 3; q++) if (v.ph[q] >= 1) v.ph[q] -= 1;
          const tri = (1 - 4 * Math.abs(v.ph[2] - 0.5)) * 0.14;
          sl += v.fl.tick(sawB(v.ph[0], dtl)) * 0.78 + tri;
          sr += v.fr.tick(sawB(v.ph[1], dtr)) * 0.78 + tri;
        } else if (model === 1) {
          let s = 0;
          for (let q = 0; q < 7; q++) {
            v.parts[q] += (f * ORGAN_R[q] * vb) / SR;
            if (v.parts[q] >= 1) v.parts[q] -= 1;
            s += fsin(v.parts[q]) * (ORGAN_FLUTE[q] * (1 - color) + ORGAN_FULL[q] * color);
          }
          const lo = v.fl.tick(s * 0.34);
          sl += lo * (1 + trem);
          sr += lo * (1 - trem);
        } else if (model === 2) {
          v.ph[0] += dtl;
          v.ph[1] += dtr;
          v.parts[0] += dtl * glassR;
          v.parts[1] += dtr * glassR;
          for (let q = 0; q < 2; q++) {
            if (v.ph[q] >= 1) v.ph[q] -= 1;
            if (v.parts[q] >= 1) v.parts[q] -= 1;
          }
          sl += fsin(v.ph[0] + (glassIdx * fsin(v.parts[0])) / TAU) * 0.7;
          sr += fsin(v.ph[1] + (glassIdx * fsin(v.parts[1])) / TAU) * 0.7;
        } else if (model === 3) {
          v.ph[0] += dtl * (1 + 0.003 * vibS);
          v.ph[1] += dtr * (1 - 0.003 * vibS);
          for (let q = 0; q < 2; q++) if (v.ph[q] >= 1) v.ph[q] -= 1;
          const a = sawB(v.ph[0], dtl);
          const b = sawB(v.ph[1], dtr);
          let ol = 0;
          let or = 0;
          for (let q = 0; q < 3; q++) {
            v.fm[q].tick(a);
            v.fmr[q].tick(b);
            ol += v.fm[q].bp * VOX_G[q];
            or += v.fmr[q].bp * VOX_G[q];
          }
          sl += v.fl.tick(ol) * 0.9;
          sr += v.fr.tick(or) * 0.9;
        } else {
          let l = 0;
          let r = 0;
          const inc = v.inc;
          const parts = v.parts;
          for (let q = 0; q < 8; q++) {
            let ph = parts[q] + inc[q];
            if (ph >= 1) ph -= Math.floor(ph);
            parts[q] = ph;
            const s = fsin(ph);
            l += s * v.wl[q];
            r += s * v.wr[q];
          }
          sl += l;
          sr += r;
        }
      }
      L[i] = sl * gain * this.env;
      R[i] = sr * gain * this.env;
    }
  }
}

const VOX_G = [1, 0.62, 0.32];

class Texture extends Mod {
  init() {
    this.lpL = new Svf();
    this.lpR = new Svf();
    this.click = 0;
    this.clickR = 0;
    this.wob = 0;
    this.hold = 0;
    this.holdN = 0;
    this.burst = 0;
  }

  process(n) {
    const p = this.p;
    const type = p.type | 0;
    const tone = 400 * Math.pow(2, p.tone * 5);
    this.lpL.coef(tone, 1.2);
    this.lpR.coef(tone * 1.07, 1.2);
    const lvl = p.level;
    for (let i = 0; i < n; i++) {
      let l = 0;
      let r = 0;
      const w = bi();
      if (type === 0) {
        if (Math.random() < p.dens * 0.0012) this.click = bi() * (0.4 + Math.random());
        if (Math.random() < p.dens * 0.0012) this.clickR = bi() * (0.4 + Math.random());
        this.click *= 0.6;
        this.clickR *= 0.6;
        l = this.click + w * 0.012;
        r = this.clickR + w * 0.012;
      } else if (type === 1) {
        if (Math.random() < p.dens * 0.0003) this.click = 0.8 * bi();
        this.click *= 0.985;
        l = this.lpL.tick(this.click);
        r = this.lpR.tick(this.click * 0.8);
      } else if (type === 2) {
        this.wob += 0.13 / SR;
        const a = 0.5 + 0.5 * Math.sin(TAU * this.wob);
        l = this.lpL.tick(w) * (0.15 + 0.2 * p.dens) * (0.7 + 0.3 * a);
        r = this.lpR.tick(bi()) * (0.15 + 0.2 * p.dens) * (0.7 + 0.3 * (1 - a));
        l = this.lpL.hp * 0.1 + l;
        r = this.lpR.hp * 0.1 + r;
      } else if (type === 3) {
        if (Math.random() < p.dens * 0.004) {
          this.click = 0.5 * Math.random();
          this.clickR = Math.random() < 0.5 ? 1 : -1;
        }
        this.click *= 0.94;
        const d = this.lpL.tick(w * this.click) * 1.5;
        l = d * (0.5 + 0.5 * this.clickR) + this.lpR.tick(bi()) * 0.02;
        r = d * (0.5 - 0.5 * this.clickR) + this.lpR.lp * 0.02;
      } else {
        if (this.holdN-- <= 0) {
          this.hold = bi();
          this.holdN = 2 + Math.floor(Math.random() * 30);
        }
        if (Math.random() < p.dens * 0.0004) this.burst = Math.floor(SR * (0.02 + Math.random() * 0.2));
        const amp = this.burst > 0 ? 0.6 : 0.03;
        if (this.burst > 0) this.burst--;
        l = this.hold * amp;
        r = (Math.random() < 0.5 ? this.hold : bi()) * amp;
        l = this.lpL.tick(l) * 0.6 + l * 0.4;
        r = this.lpR.tick(r) * 0.6 + r * 0.4;
      }
      this.out.l[i] = l * lvl;
      this.out.r[i] = r * lvl;
    }
  }
}

// ---------------------------------------------------------------------------
// Batterie
// ---------------------------------------------------------------------------

class Kick extends Mod {
  init() {
    this.t = 0;
    this.len = 0;
    this.ph = 0;
    this.hp = 0;
    this.rl = new Svf();
    this.rb = new Svf();
  }

  hit(vel, pitchCv) {
    const p = this.p;
    const m = p.model | 0;
    const tune = p.tune;
    const decay = p.decay;
    const click = p.click;
    const drive = p.drive;
    const tr = Math.pow(2, pitchCv);
    let c;
    if (m === 1) c = [48 + 20 * tune, 3.6 + 2.4 * click, 0.016, 0.09 + 0.3 * decay, 1.4 + 3.2 * drive, 0.9 * click + 0.15, 0];
    else if (m === 2) c = [40 + 18 * tune, 2.4 + 1.6 * click, 0.03, 0.1 + 0.22 * decay, 1 + 2 * drive, 0.4 * click, 0.45 + 0.55 * decay];
    else if (m === 3) c = [46 + 22 * tune, 5.5 + 3 * click, 0.055, 0.16 + 0.36 * decay, 5 + 11 * drive, 0.5 * click, 0];
    else c = [42 + 22 * tune, 2.3 + 2 * click + 0.25 * tune, 0.032, 0.13 + 0.42 * decay, 1 + 2.6 * drive, 0.5 * click, 0];
    this.base = c[0] * tr;
    this.pstart = this.base * c[1];
    this.ptau = c[2] * SR;
    this.atau = c[3] * SR * (0.9 + 0.2 * vel);
    this.dg = c[4];
    this.dn = Math.tanh(this.dg);
    this.camt = c[5];
    this.rumble = c[6];
    this.rs = this.rumble > 0 ? 0.35 + 1.1 * this.rumble : 0;
    this.model = m;
    this.vel = vel;
    this.len = Math.min(2.6 * SR, Math.max(this.atau * 5.5 / SR + 0.03, this.rs * 1.6) * SR);
    this.t = 0;
    this.ph = 0;
  }

  process(n) {
    const { trig, pitch } = this.in;
    const o = this.out.out;
    const lvl = this.p.level;
    for (let i = 0; i < n; i++) {
      if (this.edge('trig', trig[i])) this.hit(trig[i], pitch[i]);
      if (this.t >= this.len) {
        o[i] = 0;
        continue;
      }
      const t = this.t++;
      const f = this.base + (this.pstart - this.base) * Math.exp(-t / this.ptau);
      this.ph += f / SR;
      if (this.ph >= 1) this.ph -= 1;
      const amp = (1 - Math.exp(-t / (0.0009 * SR))) * Math.exp(-t / this.atau);
      let body = Math.sin(TAU * this.ph);
      if (this.model === 1) body += 0.18 * Math.sin(2 * TAU * this.ph);
      body *= amp;
      const nz = bi();
      let cl = 0;
      if (this.camt > 0.001) {
        this.hp = nz - this.hp * 0.7;
        cl = this.hp * this.camt * Math.exp(-t / ((this.model === 1 ? 0.004 : 0.0024) * SR));
      }
      const raw = body + cl;
      let y;
      if (this.model === 3) {
        const x = raw * this.dg;
        y = ((0.75 * Math.tanh(x) + 0.35 * (Math.tanh(x * 0.5 + 0.3) - Math.tanh(0.3))) / Math.max(0.5, this.dn)) * 0.82;
      } else y = (Math.tanh(raw * this.dg) / this.dn) * (1 - 0.12 * this.p.drive);
      if (this.rumble > 0) {
        this.rl.run(nz, 160, 1.2);
        this.rb.run(this.rl.lp, this.base * 1.02, 0.22);
        const ts = t / SR;
        const swell = ts < 0.05 ? ts / 0.05 : Math.exp(-(ts - 0.05) / (this.rs * 0.45));
        y += Math.tanh(this.rb.bp * 7) * swell * 0.55 * this.rumble;
      }
      o[i] = y * this.vel * lvl * 0.92;
    }
  }
}

class Snare extends Mod {
  init() {
    this.t = 1e9;
    this.len = 0;
    this.f1 = new Svf();
    this.f2 = new Svf();
    this.p1 = 0;
    this.p2 = 0.25;
  }

  process(n) {
    const trig = this.in.trig;
    const o = this.out.out;
    const p = this.p;
    const m = p.model | 0;
    for (let i = 0; i < n; i++) {
      if (this.edge('trig', trig[i])) {
        this.vel = trig[i];
        this.t = 0;
        this.p1 = 0;
        this.p2 = 0.25;
        if (m === 0) {
          this.tail = (0.06 + 0.26 * p.decay) * SR;
          this.skin = (0.04 + 0.09 * p.tune) * SR;
          this.len = Math.min(1.4 * SR, Math.max(this.tail * 4.5, this.skin * 5));
          this.fa = 170 + 80 * p.tune;
          this.hz = 1400 + 3600 * p.tone;
          this.f1.coef(this.hz, 0.9);
          this.f2.coef(this.hz * 1.6, 1.3);
        } else if (m === 1) {
          this.tail = (0.006 + 0.05 * p.decay) * SR;
          this.len = Math.min(0.6 * SR, this.tail * 6);
          this.f1.coef(1500 + 2200 * p.tone, 0.07);
          this.fa = 380 + 520 * p.tune;
        } else {
          this.tail = (0.1 + 0.45 * p.decay) * SR;
          this.len = Math.min(2 * SR, this.tail * 5);
          this.fa = 70 + 210 * p.tune;
          this.f1.coef(2600, 1);
        }
      }
      if (this.t >= this.len) {
        o[i] = 0;
        continue;
      }
      const t = this.t++;
      const nz = bi();
      let y;
      if (m === 0) {
        const bend = 1 + 0.6 * Math.exp(-t / (0.008 * SR));
        this.p1 += (this.fa * bend) / SR;
        this.p2 += (this.fa * 1.62 * bend) / SR;
        const skin = (Math.sin(TAU * this.p1) + 0.55 * Math.sin(TAU * this.p2)) * Math.exp(-t / this.skin);
        this.f1.tick(nz);
        const hi = this.f1.hp;
        this.f2.tick(hi);
        const wires = (hi * 0.6 + this.f2.bp * 0.7) * (1 - Math.exp(-t / (0.0008 * SR))) * Math.exp(-t / this.tail) * (0.3 + 0.9 * p.snappy);
        y = Math.tanh((skin * (0.45 + 0.5 * p.tune) + wires) * 1.4) * 0.6;
      } else if (m === 1) {
        const exc = t < 24 ? nz * (1 - t / 24) : 0;
        this.f1.tick(exc * 6);
        this.p1 += this.fa / SR;
        const wood = Math.sin(TAU * this.p1) * Math.exp(-t / (this.tail * 0.8));
        const hiss = nz * 0.25 * p.snappy * Math.exp(-t / (0.004 * SR));
        y = Math.tanh((this.f1.bp * 0.9 * Math.exp(-t / this.tail) + wood * 0.55 + hiss) * 1.3) * 0.95;
      } else {
        const bend = 1 + 0.7 * Math.exp(-t / (0.045 * SR));
        this.p1 += (this.fa * bend) / SR;
        this.p2 += (this.fa * 1.5 * bend) / SR;
        const env = (1 - Math.exp(-t / (0.0012 * SR))) * Math.exp(-t / this.tail);
        this.f1.tick(nz);
        const stick = this.f1.lp * p.snappy * 0.6 * Math.exp(-t / (0.006 * SR));
        y = Math.tanh(((Math.sin(TAU * this.p1) + p.tone * 0.45 * Math.sin(TAU * this.p2)) * env + stick) * 1.25) * 0.5;
      }
      o[i] = y * this.vel * p.level;
    }
  }
}

class Clap extends Mod {
  init() {
    this.t = 1e9;
    this.len = 0;
    this.bp = new Svf();
    this.hp = new Svf();
  }

  process(n) {
    const trig = this.in.trig;
    const o = this.out.out;
    const p = this.p;
    for (let i = 0; i < n; i++) {
      if (this.edge('trig', trig[i])) {
        this.vel = trig[i];
        this.t = 0;
        this.tail = (0.028 + 0.19 * p.decay) * SR;
        const sp = 0.6 + 0.9 * p.spread;
        this.bursts = [0, 0.011 * sp, 0.021 * sp].map((b) => b * SR);
        this.tailStart = 0.033 * sp * SR;
        this.len = Math.min(1.6 * SR, this.tail * 4.8 + this.tailStart);
        const th = 650 + 2400 * p.tone;
        this.bp.coef(th, 1.1);
        this.hp.coef(th * 1.25, 0.9);
        this.bhz = 165 + 55 * p.body;
      }
      if (this.t >= this.len) {
        o[i] = 0;
        continue;
      }
      const t = this.t++;
      let env;
      if (t < this.tailStart) {
        let pre = 0;
        for (const b of this.bursts) if (t >= b) pre += Math.exp(-(t - b) / (0.0035 * SR));
        env = pre * 0.28;
      } else env = Math.exp(-(t - this.tailStart) / this.tail);
      const nz = bi();
      this.bp.tick(nz);
      this.hp.tick(this.bp.bp);
      const body = Math.sin((TAU * this.bhz * t) / SR) * Math.exp(-t / ((0.028 + 0.055 * p.body) * SR));
      const raw = (this.bp.bp * 0.9 + this.hp.hp * 0.35) * env * 1.35 * 0.8 + body * p.body * 0.95;
      o[i] = Math.tanh(raw * 1.5) * 0.75 * this.vel * p.level;
    }
  }
}

const HAT_R = [2, 3, 4.16, 5.43, 6.79, 8.21];
const RIDE_R = [1, 1.483, 1.932, 2.546, 2.63, 3.897];

class Hats extends Mod {
  init() {
    this.t = 1e9;
    this.len = 0;
    this.ph = [0, 0, 0, 0, 0, 0];
    this.bp = new Svf();
    this.hp = new Svf();
    this.grain = 1;
    this.rp = 0;
  }

  hit(vel, open) {
    const p = this.p;
    const m = p.model | 0;
    const d = open ? p.odec : p.decay;
    let tau;
    if (m === 2) tau = open ? 0.6 + 1.2 * d : 0.25 + 0.7 * d;
    else if (m === 3) tau = 0.03 + 0.12 * d + (open ? 0.1 : 0);
    else tau = open ? 0.085 + 0.4 * d : 0.012 + 0.06 * d;
    this.tau = tau * SR;
    this.len = Math.min(3.2 * SR, Math.max(0.02 * SR, this.tau * 4.6));
    this.t = 0;
    this.vel = vel;
    this.m = m;
    this.base = 360 * Math.pow(2, p.tune * 0.95);
    if (m === 0) {
      this.hp.coef(4800 + 2800 * p.tone, 0.85);
      this.bp.coef(7600 + 2400 * p.tone, 1.2);
    } else if (m === 1) {
      this.hp.coef(5200 + 3600 * p.tone, 0.8);
      this.bp.coef(10500 - 2000 * (1 - p.tone), 0.7);
    } else if (m === 2) {
      this.base = 420 + 380 * p.tune;
      this.hp.coef(3200 + 3000 * p.tone, 0.9);
      this.bp.coef(6500 + 2500 * p.tone, 1.4);
    } else {
      this.bp.coef(4200 + 4200 * p.tone, 0.55);
      this.hp.coef(2500, 0.9);
      this.atk = (0.008 + 0.025 * (1 - p.tune)) * SR;
    }
  }

  process(n) {
    const { trig, open } = this.in;
    const o = this.out.out;
    const lvl = this.p.level;
    for (let i = 0; i < n; i++) {
      if (this.edge('trig', trig[i])) this.hit(trig[i], false);
      if (this.edge('open', open[i])) this.hit(open[i], true);
      if (this.t >= this.len) {
        o[i] = 0;
        continue;
      }
      const t = this.t++;
      const nz = bi();
      let y;
      const m = this.m;
      if (m === 0 || m === 2) {
        const R = m === 0 ? HAT_R : RIDE_R;
        const mul = m === 0 ? 1 : 2;
        let sq = 0;
        for (let k = 0; k < 6; k++) {
          this.ph[k] += (this.base * R[k] * mul) / SR;
          if (this.ph[k] >= 1) this.ph[k] -= 1;
          sq += this.ph[k] < 0.5 ? 1 : -1;
        }
        sq /= 6;
        if (m === 0) {
          this.hp.tick(sq * 0.65 * 1.45 + nz * 0.55);
          this.bp.tick(this.hp.hp);
          y = this.bp.bp * (1 - Math.exp(-t / (0.0004 * SR))) * Math.exp(-t / this.tau) * 2.25 * 0.5;
        } else {
          this.hp.tick(sq * 1.0 + nz * 0.35);
          this.bp.tick(this.hp.hp);
          const ping = Math.sin((TAU * this.base * 2.9 * t) / SR) * Math.exp(-t / (0.25 * SR)) * 0.25;
          y = (this.bp.bp * 1.1 + this.hp.hp * 0.35 + ping) * (1 - Math.exp(-t / (0.0006 * SR))) * Math.exp(-t / this.tau) * 1.5 * 0.2;
        }
      } else if (m === 1) {
        this.rp += (this.base * 8) / SR;
        if (this.rp >= 1) this.rp -= 1;
        const ring = this.rp < 0.5 ? 1 : -1;
        this.hp.tick(nz * 0.7 + nz * ring * 0.3);
        this.bp.tick(this.hp.hp);
        y = (this.hp.hp * 0.7 + this.bp.bp * 0.6) * (1 - Math.exp(-t / (0.0003 * SR))) * Math.exp(-t / this.tau) * 1.6 * 0.35;
      } else {
        if (t % 90 === 0) this.grain = 1 - 0.55 * Math.random();
        this.bp.tick(nz);
        this.hp.tick(this.bp.bp);
        const env = t < this.atk ? t / this.atk : Math.exp(-(t - this.atk) / this.tau);
        y = this.hp.hp * env * this.grain * 2 * 0.22;
      }
      o[i] = y * this.vel * lvl * 1.6;
    }
  }
}

class Perc extends Mod {
  init() {
    this.t = 1e9;
    this.len = 0;
    this.pc = 0;
    this.pm = 0;
  }

  process(n) {
    const { trig, pitch } = this.in;
    const o = this.out.out;
    const p = this.p;
    for (let i = 0; i < n; i++) {
      if (this.edge('trig', trig[i])) {
        this.vel = trig[i];
        this.t = 0;
        this.f0 = 60 * Math.pow(2, p.tune * 4 + pitch[i]);
        this.tau = (0.03 + p.decay * 0.6) * SR;
        this.len = Math.min(2 * SR, this.tau * 5);
        this.pc = 0;
        this.pm = 0;
      }
      if (this.t >= this.len) {
        o[i] = 0;
        continue;
      }
      const t = this.t++;
      const bend = 1 + p.bend * 2 * Math.exp(-t / (0.02 * SR));
      const f = this.f0 * bend;
      this.pc += f / SR;
      this.pm += (f * p.ratio) / SR;
      if (this.pc >= 1) this.pc -= 1;
      if (this.pm >= 1) this.pm -= 1;
      const env = (1 - Math.exp(-t / (0.0008 * SR))) * Math.exp(-t / this.tau);
      const idx = p.index * 6 * Math.exp(-t / (this.tau * 0.4));
      const s = Math.sin(TAU * this.pc + idx * Math.sin(TAU * this.pm));
      const nz = bi() * p.noise * Math.exp(-t / (0.006 * SR));
      o[i] = Math.tanh((s * env + nz) * 1.2) * 0.8 * this.vel * p.level;
    }
  }
}

// ---------------------------------------------------------------------------
// Filtres et formes
// ---------------------------------------------------------------------------

class Vcf extends Mod {
  init() {
    this.a = new Svf();
    this.b = new Svf();
  }

  process(n) {
    const { in: x, cv } = this.in;
    const p = this.p;
    const type = p.type | 0;
    const slope24 = (p.slope | 0) === 1;
    const k = 2 - 1.9 * p.res;
    const dr = 1 + p.drive * 4;
    const dn = Math.tanh(dr);
    for (let i = 0; i < n; i++) {
      const f = p.freq * Math.pow(2, cv[i] * p.amt * 4);
      let s = p.drive > 0.01 ? Math.tanh(x[i] * dr) / dn : x[i];
      if (slope24) {
        this.a.run(s, f, 1.3);
        s = type === 0 ? this.a.lp : type === 1 ? this.a.bp : this.a.hp;
      }
      this.b.run(s, f, k);
      const y = type === 0 ? this.b.lp : type === 1 ? this.b.bp * 1.6 : this.b.hp;
      this.out.out[i] = y;
    }
  }
}

class Lpg extends Mod {
  init() {
    this.f = new Svf();
    this.env = 0;
    this.e2 = 0;
  }

  process(n) {
    const { in: x, trig, cv } = this.in;
    const p = this.p;
    const dec = 1 - coefT(0.05 + p.decay * 1.2);
    const k = 2 - 1.8 * p.res;
    for (let i = 0; i < n; i++) {
      if (this.edge('trig', trig[i])) this.env = Math.max(this.env, trig[i] * 1.1);
      this.env *= dec;
      const target = clamp(this.env + cv[i], 0, 1.2);
      this.e2 += (target - this.e2) * 0.02;
      const e = this.e2;
      const fc = 80 * Math.pow(2, e * (4 + p.bright * 4.5));
      this.f.run(x[i], fc, k);
      this.out.out[i] = this.f.lp * Math.min(1, e * 1.2);
    }
  }
}

class Fold extends Mod {
  process(n) {
    const { in: x, cv } = this.in;
    const p = this.p;
    for (let i = 0; i < n; i++) {
      const g = 1 + (p.amt + cv[i] * p.cvamt) * 7;
      this.out.out[i] = Math.sin((x[i] * Math.max(0.2, g) + p.sym) * 1.5) * 0.9;
    }
  }
}

function shape(curve, x) {
  if (curve === 1) return clamp(x, -1, 1);
  if (curve === 2) return Math.sin(x * 1.3);
  if (curve === 3) return x > 0 ? Math.tanh(x) : Math.tanh(x * 0.45) * 1.2;
  return Math.tanh(x);
}

class Dist extends Mod {
  init() {
    this.zl = 0;
    this.zr = 0;
  }

  process(n) {
    const { l, r } = this.in;
    const p = this.p;
    const curve = p.curve | 0;
    const g = 1 + p.drive * p.drive * 30;
    const norm = 1 / Math.max(0.3, shape(curve, g * 0.5));
    const c = 1 - Math.exp((-TAU * (800 * Math.pow(2, p.tone * 4.3))) / SR);
    for (let i = 0; i < n; i++) {
      const wl = shape(curve, l[i] * g) * norm * 0.6;
      const wr = shape(curve, r[i] * g) * norm * 0.6;
      this.zl += (wl - this.zl) * c;
      this.zr += (wr - this.zr) * c;
      this.out.l[i] = l[i] * (1 - p.mix) + this.zl * p.mix;
      this.out.r[i] = r[i] * (1 - p.mix) + this.zr * p.mix;
    }
  }
}

class Ring extends Mod {
  process(n) {
    const { a, b } = this.in;
    const m = this.p.mix;
    for (let i = 0; i < n; i++) this.out.out[i] = a[i] * b[i] * 1.6 * m + a[i] * (1 - m);
  }
}

// ---------------------------------------------------------------------------
// Modulation
// ---------------------------------------------------------------------------

class Lfo extends Mod {
  init() {
    this.ph = 0;
  }

  process(n) {
    const { reset, rate } = this.in;
    const p = this.p;
    const e = this.eng;
    const div = SYNC_DIVS[p.sync | 0] ? SYNC_DIVS[p.sync | 0][1] : 0;
    const o = this.out;
    for (let i = 0; i < n; i++) {
      if (this.edge('reset', reset[i])) this.ph = 0;
      if (div > 0 && e.playing) this.ph = frac(e.pos16[i] / div);
      else if (div > 0) this.ph = frac(this.ph + e.bpm / 60 * 4 / div / SR);
      else {
        this.ph += (p.rate * Math.pow(2, rate[i] * 3)) / SR;
        if (this.ph >= 1) this.ph -= 1;
      }
      const ph = this.ph;
      const a = p.amp;
      o.sin[i] = Math.sin(TAU * ph) * a;
      o.tri[i] = (1 - 4 * Math.abs(ph - 0.5)) * a;
      o.saw[i] = (2 * ph - 1) * a;
      o.sq[i] = (ph < 0.5 ? 1 : -1) * a;
    }
  }
}

class Adsr extends Mod {
  init() {
    this.env = 0;
    this.stage = 0;
  }

  process(n) {
    const g = this.in.gate;
    const p = this.p;
    const ca = coefT(p.a * 0.6);
    const cd = coefT(p.d * 0.35);
    const cr = coefT(p.r * 0.35);
    for (let i = 0; i < n; i++) {
      const hi = g[i] > 0.1;
      if (this.edge('gate', g[i])) this.stage = 1;
      if (!hi && this.stage > 0 && this.stage < 3) this.stage = 3;
      if (this.stage === 1) {
        this.env += (1.25 - this.env) * ca;
        if (this.env >= 1) {
          this.env = 1;
          this.stage = 2;
        }
      } else if (this.stage === 2) this.env += (p.s - this.env) * cd;
      else if (this.stage === 3) {
        this.env += (0 - this.env) * cr;
        if (this.env < 1e-5) {
          this.env = 0;
          this.stage = 0;
        }
      }
      this.out.env[i] = this.env;
      this.out.inv[i] = 1 - this.env;
    }
  }
}

class Func extends Mod {
  init() {
    this.v = 0;
    this.stage = 0;
    this.eoc = 0;
  }

  process(n) {
    const trig = this.in.trig;
    const p = this.p;
    const up = 1 / Math.max(1, p.rise * SR);
    const down = 1 / Math.max(1, p.fall * SR);
    const pw = Math.round(0.003 * SR);
    const ex = Math.pow(2, Math.abs(p.shape) * 2.5);
    for (let i = 0; i < n; i++) {
      if (this.edge('trig', trig[i]) || (p.cycle >= 0.5 && this.stage === 0)) this.stage = 1;
      if (this.stage === 1) {
        this.v += up;
        if (this.v >= 1) {
          this.v = 1;
          this.stage = 2;
        }
      } else if (this.stage === 2) {
        this.v -= down;
        if (this.v <= 0) {
          this.v = 0;
          this.stage = p.cycle >= 0.5 ? 1 : 0;
          this.eoc = pw;
        }
      }
      const v = this.v;
      this.out.out[i] = p.shape >= 0 ? Math.pow(v, ex) : 1 - Math.pow(1 - v, ex);
      this.out.eoc[i] = this.eoc > 0 ? 1 : 0;
      if (this.eoc > 0) this.eoc--;
    }
  }
}

class Wander extends Mod {
  init() {
    this.ch = [0, 1].map(() => ({ v: 0, target: bi(), timer: 0 }));
  }

  process(n) {
    const p = this.p;
    const tau = (1 / p.rate) * (0.1 + p.smooth * 0.9);
    const c = coefT(tau);
    const keys = ['a', 'b'];
    for (let j = 0; j < 2; j++) {
      const ch = this.ch[j];
      const o = this.out[keys[j]];
      for (let i = 0; i < n; i++) {
        if (ch.timer-- <= 0) {
          ch.target = bi();
          ch.timer = Math.floor((SR / p.rate) * (0.5 + Math.random()));
        }
        ch.v += (ch.target - ch.v) * c;
        o[i] = ch.v * p.amp;
      }
    }
  }
}

class Vca extends Mod {
  process(n) {
    const { in: x, cv } = this.in;
    const g = this.p.gain;
    for (let i = 0; i < n; i++) this.out.out[i] = x[i] * cv[i] * g;
  }
}

class CvMix extends Mod {
  process(n) {
    const { a, b, c, d } = this.in;
    const p = this.p;
    for (let i = 0; i < n; i++) this.out.out[i] = a[i] * p.k1 + b[i] * p.k2 + c[i] * p.k3 + d[i] * p.k4 + p.off;
  }
}

// ---------------------------------------------------------------------------
// Effets
// ---------------------------------------------------------------------------

class Delay extends Mod {
  init() {
    this.size = Math.ceil(SR * 4);
    this.bl = new Float32Array(this.size);
    this.br = new Float32Array(this.size);
    this.w = 0;
    this.cur = 0;
    this.wow = 0;
    this.zl = 0;
    this.zr = 0;
  }

  read(buf, d) {
    let rp = this.w - d;
    if (rp < 0) rp += this.size;
    const i0 = rp | 0;
    const f = rp - i0;
    const a = buf[i0];
    const b = buf[i0 + 1 >= this.size ? 0 : i0 + 1];
    return a + (b - a) * f;
  }

  process(n) {
    const { l, r } = this.in;
    const p = this.p;
    const div = (DELAY_DIVS[p.time | 0] || DELAY_DIVS[2])[1];
    const target = Math.min(this.size - 4, (60 / this.eng.bpm / 4) * div * SR);
    if (this.cur === 0) this.cur = target;
    const c = 1 - Math.exp((-TAU * (900 * Math.pow(2, p.tone * 3.8))) / SR);
    const fb = p.fb;
    const dry = wetDry(p.mix);
    const wet = p.mix;
    const ping = p.ping >= 0.5;
    for (let i = 0; i < n; i++) {
      this.cur += (target - this.cur) * 0.0004;
      this.wow += 0.6 / SR;
      if (this.wow >= 1) this.wow -= 1;
      const mod = 1 + p.wow * 0.006 * Math.sin(TAU * this.wow) + p.wow * 0.0008 * Math.sin(TAU * this.wow * 11.3);
      const d = this.cur * mod;
      const rl = this.read(this.bl, d);
      const rr = this.read(this.br, d);
      this.zl += (rl - this.zl) * c;
      this.zr += (rr - this.zr) * c;
      const fl = Math.tanh(this.zl * fb * 1.1);
      const fr = Math.tanh(this.zr * fb * 1.1);
      if (ping) {
        this.bl[this.w] = (l[i] + r[i]) * 0.5 + fr;
        this.br[this.w] = fl;
      } else {
        this.bl[this.w] = l[i] + fl;
        this.br[this.w] = r[i] + fr;
      }
      if (++this.w >= this.size) this.w = 0;
      this.out.l[i] = l[i] * dry + rl * wet;
      this.out.r[i] = r[i] * dry + rr * wet;
    }
  }
}

// Part du signal direct selon MIX : plein jusqu'à 0,5, nul à 1 (départ effet).
const wetDry = (mix) => (mix <= 0.5 ? 1 - 0.3 * mix : 1.7 * (1 - mix));

const COMB = [1116, 1188, 1277, 1356, 1422, 1491, 1557, 1617];
const ALLP = [556, 441, 341, 225];

class Reverb extends Mod {
  init() {
    this.room = -1;
    this.pre = new Float32Array(Math.ceil(SR * 0.2));
    this.pw = 0;
    this.build(clamp(this.p.type | 0, 0, 2));
  }

  build(room) {
    this.room = room;
    const scale = (SR / 44100) * [0.6, 1, 1.55][room];
    const mk = (len) => {
      const buf = new Float32Array(Math.max(8, Math.round(len * scale)));
      return { buf, len: buf.length, i: 0, z: 0 };
    };
    this.cl = COMB.map((c) => mk(c));
    this.cr = COMB.map((c) => mk(c + 23));
    this.al = ALLP.map((a) => mk(a));
    this.ar = ALLP.map((a) => mk(a + 23));
  }

  process(n) {
    const { l, r } = this.in;
    const p = this.p;
    if (clamp(p.type | 0, 0, 2) !== this.room) this.build(clamp(p.type | 0, 0, 2));
    const freeze = p.freeze >= 0.5;
    const fb = freeze ? 1 : 0.7 + p.decay * 0.28;
    const damp = freeze ? 0 : p.damp * 0.45;
    const ing = freeze ? 0 : 0.015;
    const preLen = Math.max(1, Math.floor(p.pre * 0.15 * SR));
    const dry = wetDry(p.mix);
    const wet = p.mix * 3;
    const plen = this.pre.length;
    for (let i = 0; i < n; i++) {
      const x = (l[i] + r[i]) * 0.5;
      this.pre[this.pw] = x;
      let rp = this.pw - preLen;
      if (rp < 0) rp += plen;
      const xin = this.pre[rp] * ing;
      if (++this.pw >= plen) this.pw = 0;
      let ol = 0;
      let or = 0;
      for (let k = 0; k < 8; k++) {
        const a = this.cl[k];
        const yo = a.buf[a.i];
        a.z = yo * (1 - damp) + a.z * damp;
        a.buf[a.i] = xin + a.z * fb;
        if (++a.i >= a.len) a.i = 0;
        ol += yo;
        const b = this.cr[k];
        const yr = b.buf[b.i];
        b.z = yr * (1 - damp) + b.z * damp;
        b.buf[b.i] = xin + b.z * fb;
        if (++b.i >= b.len) b.i = 0;
        or += yr;
      }
      for (let k = 0; k < 4; k++) {
        const a = this.al[k];
        const bo = a.buf[a.i];
        a.buf[a.i] = ol + bo * 0.5;
        if (++a.i >= a.len) a.i = 0;
        ol = bo - ol;
        const b = this.ar[k];
        const br = b.buf[b.i];
        b.buf[b.i] = or + br * 0.5;
        if (++b.i >= b.len) b.i = 0;
        or = br - or;
      }
      this.out.l[i] = l[i] * dry + ol * wet;
      this.out.r[i] = r[i] * dry + or * wet;
    }
  }
}

class Crush extends Mod {
  init() {
    this.hl = 0;
    this.hr = 0;
    this.c = 0;
  }

  process(n) {
    const { l, r } = this.in;
    const p = this.p;
    const q = Math.pow(2, p.bits - 1);
    const hold = Math.max(1, Math.round(p.rate));
    for (let i = 0; i < n; i++) {
      if (this.c++ % hold === 0) {
        this.hl = Math.round(l[i] * q) / q;
        this.hr = Math.round(r[i] * q) / q;
      }
      this.out.l[i] = l[i] * (1 - p.mix) + this.hl * p.mix;
      this.out.r[i] = r[i] * (1 - p.mix) + this.hr * p.mix;
    }
  }
}

class Duck extends Mod {
  init() {
    this.env = 0;
  }

  process(n) {
    const { l, r, sc } = this.in;
    const p = this.p;
    const rel = 1 - coefT(p.rel);
    const att = coefT(0.003);
    for (let i = 0; i < n; i++) {
      const s = Math.abs(sc[i]);
      if (this.edge('sc', sc[i])) this.att = true;
      if (this.att) {
        this.env += (1 - this.env) * att * 3;
        if (this.env > 0.97) this.att = false;
      } else if (s > this.env) this.env += (Math.min(1, s * 2) - this.env) * 0.3;
      else this.env *= rel;
      const g = 1 - p.amt * this.env;
      this.out.l[i] = l[i] * g;
      this.out.r[i] = r[i] * g;
    }
  }
}

// ---------------------------------------------------------------------------
// Mixage
// ---------------------------------------------------------------------------

// Filtre de pondération K (BS.1770) : la sonie perçue, pour le mixage automatique.
function kCoefs() {
  const bq = (b0, b1, b2, a0, a1, a2) => [b0 / a0, b1 / a0, b2 / a0, a1 / a0, a2 / a0];
  let w = (TAU * 1681.97) / SR;
  const A = Math.pow(10, 3.99984 / 40);
  let al = Math.sin(w) / (2 * 0.7071752);
  const c = Math.cos(w);
  const sh = bq(
    A * (A + 1 + (A - 1) * c + 2 * Math.sqrt(A) * al),
    -2 * A * (A - 1 + (A + 1) * c),
    A * (A + 1 + (A - 1) * c - 2 * Math.sqrt(A) * al),
    A + 1 - (A - 1) * c + 2 * Math.sqrt(A) * al,
    2 * (A - 1 - (A + 1) * c),
    A + 1 - (A - 1) * c - 2 * Math.sqrt(A) * al,
  );
  w = (TAU * 38.1355) / SR;
  al = Math.sin(w) / (2 * 0.500327);
  const c2 = Math.cos(w);
  const hp = bq((1 + c2) / 2, -(1 + c2), (1 + c2) / 2, 1 + al, -2 * c2, 1 - al);
  return [sh, hp];
}
const KW = kCoefs();
// Sonie visée par voie, mesurée en mono : -21 LUFS (≈ -18 LUFS une fois en stéréo au centre).
const AUTO_REF = Math.pow(10, (-21 + 0.691) / 10);
const TRIM_MIN = 0.1;
const TRIM_MAX = 6;

// Mesure de sonie d'une voie : blocs de 400 ms tous les 100 ms, portes
// absolue et relative comme BS.1770, sur deux mesures de lecture.
class Meter {
  constructor() {
    this.z = [0, 0, 0, 0, 0, 0, 0, 0];
    this.zr = [0, 0, 0, 0, 0, 0, 0, 0];
    this.sub = [0, 0, 0, 0];
    this.si = 0;
    this.acc = 0;
    this.cnt = 0;
    this.blocks = [];
    this.played = 0;
    this.cache = 0;
    this.eSum = 0;
    this.eN = 0;
  }

  // Somme des carrés pondérés K d'un canal sur un bloc.
  static kSum(x, n, z) {
    const [s, h] = KW;
    let acc = 0;
    for (let i = 0; i < n; i++) {
      const v = x[i];
      const y1 = s[0] * v + s[1] * z[0] + s[2] * z[1] - s[3] * z[2] - s[4] * z[3];
      z[1] = z[0];
      z[0] = v;
      z[3] = z[2];
      z[2] = y1;
      const y2 = h[0] * y1 + h[1] * z[4] + h[2] * z[5] - h[3] * z[6] - h[4] * z[7];
      z[5] = z[4];
      z[4] = y1;
      z[7] = z[6];
      z[6] = y2;
      acc += y2 * y2;
    }
    return acc;
  }

  // Stéréo : moyenne des puissances gauche et droite (une source mono au centre
  // et une nappe stéréo décorrélée de même sonie donnent la même mesure).
  push(xl, xr, n) {
    const acc = xr ? (Meter.kSum(xl, n, this.z) + Meter.kSum(xr, n, this.zr)) * 0.5 : Meter.kSum(xl, n, this.z);
    this.acc += acc;
    this.cnt += n;
    this.played += n;
    if (this.cnt >= SR * 0.1) {
      const v = this.acc / this.cnt;
      // Estimation rapide avant le premier bloc de 400 ms : moyenne des tranches non muettes.
      if (v > 1.17e-7) {
        this.eSum += v;
        this.eN++;
      }
      this.sub[this.si] = v;
      this.si = (this.si + 1) & 3;
      this.acc = 0;
      this.cnt = 0;
      const ms = (this.sub[0] + this.sub[1] + this.sub[2] + this.sub[3]) / 4;
      if (this.played >= SR * 0.4) {
        this.blocks.push(ms);
        this.cache = -1;
      }
    }
  }

  // Carré moyen intégré (portes -70 LUFS puis -10 LU), recalculé à chaque nouveau bloc.
  integrated() {
    if (!this.blocks.length) return this.eN ? (this.eSum / this.eN) * 0.6 : 0;
    if (this.cache >= 0) return this.cache;
    const abs = 1.17e-7;
    let sum = 0;
    let k = 0;
    for (const v of this.blocks) if (v > abs) {
      sum += v;
      k++;
    }
    let out = 0;
    if (k) {
      const gate = (sum / k) * 0.1;
      sum = 0;
      k = 0;
      for (const v of this.blocks) if (v > abs && v > gate) {
        sum += v;
        k++;
      }
      out = k ? sum / k : 0;
    }
    this.cache = out;
    return out;
  }
}

class Mixer extends Mod {
  init() {
    this.lv = new Float32Array(8);
    this.level = 0;
    this.trim = new Float32Array(8).fill(1);
    this.meter = new Array(8).fill(null);
    this.dc = new Float64Array(32);
  }

  // Rack reconstruit : toute voie encore à mesurer repart de zéro (nouvelle source).
  set(spec) {
    super.set(spec);
    for (let c = 1; c <= 8; c++) {
      if (this.p[`tr${c}`] > 0) continue;
      this.meter[c - 1] = null;
      if (this.p.auto >= 0.5) this.trim[c - 1] = Math.min(this.trim[c - 1], 1);
    }
  }

  // Fin de mesure : le gain trouvé devient le réglage TRIM de la voie.
  freeze(c, v) {
    const t = Math.round(clamp(v, TRIM_MIN, TRIM_MAX) * 1000) / 1000;
    this.p[`tr${c + 1}`] = t;
    this.meter[c] = null;
    this.eng.trimOut.push([this.rack.id, this.id, c + 1, t]);
  }

  process(n) {
    const p = this.p;
    const L = this.out.l;
    const R = this.out.r;
    const S = this.out.send;
    L.fill(0);
    R.fill(0);
    S.fill(0);
    const auto = p.auto >= 0.5;
    const playing = this.eng.playing;
    // Mesure sur 4 mesures (les nappes à attaque lente sont sinon sous-estimées).
    const bars2 = (4 * 16 * SR * 60) / Math.max(40, this.eng.bpm) / 4;
    let anySolo = false;
    for (let c = 1; c <= 8; c++) if (p[`so${c}`] >= 0.5) anySolo = true;
    for (let c = 1; c <= 8; c++) {
      const xl = this.in[`in${c}`];
      const xr = this.in[`r${c}`];
      const ci = c - 1;
      if (xl === ZERO && xr === ZERO) {
        this.lv[ci] = 0;
        continue;
      }
      const stereo = xr !== xl;
      // Coupe-continu (≈ 4 Hz) puis gain d'entrée.
      const d = this.dc;
      const o = ci * 4;
      const tr = p[`tr${c}`];
      let target = 1;
      if (auto && !(tr > 0)) {
        let m = this.meter[ci];
        if (!m) m = this.meter[ci] = new Meter();
        if (playing) {
          m.push(xl, stereo ? xr : null, n);
          const ms = m.integrated();
          if (ms > 0) target = clamp(Math.sqrt(AUTO_REF / ms), TRIM_MIN, TRIM_MAX);
          else target = this.trim[ci];
          if (m.played >= bars2 && m.blocks.length >= 8 && ms > 0) this.freeze(ci, target);
          else if (m.played >= bars2 * 3) this.freeze(ci, ms > 0 ? target : 1);
        } else target = this.trim[ci];
      } else if (auto || tr > 0) target = tr > 0 ? tr : 1;
      // Lissage du gain : pas de saut audible pendant la mesure.
      const t0 = this.trim[ci];
      const t1 = t0 + (target - t0) * 0.08;
      this.trim[ci] = t1;
      const muted = p[`mu${c}`] >= 0.5 || (anySolo && p[`so${c}`] < 0.5);
      const g = muted ? 0 : p[`lv${c}`];
      const pan = p[`pan${c}`];
      let gl;
      let gr;
      if (stereo) {
        gl = g * Math.min(1, 1 - pan);
        gr = g * Math.min(1, 1 + pan);
      } else {
        const a = ((pan + 1) * Math.PI) / 4;
        gl = Math.cos(a) * 1.414 * g;
        gr = Math.sin(a) * 1.414 * g;
      }
      const snd = p[`snd${c}`] * g;
      let pk = 0;
      let x1 = d[o];
      let y1 = d[o + 1];
      let x2 = d[o + 2];
      let y2 = d[o + 3];
      const dt = (t1 - t0) / n;
      for (let i = 0; i < n; i++) {
        const k = t0 + dt * i;
        const vl = xl[i];
        y1 = vl - x1 + 0.99947 * y1;
        x1 = vl;
        let sr;
        if (stereo) {
          const vr = xr[i];
          y2 = vr - x2 + 0.99947 * y2;
          x2 = vr;
          sr = y2 * k;
        } else sr = y1 * k;
        const sl = y1 * k;
        L[i] += sl * gl;
        R[i] += sr * gr;
        S[i] += (sl + sr) * 0.5 * snd;
        const a2 = Math.abs(sl * g);
        if (a2 > pk) pk = a2;
      }
      d[o] = x1;
      d[o + 1] = y1;
      d[o + 2] = x2;
      d[o + 3] = y2;
      this.lv[ci] = pk;
    }
    const m = p.master;
    let pk = 0;
    for (let i = 0; i < n; i++) {
      L[i] *= m;
      R[i] *= m;
      const a = Math.max(Math.abs(L[i]), Math.abs(R[i]));
      if (a > pk) pk = a;
    }
    this.level = pk;
  }
}

class Output extends Mod {
  init() {
    this.peak = [0, 0];
  }

  process(n) {
    const { l, r } = this.in;
    const g = this.p.level;
    const bl = this.rack.busL;
    const br = this.rack.busR;
    let pl = 0;
    let pr = 0;
    for (let i = 0; i < n; i++) {
      const a = l[i] * g;
      const b = r[i] * g;
      bl[i] += a;
      br[i] += b;
      if (Math.abs(a) > pl) pl = Math.abs(a);
      if (Math.abs(b) > pr) pr = Math.abs(b);
    }
    this.peak = [pl, pr];
  }
}

// ---------------------------------------------------------------------------
// Modules v5 : wavetable, sampler, grains, looper, vocoder, comp, EQ, chorus, MIDI
// ---------------------------------------------------------------------------

const WT_SIZE = 1024;
const WT_LEVELS = [48, 10];
let WT = null;

function wtAmp(b, t, k) {
  switch (b) {
    case 0: {
      const saw = 1 / k;
      const sq = k % 2 ? 1 / k : 0;
      const tri = k % 2 ? (((k - 1) / 2) % 2 ? -1 : 1) / (k * k) : 0;
      return t < 0.5 ? saw + (sq - saw) * t * 2 : sq + (tri * 2.5 - sq) * (t - 0.5) * 2;
    }
    case 1: {
      const w = 0.5 - 0.46 * t;
      return Math.sin(Math.PI * k * w) / k;
    }
    case 2: {
      const c = 2 + t * 22;
      return 0.3 / k + Math.exp(-((k - c) * (k - c)) / 8);
    }
    case 3: {
      const reg = { 1: [1, 1], 2: [0.6, 0.9], 3: [0.2, 0.7], 4: [0.35, 0.8], 6: [0.05, 0.6], 8: [0.15, 0.55], 12: [0, 0.35], 16: [0, 0.25] }[k];
      return reg ? reg[0] + (reg[1] - reg[0]) * t : 0;
    }
    case 4: {
      const set = [1, 3, 5, 8, 13, 21, 34];
      return set.includes(k) ? Math.exp(-(k - 1) * (1 - t) * 0.18) / Math.sqrt(k) : 0;
    }
    case 5: {
      const f1 = 3 + 4 * t;
      const f2 = 8 + 12 * (1 - t);
      return 0.15 / k + Math.exp(-((k - f1) ** 2) / 3) + 0.6 * Math.exp(-((k - f2) ** 2) / 5);
    }
    case 6: {
      const fr = Math.round(t * 7);
      return (k * (fr + 3)) % 7 < 3 ? 1 / k : 0;
    }
    case 7:
      return 1 / Math.pow(k, 1 - 0.65 * t);
    case 8:
      return k === 1 ? 1 : (k % 2 ? 1 - t : t) / k;
    case 9: {
      const set = [1, 2, 4, 8, 16, 32];
      const i = set.indexOf(k);
      return i >= 0 ? Math.exp(-Math.abs(i - t * 5) * 0.9) : 0;
    }
    case 10: {
      const r = 2 + 6 * t;
      return (1 / k) * (0.5 + 2 * Math.exp(-((k - r) ** 2) / 3));
    }
    default: {
      const x = Math.sin((Math.round(t * 7) * 97 + k) * 12.9898) * 43758.5453;
      return (x - Math.floor(x)) / Math.sqrt(k);
    }
  }
}

function buildWT() {
  WT = [];
  const S = new Float32Array(WT_SIZE);
  const C = new Float32Array(WT_SIZE);
  for (let i = 0; i < WT_SIZE; i++) {
    S[i] = Math.sin((TAU * i) / WT_SIZE);
    C[i] = Math.cos((TAU * i) / WT_SIZE);
  }
  const M = WT_SIZE - 1;
  for (let b = 0; b < 12; b++) {
    const frames = [];
    for (let fr = 0; fr < 8; fr++) {
      const t = fr / 7;
      const levels = [];
      for (const H of WT_LEVELS) {
        const tab = new Float32Array(WT_SIZE + 1);
        for (let k = 1; k <= H; k++) {
          const a = wtAmp(b, t, k);
          if (!a) continue;
          if (b === 11) {
            // sin(x + ph) = sin x cos ph + cos x sin ph
            const ph = k * 2.39996;
            const cp = a * Math.cos(ph);
            const sp = a * Math.sin(ph);
            for (let i = 0; i < WT_SIZE; i++) {
              const j = (k * i) & M;
              tab[i] += S[j] * cp + C[j] * sp;
            }
          } else for (let i = 0; i < WT_SIZE; i++) tab[i] += a * S[(k * i) & M];
        }
        let pk = 1e-9;
        for (let i = 0; i < WT_SIZE; i++) pk = Math.max(pk, Math.abs(tab[i]));
        for (let i = 0; i < WT_SIZE; i++) tab[i] /= pk;
        tab[WT_SIZE] = tab[0];
        levels.push(tab);
      }
      frames.push(levels);
    }
    WT.push(frames);
  }
}
buildWT();

class Wavetable extends Mod {
  init() {
    if (!WT) buildWT();
    this.ph = 0;
    this.sub = 0;
  }

  process(n) {
    const { pitch, pos } = this.in;
    const p = this.p;
    const bank = WT[clamp(p.bank | 0, 0, 11)];
    const q = p.crush > 0.01 ? Math.pow(2, 16 - p.crush * 13) : 0;
    for (let i = 0; i < n; i++) {
      const f = hz(pitch[i] + p.oct);
      this.ph += f / SR;
      if (this.ph >= 1) this.ph -= 1;
      const lvl = f * WT_LEVELS[0] < SR * 0.45 ? 0 : 1;
      const fp = clamp(p.pos + pos[i] * p.amt, 0, 1) * 7;
      const f0 = Math.min(6, Math.floor(fp));
      const ff = fp - f0;
      const x = this.ph * WT_SIZE;
      const i0 = Math.floor(x);
      const xf = x - i0;
      const a = bank[f0][lvl];
      const b = bank[f0 + 1][lvl];
      const va = a[i0] + (a[i0 + 1] - a[i0]) * xf;
      const vb = b[i0] + (b[i0 + 1] - b[i0]) * xf;
      let y = (va + (vb - va) * ff) * 0.8;
      if (q) y = Math.round(y * q) / q;
      this.sub += f * 0.5 / SR;
      if (this.sub >= 1) this.sub -= 1;
      this.out.out[i] = y + Math.sin(TAU * this.sub) * p.sub * 0.6;
    }
  }
}

let DEFAULT_SAMPLE = null;
function defaultSample() {
  if (DEFAULT_SAMPLE) return DEFAULT_SAMPLE;
  // Son intégré synthétisé : un coup métallique et granuleux, sans échantillon extérieur.
  const len = Math.round(SR * 0.9);
  const buf = new Float32Array(len);
  let pc = 0;
  let pm = 0;
  let lp = 0;
  for (let i = 0; i < len; i++) {
    const t = i / SR;
    pc += 196 / SR;
    pm += (196 * 2.76) / SR;
    const env = Math.exp(-t * 5);
    const fm = Math.sin(TAU * pc + 3.2 * Math.exp(-t * 9) * Math.sin(TAU * pm));
    lp += (bi() - lp) * 0.2;
    buf[i] = (fm * 0.7 + lp * Math.exp(-t * 30) * 0.8) * env;
  }
  DEFAULT_SAMPLE = { buf, sr: SR };
  return DEFAULT_SAMPLE;
}

class Sampler extends Mod {
  init() {
    this.smp = null;
    this.pos = 0;
    this.end = 0;
    this.rate = 1;
    this.t = 0;
    this.active = false;
    this.dir = 1;
    this.vel = 1;
  }

  setSample(buf, sr) {
    this.smp = buf && buf.length ? { buf, sr } : null;
  }

  process(n) {
    const { trig, pitch } = this.in;
    const p = this.p;
    const s = this.smp || defaultSample();
    const L = s.buf.length;
    const o = this.out.out;
    for (let i = 0; i < n; i++) {
      if (this.edge('trig', trig[i])) {
        this.vel = trig[i];
        let a = p.start;
        let span = p.len;
        if (p.chop > 0 && Math.random() < p.chop) {
          const sl = Math.max(2, Math.round(p.slices));
          a = Math.floor(Math.random() * sl) / sl;
          span = 1 / sl;
        }
        const st = Math.floor(clamp(a, 0, 0.999) * L);
        const en = Math.min(L - 1, st + Math.max(64, Math.floor(span * L)));
        this.rev = p.rev >= 0.5;
        this.pos = this.rev ? en : st;
        this.lo = st;
        this.hi = en;
        this.rate = Math.pow(2, p.tune / 12 + pitch[i]) * (s.sr / SR);
        this.t = 0;
        this.active = true;
      }
      if (!this.active) {
        o[i] = 0;
        continue;
      }
      const i0 = Math.floor(this.pos);
      const f = this.pos - i0;
      const y = s.buf[i0] + ((s.buf[Math.min(L - 1, i0 + 1)] || 0) - s.buf[i0]) * f;
      const env = p.decay >= 0.99 ? 1 : Math.exp(-this.t / ((0.03 + p.decay * 1.5) * SR));
      const edgeFade = Math.min(1, (this.rev ? this.pos - this.lo : this.hi - this.pos) / 64);
      o[i] = y * env * edgeFade * this.vel * p.level;
      this.t++;
      this.pos += this.rev ? -this.rate : this.rate;
      if (this.pos >= this.hi || this.pos <= this.lo) this.active = false;
    }
  }
}

const GRAIN_ST = [-12, -7, -5, 0, 5, 7, 12];

class Grains extends Mod {
  init() {
    this.size = Math.ceil(SR * 4);
    this.buf = new Float32Array(this.size);
    this.w = 0;
    this.grains = [];
    this.next = 0;
  }

  process(n) {
    const { l, r } = this.in;
    const p = this.p;
    const gl = Math.max(64, Math.floor(p.size * SR));
    const rate = Math.pow(2, (GRAIN_ST[p.pitch | 0] ?? 0) / 12);
    const every = SR / p.dens;
    for (let i = 0; i < n; i++) {
      if (p.freeze < 0.5) {
        this.buf[this.w] = (l[i] + r[i]) * 0.5;
        this.w = (this.w + 1) % this.size;
      }
      if (--this.next <= 0) {
        this.next = every * (0.6 + Math.random() * 0.8);
        if (this.grains.length < 40) {
          const back = gl * rate + 256 + Math.random() * p.spread * SR * 1.5;
          let st = this.w - back;
          while (st < 0) st += this.size;
          const pan = (Math.random() * 2 - 1) * p.spread;
          this.grains.push({ pos: st, t: 0, gl: pan < 0 ? 1 : 1 - pan, gr: pan > 0 ? 1 : 1 + pan });
        }
      }
      let wl = 0;
      let wr = 0;
      for (let g = this.grains.length - 1; g >= 0; g--) {
        const G = this.grains[g];
        const x = G.t / gl;
        if (x >= 1) {
          this.grains.splice(g, 1);
          continue;
        }
        const win = 0.5 - 0.5 * Math.cos(TAU * x);
        const i0 = Math.floor(G.pos) % this.size;
        const v = this.buf[i0] * win;
        wl += v * G.gl;
        wr += v * G.gr;
        G.pos += rate;
        if (G.pos >= this.size) G.pos -= this.size;
        G.t++;
      }
      const k = 1 / Math.sqrt(Math.max(1, (p.dens * p.size) / 2));
      this.out.l[i] = l[i] * (1 - p.mix) + wl * k * p.mix * 1.4;
      this.out.r[i] = r[i] * (1 - p.mix) + wr * k * p.mix * 1.4;
    }
  }
}

class Looper extends Mod {
  init() {
    this.max = Math.ceil(SR * 30);
    this.bl = new Float32Array(this.max);
    this.br = new Float32Array(this.max);
    this.free = 0;
  }

  process(n) {
    const { l, r, rec } = this.in;
    const p = this.p;
    const e = this.eng;
    const bars = [1, 2, 4][p.bars | 0] || 2;
    const s16 = (60 / e.bpm / 4) * SR;
    const len = Math.max(256, Math.min(this.max, Math.floor(bars * 16 * s16)));
    const speed = [0.5, 1, 2][p.speed | 0] || 1;
    for (let i = 0; i < n; i++) {
      let idx;
      if (e.playing) idx = Math.floor((((e.pos16[i] % (bars * 16)) + bars * 16) % (bars * 16)) * s16);
      else idx = this.free++;
      idx %= len;
      const recOn = p.rec >= 0.5 || rec[i] > 0.1;
      if (recOn) {
        this.bl[idx] = this.bl[idx] * p.fb + l[i];
        this.br[idx] = this.br[idx] * p.fb + r[i];
      }
      let ri = Math.floor(idx * speed) % len;
      if (p.rev >= 0.5) ri = len - 1 - ri;
      this.out.l[i] = l[i] * (1 - 0.5 * p.mix) + this.bl[ri] * p.mix;
      this.out.r[i] = r[i] * (1 - 0.5 * p.mix) + this.br[ri] * p.mix;
    }
  }
}

const VOC_BANDS = 16;

class Vocoder extends Mod {
  init() {
    this.m = Array.from({ length: VOC_BANDS }, () => new Svf());
    this.c = Array.from({ length: VOC_BANDS }, () => new Svf());
    this.env = new Float32Array(VOC_BANDS);
    this.key = '';
  }

  process(n) {
    const { car, mod } = this.in;
    const p = this.p;
    const key = `${p.q}|${p.shift}`;
    if (key !== this.key) {
      this.key = key;
      const k = 0.5 - p.q * 0.42;
      for (let b = 0; b < VOC_BANDS; b++) {
        const f = 120 * Math.pow(8000 / 120, b / (VOC_BANDS - 1));
        this.m[b].coef(f, k);
        this.c[b].coef(f * Math.pow(2, p.shift), k);
      }
    }
    const att = coefT(0.002);
    const rel = coefT(p.rel);
    for (let i = 0; i < n; i++) {
      let y = 0;
      for (let b = 0; b < VOC_BANDS; b++) {
        this.m[b].tick(mod[i]);
        this.c[b].tick(car[i]);
        const a = Math.abs(this.m[b].bp);
        this.env[b] += (a - this.env[b]) * (a > this.env[b] ? att : rel);
        y += this.c[b].bp * this.env[b];
      }
      this.out.out[i] = car[i] * (1 - p.mix) + Math.tanh(y * 6) * p.mix;
    }
  }
}

class Comp extends Mod {
  init() {
    this.env = 0;
  }

  process(n) {
    const { l, r, sc } = this.in;
    const p = this.p;
    const useSc = sc !== ZERO;
    const att = coefT(p.atk);
    const rel = coefT(p.rel);
    const mk = Math.pow(10, p.gain / 20);
    for (let i = 0; i < n; i++) {
      const x = useSc ? Math.abs(sc[i]) : Math.max(Math.abs(l[i]), Math.abs(r[i]));
      this.env += (x - this.env) * (x > this.env ? att : rel);
      const db = 20 * Math.log10(this.env + 1e-9);
      const over = db - p.thr;
      let gr = 0;
      if (over > 3) gr = over * (1 - 1 / p.ratio);
      else if (over > -3) gr = ((over + 3) ** 2 / 12) * (1 - 1 / p.ratio);
      const g = Math.pow(10, -gr / 20) * mk;
      this.out.l[i] = l[i] * (1 - p.mix) + l[i] * g * p.mix;
      this.out.r[i] = r[i] * (1 - p.mix) + r[i] * g * p.mix;
    }
  }
}

function biquad(type, f, gainDb, q) {
  const A = Math.pow(10, gainDb / 40);
  const w = (TAU * f) / SR;
  const cw = Math.cos(w);
  const sw = Math.sin(w);
  const alpha = sw / (2 * q);
  let b0;
  let b1;
  let b2;
  let a0;
  let a1;
  let a2;
  if (type === 'peak') {
    b0 = 1 + alpha * A;
    b1 = -2 * cw;
    b2 = 1 - alpha * A;
    a0 = 1 + alpha / A;
    a1 = -2 * cw;
    a2 = 1 - alpha / A;
  } else {
    const sq = 2 * Math.sqrt(A) * alpha;
    if (type === 'low') {
      b0 = A * (A + 1 - (A - 1) * cw + sq);
      b1 = 2 * A * (A - 1 - (A + 1) * cw);
      b2 = A * (A + 1 - (A - 1) * cw - sq);
      a0 = A + 1 + (A - 1) * cw + sq;
      a1 = -2 * (A - 1 + (A + 1) * cw);
      a2 = A + 1 + (A - 1) * cw - sq;
    } else {
      b0 = A * (A + 1 + (A - 1) * cw + sq);
      b1 = -2 * A * (A - 1 + (A + 1) * cw);
      b2 = A * (A + 1 + (A - 1) * cw - sq);
      a0 = A + 1 - (A - 1) * cw + sq;
      a1 = 2 * (A - 1 - (A + 1) * cw);
      a2 = A + 1 - (A - 1) * cw - sq;
    }
  }
  return [b0 / a0, b1 / a0, b2 / a0, a1 / a0, a2 / a0];
}

class Eq extends Mod {
  init() {
    this.key = '';
    this.st = Array.from({ length: 6 }, () => [0, 0, 0, 0]);
  }

  process(n) {
    const { l, r } = this.in;
    const p = this.p;
    const key = `${p.low}|${p.mid}|${p.freq}|${p.high}`;
    if (key !== this.key) {
      this.key = key;
      this.c = [biquad('low', 120, p.low, 0.7), biquad('peak', p.freq, p.mid, 0.9), biquad('high', 8000, p.high, 0.7)];
    }
    const run = (x, ch) => {
      for (let b = 0; b < 3; b++) {
        const c = this.c[b];
        const s = this.st[ch * 3 + b];
        const y = c[0] * x + c[1] * s[0] + c[2] * s[1] - c[3] * s[2] - c[4] * s[3];
        s[1] = s[0];
        s[0] = x;
        s[3] = s[2];
        s[2] = y;
        x = y;
      }
      return x;
    };
    for (let i = 0; i < n; i++) {
      this.out.l[i] = run(l[i], 0);
      this.out.r[i] = run(r[i], 1);
    }
  }
}

class Chorus extends Mod {
  init() {
    this.size = Math.ceil(SR * 0.06);
    this.bl = new Float32Array(this.size);
    this.br = new Float32Array(this.size);
    this.w = 0;
    this.ph = 0;
  }

  tap(buf, d) {
    let rp = this.w - d;
    if (rp < 0) rp += this.size;
    const i0 = rp | 0;
    const f = rp - i0;
    return buf[i0] * (1 - f) + buf[i0 + 1 >= this.size ? 0 : i0 + 1] * f;
  }

  process(n) {
    const { l, r } = this.in;
    const p = this.p;
    const base = 0.012 * SR;
    const dep = 0.006 * SR * p.depth;
    const dry = wetDry(p.mix);
    for (let i = 0; i < n; i++) {
      this.bl[this.w] = l[i];
      this.br[this.w] = r[i];
      this.ph += p.rate / SR;
      if (this.ph >= 1) this.ph -= 1;
      let wl = 0;
      let wr = 0;
      for (let v = 0; v < 3; v++) {
        wl += this.tap(this.bl, base + dep * fsin(this.ph + v / 3));
        wr += this.tap(this.br, base + dep * fsin(this.ph + v / 3 + 0.25));
      }
      if (++this.w >= this.size) this.w = 0;
      this.out.l[i] = l[i] * dry + (wl / 3) * p.mix;
      this.out.r[i] = r[i] * dry + (wr / 3) * p.mix;
    }
  }
}

class MidiIn extends Mod {
  init() {
    this.notes = [];
    this.cv = 0;
    this.vel = 0;
    this.mod = 0;
    this.gap = 0;
  }

  onMidi(st, d1, d2) {
    const ch = (st & 15) + 1;
    if (this.p.chan > 0 && ch !== Math.round(this.p.chan)) return;
    const type = st & 0xf0;
    if (type === 0x90 && d2 > 0) {
      this.notes = this.notes.filter((x) => x !== d1);
      this.notes.push(d1);
      this.cv = (d1 - 60) / 12;
      this.vel = d2 / 127;
      this.gap = 2;
    } else if (type === 0x80 || (type === 0x90 && d2 === 0)) {
      this.notes = this.notes.filter((x) => x !== d1);
      if (this.notes.length) this.cv = (this.notes[this.notes.length - 1] - 60) / 12;
    } else if (type === 0xb0 && d1 === 1) this.mod = d2 / 127;
  }

  process(n) {
    const o = this.out;
    const on = this.notes.length > 0;
    for (let i = 0; i < n; i++) {
      let g = on ? 1 : 0;
      if (this.gap > 0) {
        g = 0;
        this.gap--;
      }
      o.gate[i] = g;
      o.pitch[i] = this.cv + this.p.oct;
      o.vel[i] = this.vel;
      o.mod[i] = this.mod;
    }
  }
}

class MidiOut extends Mod {
  init() {
    this.note = -1;
  }

  process(n) {
    const { pitch, gate, vel } = this.in;
    const ch = clamp(Math.round(this.p.chan), 1, 16) - 1;
    for (let i = 0; i < n; i++) {
      const v = gate[i];
      const pv = this.pv.g || 0;
      this.pv.g = v;
      if (v > 0.1 && pv <= 0.1) {
        if (this.note >= 0) this.eng.midiOut.push([0x80 | ch, this.note, 0]);
        this.note = clamp(Math.round(pitch[i] * 12 + 60), 0, 127);
        this.eng.midiOut.push([0x90 | ch, this.note, clamp(Math.round(vel[i] * 127), 1, 127)]);
      } else if (v <= 0.1 && pv > 0.1 && this.note >= 0) {
        this.eng.midiOut.push([0x80 | ch, this.note, 0]);
        this.note = -1;
      }
    }
  }
}

const CLASSES = {
  clock: Clock, drumseq: DrumSeq, stepseq: StepSeq, acidseq: AcidSeq, euclid: Euclid, chance: Chance, quant: Quant,
  vco: Vco, unison: Unison, fmosc: FmOsc, noise: Noise, acid: Acid, pluck: Pluck, pad: Pad, texture: Texture,
  kick: Kick, snare: Snare, clap: Clap, hats: Hats, perc: Perc,
  vcf: Vcf, lpg: Lpg, fold: Fold, dist: Dist, ring: Ring,
  lfo: Lfo, adsr: Adsr, func: Func, wander: Wander, vca: Vca, cvmix: CvMix,
  delay: Delay, reverb: Reverb, crush: Crush, duck: Duck,
  mixer: Mixer, output: Output,
  wavetable: Wavetable, sampler: Sampler, grains: Grains, looper: Looper, vocoder: Vocoder, comp: Comp, eq: Eq, chorus: Chorus,
  midiin: MidiIn, midiout: MidiOut,
};

// ---------------------------------------------------------------------------
// Moteur
// ---------------------------------------------------------------------------

class Engine {
  constructor() {
    this.racks = [];
    this.playing = false;
    this.bpm = 124;
    this.swing = 0;
    this.pos = 0;
    this.pos16 = new Float64Array(N);
    this.pw16 = 0.05;
    this.master = 1;
    this.peak = [0, 0];
    this.loop16 = 0;
    this.song = { on: false, bars: 16 };
    this.curBar = -1;
    this.frame = 0;
    this.capture = null;
    this.events = [];
    this.midiOut = [];
    this.trimOut = [];
  }

  setRacks(list) {
    const old = new Map(this.racks.map((r) => [r.id, r]));
    this.racks = list.map((spec) => this.buildRack(spec, old.get(spec.id)));
  }

  setRack(spec) {
    const i = this.racks.findIndex((r) => r.id === spec.id);
    const old = i >= 0 ? this.racks[i] : null;
    const built = this.buildRack(spec, old);
    // Anti-clic : la dernière valeur de l'ancien rack s'efface en 5 ms
    // pendant que le nouveau monte.
    if (old && this.playing) {
      built.xl = old.lastL;
      built.xr = old.lastR;
      built.xf = XF_LEN;
    }
    if (i >= 0) this.racks[i] = built;
    else this.racks.push(built);
  }

  buildRack(spec, old) {
    const rack = {
      id: spec.id,
      gain: spec.gain ?? 1,
      on: spec.on !== false,
      solo: !!spec.solo,
      mods: new Map(),
      order: [],
      busL: new Float32Array(N),
      busR: new Float32Array(N),
      peak: [0, 0],
      arr: spec.arr || null,
      curClip: old ? old.curClip : null,
      glide: null,
      fade: 0,
      barMute: false,
      auto: {},
      cap: [],
      lastL: 0,
      lastR: 0,
      xl: 0,
      xr: 0,
      xf: 0,
    };
    for (const m of spec.modules || []) {
      const C = CLASSES[m.type];
      if (!C) continue;
      let inst = old && old.mods.get(m.id);
      if (inst && inst.type === m.type) inst.set(m);
      else inst = new C(this, m);
      inst.rack = rack;
      inst.sums = null;
      rack.mods.set(m.id, inst);
    }
    const inc = new Map();
    const down = new Map();
    for (const c of spec.cables || []) {
      const [a, ak, b, bk] = c;
      const A = rack.mods.get(a);
      const B = rack.mods.get(b);
      if (!A || !B || !A.out[ak] || !B.def.ins.some((x) => x[0] === bk)) continue;
      const key = b + '\u0000' + bk;
      if (!inc.has(key)) inc.set(key, []);
      inc.get(key).push(A.out[ak]);
      if (a !== b) {
        if (!down.has(a)) down.set(a, new Set());
        down.get(a).add(b);
      }
    }
    for (const inst of rack.mods.values()) {
      for (const [k] of inst.def.ins) {
        const list = inc.get(inst.id + '\u0000' + k);
        if (!list) inst.in[k] = null;
        else if (list.length === 1) inst.in[k] = list[0];
        else {
          const buf = new Float32Array(N);
          inst.in[k] = buf;
          (inst.sums = inst.sums || []).push([buf, list]);
        }
      }
      for (const [k, , norm] of inst.def.ins) {
        if (inst.in[k] !== null) continue;
        if (typeof norm === 'string') inst.in[k] = inst.in[norm] || ZERO;
        else inst.in[k] = norm ? constBuf(norm) : ZERO;
      }
    }
    // Ordre de calcul : tri topologique, les boucles passent en dernier.
    const indeg = new Map();
    for (const id of rack.mods.keys()) indeg.set(id, 0);
    for (const [, set] of down) for (const b of set) indeg.set(b, (indeg.get(b) || 0) + 1);
    const queue = [...rack.mods.keys()].filter((id) => indeg.get(id) === 0);
    const seen = new Set();
    while (queue.length) {
      const id = queue.shift();
      if (seen.has(id)) continue;
      seen.add(id);
      rack.order.push(rack.mods.get(id));
      for (const b of down.get(id) || []) {
        indeg.set(b, indeg.get(b) - 1);
        if (indeg.get(b) === 0) queue.push(b);
      }
    }
    for (const [id, m] of rack.mods) if (!seen.has(id)) rack.order.push(m);
    // Séquenceurs branchés sur une horloge : division connue, recalage en lecture.
    for (const m of rack.mods.values()) if (m.syncTo) m.clkDiv = 0;
    for (const c of spec.cables || []) {
      if (c[3] !== 'clk') continue;
      const A = rack.mods.get(c[0]);
      const B = rack.mods.get(c[2]);
      if (B && B.syncTo) B.clkDiv = A && A.type === 'clock' ? CLK_DIV[c[1]] || 0 : 0;
    }
    if (this.playing) for (const m of rack.mods.values()) if (m.syncTo) m.syncTo(this.pos, this.swing);
    return rack;
  }

  findMod(rackId, modId) {
    const r = this.racks.find((x) => x.id === rackId);
    return r ? r.mods.get(modId) : null;
  }

  setCapture(list) {
    this.capture = list || null;
  }

  // Applique le clip de la mesure b (mode morceau).
  applyBar(rack, b) {
    if (rack.glide) for (const [m, k, , v] of rack.glide) m.p[k] = v;
    rack.glide = null;
    const arr = rack.arr;
    rack.fade = 0;
    rack.barMute = false;
    if (!arr || !arr.tl) return;
    const id = arr.tl[b] ?? null;
    rack.barMute = id === null;
    rack.fade = (arr.fd && arr.fd[b]) || 0;
    if (id === null || id === rack.curClip) return;
    const clip = arr.clips && arr.clips[id];
    if (!clip) return;
    const glide = arr.gl && arr.gl[b];
    const list = [];
    for (const modId in clip.p || {}) {
      const m = rack.mods.get(modId);
      if (!m) continue;
      const ps = clip.p[modId];
      for (const k in ps) {
        if (!(k in m.p)) continue;
        if (m.type === 'mixer' && (k === 'auto' || /^tr\d$/.test(k))) continue;
        const d = m.def.params[k];
        if (glide && !d.opts && !d.bool && !d.step) list.push([m, k, m.p[k], Number(ps[k])]);
        else m.p[k] = Number(ps[k]);
      }
    }
    for (const modId in clip.d || {}) {
      const m = rack.mods.get(modId);
      if (m) m.data = clip.d[modId];
    }
    rack.glide = list.length ? list : null;
    rack.curClip = id;
  }

  play() {
    this.pos = 0;
    this.curBar = -1;
    this.frame = 0;
    this.playing = true;
    for (const r of this.racks) for (const m of r.mods.values()) if (m.onPlay) m.onPlay();
  }

  stop() {
    this.playing = false;
    for (const r of this.racks) for (const m of r.mods.values()) if (m.onStop) m.onStop();
  }

  process(L, R) {
    const n = L.length;
    const inc = (this.bpm / 60) * 4 / SR;
    for (let i = 0; i < n; i++) {
      this.pos16[i] = this.pos;
      if (this.playing) {
        this.pos += inc;
        if (this.loop16 > 0 && this.pos >= this.loop16) this.pos -= this.loop16;
      }
    }
    this.pw16 = Math.max((2 * this.bpm) / 15 / SR, (0.003 * this.bpm) / 15);
    L.fill(0);
    R.fill(0);
    const songOn = this.song.on && this.playing;
    const p0 = this.pos16[0];
    const bar = Math.floor(p0 / 16);
    const barFrac = (p0 - bar * 16) / 16;
    if (songOn && bar !== this.curBar) {
      this.curBar = bar;
      for (const rack of this.racks) this.applyBar(rack, bar);
    }
    const anySolo = this.racks.some((r) => r.solo && r.on);
    for (const rack of this.racks) {
      rack.busL.fill(0);
      rack.busR.fill(0);
      if (!rack.on) {
        rack.peak = [0, 0];
        rack.lastL = rack.lastR = 0;
        continue;
      }
      if (songOn) {
        if (rack.glide) for (const [m, k, a, b] of rack.glide) m.p[k] = a + (b - a) * barFrac;
        const auto = rack.arr && rack.arr.auto;
        if (auto && auto.length) {
          const x = p0 / 16;
          const i0 = Math.floor(x);
          for (const lane of auto) {
            const v0 = lane.pts[i0];
            if (v0 === null || v0 === undefined) continue;
            const v1 = lane.pts[i0 + 1];
            const m = rack.mods.get(lane.mod);
            if (!m || !(lane.key in m.p)) continue;
            const v = v1 === null || v1 === undefined ? v0 : v0 + (v1 - v0) * (x - i0);
            m.p[lane.key] = v;
            rack.auto[lane.mod + '|' + lane.key] = v;
          }
        }
      }
      for (const m of rack.order) {
        if (m.sums) {
          for (const [buf, list] of m.sums) {
            buf.set(list[0]);
            for (let j = 1; j < list.length; j++) {
              const s = list[j];
              for (let i = 0; i < n; i++) buf[i] += s[i];
            }
          }
        }
        m.process(n);
      }
      if (this.capture) this.captureRack(rack);
      const audible = !anySolo || rack.solo;
      let g = audible ? rack.gain : 0;
      if (songOn) {
        if (rack.barMute) g = 0;
        else if (rack.fade === 1) g *= barFrac;
        else if (rack.fade === 2) g *= 1 - barFrac;
      }
      let pl = 0;
      let pr = 0;
      let a = 0;
      let b = 0;
      for (let i = 0; i < n; i++) {
        a = rack.busL[i] * g;
        b = rack.busR[i] * g;
        if (rack.xf > 0) {
          const t = 1 - rack.xf / XF_LEN;
          a = a * t + rack.xl * (1 - t);
          b = b * t + rack.xr * (1 - t);
          rack.xf--;
        }
        L[i] += a;
        R[i] += b;
        if (Math.abs(a) > pl) pl = Math.abs(a);
        if (Math.abs(b) > pr) pr = Math.abs(b);
      }
      rack.lastL = a;
      rack.lastR = b;
      rack.peak = [pl, pr];
    }
    let pl = 0;
    let pr = 0;
    for (let i = 0; i < n; i++) {
      let a = L[i] * this.master;
      let b = R[i] * this.master;
      if (!Number.isFinite(a)) a = 0;
      if (!Number.isFinite(b)) b = 0;
      // Saturation douce du master : transparente sous -6 dB.
      a = Math.abs(a) < 0.5 ? a : Math.sign(a) * (0.5 + 0.5 * Math.tanh((Math.abs(a) - 0.5) * 2));
      b = Math.abs(b) < 0.5 ? b : Math.sign(b) * (0.5 + 0.5 * Math.tanh((Math.abs(b) - 0.5) * 2));
      L[i] = a;
      R[i] = b;
      if (Math.abs(a) > pl) pl = Math.abs(a);
      if (Math.abs(b) > pr) pr = Math.abs(b);
    }
    this.peak = [pl, pr];
    this.frame += n;
  }

  // Capture des notes (export MIDI) : fronts des gates choisis, hauteur lue sur une sortie CV.
  captureRack(rack) {
    for (const c of this.capture) {
      if (c.rack !== rack.id) continue;
      const m = rack.mods.get(c.mod);
      if (!m) continue;
      const g = m.out[c.gate];
      if (!g) continue;
      const cv = c.cv ? m.out[c.cv] : null;
      const vel = c.vel ? m.out[c.vel] : null;
      for (let i = 0; i < g.length; i++) {
        const v = g[i];
        const pv = c.pv || 0;
        c.pv = v;
        if (v > 0.1 && pv <= 0.1) {
          const note = cv ? clamp(Math.round(cv[i] * 12 + 60), 0, 127) : c.note;
          const velo = clamp(Math.round((vel ? vel[i] : v) * 127), 1, 127);
          this.events.push([c.id, this.frame + i, 1, note, velo]);
        } else if (v <= 0.1 && pv > 0.1) this.events.push([c.id, this.frame + i, 0]);
      }
    }
  }

  report() {
    const racks = {};
    for (const r of this.racks) {
      const seq = {};
      const lv = {};
      for (const [id, m] of r.mods) {
        if (m.pos !== undefined && m.type !== 'sampler') seq[id] = m.pos;
        if (m.type === 'mixer') lv[id] = Array.from(m.lv);
        else if (m.type === 'output') lv[id] = m.peak;
      }
      racks[r.id] = { seq, lv, peak: r.peak, auto: r.auto, clip: r.curClip };
    }
    const msg = { t: 'tick', pos: this.pos, playing: this.playing, peak: this.peak, racks };
    if (this.midiOut.length) {
      msg.midi = this.midiOut;
      this.midiOut = [];
    }
    if (this.trimOut.length) {
      msg.trims = this.trimOut;
      this.trimOut = [];
    }
    return msg;
  }
}

class MWProcessor extends AudioWorkletProcessor {
  constructor(options) {
    super();
    const o = (options && options.processorOptions) || {};
    this.eng = new Engine();
    this.offline = !!o.offline;
    this.count = 0;
    if (o.state) this.onMsg(Object.assign({ t: 'state' }, o.state));
    if (o.samples) for (const s of o.samples) this.onMsg(Object.assign({ t: 'sample' }, s));
    if (o.capture) this.eng.setCapture(o.capture);
    if (o.autoplay) this.eng.play();
    this.port.onmessage = (e) => this.onMsg(e.data);
  }

  onMsg(m) {
    const e = this.eng;
    try {
      switch (m.t) {
        case 'state':
          if (m.bpm) e.bpm = m.bpm;
          if (m.swing !== undefined) e.swing = m.swing;
          if (m.master !== undefined) e.master = m.master;
          if (m.song) {
            e.song = m.song;
            e.loop16 = m.song.on ? m.song.bars * 16 : 0;
          }
          e.setRacks(m.racks || []);
          break;
        case 'song':
          e.song = { on: !!m.on, bars: m.bars || 16 };
          e.loop16 = e.song.on ? e.song.bars * 16 : 0;
          e.curBar = -1;
          if (!e.song.on) for (const r of e.racks) {
            r.curClip = null;
            r.glide = null;
          }
          break;
        case 'midi':
          for (const r of e.racks) for (const mod of r.mods.values()) if (mod.onMidi) mod.onMidi(m.data[0], m.data[1], m.data[2]);
          break;
        case 'sample': {
          const mod = e.findMod(m.rack, m.mod);
          if (mod && mod.setSample) mod.setSample(m.buf, m.sr);
          break;
        }
        case 'rackpatch':
          e.setRack(m.rack);
          break;
        case 'param': {
          const mod = e.findMod(m.rack, m.mod);
          if (mod && m.key in mod.p) mod.p[m.key] = Number(m.value);
          break;
        }
        case 'data': {
          const mod = e.findMod(m.rack, m.mod);
          if (mod) mod.data = m.data;
          break;
        }
        case 'rack': {
          const r = e.racks.find((x) => x.id === m.id);
          if (r) {
            if (m.gain !== undefined) r.gain = m.gain;
            if (m.on !== undefined) r.on = m.on;
            if (m.solo !== undefined) r.solo = m.solo;
          }
          break;
        }
        case 'play':
          e.play();
          break;
        case 'stop':
          e.stop();
          break;
        case 'bpm':
          e.bpm = clamp(Number(m.v) || 124, 40, 240);
          break;
        case 'swing':
          e.swing = clamp(Number(m.v) || 0, 0, 1);
          break;
        case 'master':
          e.master = clamp(Number(m.v), 0, 1.5);
          break;
        default:
          break;
      }
    } catch (err) {
      this.port.postMessage({ t: 'error', msg: String(err && err.message ? err.message : err) });
    }
  }

  process(inputs, outputs) {
    const out = outputs[0];
    const L = out[0];
    const R = out[1] || out[0];
    try {
      this.eng.process(L, R);
    } catch (err) {
      L.fill(0);
      R.fill(0);
      if (!this.errSent) {
        this.errSent = true;
        this.port.postMessage({ t: 'error', msg: String(err && err.stack ? err.stack : err) });
      }
    }
    if (!this.offline && ++this.count % 8 === 0) this.port.postMessage(this.eng.report());
    if (this.offline) this.eng.trimOut.length = 0;
    if (this.offline && this.eng.events.length) {
      this.port.postMessage({ t: 'cap', ev: this.eng.events });
      this.eng.events = [];
    }
    return true;
  }
}

registerProcessor('mw-engine', MWProcessor);
