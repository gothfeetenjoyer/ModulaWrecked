// MODULAWRECKED v5 — interface du DAW modulaire.
// Un rack est un patch : des modules (définis dans engine/defs.js) et des câbles
// [module source, sortie, module cible, entrée]. Le son est calculé en temps réel
// par engine/worklet.js ; l'interface lui envoie chaque changement.

import { DEFS, CATS, SCALES, NOTE_NAMES, toNorm, fromNorm, defaultParams } from './engine/defs.js';
import {
  STYLES, STYLE_BY_ID, PARTS, PART_LABEL, PART_COLOR, MOD_H,
  generateRack, addPart, removePart, variation, randomKnobs, autoLayout, newSeed,
} from './gen.js';
import * as decor from './decor.js';

const VERSION = '5.0.0-dev';
const STORE = 'modulawrecked-v5';
const UI_STORE = 'modulawrecked-ui';
const MAX_RACKS = 16;
const BARS = 8;

const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => Array.from(r.querySelectorAll(s));
const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
const pad2 = (n) => String(n).padStart(2, '0');
const esc = (t) => String(t).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const clone = (o) => JSON.parse(JSON.stringify(o));

// ---------------------------------------------------------------------------
// État
// ---------------------------------------------------------------------------

let session = null;
let undoStack = [];
const ui = loadUi();

function loadUi() {
  let p = {};
  try {
    p = JSON.parse(localStorage.getItem(UI_STORE) || '{}') || {};
  } catch (e) {
    p = {};
  }
  return {
    theme: p.v === 3 && p.theme === 'light' ? 'light' : 'dark',
    zoom: clamp(Number(p.zoom5) || 0.8, 0.3, 1.6),
    styleId: typeof p.styleId5 === 'string' ? p.styleId5 : 'techno',
    amount: Number(p.amount) || 0.3,
    dock: p.dock5 || 'mix',
    dockOpen: p.dockOpen5 !== false,
    tool: 'select',
  };
}

function saveUi() {
  try {
    const old = JSON.parse(localStorage.getItem(UI_STORE) || '{}') || {};
    Object.assign(old, { v: 3, theme: ui.theme, zoom5: ui.zoom, styleId5: ui.styleId, amount: ui.amount, dock5: ui.dock, dockOpen5: ui.dockOpen });
    localStorage.setItem(UI_STORE, JSON.stringify(old));
  } catch (e) {
    /* stockage indisponible */
  }
}

const rack = () => session.racks[session.active];
const modById = (id, r = rack()) => r.modules.find((m) => m.id === id);

let saveTimer = 0;
function persist() {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => {
    try {
      localStorage.setItem(STORE, JSON.stringify(session));
    } catch (e) {
      /* quota */
    }
  }, 400);
}

function pushUndo() {
  undoStack.push(JSON.stringify(session));
  if (undoStack.length > 60) undoStack.shift();
  els.undo.disabled = false;
}

function undo() {
  const snap = undoStack.pop();
  if (!snap) return;
  session = JSON.parse(snap);
  els.undo.disabled = !undoStack.length;
  syncEngineAll();
  renderAll();
  persist();
  toast('Dernier changement annulé.');
}

function nextRackId() {
  let n = 1;
  const used = new Set(session ? session.racks.map((r) => r.id) : []);
  while (used.has(`r${n}`)) n++;
  return `r${n}`;
}

function makeRack(styleId, seed = newSeed(), keep = null) {
  const g = generateRack(styleId, seed, { exclude: keep ? keep.locked : [] });
  const r = {
    id: keep ? keep.id : nextRackId(),
    name: keep ? keep.name : '',
    styleId: g.styleId,
    seed: g.seed,
    scale: g.scale,
    root: g.root,
    bpm: g.bpm,
    swing: g.swing,
    parts: g.parts,
    locked: keep ? keep.locked.slice() : [],
    gain: keep ? keep.gain : 1,
    on: keep ? keep.on : true,
    solo: keep ? keep.solo : false,
    modules: g.modules,
    cables: g.cables,
  };
  if (keep) for (const part of keep.locked) transplant(keep, r, part);
  autoLayout(r);
  colorCables(r);
  return r;
}

// Recopie une partie verrouillée de l'ancien rack dans le nouveau.
function transplant(from, to, part) {
  const mods = from.modules.filter((m) => m.part === part);
  if (!mods.length) return;
  const ids = new Set(mods.map((m) => m.id));
  const remap = new Map();
  for (const m of mods) {
    let id = m.id;
    while (to.modules.some((x) => x.id === id)) id += 'L';
    remap.set(m.id, id);
    to.modules.push({ ...clone(m), id });
  }
  const core = (r, type) => (r.modules.find((m) => m.type === type && !m.part && (type !== 'drumseq' || m.core)) || {}).id;
  const map = (id) => {
    if (remap.has(id)) return remap.get(id);
    const m = from.modules.find((x) => x.id === id);
    if (!m) return null;
    if (m.type === 'clock') return core(to, 'clock');
    if (m.type === 'drumseq' && m.core) return core(to, 'drumseq');
    return null;
  };
  const newMixer = core(to, 'mixer');
  const oldMixer = core(from, 'mixer');
  for (const c of from.cables) {
    const touches = ids.has(c[0]) || ids.has(c[2]);
    if (!touches) continue;
    if (c[2] === oldMixer && ids.has(c[0])) {
      const used = new Set(to.cables.filter((x) => x[2] === newMixer).map((x) => x[3]));
      let ch = 0;
      for (let i = 1; i <= 8; i++) if (!used.has(`in${i}`)) {
        ch = i;
        break;
      }
      if (!ch) continue;
      to.cables.push([remap.get(c[0]), c[1], newMixer, `in${ch}`]);
      const om = from.modules.find((m) => m.id === oldMixer);
      const nm = to.modules.find((m) => m.id === newMixer);
      const oc = c[3].slice(2);
      for (const k of ['lv', 'pan', 'snd']) nm.params[`${k}${ch}`] = om.params[`${k}${oc}`];
      continue;
    }
    const a = map(c[0]);
    const b = map(c[2]);
    if (a && b) to.cables.push([a, c[1], b, c[3]]);
    // La piste de la grille de batterie utilisée par la partie suit aussi.
    const src = from.modules.find((m) => m.id === c[0]);
    if (src && src.type === 'drumseq' && src.core) {
      const t = 'abcdef'.indexOf(c[1]);
      const dst = to.modules.find((m) => m.id === core(to, 'drumseq'));
      if (t >= 0 && dst) dst.data.steps[t] = src.data.steps[t].slice();
    }
  }
  if (!to.parts.includes(part)) to.parts.push(part);
}

function colorCables(r) {
  r.cables.forEach((c, i) => {
    if (c[4] === undefined) c[4] = i % 8;
  });
}

function newSession() {
  const r = makeRack(ui.styleId === 'any' ? 'techno' : ui.styleId);
  return { v: 5, racks: [r], active: 0, bpm: r.bpm, swing: r.swing, master: 0.9 };
}

function loadSession() {
  try {
    const s = JSON.parse(localStorage.getItem(STORE) || 'null');
    if (s && s.v === 5 && Array.isArray(s.racks) && s.racks.length) {
      s.active = clamp(s.active | 0, 0, s.racks.length - 1);
      for (const r of s.racks) sanitizeRack(r);
      return s;
    }
  } catch (e) {
    /* session illisible : on repart de zéro */
  }
  return null;
}

function sanitizeRack(r) {
  r.modules = (r.modules || []).filter((m) => DEFS[m.type]);
  for (const m of r.modules) {
    m.params = { ...defaultParams(m.type), ...(m.params || {}) };
    if (!Number.isFinite(m.x)) m.x = 30;
    if (!Number.isFinite(m.y)) m.y = 30;
  }
  const ids = new Set(r.modules.map((m) => m.id));
  r.cables = (r.cables || []).filter((c) => ids.has(c[0]) && ids.has(c[2]));
  r.parts = r.parts || [];
  r.locked = r.locked || [];
  colorCables(r);
}

// ---------------------------------------------------------------------------
// Moteur audio
// ---------------------------------------------------------------------------

const audio = { ctx: null, node: null, analyser: null, playing: false, starting: null, tick: null };

function engineSpec(r) {
  return {
    id: r.id,
    gain: r.gain,
    on: r.on,
    solo: r.solo,
    modules: r.modules.map((m) => ({ id: m.id, type: m.type, params: m.params, data: m.data || null })),
    cables: r.cables.map((c) => [c[0], c[1], c[2], c[3]]),
  };
}

async function ensureAudio() {
  if (audio.node) return true;
  if (audio.starting) return audio.starting;
  audio.starting = (async () => {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC || !('audioWorklet' in AC.prototype)) {
      toast('Ce navigateur ne gère pas AudioWorklet : essayez Chrome, Edge, Firefox ou Safari récents.', 6000);
      return false;
    }
    audio.ctx = new AC({ latencyHint: 'interactive' });
    await audio.ctx.audioWorklet.addModule('engine/worklet.js');
    audio.node = new AudioWorkletNode(audio.ctx, 'mw-engine', { numberOfInputs: 0, numberOfOutputs: 1, outputChannelCount: [2] });
    audio.analyser = audio.ctx.createAnalyser();
    audio.analyser.fftSize = 1024;
    audio.node.connect(audio.analyser);
    audio.analyser.connect(audio.ctx.destination);
    audio.node.port.onmessage = (e) => onEngine(e.data);
    syncEngineAll();
    setStatus('MOTEUR PRÊT', 'ok');
    return true;
  })().catch((err) => {
    console.error(err);
    toast('Impossible de démarrer le moteur audio : ' + err.message, 6000);
    audio.starting = null;
    return false;
  });
  return audio.starting;
}

function post(msg) {
  if (audio.node) audio.node.port.postMessage(msg);
}

function syncEngineAll() {
  post({ t: 'state', bpm: session.bpm, swing: session.swing, master: session.master, racks: session.racks.map(engineSpec) });
}

function syncRack(r = rack()) {
  post({ t: 'rackpatch', rack: engineSpec(r) });
}

function onEngine(msg) {
  if (msg.t === 'tick') {
    audio.tick = msg;
  } else if (msg.t === 'error') {
    console.error('moteur :', msg.msg);
    toast('Erreur du moteur : ' + String(msg.msg).split('\n')[0], 5000);
  }
}

async function play() {
  if (!(await ensureAudio())) return;
  if (audio.ctx.state !== 'running') await audio.ctx.resume();
  post({ t: 'play' });
  audio.playing = true;
  syncTransport();
}

function stop() {
  post({ t: 'stop' });
  audio.playing = false;
  syncTransport();
}

function togglePlay() {
  if (audio.playing) stop();
  else play();
}

// ---------------------------------------------------------------------------
// Éléments
// ---------------------------------------------------------------------------

const els = {};

function grabEls() {
  Object.assign(els, {
    workspace: $('#workspace'), rack: $('#rack'), sizer: $('#sizer'), world: $('#world'), modules: $('#modules'), cables: $('#cables'),
    styleChips: $('#style-chips'), partChips: $('#part-chips'), random: $('#random'), randomBtn: $('#random'), randomLabel: $('#random-label'),
    variation: $('#variation'), knobs: $('#knobs'), undo: $('#undo'), clear: $('#clear'), amount: $('#amount'), keyTag: $('#key-tag'),
    rackTabs: $('#rack-tabs'), rackAdd: $('#rack-add'), play: $('#play'), stop: $('#stop'), rec: $('#rec'), bpm: $('#bpm-input'),
    pos: $('#pos-readout'), posBars: $('#pos-bars'), statusText: $('#status-text'), statusDot: $('#status-dot'), rackId: $('#rack-id'),
    inspector: $('#inspector-text'), zoomReadout: $('#zoom-readout'), coords: $('#coords'), dock: $('#dock'), rackMixer: $('#rack-mixer'),
    cableList: $('#cable-list'), cablesCount: $('#cables-count'), browser: $('#browser'), browserList: $('#browser-list'), browserTitle: $('#browser-title'),
    toast: $('#toast'), toastText: $('#toast-text'), toastAct: $('#toast-act'), tip: $('#tip'), ctxMenu: $('#ctx-menu'), fileInput: $('#file-input'),
    rating: $('#rating'), theme: $('#theme-btn'),
  });
}

// ---------------------------------------------------------------------------
// Messages
// ---------------------------------------------------------------------------

let toastTimer = 0;
function toast(message, ms = 2600) {
  if (!els.toast) return;
  els.toastText.textContent = message;
  if (els.toastAct) els.toastAct.hidden = true;
  els.toast.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => els.toast.classList.remove('show'), ms);
}

function setStatus(text, kind = '') {
  if (!els.statusText) return;
  els.statusText.textContent = text;
  els.statusDot.className = 'status-dot' + (kind ? ' ' + kind : '');
}

function setInspector(text) {
  if (els.inspector) els.inspector.textContent = text;
}

// ---------------------------------------------------------------------------
// Formatage des réglages
// ---------------------------------------------------------------------------

function fmtVal(d, v) {
  if (d.opts) return d.opts[Math.round(v)] ?? String(v);
  if (d.bool) return v >= 0.5 ? 'oui' : 'non';
  if (d.unit === 'Hz') return v >= 1000 ? `${(v / 1000).toFixed(v >= 10000 ? 1 : 2)} kHz` : `${v >= 100 ? Math.round(v) : v.toFixed(v < 1 ? 2 : 1)} Hz`;
  if (d.unit === 's') return v < 1 ? `${Math.round(v * 1000)} ms` : `${v.toFixed(2)} s`;
  if (d.unit === 'st') return `${v > 0 ? '+' : ''}${v.toFixed(Number.isInteger(v) ? 0 : 1)} st`;
  if (d.unit === 'note') return `${NOTE_NAMES[((Math.round(v) % 12) + 12) % 12]}${Math.floor(Math.round(v) / 12) - 1}`;
  if (d.unit === 'pc') return NOTE_NAMES[((Math.round(v) % 12) + 12) % 12];
  if (d.step) return String(Math.round(v));
  if (d.min < 0) return `${v > 0 ? '+' : ''}${Math.round(v * 100)}`;
  if (d.max <= 1.5) return String(Math.round(v * 100));
  return v.toFixed(1);
}

const KNOB_SVG = (() => {
  let ticks = '';
  for (let i = 0; i <= 10; i++) {
    const a = ((135 + i * 27) * Math.PI) / 180;
    const r1 = 21.3;
    const r2 = i % 5 === 0 ? 24.4 : 23.3;
    ticks += `<line class="kn-tick" x1="${(24 + Math.cos(a) * r1).toFixed(2)}" y1="${(24 + Math.sin(a) * r1).toFixed(2)}" x2="${(24 + Math.cos(a) * r2).toFixed(2)}" y2="${(24 + Math.sin(a) * r2).toFixed(2)}"/>`;
  }
  return `<svg viewBox="0 0 48 48" aria-hidden="true" focusable="false">${ticks}<circle class="kn-body" cx="24" cy="24" r="16.6"/><circle class="kn-cap" cx="24" cy="24" r="12.6"/><g class="kn-ptr"><line x1="24" y1="24" x2="24" y2="10.6"/></g></svg>`;
})();

function knobHtml(m, key, size = 'md', tone = 'dark', label = null) {
  const d = DEFS[m.type].params[key];
  const v = m.params[key];
  const n = toNorm(d, v);
  return `<div class="kn kn-${size} kn-${tone}" role="slider" tabindex="0" data-k="${m.id}|${key}" aria-label="${esc(d.l)}" aria-valuenow="${Math.round(n * 100)}" aria-valuetext="${esc(fmtVal(d, v))}">${KNOB_SVG.replace('<g class="kn-ptr">', `<g class="kn-ptr" transform="rotate(${(-135 + n * 270).toFixed(1)} 24 24)">`)}<span class="kn-lab">${esc(label || d.l)}</span></div>`;
}

function enumHtml(m, key) {
  const d = DEFS[m.type].params[key];
  const v = Math.round(m.params[key]);
  const short = d.opts.length <= 4 && d.opts.every((o) => o.length <= 5);
  if (short) {
    return `<div class="seg-mini mod-enum" data-enum="${m.id}|${key}" title="${esc(d.l)}">${d.opts.map((o, i) => `<button type="button" class="mbtn${i === v ? ' on' : ''}" data-ev="${i}">${esc(o)}</button>`).join('')}</div>`;
  }
  return `<div class="mod-model" data-enum="${m.id}|${key}"><span class="mm-sel"><button type="button" class="mbtn mm-arrow prev" data-step="-1" aria-label="${esc(d.l)} précédent"></button><span class="mm-name">${esc(d.opts[v] || '')}</span><button type="button" class="mbtn mm-arrow next" data-step="1" aria-label="${esc(d.l)} suivant"></button></span><span class="mm-idx">${esc(d.l)}</span></div>`;
}

function toggleHtml(m, key) {
  const d = DEFS[m.type].params[key];
  return `<button type="button" class="mod-toggle${m.params[key] >= 0.5 ? ' on' : ''}" data-tog="${m.id}|${key}"><i></i>${esc(d.l)}</button>`;
}

function paintKnob(el, d, v) {
  const n = toNorm(d, v);
  const g = el.querySelector('.kn-ptr');
  if (g) g.setAttribute('transform', `rotate(${(-135 + n * 270).toFixed(1)} 24 24)`);
  el.setAttribute('aria-valuenow', String(Math.round(n * 100)));
  el.setAttribute('aria-valuetext', fmtVal(d, v));
}

// ---------------------------------------------------------------------------
// Panneaux des modules
// ---------------------------------------------------------------------------

function jackHtml(m, key, label, dir) {
  return `<button type="button" class="jk jk-${dir}" data-jack="${m.id}|${key}|${dir}" aria-label="${esc(label)} — ${dir === 'in' ? 'entrée' : 'sortie'}"><span class="jk-hole"></span><span class="jk-lab">${esc(label)}</span></button>`;
}

function bayHtml(m) {
  const def = DEFS[m.type];
  const ins = def.ins.map(([k, l]) => jackHtml(m, k, l, 'in')).join('');
  const outs = def.outs.map(([k, l]) => jackHtml(m, k, l, 'out')).join('');
  return `<div class="mod-bay">${ins ? `<div class="bay-group ins">${ins}</div>` : ''}${outs ? `<div class="bay-group outs">${outs}</div>` : ''}</div>`;
}

function genericBody(m) {
  const def = DEFS[m.type];
  const entries = Object.entries(def.params).filter(([, d]) => !d.hide);
  const enums = entries.filter(([, d]) => d.opts);
  const bools = entries.filter(([, d]) => d.bool);
  const knobs = entries.filter(([, d]) => !d.opts && !d.bool);
  const lg = knobs.filter(([, d]) => d.size === 'lg');
  const rest = knobs.filter(([, d]) => d.size !== 'lg');
  const small = rest.length > 4 || def.w <= 130;
  let html = enums.map(([k]) => enumHtml(m, k)).join('');
  if (lg.length) html += `<div class="mod-row center">${lg.map(([k]) => knobHtml(m, k, 'lg', 'orange')).join('')}</div>`;
  if (rest.length || bools.length) html += `<div class="mod-knobs${small ? ' small' : ''}">${rest.map(([k]) => knobHtml(m, k, small ? 'sm' : 'md')).join('')}${bools.map(([k]) => toggleHtml(m, k)).join('')}</div>`;
  return html;
}

const TRACK_LETTERS = ['A', 'B', 'C', 'D', 'E', 'F'];

function drumBody(m) {
  const steps = (m.data && m.data.steps) || [];
  const r = rack();
  const names = TRACK_LETTERS.map((L, t) => {
    const key = 'abcdef'[t];
    const c = r.cables.find((x) => x[0] === m.id && x[1] === key);
    const dst = c && modById(c[2]);
    return dst ? (dst.part ? PART_LABEL[dst.part] : DEFS[dst.type].title) : '';
  });
  let grid = '';
  for (let t = 0; t < 6; t++) {
    grid += `<div class="dg-row"><span class="dg-lab" title="${esc(names[t])}">${TRACK_LETTERS[t]}<small>${esc(names[t].slice(0, 5))}</small></span>`;
    for (let i = 0; i < 16; i++) {
      const v = steps[t] ? steps[t][i] | 0 : 0;
      grid += `<button type="button" class="dg-cell v${v}${i % 4 === 0 ? ' beat' : ''}" data-dg="${m.id}|${t}|${i}" aria-label="Piste ${TRACK_LETTERS[t]} pas ${i + 1}"></button>`;
    }
    grid += '</div>';
  }
  return `<div class="mod-knobs small row">${['len', 'fill', 'drop', 'ratch'].map((k) => knobHtml(m, k, 'sm')).join('')}</div><div class="dgrid" data-grid="${m.id}">${grid}</div>`;
}

function stepBody(m) {
  const d = m.data || {};
  let notes = '';
  let vels = '';
  let gates = '';
  let rats = '';
  for (let i = 0; i < 16; i++) {
    const n = d.note ? d.note[i] : 0;
    const h = clamp((n + 12) / 36, 0.04, 1);
    notes += `<span class="sg-bar${d.gate && d.gate[i] ? '' : ' off'}${i % 4 === 0 ? ' beat' : ''}" data-sg="${m.id}|note|${i}" title="Note ${n > 0 ? '+' : ''}${n}"><i style="height:${(h * 100).toFixed(0)}%"></i></span>`;
    const v = d.vel ? d.vel[i] : 0.8;
    vels += `<span class="sg-bar vel" data-sg="${m.id}|vel|${i}"><i style="height:${(v * 100).toFixed(0)}%"></i></span>`;
    gates += `<button type="button" class="sg-tog${d.gate && d.gate[i] ? ' on' : ''}" data-st="${m.id}|gate|${i}" aria-label="Gate pas ${i + 1}"></button>`;
    const r = d.rat ? d.rat[i] : 1;
    rats += `<button type="button" class="sg-rat r${r}" data-st="${m.id}|rat|${i}" aria-label="Répétitions pas ${i + 1}">${r > 1 ? r : ''}</button>`;
  }
  return `<div class="mod-knobs small row">${['len', 'glen', 'chance', 'human', 'root'].map((k) => knobHtml(m, k, 'sm')).join('')}${enumHtml(m, 'scale')}</div>
    <div class="sgrid" data-grid="${m.id}">
      <div class="sg-line notes"><span class="sg-lab">NOTE</span>${notes}</div>
      <div class="sg-line vels"><span class="sg-lab">VEL</span>${vels}</div>
      <div class="sg-line"><span class="sg-lab">GATE</span>${gates}</div>
      <div class="sg-line"><span class="sg-lab">RAT</span>${rats}</div>
    </div>`;
}

function acidBody(m) {
  const d = m.data || {};
  let notes = '';
  let octs = '';
  let accs = '';
  let slides = '';
  let gates = '';
  for (let i = 0; i < 16; i++) {
    const n = d.note ? d.note[i] : 0;
    const o = d.oct ? d.oct[i] : 0;
    const h = clamp((n + 12 * o + 12) / 36, 0.04, 1);
    notes += `<span class="sg-bar${d.gate && d.gate[i] ? '' : ' off'}${i % 4 === 0 ? ' beat' : ''}" data-sg="${m.id}|note|${i}" title="${NOTE_NAMES[((n % 12) + 12) % 12]}"><i style="height:${(h * 100).toFixed(0)}%"></i></span>`;
    octs += `<button type="button" class="sg-oct" data-st="${m.id}|oct|${i}">${o > 0 ? '▲' : o < 0 ? '▼' : '·'}</button>`;
    accs += `<button type="button" class="sg-tog acc${d.acc && d.acc[i] ? ' on' : ''}" data-st="${m.id}|acc|${i}" aria-label="Accent pas ${i + 1}"></button>`;
    slides += `<button type="button" class="sg-tog sld${d.slide && d.slide[i] ? ' on' : ''}" data-st="${m.id}|slide|${i}" aria-label="Glissé pas ${i + 1}"></button>`;
    gates += `<button type="button" class="sg-tog${d.gate && d.gate[i] ? ' on' : ''}" data-st="${m.id}|gate|${i}" aria-label="Gate pas ${i + 1}"></button>`;
  }
  return `<div class="mod-knobs small row">${['len', 'transp', 'root'].map((k) => knobHtml(m, k, 'sm')).join('')}<span class="lcd acid-lcd" data-acid-lcd="${m.id}">01 ${NOTE_NAMES[0]}</span></div>
    <div class="sgrid acid" data-grid="${m.id}">
      <div class="sg-line notes"><span class="sg-lab">PITCH</span>${notes}</div>
      <div class="sg-line"><span class="sg-lab">OCT</span>${octs}</div>
      <div class="sg-line"><span class="sg-lab">ACC</span>${accs}</div>
      <div class="sg-line"><span class="sg-lab">SLIDE</span>${slides}</div>
      <div class="sg-line"><span class="sg-lab">GATE</span>${gates}</div>
    </div>`;
}

function mixerBody(m) {
  const r = rack();
  let strips = '';
  for (let c = 1; c <= 8; c++) {
    const src = r.cables.find((x) => x[2] === m.id && x[3] === `in${c}`);
    const sm = src && modById(src[0]);
    const part = sm && sm.part;
    const name = sm ? (part ? PART_LABEL[part] : DEFS[sm.type].title) : '—';
    const col = part ? PART_COLOR[part] : 'var(--mod-ink-2)';
    strips += `<div class="mx-strip${sm ? '' : ' empty'}" style="--c:${col}">
      <span class="mx-name" title="${esc(name)}"><i></i>${c} ${esc(name.slice(0, 6))}</span>
      ${knobHtml(m, `lv${c}`, 'sm', 'dark', 'LVL')}${knobHtml(m, `pan${c}`, 'sm', 'dark', 'PAN')}${knobHtml(m, `snd${c}`, 'sm', 'dark', 'FX')}
      <span class="mx-btns"><button type="button" class="mbtn${m.params[`mu${c}`] >= 0.5 ? ' on' : ''}" data-tog="${m.id}|mu${c}">M</button><button type="button" class="mbtn solo${m.params[`so${c}`] >= 0.5 ? ' on' : ''}" data-tog="${m.id}|so${c}">S</button></span>
      <span class="mtr" data-mx="${m.id}|${c - 1}"><i></i></span>
    </div>`;
  }
  return `<div class="mx-strips">${strips}<div class="mx-strip master">${knobHtml(m, 'master', 'md', 'orange', 'MASTER')}<span class="mtr big" data-mx="${m.id}|m"><i></i></span></div></div>`;
}

function outputBody(m) {
  return `<div class="mod-row center">${knobHtml(m, 'level', 'md', 'orange', 'LEVEL')}</div><div class="out-meters"><span class="mtr" data-outm="${m.id}|0"><i></i></span><svg class="orb" viewBox="0 0 100 100" aria-hidden="true"><g class="orb-g"><circle cx="50" cy="50" r="44"/><ellipse cx="50" cy="50" rx="44" ry="13"/><ellipse cx="50" cy="50" rx="44" ry="29"/><line x1="6" y1="50" x2="94" y2="50"/><ellipse class="orb-m" cx="50" cy="50" rx="44" ry="44"/><ellipse class="orb-m" cx="50" cy="50" rx="31" ry="44"/><ellipse class="orb-m" cx="50" cy="50" rx="16" ry="44"/><ellipse class="orb-m" cx="50" cy="50" rx="2" ry="44"/></g></svg><span class="mtr" data-outm="${m.id}|1"><i></i></span></div>`;
}

function clockBody() {
  return `<div class="lcd clock-lcd"><b data-clock-bpm>${session.bpm}</b> BPM<small data-clock-sw>SWING ${Math.round(session.swing * 100)} %</small></div><div class="clock-leds">${['1/16', '1/8', '1/4', 'BAR'].map((l, i) => `<span class="clk-led" data-clk="${i}"><i></i>${l}</span>`).join('')}</div>`;
}

function moduleBody(m) {
  const ui5 = DEFS[m.type].ui;
  if (ui5 === 'drumgrid') return drumBody(m);
  if (ui5 === 'stepgrid') return stepBody(m);
  if (ui5 === 'acidgrid') return acidBody(m);
  if (ui5 === 'mixer') return mixerBody(m);
  if (ui5 === 'output') return outputBody(m);
  if (ui5 === 'clock') return clockBody(m);
  return genericBody(m);
}

const DARK_TYPES = new Set(['acid', 'acidseq', 'drumseq', 'stepseq', 'kick', 'reverb']);

function moduleHtml(m, idx) {
  const def = DEFS[m.type];
  const part = m.part;
  const tag = part ? `<span class="mod-part" style="--c:${PART_COLOR[part]}">${esc(PART_LABEL[part])}</span>` : '';
  return `<article class="mod mod-t-${m.type}${DARK_TYPES.has(m.type) ? ' mod-dark' : ''}${part && rack().locked.includes(part) ? ' locked' : ''}" data-mod="${m.id}"${part ? ` data-part="${part}"` : ''} style="left:${m.x}px;top:${m.y}px;width:${def.w}px;height:${MOD_H}px">
    <header class="mod-head" data-drag="${m.id}"><span class="mod-brand">M-${pad2(idx + 1)}</span><span class="mod-title">//${esc(def.title.toUpperCase())}_</span>${tag}<span class="mod-led"></span></header>
    <div class="mod-body">${moduleBody(m)}</div>
    ${bayHtml(m)}
    <footer class="mod-foot"><span class="mod-code" aria-hidden="true"></span>MW/SYS · ${esc(m.type.toUpperCase())}</footer>
  </article>`;
}

function worldSize() {
  let w = 1200;
  let h = 700;
  for (const m of rack().modules) {
    w = Math.max(w, m.x + DEFS[m.type].w + 200);
    h = Math.max(h, m.y + MOD_H + 160);
  }
  return [w, h];
}

function applyZoom() {
  const [w, h] = worldSize();
  els.world.style.width = `${w}px`;
  els.world.style.height = `${h}px`;
  els.world.style.transform = `scale(${ui.zoom})`;
  els.sizer.style.width = `${Math.ceil(w * ui.zoom)}px`;
  els.sizer.style.height = `${Math.ceil(h * ui.zoom)}px`;
  els.cables.setAttribute('width', w);
  els.cables.setAttribute('height', h);
  els.cables.setAttribute('viewBox', `0 0 ${w} ${h}`);
  els.zoomReadout.textContent = `${Math.round(ui.zoom * 100)} %`;
}

function renderRack() {
  const r = rack();
  els.modules.innerHTML = r.modules.map((m, i) => moduleHtml(m, i)).join('');
  applyZoom();
  drawCables();
  renderCableList();
}

function rerenderModule(id) {
  const r = rack();
  const idx = r.modules.findIndex((m) => m.id === id);
  const el = els.modules.querySelector(`[data-mod="${CSS.escape(id)}"]`);
  if (idx < 0 || !el) return;
  el.outerHTML = moduleHtml(r.modules[idx], idx);
}

// ---------------------------------------------------------------------------
// Câbles
// ---------------------------------------------------------------------------

const CABLE_COLORS = {
  dark: ['#d8d4c8', '#8f8b82', '#e5372a', '#b9b3a4', '#6d6a63', '#c9c4b6', '#a3281f', '#efece4'],
  light: ['#e5372a', '#2f80c9', '#e0a92b', '#4fa35f', '#9466cf', '#e0703a', '#28a597', '#d14b8f'],
};

let selCable = -1;
let dragCable = null;

function jackPos(modId, key, dir) {
  const el = els.modules.querySelector(`[data-jack="${CSS.escape(`${modId}|${key}|${dir}`)}"] .jk-hole`);
  if (!el) return null;
  const wr = els.world.getBoundingClientRect();
  const jr = el.getBoundingClientRect();
  return [(jr.left + jr.width / 2 - wr.left) / ui.zoom, (jr.top + jr.height / 2 - wr.top) / ui.zoom];
}

function cablePath(p1, p2) {
  const [x1, y1] = p1;
  const [x2, y2] = p2;
  const dx = x2 - x1;
  const dist = Math.hypot(dx, y2 - y1);
  const sag = clamp(dist * 0.3 + 20, 24, 200);
  return `M${x1.toFixed(1)} ${y1.toFixed(1)} C${(x1 + dx * 0.25).toFixed(1)} ${(y1 + sag).toFixed(1)} ${(x2 - dx * 0.25).toFixed(1)} ${(y2 + sag).toFixed(1)} ${x2.toFixed(1)} ${y2.toFixed(1)}`;
}

function drawCables() {
  const r = rack();
  const pal = CABLE_COLORS[ui.theme];
  let html = '';
  r.cables.forEach((c, i) => {
    const p1 = jackPos(c[0], c[1], 'out');
    const p2 = jackPos(c[2], c[3], 'in');
    if (!p1 || !p2) return;
    const d = cablePath(p1, p2);
    const col = pal[(c[4] ?? i) % pal.length];
    html += `<g class="cable${i === selCable ? ' sel' : ''}" data-cable="${i}"><path class="cable-shadow" d="${d}"/><path class="cable-line" d="${d}" style="stroke:${col}"/><path class="cable-hit" d="${d}"/><circle class="cable-end" cx="${p1[0].toFixed(1)}" cy="${p1[1].toFixed(1)}" r="4.5" style="fill:${col}"/><circle class="cable-end" cx="${p2[0].toFixed(1)}" cy="${p2[1].toFixed(1)}" r="4.5" style="fill:${col}"/></g>`;
  });
  if (dragCable && dragCable.p1 && dragCable.p2) {
    html += `<g class="cable dragging"><path class="cable-line" d="${cablePath(dragCable.p1, dragCable.p2)}" style="stroke:${pal[2]}"/></g>`;
  }
  els.cables.innerHTML = html;
  for (const el of $$('.jk', els.modules)) el.classList.remove('patched');
  for (const c of r.cables) {
    const a = els.modules.querySelector(`[data-jack="${CSS.escape(`${c[0]}|${c[1]}|out`)}"]`);
    const b = els.modules.querySelector(`[data-jack="${CSS.escape(`${c[2]}|${c[3]}|in`)}"]`);
    if (a) a.classList.add('patched');
    if (b) b.classList.add('patched');
  }
  els.cablesCount.textContent = String(r.cables.length);
}

function cableLabel(c) {
  const a = modById(c[0]);
  const b = modById(c[2]);
  const ol = a ? (DEFS[a.type].outs.find((o) => o[0] === c[1]) || [, c[1]])[1] : c[1];
  const il = b ? (DEFS[b.type].ins.find((o) => o[0] === c[3]) || [, c[3]])[1] : c[3];
  return `${a ? DEFS[a.type].title.toUpperCase() : '?'} ${ol} → ${b ? DEFS[b.type].title.toUpperCase() : '?'} ${il}`;
}

function renderCableList() {
  const r = rack();
  els.cableList.innerHTML = r.cables.length
    ? r.cables.map((c, i) => `<div class="cl-row${i === selCable ? ' sel' : ''}" data-cl="${i}"><span class="cl-dot" style="background:${CABLE_COLORS[ui.theme][(c[4] ?? i) % 8]}"></span><span class="cl-txt">${esc(cableLabel(c))}</span><button type="button" class="cl-del" data-cldel="${i}" aria-label="Retirer ce câble">✕</button></div>`).join('')
    : '<p class="pane-empty">Aucun câble.</p>';
}

function addCable(a, ak, b, bk) {
  const r = rack();
  if (r.cables.some((c) => c[0] === a && c[1] === ak && c[2] === b && c[3] === bk)) return;
  pushUndo();
  const used = new Set(r.cables.map((c) => c[4]));
  let col = r.cables.length % 8;
  for (let i = 0; i < 8; i++) if (!used.has(i)) {
    col = i;
    break;
  }
  r.cables.push([a, ak, b, bk, col]);
  afterPatch();
  setInspector(`Câble ajouté : ${cableLabel(r.cables[r.cables.length - 1])}.`);
}

function removeCable(i) {
  const r = rack();
  if (i < 0 || i >= r.cables.length) return;
  pushUndo();
  const [c] = r.cables.splice(i, 1);
  selCable = -1;
  afterPatch();
  setInspector(`Câble retiré : ${cableLabel(c)}.`);
}

function afterPatch() {
  syncRack();
  drawCables();
  renderCableList();
  refreshDerived();
  persist();
}

// ---------------------------------------------------------------------------
// Modules : ajout, suppression, duplication
// ---------------------------------------------------------------------------

function newModId(r, type) {
  let n = 0;
  for (const m of r.modules) {
    const k = Number(String(m.id).split('-').pop());
    if (Number.isFinite(k)) n = Math.max(n, k);
  }
  return `${type}-${n + 1}`;
}

function visibleSpot(w) {
  const x = (els.rack.scrollLeft + els.rack.clientWidth / 2) / ui.zoom - w / 2;
  const y = (els.rack.scrollTop + els.rack.clientHeight / 3) / ui.zoom - MOD_H / 3;
  return [Math.max(20, Math.round(x / 10) * 10), Math.max(20, Math.round(y / 10) * 10)];
}

function addModule(type, at = null) {
  const r = rack();
  pushUndo();
  const def = DEFS[type];
  const [x, y] = at || visibleSpot(def.w);
  const m = { id: newModId(r, type), type, part: null, params: defaultParams(type), x, y };
  if (type === 'drumseq') m.data = { steps: Array.from({ length: 6 }, () => Array(16).fill(0)) };
  if (type === 'stepseq') m.data = { note: Array(16).fill(0), vel: Array(16).fill(0.8), gate: Array.from({ length: 16 }, (_, i) => (i % 4 === 0 ? 1 : 0)), rat: Array(16).fill(1) };
  if (type === 'acidseq') m.data = { note: Array(16).fill(0), oct: Array(16).fill(0), acc: Array(16).fill(0), slide: Array(16).fill(0), gate: Array.from({ length: 16 }, (_, i) => (i % 2 === 0 ? 1 : 0)) };
  r.modules.push(m);
  syncRack();
  renderRack();
  persist();
  flashModule(m.id);
  setInspector(`${def.title.toUpperCase()} ajouté — ${def.hint}`);
}

function deleteModule(id) {
  const r = rack();
  const m = modById(id);
  if (!m) return;
  pushUndo();
  r.modules = r.modules.filter((x) => x.id !== id);
  r.cables = r.cables.filter((c) => c[0] !== id && c[2] !== id);
  if (m.part && !r.modules.some((x) => x.part === m.part)) r.parts = r.parts.filter((p) => p !== m.part);
  selCable = -1;
  syncRack();
  renderRack();
  refreshDerived();
  persist();
  setInspector(`${DEFS[m.type].title.toUpperCase()} supprimé.`);
}

function duplicateModule(id) {
  const r = rack();
  const m = modById(id);
  if (!m) return;
  pushUndo();
  const copy = { ...clone(m), id: newModId(r, m.type), x: m.x + 30, y: m.y + 30 };
  r.modules.push(copy);
  syncRack();
  renderRack();
  persist();
  flashModule(copy.id);
}

function flashModule(id) {
  const el = els.modules.querySelector(`[data-mod="${CSS.escape(id)}"]`);
  if (!el) return;
  el.classList.add('flash');
  setTimeout(() => el.classList.remove('flash'), 900);
}

// ---------------------------------------------------------------------------
// Réglages
// ---------------------------------------------------------------------------

function setParam(modId, key, value, opts = {}) {
  const m = modById(modId);
  if (!m) return;
  const d = DEFS[m.type].params[key];
  const v = clamp(value, d.min, d.max);
  m.params[key] = d.step ? Math.round(v / d.step) * d.step : Math.round(v * 10000) / 10000;
  post({ t: 'param', rack: rack().id, mod: modId, key, value: m.params[key] });
  if (!opts.silent) setInspector(`${DEFS[m.type].title.toUpperCase()} · ${d.l} : ${fmtVal(d, m.params[key])}`);
  persist();
}

function updateModuleControls(id) {
  const m = modById(id);
  const el = els.modules.querySelector(`[data-mod="${CSS.escape(id)}"]`);
  if (!m || !el) return;
  for (const k of $$('[data-k]', el)) {
    const key = k.dataset.k.split('|')[1];
    paintKnob(k, DEFS[m.type].params[key], m.params[key]);
  }
}

// ---------------------------------------------------------------------------
// Séquenceurs (grilles)
// ---------------------------------------------------------------------------

function setData(m) {
  post({ t: 'data', rack: rack().id, mod: m.id, data: m.data });
  persist();
}

// ---------------------------------------------------------------------------
// Barre d'outils, parties, racks
// ---------------------------------------------------------------------------

function styleLabel(id) {
  if (id === 'norules') return 'Sans règles';
  if (id === 'any') return 'Tous';
  return STYLE_BY_ID[id] ? STYLE_BY_ID[id].label : id;
}

function renderStyleChips() {
  const list = [['any', 'Tous'], ['norules', 'Sans règles'], ...STYLES.map((s) => [s.id, s.label])];
  els.styleChips.innerHTML = list.map(([id, l]) => `<button type="button" class="chip${ui.styleId === id ? ' on' : ''}" data-style="${id}" aria-pressed="${ui.styleId === id}">${esc(l)}</button>`).join('');
  els.randomLabel.textContent = ui.styleId === 'any' ? 'Aléatoire' : `Aléatoire ${styleLabel(ui.styleId).toLowerCase()}`;
}

function renderPartChips() {
  const r = rack();
  els.partChips.innerHTML = PARTS.map(([id, l]) => {
    const on = r.parts.includes(id);
    const lk = r.locked.includes(id);
    return `<span class="part-chip${on ? ' on' : ''}${lk ? ' locked' : ''}" style="--c:${PART_COLOR[id]}"><button type="button" class="pc-main" data-part-toggle="${id}" aria-pressed="${on}" title="${on ? 'Retirer' : 'Ajouter'} la partie ${l}"><i></i>${esc(l)}</button><button type="button" class="pc-lock" data-part-lock="${id}" aria-pressed="${lk}" title="${lk ? 'Déverrouiller' : 'Verrouiller'} ${l} (protégé des changements)"><svg class="ic"><use href="#i-lock"/></svg></button></span>`;
  }).join('');
}

function rackLabel(r, i) {
  return r.name || `Rack ${i + 1}`;
}

function renderRackTabs() {
  els.rackTabs.innerHTML = session.racks.map((r, i) => `<div class="rtab${i === session.active ? ' active' : ''}${r.on ? '' : ' off'}${r.solo ? ' solo' : ''}" role="tab" aria-selected="${i === session.active}" data-rtab="${i}">
    <span class="rtab-name">${esc(rackLabel(r, i))}</span><span class="rtab-style">${esc(styleLabel(r.styleId))}</span>
    <span class="rtab-meter" aria-hidden="true"><i></i></span>
    <button type="button" class="rtab-btn" data-rpower="${i}" title="Allumer / éteindre ce rack" aria-pressed="${r.on}">⏻</button>
    <button type="button" class="rtab-btn" data-rsolo="${i}" title="Solo" aria-pressed="${r.solo}">S</button>
    ${session.racks.length > 1 ? `<button type="button" class="rtab-x" data-rclose="${i}" title="Fermer ce rack" aria-label="Fermer">✕</button>` : ''}
  </div>`).join('');
  els.rackAdd.disabled = session.racks.length >= MAX_RACKS;
  els.rackId.textContent = pad2(session.active + 1);
}

function renderRackMixer() {
  els.rackMixer.innerHTML = session.racks.map((r, i) => `<div class="rm-ch${i === session.active ? ' active' : ''}" data-rm="${i}">
      <div class="rm-head"><b>${esc(rackLabel(r, i))}</b><small>${esc(styleLabel(r.styleId))} · ${r.modules.length} modules</small></div>
      <div class="rm-body">
        <div class="rm-parts">${r.parts.map((p) => `<span class="rm-part" style="--c:${PART_COLOR[p]}">${esc(PART_LABEL[p])}</span>`).join('') || '<span class="rm-part empty">vide</span>'}</div>
        <div class="rm-fader"><input type="range" min="0" max="1.5" step="0.01" value="${r.gain}" data-rgain="${i}" aria-label="Niveau de ${esc(rackLabel(r, i))}"><span class="rm-db">${r.gain > 0.001 ? (20 * Math.log10(r.gain)).toFixed(1) : '−∞'} dB</span></div>
        <span class="mtr rm-mtr" data-rmeter="${i}"><i></i></span>
      </div>
      <div class="rm-btns"><button type="button" class="mbtn${r.on ? ' on' : ''}" data-rpower="${i}">⏻</button><button type="button" class="mbtn solo${r.solo ? ' on' : ''}" data-rsolo="${i}">S</button></div>
    </div>`).join('') + `<button type="button" class="rm-add" data-act="rack-add" ${session.racks.length >= MAX_RACKS ? 'disabled' : ''}>+ rack</button>`;
}

function keyLabel(r = rack()) {
  const scale = (SCALES[r.scale] || SCALES[0])[0];
  return `${NOTE_NAMES[((r.root % 12) + 12) % 12]} ${scale}`;
}

function refreshDerived() {
  const r = rack();
  els.keyTag.textContent = keyLabel(r);
  const nMod = r.modules.length;
  const stars = clamp(Math.round(nMod / 8), 1, 5);
  els.rating.innerHTML = '★'.repeat(stars) + '<i>' + '★'.repeat(5 - stars) + '</i>';
  els.rating.title = `${nMod} modules, ${r.cables.length} câbles`;
  renderPartChips();
  renderRackTabs();
  renderRackMixer();
  decor.renderTicker();
}

function renderAll() {
  renderStyleChips();
  renderRack();
  refreshDerived();
  syncTempo();
  syncAmount();
}

function syncTempo() {
  els.bpm.value = String(session.bpm);
  for (const el of $$('[data-clock-bpm]')) el.textContent = String(session.bpm);
  for (const el of $$('[data-clock-sw]')) el.textContent = `SWING ${Math.round(session.swing * 100)} %`;
}

function syncAmount() {
  for (const b of $$('[data-amount]', els.amount)) b.setAttribute('aria-pressed', String(Number(b.dataset.amount) === ui.amount));
}

function syncTransport() {
  els.play.classList.toggle('is-playing', audio.playing);
  els.play.innerHTML = `<svg class="ic"><use href="#i-${audio.playing ? 'pause' : 'play'}"/></svg>`;
  els.play.setAttribute('aria-label', audio.playing ? 'Arrêter' : 'Lire');
  els.workspace.classList.toggle('live', audio.playing);
  setStatus(audio.playing ? 'LECTURE' : 'PRÊT', audio.playing ? 'play' : '');
}

// ---------------------------------------------------------------------------
// Actions
// ---------------------------------------------------------------------------

function doRandom() {
  pushUndo();
  const old = rack();
  const r = makeRack(ui.styleId, newSeed(), old);
  session.racks[session.active] = r;
  session.bpm = r.bpm;
  session.swing = r.swing;
  post({ t: 'bpm', v: session.bpm });
  post({ t: 'swing', v: session.swing });
  selCable = -1;
  syncRack(r);
  renderAll();
  fitView();
  persist();
  toast(`${styleLabel(r.styleId)} · ${r.modules.length} modules · ${r.cables.length} câbles · ${session.bpm} BPM`);
}

function doVariation() {
  pushUndo();
  const r = rack();
  variation(r, ui.amount, newSeed(), r.locked);
  syncRack(r);
  renderRack();
  persist();
  toast(`Variation ${ui.amount < 0.2 ? 'subtile' : ui.amount < 0.5 ? 'moyenne' : 'sauvage'}.`);
}

function doKnobs() {
  pushUndo();
  const r = rack();
  randomKnobs(r, newSeed(), r.locked);
  syncRack(r);
  renderRack();
  persist();
  toast('Réglages relancés.');
}

function doClear() {
  pushUndo();
  const r = rack();
  const keep = r.modules.filter((m) => ['clock', 'mixer', 'output'].includes(m.type) && !m.part);
  const ids = new Set(keep.map((m) => m.id));
  r.modules = keep;
  r.cables = r.cables.filter((c) => ids.has(c[0]) && ids.has(c[2]));
  const mixer = keep.find((m) => m.type === 'mixer');
  const out = keep.find((m) => m.type === 'output');
  if (mixer && out && !r.cables.some((c) => c[2] === out.id)) r.cables.push([mixer.id, 'l', out.id, 'l', 0], [mixer.id, 'r', out.id, 'r', 1]);
  r.parts = [];
  autoLayout(r);
  syncRack(r);
  renderAll();
  persist();
  toast('Rack vidé : horloge, mélangeur et sortie gardés.');
}

function togglePart(part) {
  const r = rack();
  if (r.locked.includes(part)) {
    toast(`${PART_LABEL[part]} est verrouillé.`);
    return;
  }
  pushUndo();
  if (r.parts.includes(part)) {
    removePart(r, part);
    toast(`${PART_LABEL[part]} retiré.`);
  } else {
    if (!r.modules.some((m) => m.type === 'mixer' && !m.part)) {
      toast('Il faut un mélangeur MIX 8 dans le rack pour ajouter une partie.');
      undoStack.pop();
      return;
    }
    if (!addPart(r, part)) {
      toast('Plus de voie libre sur le mélangeur (8 parties au maximum).');
      undoStack.pop();
      return;
    }
    toast(`${PART_LABEL[part]} ajouté.`);
  }
  autoLayout(r);
  colorCables(r);
  syncRack(r);
  renderRack();
  refreshDerived();
  persist();
}

function toggleLock(part) {
  const r = rack();
  pushUndo();
  if (r.locked.includes(part)) r.locked = r.locked.filter((p) => p !== part);
  else r.locked.push(part);
  renderPartChips();
  for (const el of $$(`.mod[data-part="${part}"]`, els.modules)) el.classList.toggle('locked', r.locked.includes(part));
  persist();
}

function switchRack(i) {
  if (i === session.active || !session.racks[i]) return;
  session.active = i;
  selCable = -1;
  renderAll();
  persist();
}

function addRack() {
  if (session.racks.length >= MAX_RACKS) return;
  pushUndo();
  const r = makeRack(ui.styleId);
  session.racks.push(r);
  session.active = session.racks.length - 1;
  syncEngineAll();
  renderAll();
  fitView();
  persist();
  toast(`Rack ${session.racks.length} ajouté (${styleLabel(r.styleId)}).`);
}

function closeRack(i) {
  if (session.racks.length <= 1) return;
  pushUndo();
  session.racks.splice(i, 1);
  session.active = clamp(session.active >= i ? session.active - 1 : session.active, 0, session.racks.length - 1);
  syncEngineAll();
  renderAll();
  persist();
}

function setRackFlag(i, key) {
  const r = session.racks[i];
  if (!r) return;
  r[key] = !r[key];
  post({ t: 'rack', id: r.id, [key]: r[key] });
  renderRackTabs();
  renderRackMixer();
  persist();
}

// ---------------------------------------------------------------------------
// Export WAV et projet
// ---------------------------------------------------------------------------

function encodeWav24(buffer) {
  const ch = buffer.numberOfChannels;
  const len = buffer.length;
  const sr = buffer.sampleRate;
  const data = new ArrayBuffer(44 + len * ch * 3);
  const v = new DataView(data);
  const w = (o, s) => {
    for (let i = 0; i < s.length; i++) v.setUint8(o + i, s.charCodeAt(i));
  };
  w(0, 'RIFF');
  v.setUint32(4, 36 + len * ch * 3, true);
  w(8, 'WAVE');
  w(12, 'fmt ');
  v.setUint32(16, 16, true);
  v.setUint16(20, 1, true);
  v.setUint16(22, ch, true);
  v.setUint32(24, sr, true);
  v.setUint32(28, sr * ch * 3, true);
  v.setUint16(32, ch * 3, true);
  v.setUint16(34, 24, true);
  w(36, 'data');
  v.setUint32(40, len * ch * 3, true);
  const chans = Array.from({ length: ch }, (_, c) => buffer.getChannelData(c));
  let o = 44;
  for (let i = 0; i < len; i++) {
    for (let c = 0; c < ch; c++) {
      const s = Math.round(clamp(chans[c][i], -1, 1) * 8388607);
      v.setUint8(o, s & 255);
      v.setUint8(o + 1, (s >> 8) & 255);
      v.setUint8(o + 2, (s >> 16) & 255);
      o += 3;
    }
  }
  return new Blob([data], { type: 'audio/wav' });
}

function download(blob, name) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 4000);
}

async function exportWav() {
  setStatus('RENDU WAV…', 'busy');
  toast(`Rendu de ${BARS} mesures…`, 2000);
  try {
    const sr = 48000;
    const seconds = (BARS * 16 * 60) / session.bpm / 4 + 2.5;
    const ctx = new OfflineAudioContext(2, Math.round(sr * seconds), sr);
    await ctx.audioWorklet.addModule('engine/worklet.js');
    const node = new AudioWorkletNode(ctx, 'mw-engine', {
      numberOfInputs: 0, numberOfOutputs: 1, outputChannelCount: [2],
      processorOptions: { offline: true, autoplay: true, state: { bpm: session.bpm, swing: session.swing, master: session.master, racks: session.racks.map(engineSpec) } },
    });
    node.connect(ctx.destination);
    const buf = await ctx.startRendering();
    const r = rack();
    download(encodeWav24(buf), `modulawrecked-${r.styleId}-${r.seed.toString(16).padStart(8, '0')}.wav`);
    toast('WAV 24 bits enregistré.');
  } catch (err) {
    console.error(err);
    toast('Export impossible : ' + err.message, 5000);
  }
  setStatus(audio.playing ? 'LECTURE' : 'PRÊT', audio.playing ? 'play' : '');
}

function saveProject() {
  const blob = new Blob([JSON.stringify({ app: 'modulawrecked', version: VERSION, session }, null, 1)], { type: 'application/json' });
  download(blob, `modulawrecked-session-${new Date().toISOString().slice(0, 10)}.json`);
}

function openProject(file) {
  const reader = new FileReader();
  reader.onload = () => {
    try {
      const j = JSON.parse(reader.result);
      const s = j.session || j;
      if (s.v !== 5 || !Array.isArray(s.racks)) throw new Error('fichier de session v5 attendu');
      pushUndo();
      for (const r of s.racks) sanitizeRack(r);
      s.active = clamp(s.active | 0, 0, s.racks.length - 1);
      session = s;
      syncEngineAll();
      renderAll();
      fitView();
      persist();
      toast('Session ouverte.');
    } catch (err) {
      toast('Fichier illisible : ' + err.message, 4000);
    }
  };
  reader.readAsText(file);
}

// ---------------------------------------------------------------------------
// Vue : zoom, ajustement, bibliothèque
// ---------------------------------------------------------------------------

function setZoom(z, cx = null, cy = null) {
  const old = ui.zoom;
  ui.zoom = clamp(z, 0.3, 1.6);
  const rx = cx ?? els.rack.clientWidth / 2;
  const ry = cy ?? els.rack.clientHeight / 2;
  const wx = (els.rack.scrollLeft + rx) / old;
  const wy = (els.rack.scrollTop + ry) / old;
  applyZoom();
  els.rack.scrollLeft = wx * ui.zoom - rx;
  els.rack.scrollTop = wy * ui.zoom - ry;
  drawCables();
  decor.updateRulers();
  saveUi();
}

function fitView() {
  const [w, h] = worldSize();
  const fitW = els.rack.clientWidth / (w - 150);
  const fitH = els.rack.clientHeight / (h - 100);
  // Ajusté en largeur ; la hauteur défile si besoin, sans descendre sous 55 %.
  const z = clamp(fitH > 0.75 ? Math.min(fitW, fitH) : fitW, 0.35, 1);
  ui.zoom = Math.floor(z * 100) / 100;
  applyZoom();
  els.rack.scrollLeft = 0;
  els.rack.scrollTop = 0;
  drawCables();
  decor.updateRulers();
  saveUi();
}

function openBrowser(cat) {
  const label = (CATS.find((c) => c[0] === cat) || [, 'Modules'])[1];
  els.browserTitle.textContent = label;
  els.browserList.innerHTML = Object.entries(DEFS)
    .filter(([, d]) => d.cat === cat)
    .map(([type, d]) => `<button type="button" class="br-item" data-add="${type}"><b>${esc(d.title.toUpperCase())}</b><span>${esc(d.hint)}</span></button>`)
    .join('');
  els.browser.hidden = false;
  for (const b of $$('.rail-btn[data-cat]')) b.classList.toggle('on', b.dataset.cat === cat);
}

function closeBrowser() {
  els.browser.hidden = true;
  for (const b of $$('.rail-btn[data-cat]')) b.classList.remove('on');
}

function setDock(tab) {
  ui.dock = tab;
  for (const b of $$('.dock-tab')) b.setAttribute('aria-selected', String(b.dataset.tab === tab));
  for (const p of $$('.pane')) p.classList.toggle('active', p.dataset.pane === tab);
  els.dock.classList.toggle('collapsed', !ui.dockOpen);
  saveUi();
}

function applyTheme() {
  document.documentElement.dataset.theme = ui.theme;
  drawCables();
  renderCableList();
}

// ---------------------------------------------------------------------------
// Infobulles
// ---------------------------------------------------------------------------

function showTip(el, text) {
  if (!els.tip || !text) return;
  els.tip.textContent = text;
  const r = el.getBoundingClientRect();
  els.tip.style.left = `${Math.round(r.left + r.width / 2)}px`;
  els.tip.style.top = `${Math.round(r.top - 8)}px`;
  els.tip.classList.add('show');
}

function hideTip() {
  if (els.tip) els.tip.classList.remove('show');
}

function hintFor(target) {
  const kn = target.closest('[data-k]');
  if (kn) {
    const [id, key] = kn.dataset.k.split('|');
    const m = modById(id);
    if (!m) return '';
    const d = DEFS[m.type].params[key];
    return `${DEFS[m.type].title.toUpperCase()} · ${d.l} : ${fmtVal(d, m.params[key])}`;
  }
  const jk = target.closest('[data-jack]');
  if (jk) {
    const [id, key, dir] = jk.dataset.jack.split('|');
    const m = modById(id);
    if (!m) return '';
    const list = DEFS[m.type][dir === 'in' ? 'ins' : 'outs'];
    const label = (list.find((x) => x[0] === key) || [, key])[1];
    const linked = rack().cables.filter((c) => (dir === 'out' ? c[0] === id && c[1] === key : c[2] === id && c[3] === key));
    const to = linked.map((c) => {
      const o = modById(dir === 'out' ? c[2] : c[0]);
      return o ? `${DEFS[o.type].title.toUpperCase()} ${dir === 'out' ? c[3] : c[1]}` : '';
    });
    return `${DEFS[m.type].title.toUpperCase()} · ${dir === 'in' ? 'entrée' : 'sortie'} ${label}${to.length ? ` ↔ ${to.join(', ')}` : ' — libre'}`;
  }
  const head = target.closest('.mod-head');
  if (head) {
    const m = modById(head.dataset.drag);
    return m ? `${DEFS[m.type].title.toUpperCase()} — ${DEFS[m.type].hint}` : '';
  }
  return '';
}

// ---------------------------------------------------------------------------
// Interactions du rack
// ---------------------------------------------------------------------------

let knobDrag = null;
let modDrag = null;
let panDrag = null;
let barDrag = null;

// Un câble passe souvent au-dessus d'une prise ou d'un bouton : on vise ce qu'il y a dessous.
const UNDER = '[data-jack], [data-k], [data-dg], [data-st], [data-sg], [data-tog], [data-enum] button, .mod-head, .mbtn';
function realTarget(e) {
  const t = e.target;
  if (!t.closest || !t.closest('.cable-hit')) return t;
  const list = document.elementsFromPoint(e.clientX, e.clientY);
  return list.find((el) => el.closest && !el.closest('#cables') && el.closest(UNDER)) || t;
}

function jackAt(x, y) {
  for (const el of document.elementsFromPoint(x, y)) {
    const jk = el.closest && el.closest('[data-jack]');
    if (jk) return jk;
  }
  return null;
}

function worldPoint(e) {
  const wr = els.world.getBoundingClientRect();
  return [(e.clientX - wr.left) / ui.zoom, (e.clientY - wr.top) / ui.zoom];
}

function onPointerDown(e) {
  if (e.button === 2) return;
  hideCtx();
  const t = realTarget(e);
  const kn = t.closest('[data-k]');
  if (kn) {
    const [id, key] = kn.dataset.k.split('|');
    const m = modById(id);
    if (!m) return;
    e.preventDefault();
    pushUndo();
    knobDrag = { el: kn, id, key, startY: e.clientY, startN: toNorm(DEFS[m.type].params[key], m.params[key]), moved: false };
    kn.setPointerCapture(e.pointerId);
    kn.classList.add('active');
    return;
  }
  const jk = t.closest('[data-jack]');
  if (jk) {
    e.preventDefault();
    const [id, key, dir] = jk.dataset.jack.split('|');
    const r = rack();
    if (dir === 'in') {
      // Tirer depuis une entrée déjà branchée : on décroche le dernier câble.
      const idx = r.cables.map((c, i) => [c, i]).filter(([c]) => c[2] === id && c[3] === key).map(([, i]) => i).pop();
      if (idx !== undefined) {
        const c = r.cables[idx];
        pushUndo();
        r.cables.splice(idx, 1);
        syncRack();
        dragCable = { from: [c[0], c[1], 'out'], p1: jackPos(c[0], c[1], 'out'), p2: worldPoint(e), detached: true };
      } else dragCable = { from: [id, key, 'in'], p1: jackPos(id, key, 'in'), p2: worldPoint(e) };
    } else dragCable = { from: [id, key, 'out'], p1: jackPos(id, key, 'out'), p2: worldPoint(e) };
    dragCable.startX = e.clientX;
    dragCable.startY = e.clientY;
    els.workspace.classList.add('patching');
    drawCables();
    return;
  }
  const dg = t.closest('[data-dg]');
  if (dg) {
    const [id, tr, i] = dg.dataset.dg.split('|');
    const m = modById(id);
    if (!m) return;
    pushUndo();
    const row = m.data.steps[Number(tr)];
    row[Number(i)] = (row[Number(i)] + 1) % 3;
    dg.className = `dg-cell v${row[Number(i)]}${Number(i) % 4 === 0 ? ' beat' : ''}`;
    setData(m);
    return;
  }
  const st = t.closest('[data-st]');
  if (st) {
    const [id, key, i] = st.dataset.st.split('|');
    const m = modById(id);
    if (!m) return;
    pushUndo();
    const arr = m.data[key];
    const k = Number(i);
    if (key === 'rat') arr[k] = (arr[k] % 4) + 1;
    else if (key === 'oct') arr[k] = arr[k] >= 1 ? -1 : arr[k] + 1;
    else arr[k] = arr[k] ? 0 : 1;
    setData(m);
    rerenderModule(id);
    drawCables();
    return;
  }
  const sg = t.closest('[data-sg]');
  if (sg) {
    const [id, key, i] = sg.dataset.sg.split('|');
    const m = modById(id);
    if (!m) return;
    e.preventDefault();
    pushUndo();
    barDrag = { el: sg, id, key, i: Number(i), startY: e.clientY, start: m.data[key][Number(i)] };
    sg.setPointerCapture(e.pointerId);
    return;
  }
  const head = t.closest('[data-drag]');
  if (head && ui.tool === 'select') {
    const m = modById(head.dataset.drag);
    if (!m) return;
    e.preventDefault();
    modDrag = { id: m.id, sx: e.clientX, sy: e.clientY, x0: m.x, y0: m.y, moved: false, el: head.closest('.mod') };
    head.setPointerCapture(e.pointerId);
    return;
  }
  const cableHit = t.closest('[data-cable]');
  if (cableHit) {
    selCable = Number(cableHit.dataset.cable);
    drawCables();
    renderCableList();
    setInspector(`Câble choisi : ${cableLabel(rack().cables[selCable])} — Suppr pour le retirer.`);
    return;
  }
  if (t.closest('button, input, .mod')) return;
  if (t.closest('#rack')) {
    if (selCable >= 0) {
      selCable = -1;
      drawCables();
      renderCableList();
    }
    panDrag = { sx: e.clientX, sy: e.clientY, l: els.rack.scrollLeft, t: els.rack.scrollTop };
    els.rack.classList.add('panning');
  }
}

function onPointerMove(e) {
  if (knobDrag) {
    const m = modById(knobDrag.id);
    const d = DEFS[m.type].params[knobDrag.key];
    const range = e.shiftKey ? 900 : 180;
    const n = clamp(knobDrag.startN + (knobDrag.startY - e.clientY) / range, 0, 1);
    knobDrag.moved = true;
    setParam(knobDrag.id, knobDrag.key, fromNorm(d, n));
    paintKnob(knobDrag.el, d, m.params[knobDrag.key]);
    showTip(knobDrag.el, `${d.l} : ${fmtVal(d, m.params[knobDrag.key])}`);
    return;
  }
  if (barDrag) {
    const m = modById(barDrag.id);
    const dy = (barDrag.startY - e.clientY) / 6;
    if (barDrag.key === 'vel') m.data.vel[barDrag.i] = clamp(Math.round((barDrag.start + dy / 20) * 100) / 100, 0.05, 1);
    else m.data.note[barDrag.i] = clamp(Math.round(barDrag.start + dy), -12, 24);
    const v = m.data[barDrag.key][barDrag.i];
    const h = barDrag.key === 'vel' ? v : clamp((v + 12 * (m.data.oct ? m.data.oct[barDrag.i] : 0) + 12) / 36, 0.04, 1);
    const bar = barDrag.el.querySelector('i');
    if (bar) bar.style.height = `${(h * 100).toFixed(0)}%`;
    showTip(barDrag.el, barDrag.key === 'vel' ? `Vélocité ${Math.round(v * 100)}` : `Note ${v > 0 ? '+' : ''}${v} demi-tons`);
    setData(m);
    return;
  }
  if (modDrag) {
    const dx = (e.clientX - modDrag.sx) / ui.zoom;
    const dy = (e.clientY - modDrag.sy) / ui.zoom;
    if (Math.abs(dx) + Math.abs(dy) > 2) modDrag.moved = true;
    const m = modById(modDrag.id);
    m.x = Math.max(0, Math.round((modDrag.x0 + dx) / 10) * 10);
    m.y = Math.max(0, Math.round((modDrag.y0 + dy) / 10) * 10);
    modDrag.el.style.left = `${m.x}px`;
    modDrag.el.style.top = `${m.y}px`;
    drawCables();
    return;
  }
  if (dragCable) {
    dragCable.p2 = worldPoint(e);
    const jk = jackAt(e.clientX, e.clientY);
    for (const el of $$('.jk.target', els.modules)) el.classList.remove('target');
    if (jk) {
      const dir = jk.dataset.jack.split('|')[2];
      if (dir !== dragCable.from[2]) jk.classList.add('target');
    }
    drawCables();
    return;
  }
  if (panDrag) {
    els.rack.scrollLeft = panDrag.l - (e.clientX - panDrag.sx);
    els.rack.scrollTop = panDrag.t - (e.clientY - panDrag.sy);
    return;
  }
  const [x, y] = worldPoint(e);
  if (els.coords && e.target.closest && e.target.closest('#rack')) els.coords.textContent = `X ${String(Math.max(0, Math.round(x))).padStart(4, '0')} · Y ${String(Math.max(0, Math.round(y))).padStart(4, '0')}`;
}

function onPointerUp(e) {
  if (knobDrag) {
    knobDrag.el.classList.remove('active');
    if (!knobDrag.moved) undoStack.pop();
    knobDrag = null;
    hideTip();
    return;
  }
  if (barDrag) {
    barDrag = null;
    hideTip();
    return;
  }
  if (modDrag) {
    if (modDrag.moved) {
      applyZoom();
      drawCables();
      persist();
    }
    modDrag = null;
    return;
  }
  if (dragCable) {
    const jk = jackAt(e.clientX, e.clientY);
    const from = dragCable.from;
    const detached = dragCable.detached;
    const clickOnly = Math.hypot(e.clientX - dragCable.startX, e.clientY - dragCable.startY) < 4;
    dragCable = null;
    els.workspace.classList.remove('patching');
    for (const el of $$('.jk.target', els.modules)) el.classList.remove('target');
    if (jk) {
      const [id, key, dir] = jk.dataset.jack.split('|');
      if (dir !== from[2]) {
        if (detached) undoStack.pop();
        const [a, ak, b, bk] = from[2] === 'out' ? [from[0], from[1], id, key] : [id, key, from[0], from[1]];
        addCable(a, ak, b, bk);
        return;
      }
    }
    if (detached) {
      afterPatch();
      if (clickOnly) setInspector('Câble décroché.');
    } else drawCables();
    return;
  }
  if (panDrag) {
    panDrag = null;
    els.rack.classList.remove('panning');
  }
}

function onClick(e) {
  const t = realTarget(e);
  const en = t.closest('[data-enum]');
  if (en && (t.closest('[data-ev]') || t.closest('[data-step]'))) {
    const [id, key] = en.dataset.enum.split('|');
    const m = modById(id);
    const d = DEFS[m.type].params[key];
    pushUndo();
    let v;
    if (t.closest('[data-ev]')) v = Number(t.closest('[data-ev]').dataset.ev);
    else v = (Math.round(m.params[key]) + Number(t.closest('[data-step]').dataset.step) + d.opts.length) % d.opts.length;
    setParam(id, key, v);
    const name = en.querySelector('.mm-name');
    if (name) name.textContent = d.opts[v];
    for (const b of $$('[data-ev]', en)) b.classList.toggle('on', Number(b.dataset.ev) === v);
    return;
  }
  const tog = t.closest('[data-tog]');
  if (tog) {
    const [id, key] = tog.dataset.tog.split('|');
    const m = modById(id);
    pushUndo();
    setParam(id, key, m.params[key] >= 0.5 ? 0 : 1);
    tog.classList.toggle('on', m.params[key] >= 0.5);
    return;
  }
  const style = t.closest('[data-style]');
  if (style) {
    ui.styleId = style.dataset.style;
    renderStyleChips();
    saveUi();
    return;
  }
  const pt = t.closest('[data-part-toggle]');
  if (pt) return togglePart(pt.dataset.partToggle);
  const pl = t.closest('[data-part-lock]');
  if (pl) return toggleLock(pl.dataset.partLock);
  const rp = t.closest('[data-rpower]');
  if (rp) return setRackFlag(Number(rp.dataset.rpower), 'on');
  const rs = t.closest('[data-rsolo]');
  if (rs) return setRackFlag(Number(rs.dataset.rsolo), 'solo');
  const rc = t.closest('[data-rclose]');
  if (rc) return closeRack(Number(rc.dataset.rclose));
  const rtab = t.closest('[data-rtab]');
  if (rtab) return switchRack(Number(rtab.dataset.rtab));
  const rm = t.closest('[data-rm]');
  if (rm && !t.closest('input')) return switchRack(Number(rm.dataset.rm));
  const add = t.closest('[data-add]');
  if (add) {
    addModule(add.dataset.add);
    closeBrowser();
    return;
  }
  const cat = t.closest('[data-cat]');
  if (cat) {
    if (!els.browser.hidden && cat.classList.contains('on')) closeBrowser();
    else openBrowser(cat.dataset.cat);
    return;
  }
  const view = t.closest('[data-view]');
  if (view) {
    if (view.dataset.view === 'rack') fitView();
    else {
      ui.dockOpen = true;
      setDock(view.dataset.view);
    }
    return;
  }
  const dt = t.closest('.dock-tab');
  if (dt) {
    ui.dockOpen = true;
    setDock(dt.dataset.tab);
    return;
  }
  const cl = t.closest('[data-cldel]');
  if (cl) return removeCable(Number(cl.dataset.cldel));
  const clr = t.closest('[data-cl]');
  if (clr) {
    selCable = Number(clr.dataset.cl);
    drawCables();
    renderCableList();
    return;
  }
  const am = t.closest('[data-amount]');
  if (am) {
    ui.amount = Number(am.dataset.amount);
    syncAmount();
    saveUi();
    return;
  }
  const z = t.closest('[data-zoom]');
  if (z) {
    const k = z.dataset.zoom;
    if (k === 'in') setZoom(ui.zoom * 1.15);
    else if (k === 'out') setZoom(ui.zoom / 1.15);
    else if (k === 'reset') setZoom(1);
    else fitView();
    return;
  }
  const tool = t.closest('[data-tool]');
  if (tool) {
    ui.tool = tool.dataset.tool;
    for (const b of $$('[data-tool]')) b.setAttribute('aria-pressed', String(b.dataset.tool === ui.tool));
    els.rack.classList.toggle('tool-hand', ui.tool === 'hand');
    return;
  }
  const act = t.closest('[data-act]');
  if (act) {
    const a = act.dataset.act;
    if (a === 'export-wav') exportWav();
    else if (a === 'save-project') saveProject();
    else if (a === 'open-project') els.fileInput.click();
    else if (a === 'rack-add') addRack();
    return;
  }
  const ctx = t.closest('[data-ctx]');
  if (ctx) {
    const [action, id] = ctx.dataset.ctx.split('|');
    hideCtx();
    if (action === 'del') deleteModule(id);
    else if (action === 'dup') duplicateModule(id);
    else if (action === 'rnd') {
      pushUndo();
      randomKnobs({ modules: [modById(id)] }, newSeed());
      syncRack();
      rerenderModule(id);
      drawCables();
      persist();
    } else if (action === 'reset') {
      pushUndo();
      const m = modById(id);
      m.params = defaultParams(m.type);
      syncRack();
      rerenderModule(id);
      drawCables();
      persist();
    }
  }
}

function onDblClick(e) {
  const tg = realTarget(e);
  const kn = tg.closest('[data-k]');
  if (kn) {
    const [id, key] = kn.dataset.k.split('|');
    const m = modById(id);
    const d = DEFS[m.type].params[key];
    pushUndo();
    setParam(id, key, d.def);
    paintKnob(kn, d, m.params[key]);
    return;
  }
  const jk = tg.closest('[data-jack]');
  if (jk) {
    const [id, key, dir] = jk.dataset.jack.split('|');
    const r = rack();
    const keep = r.cables.filter((c) => !(dir === 'out' ? c[0] === id && c[1] === key : c[2] === id && c[3] === key));
    if (keep.length !== r.cables.length) {
      pushUndo();
      r.cables = keep;
      afterPatch();
      setInspector('Câbles de la prise retirés.');
    }
  }
}

function onWheel(e) {
  const kn = realTarget(e).closest('[data-k]');
  if (kn) {
    e.preventDefault();
    const [id, key] = kn.dataset.k.split('|');
    const m = modById(id);
    const d = DEFS[m.type].params[key];
    const step = d.step ? Math.sign(-e.deltaY) * d.step : null;
    const v = step ? m.params[key] + step : fromNorm(d, toNorm(d, m.params[key]) - Math.sign(e.deltaY) * (e.shiftKey ? 0.005 : 0.03));
    setParam(id, key, v);
    paintKnob(kn, d, m.params[key]);
    return;
  }
  if (e.ctrlKey || e.metaKey) {
    e.preventDefault();
    const r = els.rack.getBoundingClientRect();
    setZoom(ui.zoom * (e.deltaY < 0 ? 1.08 : 1 / 1.08), e.clientX - r.left, e.clientY - r.top);
  }
}

function onContextMenu(e) {
  const mod = e.target.closest('.mod');
  if (!mod || !els.ctxMenu) return;
  e.preventDefault();
  const id = mod.dataset.mod;
  const m = modById(id);
  els.ctxMenu.innerHTML = `<div class="ctx-title">${esc(DEFS[m.type].title.toUpperCase())}</div>
    <button type="button" data-ctx="rnd|${id}">Réglages aléatoires</button>
    <button type="button" data-ctx="reset|${id}">Réglages par défaut</button>
    <button type="button" data-ctx="dup|${id}">Dupliquer</button>
    <button type="button" class="danger" data-ctx="del|${id}">Supprimer</button>`;
  els.ctxMenu.style.left = `${Math.min(e.clientX, innerWidth - 200)}px`;
  els.ctxMenu.style.top = `${Math.min(e.clientY, innerHeight - 170)}px`;
  els.ctxMenu.hidden = false;
}

function hideCtx() {
  if (els.ctxMenu) els.ctxMenu.hidden = true;
}

function onKey(e) {
  if (e.target.closest && e.target.closest('input, textarea, select')) return;
  const mod = e.ctrlKey || e.metaKey;
  const k = e.key.toLowerCase();
  if (mod && k === 's') {
    e.preventDefault();
    exportWav();
    return;
  }
  if (mod && k === 'z') {
    e.preventDefault();
    undo();
    return;
  }
  if (mod || e.altKey) return;
  const kn = e.target.closest && e.target.closest('[data-k]');
  if (kn && (k === 'arrowup' || k === 'arrowdown')) {
    e.preventDefault();
    const [id, key] = kn.dataset.k.split('|');
    const m = modById(id);
    const d = DEFS[m.type].params[key];
    const v = d.step ? m.params[key] + (k === 'arrowup' ? d.step : -d.step) : fromNorm(d, toNorm(d, m.params[key]) + (k === 'arrowup' ? 0.02 : -0.02));
    setParam(id, key, v);
    paintKnob(kn, d, m.params[key]);
    return;
  }
  if (k === ' ') {
    e.preventDefault();
    togglePlay();
  } else if (k === 'r') doRandom();
  else if (k === 'v') doVariation();
  else if (k === 'k') doKnobs();
  else if (k === 'z') undo();
  else if (k === 'delete' || k === 'backspace') {
    if (selCable >= 0) removeCable(selCable);
  } else if (k === 'escape') {
    closeBrowser();
    hideCtx();
  }
}

function onOver(e) {
  const h = hintFor(realTarget(e));
  if (h) setInspector(h);
}

// ---------------------------------------------------------------------------
// Boucle d'animation : position, compteurs, curseurs des séquenceurs
// ---------------------------------------------------------------------------

let lastSeqPos = {};
function frame() {
  const t = audio.tick;
  const r = rack();
  if (t) {
    const pos = Math.max(0, t.pos);
    const step = Math.floor(pos);
    const bar = Math.floor(step / 16);
    els.pos.textContent = `${bar % BARS + 1}.${Math.floor((step % 16) / 4) + 1}.${(step % 4) + 1}`;
    $$('i', els.posBars).forEach((el, i) => el.classList.toggle('on', i === bar % BARS));
    const rr = t.racks[r.id];
    if (rr) {
      for (const [id, s] of Object.entries(rr.seq)) {
        if (lastSeqPos[id] === s) continue;
        lastSeqPos[id] = s;
        const grid = els.modules.querySelector(`[data-grid="${CSS.escape(id)}"]`);
        if (grid) {
          for (const el of $$('.cur', grid)) el.classList.remove('cur');
          if (s >= 0) {
            for (const row of $$('.dg-row, .sg-line', grid)) {
              const cells = row.querySelectorAll('.dg-cell, .sg-bar, .sg-tog, .sg-rat, .sg-oct');
              if (cells[s]) cells[s].classList.add('cur');
            }
          }
        }
        const lcd = els.modules.querySelector(`[data-acid-lcd="${CSS.escape(id)}"]`);
        if (lcd && s >= 0) {
          const m = modById(id);
          const n = m && m.data ? m.data.note[s] + m.params.root + m.params.transp : 0;
          lcd.textContent = `${pad2(s + 1)} ${NOTE_NAMES[((n % 12) + 12) % 12]}${Math.floor(n / 12) - 1}`;
        }
      }
      for (const [id, lv] of Object.entries(rr.lv)) {
        const m = modById(id);
        if (!m) continue;
        if (m.type === 'mixer') {
          lv.forEach((v, c) => {
            const el = els.modules.querySelector(`[data-mx="${CSS.escape(`${id}|${c}`)}"] i`);
            if (el) el.style.height = `${Math.min(100, Math.sqrt(v) * 100).toFixed(0)}%`;
          });
        } else {
          lv.forEach((v, c) => {
            const el = els.modules.querySelector(`[data-outm="${CSS.escape(`${id}|${c}`)}"] i`);
            if (el) el.style.height = `${Math.min(100, Math.sqrt(v) * 100).toFixed(0)}%`;
          });
          decor.paintOrb(Math.max(...lv));
        }
      }
    }
    session.racks.forEach((rk, i) => {
      const pk = t.racks[rk.id] ? Math.max(...t.racks[rk.id].peak) : 0;
      const h = `${Math.min(100, Math.sqrt(pk) * 100).toFixed(0)}%`;
      const a = els.rackTabs.querySelector(`[data-rtab="${i}"] .rtab-meter i`);
      if (a) a.style.width = h;
      const b = els.rackMixer.querySelector(`[data-rmeter="${i}"] i`);
      if (b) b.style.height = h;
    });
    const p16 = pos % 1;
    $$('.clk-led').forEach((el, i) => {
      const per = [1, 2, 4, 16][i];
      el.classList.toggle('on', audio.playing && (pos % per) < 0.35 + (per === 1 ? 0 : 0) && p16 < 0.35);
    });
  }
  decor.paintScope();
  requestAnimationFrame(frame);
}

// ---------------------------------------------------------------------------
// Démarrage
// ---------------------------------------------------------------------------

function bind() {
  document.addEventListener('pointerdown', onPointerDown);
  document.addEventListener('pointermove', onPointerMove);
  document.addEventListener('pointerup', onPointerUp);
  document.addEventListener('pointercancel', onPointerUp);
  document.addEventListener('click', onClick);
  document.addEventListener('dblclick', onDblClick);
  document.addEventListener('keydown', onKey);
  document.addEventListener('contextmenu', onContextMenu);
  els.workspace.addEventListener('wheel', onWheel, { passive: false });
  els.world.addEventListener('pointerover', onOver);
  els.play.addEventListener('click', togglePlay);
  els.stop.addEventListener('click', stop);
  els.rec.addEventListener('click', exportWav);
  els.random.addEventListener('click', doRandom);
  els.variation.addEventListener('click', doVariation);
  els.knobs.addEventListener('click', doKnobs);
  els.undo.addEventListener('click', undo);
  els.clear.addEventListener('click', doClear);
  els.rackAdd.addEventListener('click', addRack);
  $('#browser-close').addEventListener('click', closeBrowser);
  $('#dock-toggle').addEventListener('click', () => {
    ui.dockOpen = !ui.dockOpen;
    setDock(ui.dock);
  });
  $('#layout-reset').addEventListener('click', () => {
    pushUndo();
    autoLayout(rack());
    renderRack();
    fitView();
    persist();
  });
  els.theme.addEventListener('click', () => {
    ui.theme = ui.theme === 'dark' ? 'light' : 'dark';
    applyTheme();
    saveUi();
  });
  els.bpm.addEventListener('change', () => {
    pushUndo();
    session.bpm = clamp(Math.round(Number(els.bpm.value) || 124), 40, 240);
    post({ t: 'bpm', v: session.bpm });
    syncTempo();
    persist();
  });
  els.fileInput.addEventListener('change', () => {
    if (els.fileInput.files[0]) openProject(els.fileInput.files[0]);
    els.fileInput.value = '';
  });
  document.addEventListener('input', (e) => {
    const g = e.target.closest && e.target.closest('[data-rgain]');
    if (!g) return;
    const r = session.racks[Number(g.dataset.rgain)];
    r.gain = Number(g.value);
    post({ t: 'rack', id: r.id, gain: r.gain });
    const db = g.parentElement.querySelector('.rm-db');
    if (db) db.textContent = `${r.gain > 0.001 ? (20 * Math.log10(r.gain)).toFixed(1) : '−∞'} dB`;
    persist();
  });
  els.rack.addEventListener('scroll', () => decor.updateRulers(), { passive: true });
  window.addEventListener('resize', () => {
    decor.updateRulers();
    decor.placeButtonStain();
  });
  // Le navigateur exige un geste pour démarrer l'audio : on prépare le moteur au premier clic.
  document.addEventListener('pointerdown', () => ensureAudio(), { once: true });
}

function init() {
  grabEls();
  document.documentElement.dataset.theme = ui.theme;
  session = loadSession() || newSession();
  decor.D.els = els;
  decor.D.ui = ui;
  decor.D.state = () => {
    const r = rack();
    return { rackLabel: `RACK_${pad2(session.active + 1)}`, styleLabel: styleLabel(r.styleId), bpm: session.bpm, keyLabel: keyLabel(r), seedHex: (r.seed >>> 0).toString(16).padStart(8, '0').toUpperCase(), modules: r.modules.length, cables: r.cables.length };
  };
  decor.D.analyser = () => audio.analyser;
  decor.D.playing = () => audio.playing;
  bind();
  renderAll();
  setDock(ui.dock);
  for (const b of $$('[data-tool]')) b.setAttribute('aria-pressed', String(b.dataset.tool === ui.tool));
  requestAnimationFrame(() => {
    fitView();
    decor.buildMega();
    decor.buildTextures();
    decor.hideBoot();
    decor.placeButtonStain();
  });
  setInterval(() => decor.flickerNetGene(audio.playing), 900);
  requestAnimationFrame(frame);
  window.__modulaWrecked = {
    version: VERSION,
    getSession: () => session,
    getRack: () => rack(),
    getTick: () => audio.tick,
    isPlaying: () => audio.playing,
    audioState: () => (audio.ctx ? audio.ctx.state : 'none'),
    addCable, removeCable, addModule, deleteModule, doRandom, doVariation, doKnobs, togglePart, switchRack, addRack,
    play, stop, setParam, exportWav,
  };
}

init();
