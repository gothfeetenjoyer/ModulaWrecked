// MODULAWRECKED v5 — interface du DAW modulaire.
// Un rack est un patch : des modules (définis dans engine/defs.js) et des câbles
// [module source, sortie, module cible, entrée]. Le son est calculé en temps réel
// par engine/worklet.js ; l'interface lui envoie chaque changement.

import { DEFS, CATS, SCALES, NOTE_NAMES, toNorm, fromNorm, defaultParams } from './engine/defs.js?v=510';
import {
  STYLES, STYLE_BY_ID, PARTS, PART_LABEL, PART_COLOR, MOD_H,
  generateRack, addPart, removePart, variation, randomKnobs, autoLayout, newSeed, wireDucks,
} from './gen.js?v=510';
import * as decor from './decor.js?v=510';

const VERSION = '5.1.0';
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
    dockOpen: p.dockOpen5 === undefined ? window.innerWidth > 760 : p.dockOpen5 !== false,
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
  if (keep && keep.locked.length) wireDucks(r);
  autoLayout(r);
  colorCables(r);
  ensureArr(r);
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
  const chMap = new Map();
  for (const c of from.cables) {
    const touches = ids.has(c[0]) || ids.has(c[2]);
    if (!touches) continue;
    if (c[2] === oldMixer && ids.has(c[0])) {
      const oc = c[3].replace(/^(in|r)/, '');
      const kind = c[3].startsWith('in') ? 'in' : 'r';
      let ch = chMap.get(oc) || 0;
      if (!ch) {
        const used = new Set(to.cables.filter((x) => x[2] === newMixer).map((x) => x[3]));
        for (let i = 1; i <= 8; i++) if (!used.has(`in${i}`) && !used.has(`r${i}`)) {
          ch = i;
          break;
        }
        if (!ch) continue;
        chMap.set(oc, ch);
        const om = from.modules.find((m) => m.id === oldMixer);
        const nm = to.modules.find((m) => m.id === newMixer);
        for (const k of ['lv', 'pan', 'snd', 'tr']) nm.params[`${k}${ch}`] = om.params[`${k}${oc}`] ?? nm.params[`${k}${ch}`];
      }
      to.cables.push([remap.get(c[0]), c[1], newMixer, `${kind}${ch}`]);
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
  return { v: 5, racks: [r], active: 0, bpm: r.bpm, swing: r.swing, master: 0.9, song: { on: false, bars: 16 } };
}

function loadSession() {
  try {
    const s = JSON.parse(localStorage.getItem(STORE) || 'null');
    if (s && s.v === 5 && Array.isArray(s.racks) && s.racks.length) {
      s.active = clamp(s.active | 0, 0, s.racks.length - 1);
      for (const r of s.racks) sanitizeRack(r);
      s.song = s.song && SONG_LENGTHS.includes(s.song.bars) ? { on: !!s.song.on, bars: s.song.bars } : { on: false, bars: 16 };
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
  ensureArr(r);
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
    arr: arrSpec(r),
  };
}

// À appeler de façon synchrone dans un geste (clic, touche) : iOS et Safari
// n'autorisent le son que là. Après un « await », le geste est perdu et
// resume() échoue en silence : c'était le son qui ne partait pas sur téléphone.
function unlockAudio() {
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC || !('audioWorklet' in AC.prototype)) return;
  try {
    // iPhone : jouer même quand le bouton silencieux est activé.
    if (navigator.audioSession) navigator.audioSession.type = 'playback';
  } catch (e) {
    /* API absente */
  }
  if (!audio.ctx) {
    audio.ctx = new AC({ latencyHint: 'interactive' });
    audio.ctx.onstatechange = onAudioState;
  }
  if (audio.ctx.state !== 'running') audio.ctx.resume().catch(() => {});
}

// Son coupé par le système (appel, autre appli, écran verrouillé) pendant la lecture.
function onAudioState() {
  if (!audio.ctx) return;
  if (audio.playing && audio.ctx.state !== 'running') {
    setStatus('SON SUSPENDU', 'warn');
    toast('Le système a suspendu le son : touchez l’écran pour le reprendre.', 5000);
  } else if (audio.playing) setStatus('LECTURE', 'play');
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
    if (!audio.ctx) {
      audio.ctx = new AC({ latencyHint: 'interactive' });
      audio.ctx.onstatechange = onAudioState;
    }
    await audio.ctx.audioWorklet.addModule('engine/worklet.js?v=510');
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

const trimDb = (v) => (v > 0 ? `${v >= 1 ? '+' : ''}${(20 * Math.log10(v)).toFixed(1)}` : '···');

// Le moteur a fini de mesurer une voie : son gain devient le réglage TRIM.
function applyTrims(list) {
  let changed = false;
  for (const [rid, mid, c, v] of list) {
    const r = session.racks.find((x) => x.id === rid);
    const m = r && r.modules.find((x) => x.id === mid);
    if (!m) continue;
    m.params[`tr${c}`] = v;
    changed = true;
    const el = els.modules.querySelector(`[data-trim="${CSS.escape(`${mid}|${c}`)}"]`);
    if (el) {
      el.textContent = trimDb(v);
      el.classList.remove('busy');
    }
  }
  if (changed) persist();
}

// Remet à mesurer les voies du mélangeur (toutes, ou celles des parties non verrouillées).
function resetTrims(r, onlyUnlocked = true) {
  const mx = r.modules.find((m) => m.type === 'mixer' && !m.part);
  if (!mx || !(mx.params.auto >= 0.5)) return;
  for (let c = 1; c <= 8; c++) {
    const src = r.cables.find((x) => x[2] === mx.id && x[3] === `in${c}`);
    const sm = src && r.modules.find((m) => m.id === src[0]);
    if (onlyUnlocked && sm && sm.part && r.locked.includes(sm.part)) continue;
    mx.params[`tr${c}`] = 0;
  }
}

function syncEngineAll() {
  post({ t: 'state', bpm: session.bpm, swing: session.swing, master: session.master, song: session.song, racks: session.racks.map(engineSpec) });
}

function syncRack(r = rack()) {
  post({ t: 'rackpatch', rack: engineSpec(r) });
}

function onEngine(msg) {
  if (msg.t === 'tick') {
    audio.tick = msg;
    if (msg.trims) applyTrims(msg.trims);
  } else if (msg.t === 'error') {
    console.error('moteur :', msg.msg);
    toast('Erreur du moteur : ' + String(msg.msg).split('\n')[0], 5000);
  }
}

async function play() {
  unlockAudio();
  if (!(await ensureAudio())) return;
  if (audio.ctx.state !== 'running') {
    try {
      await audio.ctx.resume();
    } catch (e) {
      /* reprise refusée : le prochain geste réessaiera */
    }
  }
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

// Tout premier geste : le contexte audio naît ici, et reprend s'il a été suspendu.
function onFirstGesture() {
  if (!audio.ctx || audio.ctx.state !== 'running') unlockAudio();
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
    rating: $('#rating'), theme: $('#theme-btn'), arrange: $('#arrange'), songBtn: $('#song-btn'), songLabel: $('#song-label'),
    midiLearn: $('#midi-learn'), sampleInput: $('#sample-input'),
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

function jackHtml(m, key, label, dir, extra = '') {
  return `<button type="button" class="jk jk-${dir}${extra ? ` ${extra}` : ''}" data-jack="${m.id}|${key}|${dir}" aria-label="${esc(label)} — ${dir === 'in' ? 'entrée' : 'sortie'}"><span class="jk-hole"></span><span class="jk-lab">${esc(label)}</span></button>`;
}

function bayHtml(m) {
  const def = DEFS[m.type];
  // Mélangeur : les entrées sont dans chaque tranche.
  const ins = def.ui === 'mixer' ? '' : def.ins.map(([k, l]) => jackHtml(m, k, l, 'in')).join('');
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
    const auto = m.params.auto >= 0.5;
    const tr = m.params[`tr${c}`];
    const trim = auto && sm ? `<span class="mx-trim${tr > 0 ? '' : ' busy'}" data-trim="${m.id}|${c}" title="Gain d’entrée réglé par AUTO MIX (dB)">${trimDb(tr)}</span>` : '<span class="mx-trim off"></span>';
    strips += `<div class="mx-strip${sm ? '' : ' empty'}" style="--c:${col}">
      <span class="mx-name" title="${esc(name)}"><i></i>${c} ${esc(name.slice(0, 6))}</span>
      <span class="mx-jacks">${jackHtml(m, `in${c}`, String(c), 'in', 'mini')}${jackHtml(m, `r${c}`, 'R', 'in', 'mini')}</span>
      ${trim}
      ${knobHtml(m, `lv${c}`, 'sm', 'dark', 'LVL')}${knobHtml(m, `pan${c}`, 'sm', 'dark', 'PAN')}${knobHtml(m, `snd${c}`, 'sm', 'dark', 'FX')}
      <span class="mx-btns"><button type="button" class="mbtn${m.params[`mu${c}`] >= 0.5 ? ' on' : ''}" data-tog="${m.id}|mu${c}">M</button><button type="button" class="mbtn solo${m.params[`so${c}`] >= 0.5 ? ' on' : ''}" data-tog="${m.id}|so${c}">S</button></span>
      <span class="mtr" data-mx="${m.id}|${c - 1}"><i></i></span>
    </div>`;
  }
  const auto = m.params.auto >= 0.5;
  return `<div class="mx-strips">${strips}<div class="mx-strip master">${knobHtml(m, 'master', 'md', 'orange', 'MASTER')}<span class="mx-auto"><button type="button" class="mbtn${auto ? ' on' : ''}" data-tog="${m.id}|auto" title="AUTO MIX : mesure la sonie de chaque voie pendant 4 mesures et règle son gain d’entrée">AUTO</button><button type="button" class="mbtn" data-recal="${m.id}" title="Remesurer toutes les voies"${auto ? '' : ' disabled'}>↻</button></span><span class="mtr big" data-mx="${m.id}|m"><i></i></span></div></div>`;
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
  if (ui5 === 'sampler') return `${genericBody(m)}<div class="smp-row"><button type="button" class="mbtn smp-load" data-smp-load="${m.id}">Charger</button><span class="smp-name" title="${esc(m.data && m.data.name ? m.data.name : 'son intégré')}">${esc(m.data && m.data.name ? m.data.name : 'son intégré')}</span></div>`;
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

// AUTO MIX : remet les voies à mesurer (toutes, ou seulement celles jamais mesurées).
function recalMixer(id, all) {
  const m = modById(id);
  if (!m) return;
  for (let c = 1; c <= 8; c++) {
    if (!all && m.params[`tr${c}`] > 0) continue;
    m.params[`tr${c}`] = 0;
    post({ t: 'param', rack: rack().id, mod: id, key: `tr${c}`, value: 0 });
  }
  rerenderModule(id);
  drawCables();
  persist();
  toast(audio.playing ? 'AUTO MIX : mesure des voies sur 4 mesures…' : 'AUTO MIX : les voies seront mesurées à la lecture.');
}

function addCable(a, ak, b, bk) {
  const r = rack();
  if (r.cables.some((c) => c[0] === a && c[1] === ak && c[2] === b && c[3] === bk)) return;
  pushUndo();
  // Nouvelle source sur une voie d'un mélangeur en AUTO MIX : on la remesure.
  const dst = r.modules.find((m) => m.id === b);
  if (dst && dst.type === 'mixer' && dst.params.auto >= 0.5 && /^(in|r)\d$/.test(bk)) dst.params[`tr${bk.replace(/\D/g, '')}`] = 0;
  const used = new Set(r.cables.map((c) => c[4]));
  let col = r.cables.length % 8;
  for (let i = 0; i < 8; i++) if (!used.has(i)) {
    col = i;
    break;
  }
  r.cables.push([a, ak, b, bk, col]);
  if (dst && dst.type === 'mixer') rerenderModule(b);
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
  r.name = old.name;
  session.racks[session.active] = r;
  session.bpm = r.bpm;
  session.swing = r.swing;
  if (session.song.on) ensureClips(r);
  post({ t: 'bpm', v: session.bpm });
  post({ t: 'swing', v: session.swing });
  selCable = -1;
  syncRack(r);
  pushHistory(r);
  renderAll();
  fitView();
  persist();
  toast(`${styleLabel(r.styleId)} · ${r.modules.length} modules · ${r.cables.length} câbles · ${session.bpm} BPM`);
}

// ---------------------------------------------------------------------------
// Derniers tirages : chaque Aléatoire est gardé, on y revient en un clic.
// ---------------------------------------------------------------------------

const HIST_STORE = 'modulawrecked-hist5';
const HIST_MAX = 16;
let draws = loadHistory();

function loadHistory() {
  try {
    const h = JSON.parse(localStorage.getItem(HIST_STORE) || '[]');
    return Array.isArray(h) ? h.filter((e) => e && e.rack && Array.isArray(e.rack.modules)) : [];
  } catch (e) {
    return [];
  }
}

function saveHistory() {
  try {
    localStorage.setItem(HIST_STORE, JSON.stringify(draws.slice(0, 10)));
  } catch (e) {
    /* quota : l'historique reste en mémoire */
  }
}

function pushHistory(r) {
  draws.unshift({ t: Date.now(), bpm: session.bpm, swing: session.swing, rack: clone(r) });
  draws = draws.slice(0, HIST_MAX);
  saveHistory();
  if (ui.dock === 'bank') renderBank();
}

function restoreHistory(i) {
  const h = draws[i];
  if (!h) return;
  pushUndo();
  const old = rack();
  const r = clone(h.rack);
  Object.assign(r, { id: old.id, name: old.name, gain: old.gain, on: old.on, solo: old.solo });
  sanitizeRack(r);
  session.racks[session.active] = r;
  session.bpm = h.bpm;
  session.swing = h.swing;
  if (session.song.on) ensureClips(r);
  post({ t: 'bpm', v: session.bpm });
  post({ t: 'swing', v: session.swing });
  selCable = -1;
  syncRack(r);
  renderAll();
  fitView();
  persist();
  toast(`Tirage repris : ${styleLabel(r.styleId)} · ${session.bpm} BPM.`);
}

function ago(t) {
  const s = Math.max(0, Math.round((Date.now() - t) / 1000));
  if (s < 60) return `il y a ${s} s`;
  if (s < 3600) return `il y a ${Math.round(s / 60)} min`;
  if (s < 86400) return `il y a ${Math.round(s / 3600)} h`;
  return `il y a ${Math.round(s / 86400)} j`;
}

function doVariation() {
  pushUndo();
  const r = rack();
  variation(r, ui.amount, newSeed(), r.locked);
  if (ui.amount >= 0.5) resetTrims(r);
  syncRack(r);
  renderRack();
  persist();
  toast(`Variation ${ui.amount < 0.2 ? 'subtile' : ui.amount < 0.5 ? 'moyenne' : 'sauvage'}.`);
}

function doKnobs() {
  pushUndo();
  const r = rack();
  randomKnobs(r, newSeed(), r.locked);
  resetTrims(r);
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
  toast(`Rendu de ${renderSeconds()[0]} mesures…`, 2000);
  try {
    const { buf } = await offlineRender(session.racks);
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
  for (const p of $$('.pane')) {
    p.classList.toggle('active', p.dataset.pane === tab);
    p.hidden = p.dataset.pane !== tab;
  }
  els.dock.classList.toggle('collapsed', !ui.dockOpen);
  if (tab === 'arrange') renderArrange();
  else if (tab === 'bank') renderBank();
  else if (tab === 'midi') renderMidiPane();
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
  const cell = t.closest('[data-ar-cell]');
  if (cell) {
    e.preventDefault();
    pushUndo();
    const [ri, b] = cell.dataset.arCell.split('|').map(Number);
    const r = session.racks[ri];
    const sel = arrUi.sel[r.id] || (r.clips[0] && r.clips[0].id);
    const mode = (arrUi.tool === 'clip' && r.tl[b] === sel) || (arrUi.tool === 'glide' && r.gl[b]) ? 'erase' : 'paint';
    arrUi.paint = { ri, mode, done: new Set([b]) };
    applyArrTool(ri, b);
    renderArrange();
    return;
  }
  const apt = t.closest('[data-ar-pt]');
  if (apt) {
    e.preventDefault();
    pushUndo();
    arrUi.autoDrag = true;
    setAutoPoint(e, apt);
    return;
  }
  const kn = t.closest('[data-k]');
  if (kn && midi.learn) {
    const [id, key] = kn.dataset.k.split('|');
    midi.armed = { rack: rack().id, mod: id, key };
    for (const el of $$('.kn.armed')) el.classList.remove('armed');
    kn.classList.add('armed');
    setInspector(`MIDI learn : tournez un contrôleur pour ${kn.getAttribute('aria-label')}.`);
    return;
  }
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
  if (pinch.active && e.pointerType === 'touch') return onPinchMove(e);
  if (arrUi.paint) {
    const el = document.elementFromPoint(e.clientX, e.clientY);
    const cell = el && el.closest('[data-ar-cell]');
    if (cell) {
      const [ri, b] = cell.dataset.arCell.split('|').map(Number);
      if (ri === arrUi.paint.ri && !arrUi.paint.done.has(b) && arrUi.tool !== 'fade') {
        arrUi.paint.done.add(b);
        applyArrTool(ri, b);
        renderArrange();
      }
    }
    return;
  }
  if (arrUi.autoDrag) {
    const el = document.elementFromPoint(e.clientX, e.clientY);
    const pt = el && el.closest('[data-ar-pt]');
    if (pt) setAutoPoint(e, pt);
    return;
  }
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
  if (e.pointerType === 'touch') endPinch(e);
  if (arrUi.paint || arrUi.autoDrag) {
    arrUi.paint = null;
    arrUi.autoDrag = null;
    for (const r of session.racks) syncRack(r);
    renderArrange();
    persist();
    return;
  }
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
    if (m.type === 'mixer' && key === 'auto') {
      if (m.params.auto >= 0.5) recalMixer(id, false);
      rerenderModule(id);
      drawCables();
    }
    return;
  }
  const rc0 = t.closest('[data-recal]');
  if (rc0) {
    pushUndo();
    recalMixer(rc0.dataset.recal, true);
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
  const ar = t.closest('[data-ar]');
  if (ar) return setSong(!session.song.on);
  const arb = t.closest('[data-ar-bars]');
  if (arb) {
    session.song.bars = Number(arb.dataset.arBars);
    post({ t: 'song', on: session.song.on, bars: session.song.bars });
    if (session.song.on) els.songLabel.textContent = `MORCEAU ${session.song.bars}`;
    renderArrange();
    persist();
    return;
  }
  const art = t.closest('[data-ar-tool]');
  if (art) {
    arrUi.tool = art.dataset.arTool;
    renderArrange();
    return;
  }
  const arc = t.closest('[data-ar-clip]');
  if (arc) {
    const [ri, id] = arc.dataset.arClip.split('|');
    arrUi.sel[session.racks[Number(ri)].id] = id;
    arrUi.tool = 'clip';
    renderArrange();
    return;
  }
  const cap = t.closest('[data-ar-cap]');
  if (cap) return captureClip(session.racks[Number(cap.dataset.arCap)]);
  const arv = t.closest('[data-ar-var]');
  if (arv) return variationClip(session.racks[Number(arv.dataset.arVar)]);
  const una = t.closest('[data-ar-unauto]');
  if (una) {
    const [ri, li] = una.dataset.arUnauto.split('|').map(Number);
    pushUndo();
    session.racks[ri].auto.splice(li, 1);
    syncRack(session.racks[ri]);
    renderArrange();
    persist();
    return;
  }
  const hi = t.closest('[data-hist]');
  if (hi) return restoreHistory(Number(hi.dataset.hist));
  const bk = t.closest('[data-bank]');
  if (bk) return loadBank(Number(bk.dataset.bank), false);
  const bkn = t.closest('[data-bank-new]');
  if (bkn) return loadBank(Number(bkn.dataset.bankNew), true);
  const smp = t.closest('[data-smp-load]');
  if (smp) {
    sampleTarget = smp.dataset.smpLoad;
    els.sampleInput.click();
    return;
  }
  const unm = t.closest('[data-midi-unmap]');
  if (unm) {
    delete midi.map[unm.dataset.midiUnmap];
    saveMidi();
    renderMidiPane();
    return;
  }
  const act = t.closest('[data-act]');
  if (act) {
    const a = act.dataset.act;
    if (a === 'export-stems') return exportStems();
    if (a === 'export-midi') return exportMidi();
    if (a === 'share') return shareRack();
    if (a === 'midi-enable') return enableMidi();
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
    } else if (action === 'auto') {
      automate(id, ctx.dataset.ctx.split('|')[2]);
    } else if (action === 'learn') {
      enableMidi().then((ok) => {
        if (!ok) return;
        midi.learn = true;
        els.midiLearn.setAttribute('aria-pressed', 'true');
        document.body.classList.add('midi-learning');
        midi.armed = { rack: rack().id, mod: id, key: ctx.dataset.ctx.split('|')[2] };
        toast('Tournez maintenant un contrôleur MIDI.');
      });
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
  const arc = tg.closest('[data-ar-clip]');
  if (arc) {
    const [ri, id] = arc.dataset.arClip.split('|');
    const r = session.racks[Number(ri)];
    pushUndo();
    r.clips = r.clips.filter((c) => c.id !== id);
    r.tl = r.tl.map((x) => (x === id ? null : x));
    syncRack(r);
    renderArrange();
    persist();
    toast('Clip supprimé.');
    return;
  }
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
  const tg = realTarget(e);
  const apt = tg.closest('[data-ar-pt]');
  if (apt) {
    e.preventDefault();
    const [ri, li, b] = apt.dataset.arPt.split('|').map(Number);
    pushUndo();
    session.racks[ri].auto[li].pts[b] = null;
    syncRack(session.racks[ri]);
    renderArrange();
    persist();
    return;
  }
  const kn = tg.closest('[data-k]');
  if (kn && els.ctxMenu) {
    e.preventDefault();
    const [id, key] = kn.dataset.k.split('|');
    const m = modById(id);
    els.ctxMenu.innerHTML = `<div class="ctx-title">${esc(DEFS[m.type].title.toUpperCase())} · ${esc(DEFS[m.type].params[key].l)}</div>
      <button type="button" data-ctx="auto|${id}|${key}">Automatiser dans l’arrangeur</button>
      <button type="button" data-ctx="learn|${id}|${key}">MIDI learn sur ce bouton</button>`;
    els.ctxMenu.style.left = `${Math.min(e.clientX, innerWidth - 220)}px`;
    els.ctxMenu.style.top = `${Math.min(e.clientY, innerHeight - 120)}px`;
    els.ctxMenu.hidden = false;
    return;
  }
  const mod = tg.closest('.mod');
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
let lastArrBar = -1;
function frame() {
  const t = audio.tick;
  const r = rack();
  if (t && t.midi) {
    sendMidiOut(t.midi);
    t.midi = null;
  }
  if (t) {
    const pos = Math.max(0, t.pos);
    const step = Math.floor(pos);
    const bar = Math.floor(step / 16);
    els.pos.textContent = `${bar % BARS + 1}.${Math.floor((step % 16) / 4) + 1}.${(step % 4) + 1}`;
    $$('i', els.posBars).forEach((el, i) => el.classList.toggle('on', i === bar % BARS));
    const rr = t.racks[r.id];
    if (session.song.on && els.arrange && ui.dock === 'arrange') {
      const b = Math.floor(pos / 16);
      if (b !== lastArrBar) {
        lastArrBar = b;
        for (const el of $$('.ar-cell.cur, .ar-num.cur', els.arrange)) el.classList.remove('cur');
        for (const el of $$(`[data-ar-cell$="|${b}"]`, els.arrange)) el.classList.add('cur');
        const num = $$('.ar-num', els.arrange)[b];
        if (num) num.classList.add('cur');
      }
    }
    if (rr && session.song.on && rr.auto) {
      for (const [k, v] of Object.entries(rr.auto)) {
        const el = els.modules.querySelector(`[data-k="${CSS.escape(k)}"]`);
        const [mid, key] = k.split('|');
        const m = modById(mid);
        if (el && m) paintKnob(el, DEFS[m.type].params[key], v);
      }
    }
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
// Arrangeur : clips, ligne du temps, glissés, fondus, automation
// ---------------------------------------------------------------------------

const SONG_LENGTHS = [8, 16, 32, 64];
const CLIP_COLORS = ['#e5372a', '#d8c24a', '#58b7c9', '#7cc576', '#c55a9a', '#e0703a', '#9b8bd6', '#8a8f99'];
const arrUi = { tool: 'clip', sel: {}, paint: null, autoDrag: null };

function ensureArr(r) {
  r.clips = Array.isArray(r.clips) ? r.clips : [];
  for (const k of ['tl', 'gl', 'fd']) {
    const a = Array.isArray(r[k]) ? r[k] : [];
    r[k] = Array.from({ length: 64 }, (_, i) => (a[i] === undefined ? (k === 'tl' ? null : 0) : a[i]));
  }
  r.auto = Array.isArray(r.auto) ? r.auto.filter((l) => l && l.mod && l.key) : [];
  for (const l of r.auto) l.pts = Array.from({ length: 64 }, (_, i) => (l.pts && l.pts[i] !== undefined ? l.pts[i] : null));
}

function arrSpec(r) {
  const clips = {};
  for (const c of r.clips || []) clips[c.id] = { p: c.p, d: c.d };
  return { clips, tl: r.tl, gl: r.gl, fd: r.fd, auto: r.auto };
}

function snapshot(r) {
  const p = {};
  const d = {};
  for (const m of r.modules) {
    p[m.id] = { ...m.params };
    if (m.data && m.type !== 'sampler') d[m.id] = clone(m.data);
  }
  return { p, d };
}

function addClip(r, snap, name) {
  let n = 1;
  while (r.clips.some((c) => c.id === `c${n}`)) n++;
  const clip = { id: `c${n}`, name: name || `Var ${r.clips.length + 1}`, color: (n - 1) % CLIP_COLORS.length, ...snap };
  r.clips.push(clip);
  arrUi.sel[r.id] = clip.id;
  return clip;
}

function captureClip(r = rack()) {
  pushUndo();
  const c = addClip(r, snapshot(r), `Var ${r.clips.length + 1}`);
  syncRack(r);
  renderArrange();
  persist();
  toast(`${c.name} capturé : peignez-le sur la ligne du temps.`);
}

function variationClip(r = rack()) {
  pushUndo();
  const copy = clone(r);
  variation(copy, ui.amount, newSeed(), r.locked);
  const c = addClip(r, snapshot(copy), `Var ${r.clips.length + 1}`);
  syncRack(r);
  renderArrange();
  persist();
  toast(`${c.name} : variation ${ui.amount < 0.2 ? 'subtile' : ui.amount < 0.5 ? 'moyenne' : 'sauvage'} du rack.`);
}

// En mode morceau, un rack sans clip reste muet : on lui en donne un sur toute la longueur.
function ensureClips(r) {
  if (r.clips.length && r.tl.some((x) => x)) return;
  const c = r.clips[0] || addClip(r, snapshot(r), 'Var 1');
  for (let i = 0; i < 64; i++) r.tl[i] = c.id;
}

function setSong(on) {
  session.song.on = on;
  if (on) for (const r of session.racks) ensureClips(r);
  syncEngineAll();
  post({ t: 'song', on, bars: session.song.bars });
  els.songBtn.setAttribute('aria-pressed', String(on));
  els.songLabel.textContent = on ? `MORCEAU ${session.song.bars}` : 'BOUCLE';
  renderArrange();
  persist();
}

function renderArrange() {
  if (!els.arrange) return;
  const bars = session.song.bars;
  const head = `<div class="ar-top">
      <button type="button" class="ar-song${session.song.on ? ' on' : ''}" data-ar="song">${session.song.on ? '■ Mode morceau' : '▶ Mode morceau'}</button>
      <span class="ar-label">Longueur</span><span class="seg-mini">${SONG_LENGTHS.map((b) => `<button type="button" class="mbtn${b === bars ? ' on' : ''}" data-ar-bars="${b}">${b}</button>`).join('')}</span>
      <span class="ar-label">Outil</span><span class="seg-mini">${[['clip', 'Clip'], ['glide', 'Glissé'], ['fade', 'Fondu'], ['clear', 'Vider']].map(([k, l]) => `<button type="button" class="mbtn${arrUi.tool === k ? ' on' : ''}" data-ar-tool="${k}">${l}</button>`).join('')}</span>
      <span class="ar-hint">Peignez les mesures avec le clip choisi · clic droit sur un bouton du rack : Automatiser</span>
    </div>`;
  let ruler = '<div class="ar-row ar-ruler"><span class="ar-lab"></span><div class="ar-cells">';
  for (let b = 0; b < bars; b++) ruler += `<span class="ar-num${b % 4 === 0 ? ' major' : ''}">${b + 1}</span>`;
  ruler += '</div></div>';
  let rows = '';
  session.racks.forEach((r, ri) => {
    ensureArr(r);
    const sel = arrUi.sel[r.id] || (r.clips[0] && r.clips[0].id);
    const chips = r.clips.map((c) => `<button type="button" class="ar-clip${c.id === sel ? ' on' : ''}" style="--c:${CLIP_COLORS[c.color % CLIP_COLORS.length]}" data-ar-clip="${ri}|${c.id}" title="Choisir ${esc(c.name)} · double-clic : supprimer">${esc(c.name)}</button>`).join('');
    let cells = '';
    for (let b = 0; b < bars; b++) {
      const id = r.tl[b];
      const c = id && r.clips.find((x) => x.id === id);
      const col = c ? CLIP_COLORS[c.color % CLIP_COLORS.length] : '';
      cells += `<span class="ar-cell${c ? ' full' : ''}${r.gl[b] ? ' glide' : ''}${r.fd[b] === 1 ? ' fin' : r.fd[b] === 2 ? ' fout' : ''}" data-ar-cell="${ri}|${b}"${c ? ` style="--c:${col}" title="${esc(c.name)}"` : ''}>${c ? esc(c.name.replace('Var ', 'V')) : ''}</span>`;
    }
    rows += `<div class="ar-row${ri === session.active ? ' active' : ''}"><div class="ar-lab"><b>${esc(rackLabel(r, ri))}</b><div class="ar-clips">${chips}<button type="button" class="ar-add" data-ar-cap="${ri}" title="Figer l’état actuel du rack dans un clip">Capturer</button><button type="button" class="ar-add" data-ar-var="${ri}" title="Créer un clip de variation (force S/M/W de la barre d’outils)">+ Var</button></div></div><div class="ar-cells">${cells}</div></div>`;
    r.auto.forEach((lane, li) => {
      const m = r.modules.find((x) => x.id === lane.mod);
      if (!m) return;
      const d = DEFS[m.type].params[lane.key];
      let cols = '';
      for (let b = 0; b < bars; b++) {
        const v = lane.pts[b];
        cols += `<span class="ar-pt" data-ar-pt="${ri}|${li}|${b}">${v === null ? '' : `<i style="height:${(toNorm(d, v) * 100).toFixed(0)}%"></i>`}</span>`;
      }
      rows += `<div class="ar-row ar-lane"><div class="ar-lab"><span>${esc(DEFS[m.type].title.toUpperCase())} · ${esc(d.l)}</span><button type="button" class="ar-x" data-ar-unauto="${ri}|${li}" aria-label="Retirer l’automation">✕</button></div><div class="ar-cells">${cols}</div></div>`;
    });
  });
  els.arrange.innerHTML = head + `<div class="ar-grid" style="--bars:${bars}">${ruler}${rows}</div>`;
}

function applyArrTool(ri, b) {
  const r = session.racks[ri];
  if (!r) return;
  const t = arrUi.tool;
  if (t === 'clip') {
    const sel = arrUi.sel[r.id] || (r.clips[0] && r.clips[0].id);
    if (!sel) {
      toast('Créez d’abord un clip : Capturer ou + Var.');
      return;
    }
    if (arrUi.paint && arrUi.paint.mode === 'erase') r.tl[b] = null;
    else r.tl[b] = sel;
  } else if (t === 'glide') r.gl[b] = arrUi.paint && arrUi.paint.mode === 'erase' ? 0 : 1;
  else if (t === 'fade') r.fd[b] = (r.fd[b] + 1) % 3;
  else r.tl[b] = null;
}

function automate(modId, key) {
  const r = rack();
  ensureArr(r);
  if (r.auto.some((l) => l.mod === modId && l.key === key)) {
    toast('Ce bouton est déjà automatisé.');
  } else {
    pushUndo();
    const m = modById(modId);
    const lane = { mod: modId, key, pts: Array(64).fill(null) };
    for (let b = 0; b < session.song.bars; b++) lane.pts[b] = m.params[key];
    r.auto.push(lane);
    syncRack(r);
    persist();
    toast(`Automation ajoutée : ${DEFS[m.type].title.toUpperCase()} · ${DEFS[m.type].params[key].l}. Dessinez-la dans l’Arrangeur.`);
  }
  ui.dockOpen = true;
  setDock('arrange');
}

function setAutoPoint(e, el) {
  const [ri, li, b] = el.dataset.arPt.split('|').map(Number);
  const r = session.racks[ri];
  const lane = r && r.auto[li];
  if (!lane) return;
  const m = r.modules.find((x) => x.id === lane.mod);
  const d = DEFS[m.type].params[lane.key];
  const box = el.getBoundingClientRect();
  const n = clamp(1 - (e.clientY - box.top) / box.height, 0, 1);
  lane.pts[b] = fromNorm(d, n);
  el.innerHTML = `<i style="height:${(n * 100).toFixed(0)}%"></i>`;
  setInspector(`${DEFS[m.type].title.toUpperCase()} · ${d.l} · mesure ${b + 1} : ${fmtVal(d, lane.pts[b])}`);
}

// ---------------------------------------------------------------------------
// Rendu hors ligne : WAV, stems (ZIP), MIDI
// ---------------------------------------------------------------------------

function renderSeconds() {
  const bars = session.song.on ? session.song.bars : BARS;
  return [bars, (bars * 16 * 60) / session.bpm / 4];
}

async function offlineRender(racks, opts = {}) {
  const sr = 48000;
  const [, secs] = renderSeconds();
  const ctx = new OfflineAudioContext(2, Math.round(sr * (secs + (opts.tail ?? 2.5))), sr);
  await ctx.audioWorklet.addModule('engine/worklet.js?v=510');
  const samples = await collectSamples(racks);
  const node = new AudioWorkletNode(ctx, 'mw-engine', {
    numberOfInputs: 0, numberOfOutputs: 1, outputChannelCount: [2],
    processorOptions: { offline: true, autoplay: true, capture: opts.capture || null, samples, state: { bpm: session.bpm, swing: session.swing, master: session.master, song: session.song, racks: racks.map(engineSpec) } },
  });
  const events = [];
  node.port.onmessage = (e) => {
    if (e.data.t === 'cap') events.push(...e.data.ev);
  };
  node.connect(ctx.destination);
  const buf = await ctx.startRendering();
  await new Promise((res) => setTimeout(res, 250));
  return { buf, events, sr };
}

function safeName(t) {
  return String(t).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'piste';
}

const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let i = 0; i < 256; i++) {
    let c = i;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[i] = c >>> 0;
  }
  return t;
})();

function crc32(u8) {
  let c = 0xffffffff;
  for (let i = 0; i < u8.length; i++) c = CRC_TABLE[(c ^ u8[i]) & 255] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

// Archive ZIP sans compression (les WAV se compressent mal de toute façon).
function zipStore(files) {
  const enc = new TextEncoder();
  const parts = [];
  const central = [];
  let off = 0;
  for (const f of files) {
    const name = enc.encode(f.name);
    const crc = crc32(f.data);
    const h = new DataView(new ArrayBuffer(30));
    h.setUint32(0, 0x04034b50, true);
    h.setUint16(4, 20, true);
    h.setUint32(14, crc, true);
    h.setUint32(18, f.data.length, true);
    h.setUint32(22, f.data.length, true);
    h.setUint16(26, name.length, true);
    parts.push(new Uint8Array(h.buffer), name, f.data);
    const c = new DataView(new ArrayBuffer(46));
    c.setUint32(0, 0x02014b50, true);
    c.setUint16(4, 20, true);
    c.setUint16(6, 20, true);
    c.setUint32(16, crc, true);
    c.setUint32(20, f.data.length, true);
    c.setUint32(24, f.data.length, true);
    c.setUint16(28, name.length, true);
    c.setUint32(42, off, true);
    central.push(new Uint8Array(c.buffer), name);
    off += 30 + name.length + f.data.length;
  }
  const csize = central.reduce((s, x) => s + x.length, 0);
  const end = new DataView(new ArrayBuffer(22));
  end.setUint32(0, 0x06054b50, true);
  end.setUint16(8, files.length, true);
  end.setUint16(10, files.length, true);
  end.setUint32(12, csize, true);
  end.setUint32(16, off, true);
  return new Blob([...parts, ...central, new Uint8Array(end.buffer)], { type: 'application/zip' });
}

async function exportStems() {
  setStatus('STEMS…', 'busy');
  try {
    const files = [];
    const jobs = [];
    session.racks.forEach((r, ri) => {
      if (!r.on) return;
      const mixer = r.modules.find((m) => m.type === 'mixer' && !m.part);
      if (!mixer) return;
      for (let c = 1; c <= 8; c++) {
        const src = r.cables.find((x) => x[2] === mixer.id && x[3] === `in${c}`);
        if (!src || mixer.params[`mu${c}`] >= 0.5) continue;
        const sm = r.modules.find((m) => m.id === src[0]);
        const label = sm && sm.part ? PART_LABEL[sm.part] : sm ? DEFS[sm.type].title : `voie ${c}`;
        jobs.push({ ri, c, label, mixerId: mixer.id });
      }
    });
    let k = 0;
    for (const job of jobs) {
      k++;
      toast(`Stem ${k}/${jobs.length} : ${job.label}…`, 4000);
      const racks = session.racks.map((r, i) => {
        const copy = clone(r);
        if (i !== job.ri) copy.on = false;
        else {
          copy.solo = false;
          const mx = copy.modules.find((m) => m.id === job.mixerId);
          for (let c = 1; c <= 8; c++) mx.params[`so${c}`] = c === job.c ? 1 : 0;
        }
        return copy;
      });
      const { buf } = await offlineRender(racks);
      const blob = encodeWav24(buf);
      files.push({ name: `${pad2(k)}-${safeName(rackLabel(session.racks[job.ri], job.ri))}-${safeName(job.label)}.wav`, data: new Uint8Array(await blob.arrayBuffer()) });
    }
    toast('Mix complet…', 3000);
    const { buf } = await offlineRender(session.racks);
    files.push({ name: '00-mix.wav', data: new Uint8Array(await encodeWav24(buf).arrayBuffer()) });
    download(zipStore(files), `modulawrecked-stems-${new Date().toISOString().slice(0, 10)}.zip`);
    toast(`${files.length} pistes WAV 24 bits dans le ZIP.`);
  } catch (err) {
    console.error(err);
    toast('Export des stems impossible : ' + err.message, 5000);
  }
  setStatus(audio.playing ? 'LECTURE' : 'PRÊT', audio.playing ? 'play' : '');
}

const GM_DRUM = { kick: 36, snare: 38, clap: 39, hat: 42, cymbal: 51, perc: 45 };

// Repère les sorties de gate à capturer pour l'export MIDI, avec leur partie.
function captureSpecs() {
  const specs = [];
  const tracks = new Map();
  session.racks.forEach((r, ri) => {
    if (!r.on) return;
    const dest = (modId, out) => {
      const c = r.cables.find((x) => x[0] === modId && x[1] === out);
      return c ? r.modules.find((m) => m.id === c[2]) : null;
    };
    for (const m of r.modules) {
      let outs = [];
      if (m.type === 'drumseq') outs = 'abcdef'.split('').map((k) => ({ gate: k }));
      else if (m.type === 'stepseq') outs = [{ gate: 'gate', cv: 'cv', vel: 'vel' }];
      else if (m.type === 'acidseq' || m.type === 'chance') outs = [{ gate: 'gate', cv: 'cv' }];
      else if (m.type === 'euclid') outs = [{ gate: 'trig' }];
      else if (m.type === 'midiin') outs = [{ gate: 'gate', cv: 'pitch', vel: 'vel' }];
      for (const o of outs) {
        const d = dest(m.id, o.gate);
        if (!d && m.type !== 'midiin') continue;
        const part = m.part || (d && d.part) || (d ? DEFS[d.type].title : 'seq');
        const drum = !o.cv;
        const key = `${ri}|${part}`;
        if (!tracks.has(key)) tracks.set(key, { name: `${rackLabel(r, ri)} ${PART_LABEL[part] || part}`, drum, events: [] });
        const id = specs.length;
        specs.push({ id, rack: r.id, mod: m.id, gate: o.gate, cv: o.cv || null, vel: o.vel || null, note: GM_DRUM[part] || 37, track: key });
      }
    }
  });
  return { specs, tracks };
}

function vlq(n) {
  const bytes = [n & 0x7f];
  while ((n >>= 7)) bytes.unshift((n & 0x7f) | 0x80);
  return bytes;
}

function buildMidi(tracks, bpm, sr) {
  const ppq = 480;
  const toTick = (f) => Math.round((f / sr) * (bpm / 60) * ppq);
  const chunk = (id, data) => {
    const h = [...id].map((c) => c.charCodeAt(0));
    const l = data.length;
    return [...h, (l >>> 24) & 255, (l >>> 16) & 255, (l >>> 8) & 255, l & 255, ...data];
  };
  const tempo = Math.round(60000000 / bpm);
  const out = [];
  const t0 = [0, 0xff, 0x51, 3, (tempo >> 16) & 255, (tempo >> 8) & 255, tempo & 255, 0, 0xff, 0x2f, 0];
  out.push(...chunk('MThd', [0, 1, 0, tracks.length + 1, ppq >> 8, ppq & 255]));
  out.push(...chunk('MTrk', t0));
  let ch = 0;
  for (const tr of tracks) {
    const channel = tr.drum ? 9 : ch++ % 9;
    const evs = [];
    const name = [...new TextEncoder().encode(tr.name.slice(0, 40))];
    for (const n of tr.notes) {
      const on = toTick(n.on);
      const off = Math.max(on + (tr.drum ? 60 : 30), toTick(n.off));
      evs.push([on, 1, 0x90 | channel, n.note, n.vel], [off, 0, 0x80 | channel, n.note, 0]);
    }
    evs.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
    const data = [0, 0xff, 0x03, ...vlq(name.length), ...name];
    let last = 0;
    for (const e of evs) {
      data.push(...vlq(e[0] - last), e[2], e[3], e[4]);
      last = e[0];
    }
    data.push(0, 0xff, 0x2f, 0);
    out.push(...chunk('MTrk', data));
  }
  return new Blob([new Uint8Array(out)], { type: 'audio/midi' });
}

async function exportMidi() {
  setStatus('MIDI…', 'busy');
  try {
    const { specs, tracks } = captureSpecs();
    if (!specs.length) {
      toast('Aucun séquenceur branché à exporter.');
      setStatus('PRÊT');
      return;
    }
    const { events, sr } = await offlineRender(session.racks, { capture: specs, tail: 0.2 });
    const open = new Map();
    const [, secs] = renderSeconds();
    const endFrame = Math.round(secs * sr);
    for (const tr of tracks.values()) tr.notes = [];
    for (const ev of events) {
      const spec = specs[ev[0]];
      if (!spec) continue;
      const tr = tracks.get(spec.track);
      const k = `${ev[0]}`;
      if (ev[2] === 1) {
        if (ev[1] >= endFrame) continue;
        if (open.has(k)) {
          const o = open.get(k);
          o.off = ev[1];
          tr.notes.push(o);
        }
        open.set(k, { on: ev[1], off: ev[1], note: ev[3], vel: ev[4] });
      } else if (open.has(k)) {
        const o = open.get(k);
        o.off = ev[1];
        tr.notes.push(o);
        open.delete(k);
      }
    }
    for (const [k, o] of open) {
      o.off = endFrame;
      tracks.get(specs[Number(k)].track).notes.push(o);
    }
    const list = [...tracks.values()].filter((t) => t.notes.length);
    download(buildMidi(list, session.bpm, sr), `modulawrecked-${safeName(styleLabel(rack().styleId))}.mid`);
    toast(`MIDI : ${list.length} pistes, ${list.reduce((s, t) => s + t.notes.length, 0)} notes.`);
  } catch (err) {
    console.error(err);
    toast('Export MIDI impossible : ' + err.message, 5000);
  }
  setStatus(audio.playing ? 'LECTURE' : 'PRÊT', audio.playing ? 'play' : '');
}

// ---------------------------------------------------------------------------
// Échantillons du sampler (gardés dans IndexedDB)
// ---------------------------------------------------------------------------

function idb() {
  return new Promise((res, rej) => {
    const rq = indexedDB.open('modulawrecked', 1);
    rq.onupgradeneeded = () => rq.result.createObjectStore('samples');
    rq.onsuccess = () => res(rq.result);
    rq.onerror = () => rej(rq.error);
  });
}

async function idbPut(key, val) {
  const db = await idb();
  return new Promise((res, rej) => {
    const tx = db.transaction('samples', 'readwrite');
    tx.objectStore('samples').put(val, key);
    tx.oncomplete = () => res();
    tx.onerror = () => rej(tx.error);
  });
}

async function idbGet(key) {
  const db = await idb();
  return new Promise((res) => {
    const rq = db.transaction('samples').objectStore('samples').get(key);
    rq.onsuccess = () => res(rq.result || null);
    rq.onerror = () => res(null);
  });
}

const sampleCache = new Map();

async function getSample(id) {
  if (sampleCache.has(id)) return sampleCache.get(id);
  const s = await idbGet(id).catch(() => null);
  if (s) sampleCache.set(id, s);
  return s;
}

async function collectSamples(racks) {
  const list = [];
  for (const r of racks) {
    for (const m of r.modules) {
      if (m.type !== 'sampler' || !m.data || !m.data.sample) continue;
      const s = await getSample(m.data.sample);
      if (s) list.push({ rack: r.id, mod: m.id, buf: s.buf, sr: s.sr });
    }
  }
  return list;
}

async function pushSamples() {
  for (const s of await collectSamples(session.racks)) post({ t: 'sample', ...s });
}

let sampleTarget = null;
async function loadSampleFile(file) {
  const m = sampleTarget && modById(sampleTarget);
  if (!m) return;
  try {
    const raw = await file.arrayBuffer();
    const ac = audio.ctx || new OfflineAudioContext(1, 1, 48000);
    const decoded = await ac.decodeAudioData(raw);
    const len = Math.min(decoded.length, Math.round(decoded.sampleRate * 20));
    const buf = new Float32Array(len);
    for (let c = 0; c < decoded.numberOfChannels; c++) {
      const d = decoded.getChannelData(c);
      for (let i = 0; i < len; i++) buf[i] += d[i] / decoded.numberOfChannels;
    }
    const id = `s${Date.now().toString(36)}${Math.floor(Math.random() * 1e6).toString(36)}`;
    const rec = { buf, sr: decoded.sampleRate, name: file.name };
    sampleCache.set(id, rec);
    await idbPut(id, rec).catch(() => toast('Échantillon chargé, mais pas gardé après rechargement (stockage refusé).', 4000));
    pushUndo();
    m.data = { sample: id, name: file.name };
    post({ t: 'sample', rack: rack().id, mod: m.id, buf, sr: decoded.sampleRate });
    rerenderModule(m.id);
    drawCables();
    persist();
    toast(`${file.name} chargé (${(len / decoded.sampleRate).toFixed(1)} s).`);
  } catch (err) {
    toast('Fichier audio illisible : ' + err.message, 4000);
  }
}

// ---------------------------------------------------------------------------
// MIDI : learn, clavier (MIDI IN), sortie (MIDI OUT)
// ---------------------------------------------------------------------------

const midi = { access: null, learn: false, armed: null, map: {}, outId: '' };
try {
  const saved = JSON.parse(localStorage.getItem('modulawrecked-midi5') || '{}');
  midi.map = saved.map || {};
  midi.outId = saved.outId || '';
} catch (e) {
  /* rien */
}

function saveMidi() {
  try {
    localStorage.setItem('modulawrecked-midi5', JSON.stringify({ map: midi.map, outId: midi.outId }));
  } catch (e) {
    /* rien */
  }
}

async function enableMidi() {
  if (midi.access) return true;
  if (!navigator.requestMIDIAccess) {
    toast('Le MIDI n’est pas disponible dans ce navigateur (essayez Chrome ou Edge).', 5000);
    return false;
  }
  try {
    midi.access = await navigator.requestMIDIAccess();
  } catch (err) {
    toast('Accès MIDI refusé.', 4000);
    return false;
  }
  const attach = () => {
    for (const input of midi.access.inputs.values()) input.onmidimessage = (e) => onMidiMessage(e.data);
    renderMidiPane();
  };
  midi.access.onstatechange = attach;
  attach();
  return true;
}

function onMidiMessage(data) {
  const [st, d1, d2] = data;
  const type = st & 0xf0;
  if (type === 0xb0) {
    const key = `${(st & 15) + 1}:${d1}`;
    if (midi.learn && midi.armed) {
      midi.map[key] = midi.armed;
      saveMidi();
      const m = findMod(midi.armed.rack, midi.armed.mod);
      toast(`CC ${d1} (canal ${(st & 15) + 1}) → ${m ? DEFS[m.type].title.toUpperCase() : ''} ${midi.armed.key}.`);
      midi.armed = null;
      for (const el of $$('.kn.armed')) el.classList.remove('armed');
      renderMidiPane();
      return;
    }
    const target = midi.map[key];
    if (target) {
      const m = findMod(target.rack, target.mod);
      if (m) {
        const d = DEFS[m.type].params[target.key];
        const v = fromNorm(d, d2 / 127);
        m.params[target.key] = v;
        post({ t: 'param', rack: target.rack, mod: target.mod, key: target.key, value: v });
        if (target.rack === rack().id) {
          const el = els.modules.querySelector(`[data-k="${CSS.escape(`${target.mod}|${target.key}`)}"]`);
          if (el) paintKnob(el, d, v);
        }
        persist();
      }
    }
  }
  if (type === 0x90 || type === 0x80 || type === 0xb0) post({ t: 'midi', data: [st, d1, d2] });
}

function findMod(rackId, modId) {
  const r = session.racks.find((x) => x.id === rackId);
  return r ? r.modules.find((m) => m.id === modId) : null;
}

async function toggleMidiLearn() {
  if (!midi.learn && !(await enableMidi())) return;
  midi.learn = !midi.learn;
  midi.armed = null;
  els.midiLearn.setAttribute('aria-pressed', String(midi.learn));
  document.body.classList.toggle('midi-learning', midi.learn);
  for (const el of $$('.kn.armed')) el.classList.remove('armed');
  setStatus(midi.learn ? 'MIDI LEARN' : audio.playing ? 'LECTURE' : 'PRÊT', midi.learn ? 'busy' : audio.playing ? 'play' : '');
  toast(midi.learn ? 'MIDI learn : cliquez un bouton du rack, puis tournez un contrôleur.' : 'MIDI learn terminé.');
}

function sendMidiOut(list) {
  if (!midi.access || !list || !list.length) return;
  const outs = [...midi.access.outputs.values()];
  const out = outs.find((o) => o.id === midi.outId) || outs[0];
  if (!out) return;
  for (const msg of list) out.send(msg);
}

function renderMidiPane() {
  const el = $('#midi-pane');
  if (!el) return;
  if (!midi.access) {
    el.innerHTML = `<div class="card"><p>Branchez un clavier ou un contrôleur MIDI, puis activez le MIDI. Le module <b>MIDI IN</b> (bibliothèque SEQ) joue le rack au clavier ; <b>MIDI OUT</b> envoie des notes vers un DAW ou une machine.</p><button type="button" class="act" data-act="midi-enable">Activer le MIDI</button></div>`;
    return;
  }
  const ins = [...midi.access.inputs.values()].map((i) => `<li>${esc(i.name)}</li>`).join('') || '<li>aucune entrée</li>';
  const outs = [...midi.access.outputs.values()];
  const sel = `<select data-midi-out><option value="">— première sortie —</option>${outs.map((o) => `<option value="${esc(o.id)}"${o.id === midi.outId ? ' selected' : ''}>${esc(o.name)}</option>`).join('')}</select>`;
  const maps = Object.entries(midi.map).map(([k, t]) => {
    const m = findMod(t.rack, t.mod);
    return `<li>CC ${esc(k.split(':')[1])} · canal ${esc(k.split(':')[0])} → ${m ? esc(DEFS[m.type].title.toUpperCase()) : '<i>module absent</i>'} ${esc(t.key)} <button type="button" class="cl-del" data-midi-unmap="${esc(k)}">✕</button></li>`;
  }).join('') || '<li>aucune affectation (bouton MIDI learn en haut)</li>';
  el.innerHTML = `<div class="midi-cols"><div class="card"><h3 class="pane-title">Entrées</h3><ul>${ins}</ul></div><div class="card"><h3 class="pane-title">Sortie (MIDI OUT)</h3>${sel}</div><div class="card"><h3 class="pane-title">Affectations</h3><ul>${maps}</ul></div></div>`;
}

// ---------------------------------------------------------------------------
// Banque et partage
// ---------------------------------------------------------------------------

const BANK = [
  ['Hangar 03', 'techno', 0x5eed0003, 'Techno de hangar, kick rumble et nappe drone.'],
  ['Silicone acide', 'acid', 0xac1d0101, 'Basse acide qui glisse, accents et résonance.'],
  ['Station Berlin', 'berlin', 0xbe41a007, 'Hypnotique, peu de notes, beaucoup d’espace.'],
  ['Rouille', 'industrial', 0x0ad5ca1e, 'Métal froissé, saturation et bitcrush.'],
  ['Écho de cave', 'dub', 0xd0b5110f, 'Dub techno : delays, nappe et basse ronde.'],
  ['Cathédrale', 'ambient', 0xa3b1e7e5, 'Cloches de verre, grains et réverbération.'],
  ['Machine brisée', 'idm', 0x1d3e0042, 'Rythmes cassés, FM et découpes du sampler.'],
  ['Blocs 172', 'dnb', 0xd2b17200, 'Drum & bass, basse reese et wavetable.'],
  ['Club 1988', 'chicago', 0xc41c0888, 'House de Chicago, orgue et pluck.'],
  ['Néon', 'synthwave', 0x5a7e3a5e, 'Supersaw, nappe vox, basse en croches.'],
  ['Martèlement', 'hardtechno', 0x4a2d7ec0, 'Hard techno, kick écrasé et compresseur.'],
  ['Anarchie', 'norules', 0x0000c405, 'Sans règles : modules et câbles au hasard.'],
];

function renderBank() {
  const el = $('#bank');
  if (!el) return;
  const cur = rack();
  const items = draws.map((h, i) => `<button type="button" class="hist-item${h.rack.seed === cur.seed && h.rack.styleId === cur.styleId ? ' cur' : ''}" data-hist="${i}" style="--c:${PART_COLOR[h.rack.parts[0]] || 'var(--accent)'}"><b>${esc(styleLabel(h.rack.styleId))}</b><small>${h.bpm} BPM · ${esc(keyLabel(h.rack))}</small><small>${h.rack.parts.length} parties · ${esc(ago(h.t))}</small></button>`).join('');
  const hist = `<div class="bank-hist"><h3 class="pane-title">Derniers tirages</h3><div class="hist">${items || '<p class="pane-empty">Chaque Aléatoire s’ajoute ici : revenez à un tirage précédent en un clic.</p>'}</div></div>`;
  el.innerHTML = hist + BANK.map(([name, style, , desc], i) => `<div class="bank-card"><button type="button" class="bank-main" data-bank="${i}"><b>${esc(name)}</b><small>${esc(styleLabel(style))}</small><span>${esc(desc)}</span></button><button type="button" class="bank-new" data-bank-new="${i}" title="Ouvrir dans un nouveau rack" ${session.racks.length >= MAX_RACKS ? 'disabled' : ''}>+</button></div>`).join('');
}

function loadBank(i, asNew) {
  const [name, style, seed] = BANK[i];
  pushUndo();
  if (asNew && session.racks.length < MAX_RACKS) {
    const r = makeRack(style, seed);
    r.name = name;
    session.racks.push(r);
    session.active = session.racks.length - 1;
  } else {
    const old = rack();
    const r = makeRack(style, seed, { ...old, locked: [] });
    r.name = name;
    session.racks[session.active] = r;
  }
  const r = rack();
  ensureArr(r);
  session.bpm = r.bpm;
  session.swing = r.swing;
  if (session.song.on) ensureClips(r);
  syncEngineAll();
  renderAll();
  fitView();
  persist();
  toast(`${name} chargé.`);
}

function b64url(u8) {
  let s = '';
  for (let i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode(...u8.subarray(i, i + 0x8000));
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function unb64url(t) {
  const s = atob(t.replace(/-/g, '+').replace(/_/g, '/'));
  const u8 = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) u8[i] = s.charCodeAt(i);
  return u8;
}

async function streamBytes(data, Stream) {
  const cs = new Stream('deflate-raw');
  const w = cs.writable.getWriter();
  w.write(data);
  w.close();
  return new Uint8Array(await new Response(cs.readable).arrayBuffer());
}

async function shareRack() {
  try {
    const r = clone(rack());
    delete r.id;
    const packed = await streamBytes(new TextEncoder().encode(JSON.stringify({ bpm: session.bpm, swing: session.swing, rack: r })), CompressionStream);
    const url = `${location.origin}${location.pathname}#r=${b64url(packed)}`;
    try {
      await navigator.clipboard.writeText(url);
      toast(`Lien copié (${Math.round(url.length / 1024)} Ko) : collez-le pour partager ce rack.`, 4000);
    } catch (e) {
      prompt('Copiez ce lien pour partager le rack :', url);
    }
  } catch (err) {
    toast('Partage impossible dans ce navigateur : ' + err.message, 4000);
  }
}

async function loadSharedFromHash() {
  const m = location.hash.match(/^#r=([A-Za-z0-9_-]+)$/);
  if (!m) return false;
  try {
    const json = new TextDecoder().decode(await streamBytes(unb64url(m[1]), DecompressionStream));
    const j = JSON.parse(json);
    const r = j.rack;
    sanitizeRack(r);
    ensureArr(r);
    r.id = nextRackId();
    if (session.racks.length < MAX_RACKS) session.racks.push(r);
    else session.racks[session.active] = r;
    session.active = session.racks.indexOf(r);
    if (j.bpm) session.bpm = j.bpm;
    if (j.swing !== undefined) session.swing = j.swing;
    history.replaceState(null, '', location.pathname);
    toast('Rack partagé ouvert dans un nouvel onglet.');
    return true;
  } catch (err) {
    toast('Lien de partage illisible.', 4000);
    return false;
  }
}

const pinch = { pts: new Map(), active: false, d0: 0, z0: 1 };

function onPinchDown(e) {
  if (e.pointerType !== 'touch') return;
  pinch.pts.set(e.pointerId, [e.clientX, e.clientY]);
  if (pinch.pts.size === 2) {
    const [a, b] = [...pinch.pts.values()];
    pinch.active = true;
    pinch.d0 = Math.hypot(a[0] - b[0], a[1] - b[1]) || 1;
    pinch.z0 = ui.zoom;
    knobDrag = null;
    modDrag = null;
    panDrag = null;
    dragCable = null;
  }
}

function onPinchMove(e) {
  if (!pinch.pts.has(e.pointerId)) return;
  pinch.pts.set(e.pointerId, [e.clientX, e.clientY]);
  if (pinch.pts.size < 2) return;
  const [a, b] = [...pinch.pts.values()];
  const d = Math.hypot(a[0] - b[0], a[1] - b[1]);
  const r = els.rack.getBoundingClientRect();
  setZoom(pinch.z0 * (d / pinch.d0), (a[0] + b[0]) / 2 - r.left, (a[1] + b[1]) / 2 - r.top);
}

function endPinch(e) {
  pinch.pts.delete(e.pointerId);
  if (pinch.pts.size < 2) pinch.active = false;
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
  els.songBtn.addEventListener('click', () => setSong(!session.song.on));
  els.midiLearn.addEventListener('click', toggleMidiLearn);
  els.sampleInput.addEventListener('change', () => {
    if (els.sampleInput.files[0]) loadSampleFile(els.sampleInput.files[0]);
    els.sampleInput.value = '';
  });
  document.addEventListener('change', (e) => {
    const sel = e.target.closest && e.target.closest('[data-midi-out]');
    if (sel) {
      midi.outId = sel.value;
      saveMidi();
    }
  });
  els.rack.addEventListener('pointerdown', onPinchDown);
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
  // Le navigateur exige un geste pour démarrer l'audio : on crée et on débloque le
  // contexte dans le geste même (iOS ne compte parfois que touchend ou click),
  // puis on prépare le moteur.
  for (const ev of ['pointerdown', 'touchend', 'click', 'keydown']) document.addEventListener(ev, onFirstGesture, { capture: true, passive: true });
  document.addEventListener('pointerdown', () => {
    unlockAudio();
    ensureAudio().then((ok) => ok && pushSamples());
  }, { once: true });
}

function init() {
  grabEls();
  document.documentElement.dataset.theme = ui.theme;
  session = loadSession() || newSession();
  session.song = session.song || { on: false, bars: 16 };
  for (const r of session.racks) ensureArr(r);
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
  els.songBtn.setAttribute('aria-pressed', String(session.song.on));
  els.songLabel.textContent = session.song.on ? `MORCEAU ${session.song.bars}` : 'BOUCLE';
  loadSharedFromHash().then((ok) => {
    if (!ok) return;
    syncEngineAll();
    renderAll();
    fitView();
    persist();
  });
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
    play, stop, setParam, exportWav, exportStems, exportMidi, shareRack, setSong, captureClip, variationClip, automate,
    getMidi: () => midi, onMidiMessage, loadBank,
  };
}

init();
