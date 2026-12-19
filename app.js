/* MODULAWRECKED — logique de l'interface, génération des racks, arrangeur, câbles, exports et lecture audio. */
(() => {
  'use strict';

  const $ = (sel, root = document) => root.querySelector(sel);
  const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));
  const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
  const pad2 = (n) => String(n).padStart(2, '0');
  const deepCopy = (obj) => JSON.parse(JSON.stringify(obj));
  const fmtSec = (sec) => Number(sec).toFixed(1).replace('.', ',');

  // -------------------------------------------------------------------------
  // Notes, gammes, parties
  // -------------------------------------------------------------------------

  const NOTE_NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
  const APP_INTERVALS = [0, 2, 4, 5, 7, 9, 11];

  function noteName(midi) {
    const m = Math.round(midi);
    return NOTE_NAMES[((m % 12) + 12) % 12] + (Math.floor(m / 12) - 1);
  }

  const SCALES = {
    minor: { label: 'mineur', notes: [0, 2, 3, 5, 7, 8, 10] },
    dorian: { label: 'dorien', notes: [0, 2, 3, 5, 7, 9, 10] },
    phrygian: { label: 'phrygien', notes: [0, 1, 3, 5, 7, 8, 10] },
    major: { label: 'majeur', notes: [0, 2, 4, 5, 7, 9, 11] },
    lydian: { label: 'lydien', notes: [0, 2, 4, 6, 7, 9, 11] },
  };

  const KEY_ROOTS = [36, 38, 39, 41, 43, 45, 46, 47];

  const PARTS = [
    {
      id: 'kick', num: '01', name: 'KICK', type: 'DRUM / VCO', desc: 'Grosse caisse.',
      knobs: [
        { key: 'tune', label: 'TUNE', hint: 'Accord de la grosse caisse : plus haut, plus tendu.' },
        { key: 'decay', label: 'DECAY', hint: 'Longueur de la traîne du kick.' },
        { key: 'click', label: 'CLICK', hint: 'Niveau du clic d’attaque.' },
        { key: 'drive', label: 'DRIVE', hint: 'Saturation de la grosse caisse.' },
      ],
    },
    {
      id: 'clap', num: '02', name: 'CLAP', type: 'DRUM / NOISE', desc: 'Clap ou caisse claire.',
      knobs: [
        { key: 'body', label: 'BODY', hint: 'Part du corps grave, entre clap sec et caisse claire.' },
        { key: 'decay', label: 'DECAY', hint: 'Longueur de la queue du clap.' },
        { key: 'tone', label: 'TONE', hint: 'Couleur du bruit filtré.' },
        { key: 'noise', label: 'NOISE', hint: 'Niveau du souffle.' },
      ],
    },
    {
      id: 'hat', num: '03', name: 'HAT', type: 'DRUM / METAL', desc: 'Charley métallique.',
      knobs: [
        { key: 'tune', label: 'TUNE', hint: 'Accord des partiels métalliques.' },
        { key: 'decay', label: 'DECAY', hint: 'Longueur du charley, fermé ou ouvert.' },
        { key: 'tone', label: 'TONE', hint: 'Brillance du filtre.' },
        { key: 'metal', label: 'METAL', hint: 'Dosage entre bruit et métal.' },
      ],
    },
    {
      id: 'bass', num: '04', name: 'BASS', type: 'VCO / VCF', desc: 'Basse analogique.',
      knobs: [
        { key: 'cutoff', label: 'CUTOFF', hint: 'Fréquence de coupure du filtre.' },
        { key: 'res', label: 'RESO', hint: 'Résonance du filtre.' },
        { key: 'env', label: 'ENV MOD', hint: 'Profondeur de l’enveloppe sur le filtre.' },
        { key: 'decay', label: 'DECAY', hint: 'Longueur de la note et du filtre.' },
      ],
    },
    {
      id: 'lead', num: '05', name: 'LEAD', type: 'VCO / VCF', desc: 'Arpège ou note solo.',
      knobs: [
        { key: 'cutoff', label: 'CUTOFF', hint: 'Fréquence de coupure du filtre.' },
        { key: 'res', label: 'RESO', hint: 'Résonance du filtre.' },
        { key: 'env', label: 'ENV MOD', hint: 'Profondeur de l’enveloppe sur le filtre.' },
        { key: 'decay', label: 'DECAY', hint: 'Longueur de la note et du filtre.' },
      ],
    },
    {
      id: 'pad', num: '06', name: 'PAD', type: 'CHORD / VCF', desc: 'Accord en nappe.',
      knobs: [
        { key: 'cutoff', label: 'CUTOFF', hint: 'Fréquence de coupure de la nappe.' },
        { key: 'attack', label: 'ATTACK', hint: 'Temps de montée de la nappe.' },
        { key: 'release', label: 'RELEASE', hint: 'Temps d’extinction de la nappe.' },
        { key: 'detune', label: 'DETUNE', hint: 'Désaccord entre les oscillateurs.' },
      ],
    },
  ];

  const PART_INDEX = Object.fromEntries(PARTS.map((p, i) => [p.id, i]));

  // Modèles de son : chaque voix a plusieurs moteurs (paramètre « model »).
  // Le modèle 0 est le son d'origine ; « color » règle le bouton TIMBRE.
  const MONO_MODELS = (first, firstHint) => [
    { name: first, hint: firstHint, timbre: null },
    { name: 'supersaw', hint: 'Sept scies désaccordées : large et brillant (trance, synthwave).', timbre: 'Écart entre les sept scies.' },
    { name: 'fm', hint: 'FM à deux opérateurs : basses percutantes, cloches, métal.', timbre: 'Rapport du modulateur, de 0,5 à 7.' },
    { name: 'pwm', hint: 'Deux carrés à largeur modulée : chorus vivant, son 80 s.', timbre: 'Profondeur et vitesse de la modulation.' },
    { name: 'fold', hint: 'Wavefolder : un sinus replié sur lui-même, de doux à agressif.', timbre: 'Quantité de repliement.' },
    { name: 'reese', hint: 'Deux scies qui battent : basse drum & bass, nappe sombre.', timbre: 'Vitesse du battement.' },
    { name: 'pluck', hint: 'Corde pincée (Karplus-Strong) : harpe, guitare, marimba.', timbre: 'Brillance de la corde.' },
  ];
  const MODELS = {
    kick: [
      { name: '808', hint: 'Sinus qui plonge : rond, profond, long.' },
      { name: '909', hint: 'Attaque claquante, plus courte et plus tendue.' },
      { name: 'rumble', hint: 'Kick suivi d’une traîne grave saturée (techno de hangar).' },
      { name: 'hardkick', hint: 'Kick écrasé par une distorsion massive (hard techno, gabber).' },
    ],
    clap: [
      { name: 'clap', hint: 'Trois claquements puis une queue de bruit.' },
      { name: 'snare', hint: 'Caisse claire : peau accordée et timbre de bruit.' },
      { name: 'rim', hint: 'Rimshot / clave : clic boisé très court.' },
      { name: 'tom', hint: 'Tom accordé qui retombe (TONE règle la hauteur).' },
    ],
    hat: [
      { name: 'metal', hint: 'Six carrés désaccordés façon boîte à rythmes.' },
      { name: 'noise', hint: 'Bruit blanc filtré : sec et moderne.' },
      { name: 'ride', hint: 'Cymbale ride : longue et sonnante.' },
      { name: 'shaker', hint: 'Shaker : grains de bruit, attaque douce.' },
    ],
    bass: MONO_MODELS('acid', 'Oscillateur analogique (scie, carré, triangle ou sinus) et filtre résonant.'),
    lead: MONO_MODELS('analog', 'Oscillateur analogique (scie, carré, triangle ou sinus) et filtre résonant.'),
    pad: [
      { name: 'strings', hint: 'Scies désaccordées filtrées : nappe analogique.', timbre: null },
      { name: 'organ', hint: 'Orgue à tirettes avec vibrato et tremolo.', timbre: 'Registre : flûte douce → plein jeu.' },
      { name: 'glass', hint: 'Cloches de verre en FM douce.', timbre: 'Rapport FM de la cloche.' },
      { name: 'vox', hint: 'Chœur synthétique à formants.', timbre: 'Voyelle : A → E → I → O → U.' },
      { name: 'drone', hint: 'Partiels qui dérivent lentement : nappe vivante.', timbre: 'Étirement inharmonique des partiels.' },
    ],
  };
  const FILTER_TYPES = ['LP', 'BP', 'HP'];
  const FILTER_NAMES = ['passe-bas', 'passe-bande', 'passe-haut'];

  // Palette de modèles par style : le premier est le plus probable.
  const STYLE_MODELS = {
    techno: { kick: [0, 2, 1], clap: [0, 2], hat: [0, 1], bass: [0, 4, 2, 5], lead: [0, 2, 3], pad: [4, 0] },
    acid: { kick: [0, 1], clap: [0, 2], hat: [0, 1], bass: [0, 0, 4], lead: [0, 3], pad: [0] },
    electro: { kick: [0, 1], clap: [1, 0, 2], hat: [0, 1], bass: [0, 2, 3], lead: [2, 3, 0], pad: [0, 2] },
    house: { kick: [1, 0], clap: [0, 1], hat: [0, 1, 3], bass: [0, 6, 2], lead: [6, 0, 3], pad: [1, 0, 3] },
    breaks: { kick: [1, 0], clap: [1, 0], hat: [1, 0, 3], bass: [5, 0, 4], lead: [0, 2], pad: [0, 4] },
    dub: { kick: [0, 2], clap: [2, 1], hat: [1, 3], bass: [0, 6], lead: [6, 0, 3], pad: [0, 1, 4] },
    ambient: { kick: [0], clap: [2, 3], hat: [3, 2], bass: [0, 6], lead: [6, 2], pad: [2, 4, 3, 0] },
    idm: { kick: [0, 1, 2], clap: [2, 1, 3], hat: [1, 3, 0], bass: [2, 4, 6], lead: [2, 4, 6], pad: [2, 3, 4] },
    trance: { kick: [1, 0], clap: [0, 1], hat: [0, 1], bass: [0, 1], lead: [1, 1, 3], pad: [0, 3] },
    industrial: { kick: [3, 2], clap: [1, 0], hat: [1, 0], bass: [4, 2, 0], lead: [4, 2], pad: [4, 3] },
    garage: { kick: [1, 0], clap: [1, 2], hat: [3, 1], bass: [2, 5], lead: [6, 1], pad: [1, 0] },
    downtempo: { kick: [0], clap: [1, 2], hat: [3, 1], bass: [0, 6], lead: [6, 2], pad: [3, 1, 0] },
    hardtechno: { kick: [3, 2], clap: [1, 0], hat: [1, 2], bass: [4, 0], lead: [4, 1], pad: [4] },
    schranz: { kick: [3], clap: [1, 3], hat: [1, 0], bass: [4, 0], lead: [4, 2], pad: [4] },
    psytrance: { kick: [1, 0], clap: [0, 1], hat: [1, 0], bass: [0, 2], lead: [2, 4, 1], pad: [4, 2] },
    jungle: { kick: [0, 1], clap: [1, 2], hat: [1, 2], bass: [5, 0], lead: [0, 6], pad: [0, 3] },
    dnb: { kick: [1, 0], clap: [1], hat: [1, 0], bass: [5, 4, 2], lead: [1, 3], pad: [0, 4] },
    footwork: { kick: [0, 2], clap: [2, 1, 3], hat: [1, 3], bass: [0, 5], lead: [6, 2], pad: [3, 0] },
    grime: { kick: [0, 3], clap: [1, 2], hat: [1, 0], bass: [3, 5, 0], lead: [3, 2, 6], pad: [0, 3] },
    detroit: { kick: [1, 0], clap: [0, 1], hat: [0, 2], bass: [0, 3], lead: [0, 3, 1], pad: [0, 1] },
    chicago: { kick: [1, 0], clap: [0, 2], hat: [0, 3], bass: [0, 6], lead: [6, 0], pad: [1, 0] },
    italo: { kick: [0, 1], clap: [1, 0], hat: [0, 1], bass: [0, 3], lead: [1, 3, 0], pad: [0, 3] },
    synthwave: { kick: [0, 1], clap: [1, 0], hat: [0, 1], bass: [0, 3, 1], lead: [1, 3, 0], pad: [0, 3] },
    ebm: { kick: [1, 3], clap: [1, 0], hat: [1, 0], bass: [0, 3], lead: [0, 4], pad: [4, 3] },
  };
  const STYLE_CRUSH = { industrial: 0.26, idm: 0.32, schranz: 0.2, hardtechno: 0.16, footwork: 0.16, grime: 0.12, ebm: 0.14, jungle: 0.12, breaks: 0.08 };

  // Tire les modèles de chaque voix. « wild » mélange la palette du style
  // avec tous les modèles (bouton Sons aléatoires).
  function pickSounds(style, seed, wild = false) {
    const r = mulberry32(((seed >>> 0) ^ 0x50d0b0e5) >>> 0);
    const pal = style.chaos ? null : STYLE_MODELS[style.id];
    const out = {};
    for (const p of PARTS) {
      const all = MODELS[p.id].map((_, i) => i);
      const list = pal && pal[p.id] ? pal[p.id] : all;
      let model;
      if (wild) model = r() < 0.45 ? list[Math.floor(r() * list.length)] : all[Math.floor(r() * all.length)];
      else model = r() < 0.45 ? list[0] : list[Math.floor(r() * list.length)];
      const sound = { model, color: Math.round((0.2 + r() * 0.6) * 100) / 100 };
      if (p.id === 'bass') sound.ftype = r() < 0.06 ? 1 : 0;
      if (p.id === 'lead') {
        const f = r();
        sound.ftype = f < 0.14 ? 1 : (f < 0.22 ? 2 : 0);
      }
      if (wild && (p.id === 'bass' || p.id === 'lead') && model === 0) sound.wave = Math.floor(r() * 4);
      out[p.id] = sound;
    }
    const c = r();
    if (style.chaos) out.crush = c < 0.3 ? Math.round((0.1 + r() * 0.4) * 100) / 100 : 0;
    else out.crush = STYLE_CRUSH[style.id] && c < 0.55 ? Math.round(STYLE_CRUSH[style.id] * (0.6 + r() * 0.8) * 100) / 100 : 0;
    return out;
  }

  // Câbles : [sortie, entrée]. Chaque entrée a un effet réel dans le moteur.
  const CABLE_FX = {
    kick: 'HACHE',
    clap: 'HACHE',
    hat: 'HACHE',
    bass: 'FILTRE + BAISSE',
    lead: 'FILTRE + BAISSE',
    pad: 'POMPE',
  };
  const CABLE_PAIRS = [
    [0, 5], [0, 3], [0, 4], [0, 2], [2, 4], [2, 3], [2, 5],
    [1, 2], [1, 4], [1, 3], [3, 4], [3, 2], [4, 5], [5, 2], [5, 4],
  ];

  const STYLES = [
    {
      id: 'techno', label: 'TECHNO', bpm: [126, 138], swing: 0.0, modes: ['minor', 'phrygian'],
      bassWave: 0, leadWave: 1, kick: 'four', clap: 'back2', hat: 'off8', bass: 'roll16', lead: 'stab', pad: 'drone',
      fx: { drive: 0.34, delay: 0.16, space: 0.14 },
      tone: { bassCut: 0.44, bassRes: 0.6, bassEnv: 0.58, bassDecay: 0.4, kickDecay: 0.45, padAttack: 0.55, padRelease: 0.55 },
    },
    {
      id: 'acid', label: 'ACID', bpm: [124, 136], swing: 0.0, modes: ['phrygian', 'minor'],
      bassWave: 0, leadWave: 1, kick: 'acid', clap: 'back24', hat: 'acid', bass: 'acid16', lead: 'stabRare', pad: 'none',
      fx: { drive: 0.46, delay: 0.24, space: 0.1 },
      tone: { bassCut: 0.4, bassRes: 0.84, bassEnv: 0.74, bassDecay: 0.36, kickDecay: 0.4, kickDrive: 0.4, leadCut: 0.6, leadRes: 0.55, leadEnv: 0.6, leadDecay: 0.32, hatDecay: 0.3 },
    },
    {
      id: 'electro', label: 'ELECTRO', bpm: [122, 134], swing: 0.12, modes: ['minor', 'dorian'],
      bassWave: 1, leadWave: 1, kick: 'electro', clap: 'electro', hat: 'electro', bass: 'funk16', lead: 'arp', pad: 'none',
      fx: { drive: 0.36, delay: 0.2, space: 0.12 },
      tone: { kickDecay: 0.34, kickTune: 0.5, clapBody: 0.45, clapTone: 0.5, hatMetal: 0.55, bassCut: 0.5, bassRes: 0.55, bassEnv: 0.62, bassDecay: 0.32, leadCut: 0.5, leadRes: 0.3, leadEnv: 0.56, leadDecay: 0.3 },
    },
    {
      id: 'house', label: 'HOUSE', bpm: [120, 128], swing: 0.18, modes: ['dorian', 'minor'],
      bassWave: 0, leadWave: 0, kick: 'house', clap: 'back24', hat: 'houseOff', bass: 'houseOff', lead: 'stab', pad: 'chord',
      fx: { drive: 0.25, delay: 0.18, space: 0.2 },
      tone: { kickDecay: 0.48, clapBody: 0.25, clapNoise: 0.85, hatMetal: 0.6, hatDecay: 0.4, bassCut: 0.4, bassRes: 0.45, bassEnv: 0.48, bassDecay: 0.34, leadCut: 0.5, leadEnv: 0.45, leadDecay: 0.35, padCut: 0.48, padAttack: 0.35 },
    },
    {
      id: 'breaks', label: 'BREAKS', bpm: [132, 146], swing: 0.08, modes: ['minor', 'dorian'],
      bassWave: 1, leadWave: 0, kick: 'breaks', clap: 'breaks', hat: 'busy16', bass: 'breaks', lead: 'arp', pad: 'none',
      fx: { drive: 0.38, delay: 0.14, space: 0.14 },
      tone: { kickDecay: 0.32, kickTune: 0.42, kickClick: 0.55, clapBody: 0.55, clapDecay: 0.3, clapNoise: 0.9, hatDecay: 0.28, bassCut: 0.42, bassRes: 0.5, bassEnv: 0.62, bassDecay: 0.3, leadCut: 0.52, leadRes: 0.3, leadEnv: 0.55, leadDecay: 0.32 },
    },
    {
      id: 'dub', label: 'DUB', bpm: [70, 84], swing: 0.24, modes: ['dorian', 'minor'],
      bassWave: 2, leadWave: 1, kick: 'dub', clap: 'dub', hat: 'dub', bass: 'dub', lead: 'skank', pad: 'chord',
      fx: { drive: 0.3, delay: 0.48, space: 0.38 },
      tone: { kickTune: 0.35, kickDecay: 0.55, kickClick: 0.25, clapBody: 0.35, clapDecay: 0.4, clapTone: 0.45, clapNoise: 0.7, hatDecay: 0.42, hatTone: 0.48, bassCut: 0.34, bassRes: 0.6, bassEnv: 0.52, bassDecay: 0.46, leadCut: 0.44, leadRes: 0.42, leadEnv: 0.48, leadDecay: 0.4, padCut: 0.36, padAttack: 0.5, padRelease: 0.62 },
    },
    {
      id: 'ambient', label: 'AMBIENT', bpm: [64, 82], swing: 0.0, modes: ['lydian', 'major', 'dorian'],
      bassWave: 2, leadWave: 2, kick: 'soft', clap: 'none', hat: 'sparse', bass: 'drone', lead: 'sparse', pad: 'chords',
      fx: { drive: 0.08, delay: 0.38, space: 0.52 },
      tone: { kickTune: 0.35, kickDecay: 0.6, kickClick: 0.15, kickDrive: 0.12, hatDecay: 0.5, hatTone: 0.5, bassCut: 0.3, bassRes: 0.25, bassEnv: 0.35, bassDecay: 0.5, leadCut: 0.55, leadRes: 0.2, leadEnv: 0.4, leadDecay: 0.55, padCut: 0.5, padAttack: 0.62, padRelease: 0.68, padDetune: 0.58 },
    },
    {
      id: 'idm', label: 'IDM', bpm: [108, 140], swing: 0.0, modes: ['minor', 'phrygian', 'dorian'],
      bassWave: 0, leadWave: 1, kick: 'glitch', clap: 'glitch', hat: 'glitch', bass: 'glitch', lead: 'glitchArp', pad: 'none',
      fx: { drive: 0.3, delay: 0.3, space: 0.22 },
      tone: { kickDecay: 0.3, kickTune: 0.55, clapDecay: 0.25, clapTone: 0.7, hatDecay: 0.25, hatTone: 0.75, bassCut: 0.45, bassRes: 0.7, bassEnv: 0.68, bassDecay: 0.3, leadCut: 0.58, leadRes: 0.5, leadEnv: 0.62, leadDecay: 0.28 },
    },
    {
      id: 'trance', label: 'TRANCE', bpm: [134, 144], swing: 0.0, modes: ['minor', 'dorian'],
      bassWave: 0, leadWave: 0, kick: 'trance', clap: 'back24', hat: 'tranceOff', bass: 'rollOff', lead: 'tranceArp', pad: 'chord',
      fx: { drive: 0.3, delay: 0.26, space: 0.22 },
      tone: { kickDecay: 0.44, clapBody: 0.3, hatMetal: 0.7, hatDecay: 0.42, bassCut: 0.48, bassRes: 0.5, bassEnv: 0.55, bassDecay: 0.3, leadCut: 0.6, leadRes: 0.3, leadEnv: 0.58, leadDecay: 0.35, padCut: 0.54, padAttack: 0.3 },
    },
    {
      id: 'industrial', label: 'INDUSTRIAL', bpm: [118, 134], swing: 0.04, modes: ['phrygian', 'minor'],
      bassWave: 1, leadWave: 1, kick: 'industrial', clap: 'industrial', hat: 'industrial', bass: 'industrial', lead: 'stabDark', pad: 'drone',
      fx: { drive: 0.58, delay: 0.16, space: 0.24 },
      tone: { kickTune: 0.38, kickDecay: 0.35, kickClick: 0.72, kickDrive: 0.6, clapBody: 0.5, clapDecay: 0.38, clapTone: 0.4, clapNoise: 0.95, hatTune: 0.42, hatDecay: 0.3, hatTone: 0.45, hatMetal: 0.8, bassCut: 0.42, bassRes: 0.72, bassEnv: 0.62, bassDecay: 0.32, leadCut: 0.44, leadRes: 0.6, leadEnv: 0.52, leadDecay: 0.36, padCut: 0.3, padAttack: 0.6, padRelease: 0.6, padDetune: 0.65 },
    },
    {
      id: 'garage', label: 'GARAGE', bpm: [128, 138], swing: 0.26, modes: ['minor', 'dorian'],
      bassWave: 1, leadWave: 1, kick: 'garage', clap: 'garage', hat: 'garage', bass: 'garage', lead: 'stab', pad: 'chord',
      fx: { drive: 0.25, delay: 0.16, space: 0.15 },
      tone: { kickDecay: 0.34, kickTune: 0.5, clapBody: 0.4, clapTone: 0.6, hatMetal: 0.62, hatDecay: 0.3, hatTone: 0.65, bassCut: 0.44, bassRes: 0.55, bassEnv: 0.58, bassDecay: 0.3, leadCut: 0.52, leadRes: 0.35, leadEnv: 0.5, leadDecay: 0.32, padCut: 0.45, padAttack: 0.38, padRelease: 0.45 },
    },
    {
      id: 'downtempo', label: 'DOWNTEMPO', bpm: [84, 100], swing: 0.2, modes: ['dorian', 'minor'],
      bassWave: 2, leadWave: 0, kick: 'downtempo', clap: 'downtempo', hat: 'downtempo', bass: 'dub', lead: 'arpSlow', pad: 'chord',
      fx: { drive: 0.22, delay: 0.32, space: 0.3 },
      tone: { kickTune: 0.38, kickDecay: 0.5, kickClick: 0.28, clapBody: 0.35, clapDecay: 0.38, clapTone: 0.5, hatDecay: 0.36, hatTone: 0.52, hatMetal: 0.55, bassCut: 0.36, bassRes: 0.5, bassEnv: 0.5, bassDecay: 0.44, leadCut: 0.46, leadRes: 0.3, leadEnv: 0.46, leadDecay: 0.42, padCut: 0.42, padAttack: 0.48, padRelease: 0.58 },
    },
    {
      id: 'hardtechno', label: 'HARD TECHNO', bpm: [144, 158], swing: 0.0, modes: ['phrygian', 'minor'],
      bassWave: 1, leadWave: 1, kick: 'trance', clap: 'industrial', hat: 'busy16', bass: 'roll16', lead: 'stabDark', pad: 'none',
      fx: { drive: 0.62, delay: 0.12, space: 0.14 },
      tone: { kickDecay: 0.34, kickTune: 0.52, kickClick: 0.65, kickDrive: 0.62, clapBody: 0.55, clapNoise: 0.92, hatMetal: 0.8, hatTone: 0.62, bassCut: 0.42, bassRes: 0.68, bassEnv: 0.68, bassDecay: 0.28, leadCut: 0.5, leadRes: 0.5, leadEnv: 0.52, leadDecay: 0.28 },
    },
    {
      id: 'schranz', label: 'SCHRANZ', bpm: [148, 165], swing: 0.02, modes: ['phrygian', 'minor'],
      bassWave: 1, leadWave: 1, kick: 'industrial', clap: 'industrial', hat: 'industrial', bass: 'industrial', lead: 'glitchArp', pad: 'none',
      fx: { drive: 0.7, delay: 0.1, space: 0.12 },
      tone: { kickDecay: 0.3, kickTune: 0.4, kickClick: 0.76, kickDrive: 0.68, clapBody: 0.5, clapDecay: 0.3, clapNoise: 0.95, hatMetal: 0.82, hatDecay: 0.26, bassCut: 0.4, bassRes: 0.76, bassEnv: 0.7, bassDecay: 0.26, leadCut: 0.48, leadRes: 0.62, leadEnv: 0.58, leadDecay: 0.26 },
    },
    {
      id: 'psytrance', label: 'PSYTRANCE', bpm: [138, 150], swing: 0.0, modes: ['phrygian', 'dorian'],
      bassWave: 0, leadWave: 0, kick: 'trance', clap: 'back24', hat: 'tranceOff', bass: 'rollOff', lead: 'tranceArp', pad: 'chord',
      fx: { drive: 0.34, delay: 0.28, space: 0.24 },
      tone: { kickDecay: 0.4, kickTune: 0.52, kickClick: 0.58, clapBody: 0.32, hatMetal: 0.72, hatDecay: 0.36, bassCut: 0.48, bassRes: 0.58, bassEnv: 0.58, bassDecay: 0.28, leadCut: 0.62, leadRes: 0.36, leadEnv: 0.62, leadDecay: 0.32, padCut: 0.56, padAttack: 0.26, padDetune: 0.56 },
    },
    {
      id: 'jungle', label: 'JUNGLE', bpm: [160, 176], swing: 0.14, modes: ['minor', 'dorian'],
      bassWave: 2, leadWave: 1, kick: 'breaks', clap: 'breaks', hat: 'busy16', bass: 'breaks', lead: 'sparse', pad: 'drone',
      fx: { drive: 0.32, delay: 0.2, space: 0.18 },
      tone: { kickDecay: 0.3, kickTune: 0.46, kickClick: 0.5, kickDrive: 0.38, clapBody: 0.45, clapDecay: 0.28, clapNoise: 0.98, hatDecay: 0.22, hatTone: 0.66, hatMetal: 0.68, bassCut: 0.42, bassRes: 0.54, bassEnv: 0.58, bassDecay: 0.3, leadCut: 0.5, leadRes: 0.4, leadEnv: 0.5, leadDecay: 0.36 },
    },
    {
      id: 'dnb', label: 'DRUM & BASS', bpm: [168, 180], swing: 0.08, modes: ['minor', 'phrygian'],
      bassWave: 1, leadWave: 1, kick: 'breaks', clap: 'breaks', hat: 'busy16', bass: 'roll16', lead: 'stabRare', pad: 'drone',
      fx: { drive: 0.4, delay: 0.18, space: 0.2 },
      tone: { kickDecay: 0.28, kickTune: 0.48, kickClick: 0.56, kickDrive: 0.46, clapBody: 0.5, clapDecay: 0.26, clapNoise: 0.95, hatDecay: 0.2, hatTone: 0.64, bassCut: 0.44, bassRes: 0.66, bassEnv: 0.66, bassDecay: 0.28, leadCut: 0.54, leadRes: 0.44, leadEnv: 0.54, leadDecay: 0.32 },
    },
    {
      id: 'footwork', label: 'FOOTWORK', bpm: [150, 165], swing: 0.1, modes: ['minor', 'phrygian'],
      bassWave: 1, leadWave: 1, kick: 'glitch', clap: 'breaks', hat: 'busy16', bass: 'glitch', lead: 'glitchArp', pad: 'none',
      fx: { drive: 0.36, delay: 0.22, space: 0.18 },
      tone: { kickDecay: 0.26, kickTune: 0.56, kickClick: 0.62, kickDrive: 0.44, clapBody: 0.55, clapDecay: 0.22, clapTone: 0.66, hatDecay: 0.2, hatTone: 0.7, bassCut: 0.44, bassRes: 0.68, bassEnv: 0.64, bassDecay: 0.24, leadCut: 0.58, leadRes: 0.52, leadEnv: 0.56, leadDecay: 0.24 },
    },
    {
      id: 'grime', label: 'GRIME', bpm: [134, 144], swing: 0.16, modes: ['phrygian', 'minor'],
      bassWave: 1, leadWave: 1, kick: 'garage', clap: 'garage', hat: 'garage', bass: 'funk16', lead: 'stabRare', pad: 'none',
      fx: { drive: 0.42, delay: 0.22, space: 0.18 },
      tone: { kickDecay: 0.34, kickTune: 0.46, kickClick: 0.5, kickDrive: 0.46, clapBody: 0.5, clapDecay: 0.28, clapTone: 0.54, hatMetal: 0.68, hatDecay: 0.26, bassCut: 0.4, bassRes: 0.7, bassEnv: 0.62, bassDecay: 0.28, leadCut: 0.46, leadRes: 0.55, leadEnv: 0.48, leadDecay: 0.34 },
    },
    {
      id: 'detroit', label: 'DETROIT', bpm: [122, 132], swing: 0.06, modes: ['dorian', 'minor'],
      bassWave: 0, leadWave: 0, kick: 'four', clap: 'back2', hat: 'off8', bass: 'roll16', lead: 'arp', pad: 'chord',
      fx: { drive: 0.24, delay: 0.24, space: 0.28 },
      tone: { kickDecay: 0.4, kickTune: 0.44, clapBody: 0.3, clapTone: 0.62, hatDecay: 0.3, hatTone: 0.64, hatMetal: 0.66, bassCut: 0.4, bassRes: 0.5, bassEnv: 0.54, bassDecay: 0.36, leadCut: 0.56, leadRes: 0.35, leadEnv: 0.5, leadDecay: 0.38, padCut: 0.5, padAttack: 0.4, padRelease: 0.55, padDetune: 0.56 },
    },
    {
      id: 'chicago', label: 'CHICAGO', bpm: [120, 128], swing: 0.2, modes: ['major', 'dorian'],
      bassWave: 0, leadWave: 0, kick: 'house', clap: 'back24', hat: 'houseOff', bass: 'houseOff', lead: 'stab', pad: 'chord',
      fx: { drive: 0.3, delay: 0.18, space: 0.22 },
      tone: { kickDecay: 0.46, kickTune: 0.46, clapBody: 0.3, clapNoise: 0.88, hatDecay: 0.42, hatMetal: 0.62, bassCut: 0.4, bassRes: 0.5, bassEnv: 0.52, bassDecay: 0.34, leadCut: 0.54, leadRes: 0.36, leadEnv: 0.5, leadDecay: 0.38, padCut: 0.52, padAttack: 0.32, padDetune: 0.54 },
    },
    {
      id: 'italo', label: 'ITALO', bpm: [112, 124], swing: 0.03, modes: ['minor', 'dorian'],
      bassWave: 2, leadWave: 0, kick: 'four', clap: 'back2', hat: 'off8', bass: 'rollOff', lead: 'arp', pad: 'chord',
      fx: { drive: 0.2, delay: 0.32, space: 0.3 },
      tone: { kickDecay: 0.44, kickTune: 0.48, kickClick: 0.42, clapBody: 0.32, clapTone: 0.6, hatDecay: 0.36, hatTone: 0.64, bassCut: 0.44, bassRes: 0.44, bassEnv: 0.52, bassDecay: 0.36, leadCut: 0.58, leadRes: 0.32, leadEnv: 0.54, leadDecay: 0.38, padCut: 0.54, padAttack: 0.3, padRelease: 0.58, padDetune: 0.62 },
    },
    {
      id: 'synthwave', label: 'SYNTHWAVE', bpm: [96, 112], swing: 0.04, modes: ['minor', 'dorian'],
      bassWave: 0, leadWave: 0, kick: 'house', clap: 'back2', hat: 'off8', bass: 'rollOff', lead: 'arpSlow', pad: 'chord',
      fx: { drive: 0.24, delay: 0.34, space: 0.36 },
      tone: { kickDecay: 0.5, kickTune: 0.4, kickClick: 0.3, kickDrive: 0.28, clapBody: 0.32, clapDecay: 0.36, clapNoise: 0.84, hatDecay: 0.4, hatTone: 0.56, bassCut: 0.38, bassRes: 0.46, bassEnv: 0.48, bassDecay: 0.42, leadCut: 0.54, leadRes: 0.34, leadEnv: 0.5, leadDecay: 0.46, padCut: 0.5, padAttack: 0.42, padRelease: 0.64, padDetune: 0.62 },
    },
    {
      id: 'ebm', label: 'EBM', bpm: [124, 136], swing: 0.0, modes: ['phrygian', 'minor'],
      bassWave: 1, leadWave: 1, kick: 'industrial', clap: 'back2', hat: 'industrial', bass: 'industrial', lead: 'stabDark', pad: 'drone',
      fx: { drive: 0.52, delay: 0.14, space: 0.22 },
      tone: { kickDecay: 0.36, kickTune: 0.4, kickClick: 0.66, kickDrive: 0.56, clapBody: 0.45, clapNoise: 0.9, hatMetal: 0.76, hatTone: 0.5, bassCut: 0.4, bassRes: 0.62, bassEnv: 0.58, bassDecay: 0.32, leadCut: 0.44, leadRes: 0.48, leadEnv: 0.48, leadDecay: 0.38, padCut: 0.34, padAttack: 0.56, padRelease: 0.58, padDetune: 0.64 },
    },
  ];

  // Style « Sans règles » : chaque partie pioche son propre caractère
  // parmi tous les styles (voir chaosStyle).
  STYLES.push({
    id: 'norules', label: 'SANS RÈGLES', chaos: true, bpm: [90, 160], swing: 0.0, modes: ['minor', 'dorian', 'phrygian', 'major', 'lydian'],
    bassWave: 0, leadWave: 1, kick: 'four', clap: 'back2', hat: 'off8', bass: 'roll16', lead: 'arp', pad: 'chord',
    fx: { drive: 0.3, delay: 0.2, space: 0.2 }, tone: {},
  });

  const BASE_TONE = {
    kickTune: 0.46, kickDecay: 0.42, kickClick: 0.4, kickDrive: 0.3,
    clapBody: 0.25, clapDecay: 0.34, clapTone: 0.55, clapNoise: 0.8,
    hatTune: 0.5, hatDecay: 0.34, hatTone: 0.6, hatMetal: 0.64,
    bassCut: 0.44, bassRes: 0.55, bassEnv: 0.55, bassDecay: 0.38,
    leadCut: 0.52, leadRes: 0.32, leadEnv: 0.5, leadDecay: 0.36,
    padCut: 0.45, padAttack: 0.45, padRelease: 0.52, padDetune: 0.5,
  };

  const TONE_KEYS = {
    kick: { tune: 'kickTune', decay: 'kickDecay', click: 'kickClick', drive: 'kickDrive' },
    clap: { body: 'clapBody', decay: 'clapDecay', tone: 'clapTone', noise: 'clapNoise' },
    hat: { tune: 'hatTune', decay: 'hatDecay', tone: 'hatTone', metal: 'hatMetal' },
    bass: { cutoff: 'bassCut', res: 'bassRes', env: 'bassEnv', decay: 'bassDecay' },
    lead: { cutoff: 'leadCut', res: 'leadRes', env: 'leadEnv', decay: 'leadDecay' },
    pad: { cutoff: 'padCut', attack: 'padAttack', release: 'padRelease', detune: 'padDetune' },
  };

  const BASS_GATE = { roll16: 0.62, rollOff: 0.62, acid16: 0.82, funk16: 0.6, houseOff: 0.56, breaks: 0.8, dub: 2.0, industrial: 0.8, garage: 0.56, drone: 7.8, glitch: 0.56 };
  const LEAD_GATE = { arp: 0.55, tranceArp: 0.5, arpSlow: 1.05, skank: 0.52, stab: 0.68, stabRare: 0.58, stabDark: 0.64, sparse: 2.7, glitchArp: 0.45 };

  // -------------------------------------------------------------------------
  // Hasard déterministe et petites aides musicales
  // -------------------------------------------------------------------------

  function mulberry32(a) {
    let t = a >>> 0;
    return function () {
      t = (t + 0x6d2b79f5) >>> 0;
      let x = t;
      x = Math.imul(x ^ (x >>> 15), x | 1);
      x ^= x + Math.imul(x ^ (x >>> 7), x | 61);
      return ((x ^ (x >>> 14)) >>> 0) / 4294967296;
    };
  }

  function pick(arr, rng) {
    return arr[Math.min(arr.length - 1, Math.floor(rng() * arr.length))];
  }

  function shuffle(arr, rng) {
    for (let i = arr.length - 1; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1));
      [arr[i], arr[j]] = [arr[j], arr[i]];
    }
    return arr;
  }

  function newSeed() {
    let s = 0;
    for (let i = 0; i < 4; i++) {
      s = (Math.imul(s ^ Math.floor(Math.random() * 0xffffffff), 0x9e3779b1) + 0x7f4a7c15) >>> 0;
    }
    return (s ^ (Date.now() & 0xffffffff)) >>> 0 || 1;
  }

  function seedHex(seed) {
    return '#' + (seed >>> 0).toString(16).toUpperCase().padStart(8, '0');
  }

  function scaleStep(scale, deg) {
    const n = scale.length;
    return scale[((deg % n) + n) % n] + 12 * Math.floor(deg / n);
  }

  function chordAt(scale, degree, size = 4) {
    const root = scaleStep(scale, degree);
    const chord = [];
    for (let i = 0; i < size; i++) chord.push(scaleStep(scale, degree + 2 * i) - root);
    return chord;
  }

  function chordQuality(chord) {
    const s = new Set(chord.map((n) => ((n % 12) + 12) % 12));
    if (s.has(3) && s.has(6) && s.has(10)) return 'm7b5';
    if (s.has(3) && s.has(7) && s.has(10)) return 'm7';
    if (s.has(4) && s.has(7) && s.has(11)) return 'M7';
    if (s.has(4) && s.has(7) && s.has(10)) return '7';
    if (s.has(3) && s.has(6)) return 'dim';
    if (s.has(3) && s.has(7)) return 'm';
    if (s.has(5) && s.has(7)) return 'sus4';
    if (s.has(4) && s.has(7)) return '';
    return '';
  }

  function chordLabel(chord, rootMidi) {
    const root = noteName(rootMidi + chord[0]).replace(/\d+/g, '');
    return root + chordQuality(chord);
  }

  function getStyle(id) {
    return STYLES.find((s) => s.id === id) || STYLES[0];
  }

  const KIND_POOL = {};

  function chaosStyle(seed) {
    if (!KIND_POOL.kick) {
      for (const k of ['kick', 'clap', 'hat', 'bass', 'lead', 'pad']) {
        KIND_POOL[k] = Array.from(new Set(STYLES.filter((s) => !s.chaos).map((s) => s[k])));
      }
    }
    const r = mulberry32(((seed >>> 0) ^ 0x5a17c0de) >>> 0);
    const kinds = {};
    for (const k of Object.keys(KIND_POOL)) kinds[k] = pick(KIND_POOL[k], r);
    kinds.bassWave = Math.floor(r() * 3);
    kinds.leadWave = Math.floor(r() * 3);
    const tone = {};
    for (const key of Object.keys(BASE_TONE)) tone[key] = Math.round((0.12 + r() * 0.76) * 100) / 100;
    const lo = 78 + Math.floor(r() * 50);
    return {
      kinds,
      tone,
      fx: { drive: 0.12 + r() * 0.5, delay: 0.08 + r() * 0.42, space: 0.06 + r() * 0.42 },
      swing: r() < 0.55 ? 0 : Math.round(r() * 30) / 100,
      bpm: [lo, lo + 10 + Math.floor(r() * 40)],
    };
  }

  function applyChaos(base, ch) {
    return Object.assign({}, base, ch.kinds, { tone: ch.tone, fx: ch.fx, swing: ch.swing, bpm: ch.bpm });
  }

  // Style effectif d'un rack (le style « Sans règles » garde son tirage).
  function styleOf(obj) {
    const base = getStyle(obj.styleId);
    return base.chaos && obj.chaos && obj.chaos.kinds ? applyChaos(base, obj.chaos) : base;
  }

  // -------------------------------------------------------------------------
  // Générateurs de motifs (16 pas)
  // -------------------------------------------------------------------------

  function blankSteps() {
    return Array.from({ length: 16 }, () => ({
      on: false, note: 0, accent: false, slide: false, open: false,
    }));
  }

  function genKick(kind, rng) {
    const s = blankSteps();
    const P = (i, acc = false) => {
      const k = ((i % 16) + 16) % 16;
      s[k].on = true;
      if (acc) s[k].accent = true;
    };
    switch (kind) {
      case 'acid':
        [0, 4, 8, 12].forEach((i) => P(i, i === 0));
        if (rng() < 0.25) P(14);
        break;
      case 'house':
        [0, 4, 8, 12].forEach((i) => P(i, i === 0 || i === 8));
        if (rng() < 0.3) P(14);
        break;
      case 'trance':
        [0, 4, 8, 12].forEach((i) => P(i, true));
        break;
      case 'electro':
        [0, 4, 8, 12].forEach((i) => P(i, i === 0));
        P(pick([3, 10, 11, 14], rng));
        if (rng() < 0.5) P(pick([6, 7, 15], rng));
        break;
      case 'breaks': {
        const pats = [[0, 2, 7, 8, 10], [0, 2, 5, 8, 10, 14], [0, 3, 6, 8, 11, 14], [0, 2, 6, 8, 10, 13]];
        pick(pats, rng).forEach((i) => P(i, i === 0 || i === 8));
        break;
      }
      case 'dub': {
        const pats = [[0, 4, 8, 12], [0, 3, 8, 11], [0, 6, 8, 14], [0, 4, 10, 12]];
        pick(pats, rng).forEach((i, k) => P(i, k === 0));
        break;
      }
      case 'soft':
        pick([[0, 8], [0, 10], [0, 6, 12]], rng).forEach((i) => P(i, i === 0));
        break;
      case 'glitch':
        P(0, true);
        P(8, true);
        for (let i = 1; i < 16; i++) if (i !== 8 && rng() < 0.15) P(i);
        if (rng() < 0.55) P(pick([3, 6, 10, 11, 14, 15], rng), true);
        break;
      case 'industrial':
        [0, 4, 8, 12].forEach((i) => P(i, true));
        if (rng() < 0.55) P(pick([3, 7, 10, 11, 15], rng));
        break;
      case 'garage':
        pick([[0, 4, 8, 12], [0, 3, 8, 11], [0, 2, 8, 10], [0, 4, 8, 10, 14]], rng).forEach((i, k) => P(i, k === 0));
        break;
      case 'downtempo':
        pick([[0, 7, 10], [0, 3, 10], [0, 4, 10], [0, 6, 11]], rng).forEach((i, k) => P(i, k === 0));
        break;
      default:
        [0, 4, 8, 12].forEach((i) => P(i, i === 0 || i === 8));
    }
    if (!s.some((x) => x.on)) P(0, true);
    return s;
  }

  function genClap(kind, rng) {
    const s = blankSteps();
    const P = (i, acc = false) => {
      const k = ((i % 16) + 16) % 16;
      s[k].on = true;
      if (acc) s[k].accent = true;
    };
    switch (kind) {
      case 'none':
        return s;
      case 'back2':
        P(4, true);
        P(12, true);
        break;
      case 'back24':
        P(4, true);
        P(12, true);
        if (rng() < 0.35) P(pick([7, 9, 15], rng));
        break;
      case 'electro':
        P(4, true);
        P(12, true);
        P(15);
        if (rng() < 0.45) P(7);
        break;
      case 'breaks':
        P(4, true);
        P(12, true);
        if (rng() < 0.8) P(rng() < 0.5 ? 7 : 9);
        if (rng() < 0.6) P(15);
        break;
      case 'dub':
        if (rng() < 0.5) {
          P(4, true);
          P(12, true);
        } else {
          P(8, true);
        }
        if (rng() < 0.4) P(15);
        break;
      case 'industrial':
        P(4, true);
        P(12, true);
        if (rng() < 0.65) P(pick([7, 10, 15], rng), true);
        break;
      case 'garage':
        P(4, true);
        P(12, true);
        if (rng() < 0.75) P(pick([7, 9, 11, 14, 15], rng));
        if (rng() < 0.35) P(pick([2, 10], rng));
        break;
      case 'downtempo':
        P(4, true);
        P(12, true);
        if (rng() < 0.35) P(15);
        break;
      case 'glitch':
        P(4, true);
        P(12, true);
        for (const i of [5, 7, 9, 10, 13, 14, 15]) if (rng() < 0.28) P(i);
        break;
      default:
        P(4, true);
        P(12, true);
    }
    return s;
  }

  function genHat(kind, rng) {
    const s = blankSteps();
    const H = (i, acc = false, open = false) => {
      const k = ((i % 16) + 16) % 16;
      s[k].on = true;
      s[k].open = !!open;
      if (acc) s[k].accent = true;
    };
    switch (kind) {
      case 'off8':
      case 'acid':
        [2, 6, 10, 14].forEach((i) => H(i, true, true));
        for (const i of [1, 3, 5, 7, 9, 11, 13, 15]) if (rng() < 0.42) H(i, false, false);
        break;
      case 'houseOff':
        [2, 6, 10, 14].forEach((i) => H(i, true, true));
        for (const i of [0, 3, 5, 7, 9, 11, 13, 15]) if (rng() < 0.35) H(i, false, false);
        if (rng() < 0.5) H(15, true, false);
        break;
      case 'tranceOff':
        [2, 6, 10, 14].forEach((i) => H(i, true, true));
        [0, 4, 8, 12].forEach((i) => H(i, false, false));
        for (const i of [1, 3, 5, 7, 9, 11, 13, 15]) if (rng() < 0.55) H(i, false, false);
        break;
      case 'electro':
        [0, 2, 3, 6, 8, 10, 11, 14].forEach((i) => H(i, i === 2 || i === 10, false));
        if (rng() < 0.6) H(14, true, true);
        for (const i of [1, 4, 5, 7, 9, 12, 13, 15]) if (rng() < 0.3) H(i, false, false);
        break;
      case 'busy16':
        for (let i = 0; i < 16; i++) H(i, i % 4 === 2, false);
        if (rng() < 0.7) H(14, true, true);
        break;
      case 'dub':
        for (const i of [2, 6, 10, 14]) if (rng() < 0.38) H(i, true, false);
        if (rng() < 0.5) H(10, true, true);
        if (rng() < 0.5) H(14, true, true);
        break;
      case 'sparse':
        pick([[2, 10], [6, 14], [2, 6, 10, 14]], rng).forEach((i) => {
          if (rng() < 0.65) H(i, false, false);
        });
        if (rng() < 0.4) H(pick([6, 14], rng), true, true);
        break;
      case 'glitch':
        for (const i of [0, 1, 2, 3, 5, 6, 7, 8, 9, 10, 11, 13, 14, 15]) if (rng() < 0.35) H(i, false, false);
        if (rng() < 0.5) H(pick([6, 14, 15], rng), true, true);
        break;
      case 'industrial':
        for (let i = 0; i < 16; i++) H(i, i % 4 === 2 || rng() < 0.15, false);
        if (rng() < 0.4) H(pick([6, 14], rng), true, true);
        break;
      case 'garage':
        for (const i of [1, 3, 5, 7, 9, 11, 13, 15]) if (rng() < 0.8) H(i, false, false);
        for (const i of [2, 6, 10, 14]) if (rng() < 0.5) H(i, true, true);
        if (rng() < 0.5) H(pick([0, 4, 8, 12], rng), false, false);
        break;
      case 'downtempo':
        for (const i of [2, 6, 10, 14]) if (rng() < 0.6) H(i, false, false);
        if (rng() < 0.55) H(pick([6, 14], rng), true, true);
        for (const i of [5, 9, 13]) if (rng() < 0.25) H(i, false, false);
        break;
      default:
        [2, 6, 10, 14].forEach((i) => H(i, true, true));
    }
    if (!s.some((x) => x.on)) H(2, true, true);
    return s;
  }

  function genBass(kind, rng, scale) {
    const s = blankSteps();
    const S = (i, deg, opts = {}) => {
      const k = ((i % 16) + 16) % 16;
      s[k].on = true;
      s[k].note = scaleStep(scale, deg);
      s[k].accent = !!opts.accent;
      s[k].slide = !!opts.slide;
      return s[k];
    };
    const R = () => pick([0, 0, 0, 4, 6, 7, 2], rng);
    const F = () => pick([0, 1, 2, 3, 4, 5, 6, 7], rng);

    switch (kind) {
      case 'roll16': {
        const offs = [2, 3, 6, 7, 10, 11, 14, 15];
        offs.forEach((i, k) => {
          const deg = k % 4 === 0 ? 0 : (rng() < 0.3 ? R() : 0);
          S(i, deg, { accent: k % 4 === 0 || rng() < 0.16, slide: k % 4 === 3 && rng() < 0.3 });
        });
        if (rng() < 0.35) S(0, 0, { accent: true });
        break;
      }
      case 'rollOff':
        [[2, 3], [6, 7], [10, 11], [14, 15]].forEach(([a, b], k) => {
          S(a, 0, { accent: true });
          S(b, k === 2 ? 4 : 0, { slide: rng() < 0.3 });
        });
        if (rng() < 0.5) S(0, 0, {});
        break;
      case 'acid16':
        for (let i = 0; i < 16; i++) {
          const p = i === 0 ? 1 : (i % 4 === 0 ? 0.85 : (i % 2 === 0 ? 0.62 : 0.73));
          if (rng() < p) {
            const deg = (i === 0 || i % 4 === 0)
              ? (rng() < 0.25 ? 7 : 0)
              : pick([0, 0, 0, 1, 2, 3, 4, 5, 6, 7, 8], rng);
            S(i, deg, { accent: rng() < 0.34 || (i % 4 === 0 && rng() < 0.35), slide: i > 0 && rng() < 0.2 });
          }
        }
        if (!s[0].on) S(0, 0, { accent: true });
        break;
      case 'funk16':
        [0, 3, 6, 8, 11, 14].forEach((i, k) => S(i, k % 2 === 0 ? 0 : R(), {
          accent: k === 0 || k === 3, slide: k === 2 || rng() < 0.12,
        }));
        for (const i of [1, 2, 5, 7, 9, 10, 13, 15]) if (rng() < 0.25) S(i, F(), { slide: rng() < 0.15 });
        break;
      case 'houseOff':
        [2, 6, 10, 14].forEach((i, k) => S(i, k === 2 ? R() : 0, { accent: true }));
        for (const i of [3, 7, 11, 15]) if (rng() < 0.3) S(i, F(), {});
        if (rng() < 0.3) S(0, 0, {});
        break;
      case 'breaks':
        [0, 2, 5, 8, 10, 13].forEach((i, k) => S(i, k === 2 || k === 5 ? R() : 0, {
          accent: k === 0 || k === 3 || k === 5, slide: k === 2 || k === 4,
        }));
        break;
      case 'dub': {
        const pats = [[0, 3, 6, 10, 11], [0, 3, 6, 8, 11, 14], [0, 6, 10, 14], [0, 2, 6, 10, 14, 15]];
        pick(pats, rng).forEach((i, k) => S(i, k === 0 ? 0 : (rng() < 0.45 ? R() : 0), {
          accent: k === 0 || rng() < 0.2, slide: rng() < 0.24,
        }));
        break;
      }
      case 'industrial':
        for (let i = 0; i < 16; i++) {
          if (i % 2 === 1 && rng() < 0.28) continue;
          S(i, i === 0 ? 0 : (rng() < 0.16 ? pick([1, 6, 7], rng) : 0), {
            accent: i % 4 === 0 || rng() < 0.2, slide: i > 0 && i % 8 === 7 && rng() < 0.45,
          });
        }
        break;
      case 'garage': {
        const pats = [[0, 3, 6, 8, 11, 14], [0, 2, 5, 8, 10, 13], [0, 3, 7, 10, 12, 15], [0, 4, 6, 8, 11, 14]];
        pick(pats, rng).forEach((i, k) => S(i, k % 3 === 0 ? 0 : (rng() < 0.5 ? R() : F()), {
          accent: k === 0 || k === 3, slide: rng() < 0.22,
        }));
        break;
      }
      case 'drone':
        S(0, 0, {});
        S(8, rng() < 0.5 ? 0 : 4, { slide: true });
        if (rng() < 0.7) S(14, 0, {});
        break;
      case 'glitch':
        for (let i = 0; i < 16; i++) {
          if (rng() < (i % 4 === 0 ? 0.55 : 0.22)) S(i, rng() < 0.55 ? 0 : F(), { accent: rng() < 0.35, slide: rng() < 0.25 });
        }
        if (!s[0].on) S(0, 0, { accent: true });
        break;
      default:
        [0, 4, 8, 12].forEach((i) => S(i, 0, {}));
    }
    if (!s.some((x) => x.on)) S(0, 0, { accent: true });
    return s;
  }

  function genLead(kind, rng, scale) {
    const s = blankSteps();
    const S = (i, deg, opts = {}) => {
      const k = ((i % 16) + 16) % 16;
      s[k].on = true;
      s[k].note = scaleStep(scale, deg);
      s[k].accent = !!opts.accent;
      s[k].slide = !!opts.slide;
      return s[k];
    };
    switch (kind) {
      case 'arp': {
        const motifs = [
          [0, 2, 4, 2, 4, 6, 4, 2, 0, 2, 4, 7, 4, 2, 0, 2],
          [0, 4, 2, 4, 6, 4, 2, 4, 0, 4, 7, 4, 7, 4, 2, 0],
          [0, 2, 4, 7, 4, 2, 0, 2, 2, 4, 6, 9, 6, 4, 2, 0],
        ];
        const motif = pick(motifs, rng);
        for (let i = 0; i < 16; i++) {
          if (rng() < (i % 4 === 0 ? 0.8 : 0.6)) S(i, motif[i], { accent: i % 8 === 0, slide: rng() < 0.08 });
        }
        if (!s.some((x) => x.on)) S(0, 0, { accent: true });
        break;
      }
      case 'tranceArp': {
        const motif = [0, 4, 2, 4, 7, 4, 6, 4, 0, 4, 2, 4, 9, 7, 4, 2];
        for (let i = 0; i < 16; i++) S(i, motif[i], { accent: i % 4 === 0 });
        if (rng() < 0.5) s[15].on = false;
        break;
      }
      case 'arpSlow': {
        const motif = [0, 2, 4, 6, 7, 6, 4, 2];
        for (let i = 0; i < 16; i += 2) {
          if (rng() < 0.85) S(i, motif[(i / 2) % 8], { accent: i % 8 === 0, slide: rng() < 0.08 });
        }
        if (rng() < 0.35) S(pick([3, 7, 11, 15], rng), pick([2, 4, 7], rng), {});
        break;
      }
      case 'skank':
        [2, 6, 10, 14].forEach((i, k) => S(i, k % 2 === 0 ? pick([2, 4], rng) : pick([0, 2, 4], rng), { accent: k === 0 || k === 2 }));
        break;
      case 'stab': {
        const pats = [[6, 14], [2, 10, 14], [3, 7, 11, 14], [6, 11, 14], [2, 7, 10, 15]];
        pick(pats, rng).forEach((i, k) => S(i, pick([0, 2, 4, 7, 9], rng), { accent: k === 0 }));
        break;
      }
      case 'stabRare':
        for (const i of [3, 6, 10, 14]) {
          if (rng() < 0.62) S(i, pick([7, 9, 11, 12], rng), { accent: rng() < 0.5, slide: rng() < 0.2 });
        }
        if (!s.some((x) => x.on)) S(10, 7, {});
        break;
      case 'stabDark': {
        const pats = [[3, 6, 11, 14], [2, 7, 10, 15], [0, 3, 10], [6, 11]];
        pick(pats, rng).forEach((i, k) => S(i, pick([0, 1, 4, 6, 8, 11], rng), { accent: k === 0, slide: rng() < 0.1 }));
        break;
      }
      case 'sparse': {
        const pats = [[0, 6, 12], [0, 4, 10], [0, 5, 11], [2, 9, 14]];
        pick(pats, rng).forEach((i, k) => S(i, pick([0, 2, 4, 6, 8], rng), { accent: k === 0 }));
        break;
      }
      case 'glitchArp':
        for (let i = 0; i < 16; i++) {
          if (rng() < (i % 4 === 0 ? 0.5 : 0.3)) S(i, pick([0, 1, 2, 4, 6, 7, 9, 11, 13], rng), { accent: rng() < 0.3, slide: rng() < 0.15 });
        }
        if (!s.some((x) => x.on)) S(0, 0, {});
        break;
      default:
        [2, 6, 10, 14].forEach((i) => S(i, 0, {}));
    }
    if (!s.some((x) => x.on)) S(0, 0, {});
    return s;
  }

  function genPad(kind, rng, scale) {
    const steps = blankSteps();
    if (kind === 'none') return { steps, active: false, gate: 7.6 };
    const put = (i, chord) => {
      steps[i].on = true;
      steps[i].chord = chord;
    };
    if (kind === 'drone') {
      put(0, chordAt(scale, 0, 4));
      if (rng() < 0.5) put(8, chordAt(scale, pick([3, 4, 5], rng), 4));
      return { steps, active: true, gate: 7.6 };
    }
    if (kind === 'sparse') {
      put(0, chordAt(scale, 0, 4));
      put(8, chordAt(scale, pick([3, 4, 5], rng), 4));
      put(13, chordAt(scale, 0, 3));
      return { steps, active: true, gate: 6.4 };
    }
    put(0, chordAt(scale, 0, 4));
    put(8, chordAt(scale, pick([3, 4, 5, 2, 6], rng), 4));
    if (rng() < 0.25) put(14, chordAt(scale, pick([0, 4], rng), 3));
    return { steps, active: true, gate: 7.6 };
  }

  function defaultPadChord(stepIdx) {
    const scale = SCALES[state.scaleName].notes;
    if (stepIdx < 8) return chordAt(scale, 0, 4);
    const deg = [3, 4, 5][Math.floor((stepIdx - 8) / 3) % 3];
    return chordAt(scale, deg, 4);
  }

  function makeCables(rng, patterns) {
    const active = (id) => !!(patterns[id] && patterns[id].active);
    const pool = CABLE_PAIRS.filter(([a, b]) => active(PARTS[a].id) && active(PARTS[b].id));
    shuffle(pool, rng);
    const want = clamp(2 + Math.floor(rng() * 3), 2, Math.max(2, Math.min(4, pool.length)));
    const chosen = pool.slice(0, Math.min(want, pool.length));
    // Un câble vers la nappe ou la basse rend le patch immédiatement audible.
    const must = pool.find(([a, b]) => (b === 5 || b === 3) && !chosen.some(([x, y]) => x === a && y === b));
    if (must && chosen.length) chosen[chosen.length - 1] = must;
    return chosen.sort((a, b) => a[1] - b[1] || a[0] - b[0]);
  }

  function makeArrangement(patterns, rng, style) {
    const on = (id) => {
      const pat = patterns[id];
      return !!(pat && pat.active && pat.steps.some((x) => x.on || (Array.isArray(x.chord) && x.chord.length)));
    };
    const base = {
      kick: [1, 1, 1, 1, 1, 1, 1, 1],
      clap: [0, 1, 1, 1, 1, 1, 1, 2],
      hat: [1, 1, 1, 1, 1, 1, 2, 2],
      bass: [1, 1, 1, 1, 2, 1, 1, 2],
      lead: [0, 0, 1, 1, 1, 1, 2, 2],
      pad: [1, 1, 1, 1, 1, 1, 1, 2],
    };
    if (style.id === 'ambient') {
      base.kick = [1, 1, 1, 1, 1, 1, 1, 1];
      base.clap = [0, 0, 0, 0, 0, 0, 0, 0];
      base.hat = [1, 1, 1, 1, 1, 1, 1, 1];
      base.bass = [1, 1, 1, 1, 1, 1, 1, 1];
      base.pad = [1, 1, 1, 1, 1, 1, 1, 1];
      base.lead = [0, 0, 0, 1, 1, 1, 1, 2];
    } else if (style.id === 'dub' || style.id === 'downtempo') {
      base.clap = [0, 0, 1, 1, 1, 1, 1, 2];
      base.lead = [0, 1, 1, 1, 1, 1, 1, 2];
    } else if (style.id === 'acid') {
      base.lead = [0, 0, 1, 1, 1, 1, 1, 2];
    }
    const out = {};
    for (const p of PARTS) {
      const id = p.id;
      if (!on(id)) {
        out[id] = Array(8).fill(0);
        continue;
      }
      const row = base[id].slice();
      for (let i = 2; i < 7; i++) {
        if (row[i] === 1 && rng() < 0.12) row[i] = 2;
      }
      if (!row.includes(2) && rng() < 0.6) row[6] = 2;
      out[id] = row;
    }
    return out;
  }

  function makeAutomation(style, rng) {
    const dark = ['ambient', 'dub', 'downtempo', 'industrial'].includes(style.id);
    const arr = [];
    for (let i = 0; i < 8; i++) {
      const arc = 0.48 + 0.24 * Math.sin((Math.PI * (i + 0.5)) / 8);
      const v = clamp(arc + (rng() * 2 - 1) * 0.13 - (dark ? 0.08 : 0), 0.12, 0.92);
      arr.push(Math.round(v * 100) / 100);
    }
    return arr;
  }

  // -------------------------------------------------------------------------
  // État, paramètres, génération et historique
  // -------------------------------------------------------------------------

  const state = {
    styleId: 'techno', bpm: 130, bars: 8, seed: 1, keyRoot: 36, scaleName: 'minor', swing: 0,
    parts: {}, cables: [], arrange: {}, automation: Array(8).fill(0.5), fades: Array(8).fill(0),
    fx: { drive: 0.3, delay: 0.2, space: 0.15, master: 1 }, rev: 0,
  };
  const undoStack = [];
  let editPattern = 'A';
  let patchSel = null;
  let tracePart = null;
  let hoverCable = -1;
  let selectedStep = null;
  const MAX_RACKS = 8;
  const rackSlots = Array(MAX_RACKS).fill(null);
  let activeRack = 0;
  let racksReady = false;
  let saveTimer = null;
  const STORAGE_KEY = 'modulawrecked-session-v2';

  function updateUndoButton() {
    if (els && els.undo) els.undo.disabled = undoStack.length === 0;
  }

  function pushUndo() {
    undoStack.push(JSON.stringify(state));
    if (undoStack.length > 40) undoStack.shift();
    updateUndoButton();
  }

  function replaceState(next) {
    for (const key of Object.keys(state)) if (!(key in next)) delete state[key];
    Object.assign(state, deepCopy(next));
    ensureStateShape();
  }

  function ensureStateShape() {
    state.bars = 8;
    state.exclude = Array.isArray(state.exclude) ? state.exclude.filter((id) => typeof id === 'string' && PART_INDEX[id] !== undefined) : [];
    if (state.layout && typeof state.layout === 'object' && !Array.isArray(state.layout)) {
      const clean = {};
      for (const [k, v] of Object.entries(state.layout)) {
        if (Array.isArray(v) && v.length === 2 && v.every((n) => Number.isFinite(Number(n)))) {
          clean[k] = [Math.max(0, Math.round(Number(v[0]))), Math.max(0, Math.round(Number(v[1])))];
        }
      }
      state.layout = clean;
    } else {
      state.layout = {};
    }
    if (state.chaos && (typeof state.chaos !== 'object' || !state.chaos.kinds)) delete state.chaos;
    state.fx = state.fx || {};
    const fxNum = (v, d, lo, hi) => clamp(Number.isFinite(Number(v)) ? Number(v) : d, lo, hi);
    state.fx.drive = fxNum(state.fx.drive, 0.3, 0, 1);
    state.fx.delay = fxNum(state.fx.delay, 0.2, 0, 1);
    state.fx.space = fxNum(state.fx.space, 0.15, 0, 1);
    state.fx.master = fxNum(state.fx.master, 1, 0, 1);
    state.fx.crush = fxNum(state.fx.crush, 0, 0, 1);
    // v4 : modules plus hauts, on décale les positions enregistrées avant.
    if (state.layoutV !== 4) {
      for (const k of Object.keys(state.layout)) {
        const v = state.layout[k];
        v[1] += v[1] >= 600 ? 52 : (v[1] >= 300 ? 26 : 0);
      }
      state.layoutV = 4;
    }
    state.automation = Array.from({ length: state.bars }, (_, i) => clamp(Number(state.automation?.[i] ?? 0.5), 0, 1));
    state.fades = Array.from({ length: state.bars }, (_, i) => (Number(state.fades?.[i]) > 0.5 ? 1 : 0));
    state.cables = Array.isArray(state.cables) ? state.cables.filter((c) => Array.isArray(c) && c.length === 2) : [];
    state.arrange = state.arrange || {};
    const fixSteps = (arr) => {
      const out = Array.isArray(arr) ? arr.slice(0, 16) : [];
      while (out.length < 16) out.push({ on: false, note: 0, accent: false, slide: false, open: false });
      return out.map((c) => Object.assign({ on: false, note: 0, accent: false, slide: false, open: false }, c || {}));
    };
    for (const p of PARTS) {
      const st = state.parts && state.parts[p.id];
      if (!st) throw new Error('partie manquante : ' + p.id);
      st.active = !!st.active;
      st.muted = !!st.muted;
      st.solo = !!st.solo;
      st.locked = !!st.locked;
      st.gain = fxNum(st.gain, 1, 0, 1.5);
      st.pan = fxNum(st.pan, 0, -1, 1);
      st.params = st.params || {};
      for (const k of p.knobs) if (!Number.isFinite(Number(st.params[k.key]))) st.params[k.key] = 0.5;
      if (p.id === 'bass' || p.id === 'lead') {
        if (!Number.isFinite(Number(st.params.wave))) st.params.wave = 0;
        if (!Number.isFinite(Number(st.params.gate))) st.params.gate = p.id === 'lead' ? 0.6 : 0.8;
      }
      if (p.id === 'pad' && !Number.isFinite(Number(st.params.gate))) st.params.gate = 7.6;
      for (const k of ['model', 'color', 'ftype']) if (k in st.params && !Number.isFinite(Number(st.params[k]))) delete st.params[k];
      st.steps = fixSteps(st.steps);
      st.stepsB = fixSteps(st.stepsB || st.steps);
      if (!Array.isArray(state.arrange[p.id]) || state.arrange[p.id].length !== state.bars) {
        state.arrange[p.id] = Array(state.bars).fill(st.active ? 1 : 0);
      }
    }
  }

  function validRack(obj) {
    return !!obj && typeof obj === 'object' && typeof obj.styleId === 'string' && STYLES.some((s) => s.id === obj.styleId) && obj.parts && PARTS.every((p) => !!obj.parts[p.id]);
  }

  function storeActiveRack() {
    if (!racksReady) return;
    try { rackSlots[activeRack] = JSON.parse(JSON.stringify(state)); } catch (_) { /* ignore */ }
  }

  function saveSession() {
    if (!racksReady) return;
    storeActiveRack();
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify({ app: 'ModulaWrecked', v: 2, activeRack, racks: rackSlots }));
    } catch (_) { /* stockage indisponible */ }
  }

  function scheduleSave() {
    if (!racksReady) return;
    clearTimeout(saveTimer);
    saveTimer = setTimeout(saveSession, 450);
  }

  function installSessionData(data) {
    if (!data || typeof data !== 'object') throw new Error('JSON invalide');
    let list;
    let active = 0;
    if (Array.isArray(data.racks)) {
      if (!data.racks.length) throw new Error('session vide');
      list = data.racks.slice(0, MAX_RACKS);
      active = clamp(Math.round(Number(data.activeRack) || 0), 0, MAX_RACKS - 1);
      if (!validRack(list[active])) {
        active = list.findIndex(validRack);
        if (active < 0) throw new Error('aucun rack valide');
      }
    } else if (validRack(data)) {
      list = [data];
    } else {
      throw new Error('format de rack non reconnu');
    }
    for (let i = 0; i < MAX_RACKS; i++) {
      const r = list[i];
      rackSlots[i] = validRack(r) ? JSON.parse(JSON.stringify(r)) : null;
    }
    activeRack = active;
    undoStack.length = 0;
    replaceState(deepCopy(rackSlots[activeRack]));
    patchSel = null;
    tracePart = null;
    hoverCable = -1;
    selectedStep = null;
    selCable = null;
    return true;
  }

  function switchRack(index) {
    index = clamp(Math.round(Number(index) || 0), 0, MAX_RACKS - 1);
    if (index === activeRack) return;
    storeActiveRack();
    const target = rackSlots[index];
    activeRack = index;
    undoStack.length = 0;
    patchSel = null;
    tracePart = null;
    hoverCable = -1;
    selectedStep = null;
    selCable = null;
    if (target && validRack(target)) {
      replaceState(deepCopy(target));
    } else {
      state.exclude = [];
      generateTrack(resolvePickStyle(), newSeed(), { keepLocked: false });
    }
    storeActiveRack();
    updateUndoButton();
    syncUi();
    if (!player.playing) {
      applyPlayhead(-1);
      setPlayingBar(-1);
      setPosReadout(-1);
    }
    restartRender();
    toast(target ? `Rack ${pad2(index + 1)} chargé.` : `Rack ${pad2(index + 1)} créé.`);
  }

  function applySessionData(data) {
    installSessionData(data);
    racksReady = true;
    storeActiveRack();
    syncUi();
    updateUndoButton();
    applyPlayhead(-1);
    setPlayingBar(-1);
    setPosReadout(-1);
    restartRender();
  }

  function buildSessionPayload() {
    storeActiveRack();
    return {
      app: 'ModulaWrecked', version: 2, activeRack,
      racks: rackSlots.map((r) => (r ? JSON.parse(JSON.stringify(r)) : null)),
    };
  }

  function makePartParams(partId, style, rng, toneOverrides, kinds, jitter = 0.07) {
    const t = Object.assign({}, BASE_TONE, style.tone || {}, toneOverrides || {});
    const J = (k, amt = jitter) => clamp(t[k] + (rng() * 2 - 1) * amt, 0.02, 0.98);
    switch (partId) {
      case 'kick':
        return { tune: J('kickTune'), decay: J('kickDecay'), click: J('kickClick'), drive: J('kickDrive', 0.05) };
      case 'clap':
        return { body: J('clapBody'), decay: J('clapDecay'), tone: J('clapTone'), noise: J('clapNoise', 0.05) };
      case 'hat':
        return { tune: J('hatTune'), decay: J('hatDecay'), tone: J('hatTone'), metal: J('hatMetal', 0.05) };
      case 'bass':
        return { cutoff: J('bassCut'), res: J('bassRes', 0.05), env: J('bassEnv', 0.05), decay: J('bassDecay'), wave: style.bassWave || 0, gate: BASS_GATE[kinds.bass] || 0.8 };
      case 'lead':
        return { cutoff: J('leadCut'), res: J('leadRes', 0.05), env: J('leadEnv', 0.05), decay: J('leadDecay'), wave: style.leadWave || 0, gate: LEAD_GATE[kinds.lead] || 0.6 };
      case 'pad':
        return { cutoff: J('padCut'), attack: J('padAttack'), release: J('padRelease'), detune: J('padDetune'), gate: kinds.padGate || 7.6 };
      default:
        return {};
    }
  }

  function currentToneOverrides() {
    const out = {};
    for (const p of PARTS) {
      for (const k of p.knobs) out[TONE_KEYS[p.id][k.key]] = state.parts[p.id].params[k.key];
    }
    return out;
  }

  function makePartPattern(id, style, rng, scale) {
    switch (id) {
      case 'kick': return { active: true, steps: genKick(style.kick, rng) };
      case 'clap': return { active: style.clap !== 'none', steps: genClap(style.clap, rng) };
      case 'hat': return { active: true, steps: genHat(style.hat, rng) };
      case 'bass': return { active: true, steps: genBass(style.bass, rng, scale) };
      case 'lead': return { active: true, steps: genLead(style.lead, rng, scale) };
      case 'pad': return genPad(style.pad, rng, scale);
      default: return { active: false, steps: blankSteps() };
    }
  }

  function buildPatterns(style, rng, scale) {
    const patterns = {};
    for (const p of PARTS) {
      const a = makePartPattern(p.id, style, rng, scale);
      const b = makePartPattern(p.id, style, rng, scale);
      patterns[p.id] = { active: !!a.active, steps: a.steps, stepsB: b.steps, gate: a.gate };
    }
    return patterns;
  }

  function patternSteps(st, which = editPattern) {
    return which === 'B' ? (st.stepsB || st.steps) : st.steps;
  }

  function ensureArrangementActive(id) {
    if (!Array.isArray(state.arrange[id]) || state.arrange[id].length !== state.bars) {
      state.arrange[id] = Array(state.bars).fill(1);
      return;
    }
    if (!state.arrange[id].some((v) => v > 0)) state.arrange[id] = Array(state.bars).fill(1);
  }

  function generateTrack(styleId, seed, { keepLocked = true } = {}) {
    const prev = keepLocked && state.parts && Object.keys(state.parts).length ? deepCopy(state) : null;
    if (!Array.isArray(state.exclude)) state.exclude = [];
    if (!state.layout || typeof state.layout !== 'object') state.layout = {};
    let style = getStyle(styleId);
    if (style.chaos) {
      state.chaos = chaosStyle(seed);
      style = applyChaos(style, state.chaos);
    } else {
      delete state.chaos;
    }
    const rng = mulberry32(seed);
    const scaleName = pick(style.modes, rng);
    const scale = SCALES[scaleName].notes;
    const keyRoot = pick(KEY_ROOTS, rng);

    state.styleId = style.id;
    state.seed = seed;
    state.scaleName = scaleName;
    state.keyRoot = keyRoot;
    state.bpm = Math.round(style.bpm[0] + rng() * (style.bpm[1] - style.bpm[0]));
    state.swing = clamp(style.swing * (0.8 + rng() * 0.4), 0, 0.45);
    state.fx = {
      drive: clamp(style.fx.drive + (rng() * 2 - 1) * 0.05, 0.02, 0.95),
      delay: clamp(style.fx.delay + (rng() * 2 - 1) * 0.06, 0, 0.92),
      space: clamp(style.fx.space + (rng() * 2 - 1) * 0.06, 0, 0.92),
      master: state.fx && Number.isFinite(Number(state.fx.master)) ? clamp(Number(state.fx.master), 0, 1) : 1,
    };
    const sounds = pickSounds(style, seed);
    state.fx.crush = sounds.crush;

    const kinds = { kick: style.kick, clap: style.clap, hat: style.hat, bass: style.bass, lead: style.lead, pad: style.pad };
    const patterns = buildPatterns(style, rng, scale);
    for (const id of state.exclude) if (patterns[id]) patterns[id].active = false;
    kinds.padGate = patterns.pad.gate;
    const roots = { kick: keyRoot, clap: keyRoot, hat: keyRoot, bass: keyRoot, lead: keyRoot + 24, pad: keyRoot + 12 };

    for (const p of PARTS) {
      const id = p.id;
      const pat = patterns[id];
      state.parts[id] = {
        active: !!pat.active,
        muted: false,
        solo: false,
        locked: false,
        gain: 1,
        pan: 0,
        root: roots[id],
        params: Object.assign(makePartParams(id, style, rng, null, kinds), sounds[id]),
        steps: pat.steps,
        stepsB: pat.stepsB,
      };
    }
    state.arrange = makeArrangement(patterns, rng, style);
    state.automation = makeAutomation(style, rng);
    state.fades = Array(state.bars).fill(0);
    if (rng() < 0.65) state.fades[4] = 1;
    if (rng() < 0.28) state.fades[6] = 1;
    if (prev) {
      for (const p of PARTS) {
        const id = p.id;
        if (prev.parts[id] && prev.parts[id].locked) {
          state.parts[id] = deepCopy(prev.parts[id]);
          if (Array.isArray(prev.arrange[id]) && prev.arrange[id].length === state.bars) {
            state.arrange[id] = prev.arrange[id].slice();
          }
        }
      }
    }
    state.cables = makeCables(rng, patterns);
    editPattern = 'A';
    patchSel = null;
    tracePart = null;
    hoverCable = -1;
    selectedStep = null;
    state.rev = (state.rev || 0) + 1;
  }

  function varyTrack() {
    pushUndo();
    const old = state;
    const tone = currentToneOverrides();
    const style = styleOf(old);
    const seed = newSeed();
    const rng = mulberry32(seed ^ 0x9e3779b9);
    const scale = SCALES[old.scaleName].notes;
    const kinds = { kick: style.kick, clap: style.clap, hat: style.hat, bass: style.bass, lead: style.lead, pad: style.pad };
    const patterns = buildPatterns(style, rng, scale);
    kinds.padGate = patterns.pad.gate;
    const next = deepCopy(old);
    next.seed = seed;

    for (const p of PARTS) {
      const id = p.id;
      if (old.parts[id].locked) continue;
      const cur = next.parts[id];
      const fresh = makePartParams(id, style, rng, tone, kinds, 0.025);
      const hidden = {};
      for (const k of SOUND_KEYS) if (k in old.parts[id].params) hidden[k] = old.parts[id].params[k];
      if ('gate' in fresh) hidden.gate = fresh.gate;
      cur.params = Object.assign({}, fresh, hidden);
      cur.steps = patterns[id].steps;
      cur.stepsB = patterns[id].stepsB;
      if (!patterns[id].active) cur.active = false;
      else if (id === 'pad') cur.active = true;
    }

    const all = [];
    PARTS.forEach((p) => { if (!old.parts[p.id].locked) p.knobs.forEach((k) => all.push([p.id, k.key])); });
    shuffle(all, rng);
    for (let i = 0; i < 3; i++) {
      const [id, key] = all[i];
      const params = next.parts[id].params;
      params[key] = clamp(params[key] + (rng() < 0.5 ? -1 : 1) * (0.14 + rng() * 0.18), 0.03, 0.97);
    }
    next.cables = old.cables;
    replaceState(next);
  }

  const SOUND_KEYS = ['wave', 'model', 'color', 'ftype'];

  function rerollKnobs() {
    pushUndo();
    const style = styleOf(state);
    const rng = mulberry32(newSeed());
    const kinds = { padGate: state.parts.pad.params.gate };
    for (const p of PARTS) {
      const st = state.parts[p.id];
      if (st.locked) continue;
      const fresh = makePartParams(p.id, style, rng, null, kinds);
      const updated = Object.assign({}, st.params);
      for (const k of p.knobs) updated[k.key] = fresh[k.key];
      st.params = updated;
    }
  }

  // Sons aléatoires : nouveaux modèles et timbres, motifs et boutons gardés.
  function rerollSounds() {
    pushUndo();
    const picks = pickSounds(styleOf(state), newSeed(), true);
    for (const p of PARTS) {
      const st = state.parts[p.id];
      if (st.locked) continue;
      st.params = Object.assign({}, st.params, picks[p.id]);
    }
    if (picks.crush > 0 || Math.random() < 0.5) state.fx.crush = picks.crush;
  }

  function rerollPart(partId) {
    const st = state.parts[partId];
    if (!st || st.locked) return;
    pushUndo();
    const style = styleOf(state);
    const rng = mulberry32(newSeed());
    const scale = SCALES[state.scaleName].notes;
    const kinds = { kick: style.kick, clap: style.clap, hat: style.hat, bass: style.bass, lead: style.lead, pad: style.pad, padGate: st.params.gate };
    const patA = makePartPattern(partId, style, rng, scale);
    const patB = makePartPattern(partId, style, rng, scale);
    if (partId === 'pad') kinds.padGate = patA.gate;
    const fresh = makePartParams(partId, style, rng, null, kinds);
    const hidden = {};
    for (const k of SOUND_KEYS) if (k in st.params) hidden[k] = st.params[k];
    if ('gate' in fresh) hidden.gate = fresh.gate;
    st.params = Object.assign({}, fresh, hidden);
    st.steps = patA.steps;
    st.stepsB = patB.steps;
    st.active = !!patA.active && (partId === 'pad' || patA.steps.some((x) => x.on));
    st.muted = false;
  }

  function serializeState(extra = {}) {
    const anySolo = PARTS.some((p) => state.parts[p.id].solo);
    const out = {
      bpm: state.bpm,
      bars: state.bars,
      swing: state.swing,
      seed: state.seed,
      fx: { drive: state.fx.drive, delay: state.fx.delay, space: state.fx.space, crush: clamp(Number(state.fx.crush) || 0, 0, 1), master: Number.isFinite(Number(state.fx.master)) ? clamp(Number(state.fx.master), 0, 1) : 1 },
      cables: state.cables.map(([a, b]) => [a, b]),
      automation: Array.from({ length: state.bars }, (_, i) => clamp(Number(state.automation[i] ?? 0.5), 0, 1)),
      fades: Array.from({ length: state.bars }, (_, i) => (state.fades && state.fades[i] ? 1 : 0)),
      clips: {},
      parts: PARTS.map((p) => {
        const st = state.parts[p.id];
        const params = {};
        for (const [k, v] of Object.entries(st.params)) {
          if (Number.isFinite(Number(v))) params[k] = Number(v);
        }
        const mapSteps = (steps) => steps.map((cell) => {
          const step = { on: !!cell.on, note: cell.note | 0, accent: !!cell.accent, slide: !!cell.slide, open: !!cell.open };
          if (p.id === 'pad') step.chord = Array.isArray(cell.chord) ? cell.chord.slice(0, 6) : [];
          return step;
        });
        return {
          id: p.id,
          enabled: Boolean(st.active && (anySolo ? st.solo : !st.muted)),
          root: st.root,
          gain: Number.isFinite(Number(st.gain)) ? clamp(Number(st.gain), 0, 1.5) : 1,
          pan: Number.isFinite(Number(st.pan)) ? clamp(Number(st.pan), -1, 1) : 0,
          locked: !!st.locked,
          params,
          steps: mapSteps(st.steps),
          steps_b: mapSteps(st.stepsB || st.steps),
        };
      }),
    };
    for (const p of PARTS) {
      const row = state.arrange[p.id] || Array(state.bars).fill(1);
      out.clips[p.id] = Array.from({ length: state.bars }, (_, i) => clamp(Math.round(Number(row[i] ?? 1)), 0, 2));
    }
    return Object.assign(out, extra);
  }

  function undoAction() {
    if (!undoStack.length) return;
    const prev = JSON.parse(undoStack.pop());
    replaceState(prev);
    patchSel = null;
    syncUi();
    if (renderTimer) { clearTimeout(renderTimer); renderTimer = null; }
    updateUndoButton();
    performRender();
    toast('Retour à l’état précédent.');
  }

  // -------------------------------------------------------------------------
  // Interface : références DOM, préférences, couleurs, noms
  // -------------------------------------------------------------------------

  const els = {
    app: $('#app'), rack: $('#rack'), sizer: $('#sizer'), world: $('#world'), modules: $('#modules'), cables: $('#cables'),
    cablePop: $('#cable-pop'), workspace: $('#workspace'),
    styleChips: $('#style-chips'), partChips: $('#part-chips'),
    seqInner: $('#seq-inner'), keys: $('#keys'), keysNote: $('#keys-note'), patToggle: $('#pat-toggle'),
    arrangeGrid: $('#arrange-grid'), mixList: $('#mix-list'), cableList: $('#cable-list'), cablesCount: $('#cables-count'),
    playBtn: $('#play'), stopBtn: $('#stop'), recBtn: $('#rec'), bpmInput: $('#bpm-input'),
    posReadout: $('#pos-readout'), posBars: $('#pos-bars'),
    statusDot: $('#status-dot'), statusText: $('#status-text'), engineTag: $('#engine-tag'),
    randomBtn: $('#random'), randomLabel: $('#random-label'), variationBtn: $('#variation'), knobsBtn: $('#knobs'), soundsBtn: $('#sounds'),
    undo: $('#undo'), clearBtn: $('#clear'), keyTag: $('#key-tag'), rackTabs: $('#rack-tabs'), rackAdd: $('#rack-add'),
    inspectorText: $('#inspector-text'), zoomReadout: $('#zoom-readout'), layoutReset: $('#layout-reset'),
    dock: $('#dock'), dockGrip: $('#dock-grip'), dockToggle: $('#dock-toggle'),
    projectExport: $('#project-export'), projectImport: $('#project-import'), projectFile: $('#project-file'),
    metaStyle: $('#meta-style'), metaKey: $('#meta-key'), metaTempo: $('#meta-tempo'), metaSeed: $('#meta-seed'),
    metaDuration: $('#meta-duration'), metaCables: $('#meta-cables'),
    rackId: $('#rack-id'), midiLearnBtn: $('#midi-learn'), bankBtn: $('#bank-btn'), bank: $('#bank'), rating: $('#rating'),
    cableModeBtn: $('#cable-mode'), coords: $('#coords'),
    themeBtn: $('#theme-btn'), toast: $('#toast'), toastText: $('#toast-text'), toastAct: $('#toast-act'), tip: $('#tip'),
  };

  const ZOOM_MIN = 0.35;
  const ZOOM_MAX = 1.75;
  const DOCK_TABS = ['seq', 'arrange', 'mix', 'cables', 'bank', 'project', 'help'];
  const UI_KEY = 'modulawrecked-ui';
  const ui = { theme: 'dark', zoom: 0, dockTab: 'seq', dockOpen: true, dockH: 250, tool: 'select', pickStyle: '', cables: 'mono' };

  function loadUiPrefs() {
    try {
      const raw = JSON.parse(localStorage.getItem(UI_KEY) || '{}');
      if (!raw || typeof raw !== 'object') return;
      // v3.1 : le thème Blame! (sombre) et les câbles mono deviennent la base.
      if (raw.v === 3 && (raw.theme === 'dark' || raw.theme === 'light')) ui.theme = raw.theme;
      if (Number(raw.zoom) > 0) ui.zoom = clamp(Number(raw.zoom), ZOOM_MIN, ZOOM_MAX);
      if (DOCK_TABS.includes(raw.dockTab)) ui.dockTab = raw.dockTab;
      if (typeof raw.dockOpen === 'boolean') ui.dockOpen = raw.dockOpen;
      if (Number.isFinite(Number(raw.dockH))) ui.dockH = clamp(Number(raw.dockH), 150, 900);
      if (raw.pickStyle === 'any' || STYLES.some((s) => s.id === raw.pickStyle)) ui.pickStyle = raw.pickStyle;
      if (raw.v === 3 && (raw.cables === 'mono' || raw.cables === 'color')) ui.cables = raw.cables;
    } catch (_) { /* préférences indisponibles */ }
  }

  function saveUiPrefs() {
    try {
      localStorage.setItem(UI_KEY, JSON.stringify({
        v: 3, theme: ui.theme, zoom: ui.zoom, dockTab: ui.dockTab, dockOpen: ui.dockOpen, dockH: ui.dockH, pickStyle: ui.pickStyle, cables: ui.cables,
      }));
    } catch (_) { /* stockage indisponible */ }
  }

  const PART_COLORS = { kick: '#c27f86', clap: '#c97a5d', hat: '#b49b4f', bass: '#c98647', lead: '#7f9a64', pad: '#8d82ad' };
  const PART_TITLE = { kick: 'Kick', clap: 'Clap', hat: 'Hat', bass: 'Bass', lead: 'Lead', pad: 'Pad' };

  function modelOf(id, st = state.parts && state.parts[id]) {
    const n = MODELS[id].length;
    const m = Math.round(Number(st && st.params && st.params.model) || 0);
    return ((m % n) + n) % n;
  }

  function modelInfo(id) {
    return MODELS[id][modelOf(id)];
  }

  // Nom affiché d'une voix : celui de son modèle (suffixé s'il est en double).
  function pname(id) {
    if (!state.parts || !state.parts[id]) return id;
    const name = modelInfo(id).name;
    const clash = PARTS.some((p) => p.id !== id && state.parts[p.id] && modelInfo(p.id).name === name);
    return clash ? `${name}·${PART_LETTER[id]}` : name;
  }
  const PART_LETTER = { kick: 'K', clap: 'C', hat: 'H', bass: 'B', lead: 'L', pad: 'P' };
  const PRIMARY_KNOB = { kick: 'tune', clap: 'decay', hat: 'decay', bass: 'cutoff', lead: 'cutoff', pad: 'cutoff' };
  const CLOCK_COLOR = '#5f9c98';
  const BUS_COLOR = '#6f88ad';
  const FX_COLOR = '#9884ad';
  const MOD_COLORS = ['#e5372a', '#6f88ad', '#b49b4f', '#5f9c98', '#c27f86', '#7f9a64', '#9884ad', '#c98647', '#8a8578', '#4f6f8c', '#a5654f', '#6b7f4b'];
  const STYLE_DOTS = ['#ff5b1f', '#2f2f2f', '#9a9a95', '#e0402f', '#f08cb0', '#5b9cf5', '#4cc2c6', '#79cc6d', '#a68cf0', '#e9c33a', '#f5973a', '#3fb6a8'];
  const STYLE_NAMES = { dnb: 'Drum & bass', idm: 'IDM', ebm: 'EBM', hardtechno: 'Hard techno', norules: 'Sans règles' };
  const WAVES = ['SAW', 'SQR', 'TRI', 'SIN'];
  const CABLE_FX_TEXT = { kick: 'hache le volume', clap: 'hache le volume', hat: 'hache le volume', bass: 'ouvre le filtre, baisse le volume', lead: 'ouvre le filtre, baisse le volume', pad: 'pompe (ducking)' };

  function styleName(id) {
    if (id === 'any') return 'Tous';
    if (STYLE_NAMES[id]) return STYLE_NAMES[id];
    const l = getStyle(id).label.toLowerCase();
    return l.charAt(0).toUpperCase() + l.slice(1);
  }

  function styleWord(id) {
    const n = styleName(id);
    return /^[A-Z]{2,}$/.test(n) ? n : n.toLowerCase();
  }

  function styleDot(id) {
    if (id === 'any') return 'conic-gradient(#ff5b1f, #e9c33a, #79cc6d, #5b9cf5, #a68cf0, #ff5b1f)';
    if (id === 'norules') return 'repeating-linear-gradient(45deg, #171717 0 2px, #ff5b1f 2px 4px)';
    const i = STYLES.findIndex((s) => s.id === id);
    return STYLE_DOTS[Math.max(0, i) % STYLE_DOTS.length];
  }

  function resolvePickStyle() {
    if (ui.pickStyle === 'any') return STYLES[Math.floor(Math.random() * STYLES.length)].id;
    if (ui.pickStyle && STYLES.some((s) => s.id === ui.pickStyle)) return ui.pickStyle;
    return state.styleId || 'techno';
  }

  function dbText(g) {
    if (!(g > 0.0005)) return '−∞';
    const r = Math.round(20 * Math.log10(g) * 10) / 10;
    return (r > 0 ? '+' : (r < 0 ? '−' : '')) + Math.abs(r).toFixed(1).replace('.', ',');
  }

  function panText(p) {
    const v = Math.round(p * 100);
    return v === 0 ? 'C' : (v < 0 ? 'G' + Math.abs(v) : 'D' + v);
  }

  function keyLabel(obj = state) {
    const sc = SCALES[obj.scaleName];
    return `${NOTE_NAMES[((obj.keyRoot % 12) + 12) % 12]} ${sc ? sc.label : ''}`.trim();
  }

  function isAudible(id, anySolo) {
    const st = state.parts[id];
    return !!st && st.active && (anySolo ? st.solo : !st.muted);
  }

  function anySoloOn() {
    return PARTS.some((p) => state.parts[p.id] && state.parts[p.id].solo);
  }

  // -------------------------------------------------------------------------
  // Contrôles : boutons rotatifs et faders reliés à l'état
  // -------------------------------------------------------------------------

  const GATE_RANGE = { bass: [0.25, 4], lead: [0.25, 4], pad: [1, 16] };
  const logMap = (v, lo, hi) => lo * Math.pow(hi / lo, v);
  const logInv = (x, lo, hi) => Math.log(x / lo) / Math.log(hi / lo);

  function ctlDef(id) {
    const [ns, a, b] = id.split(':');
    if (ns === 'p') {
      const pdef = PARTS[PART_INDEX[a]];
      if (!pdef) return null;
      const nm = () => pname(a).toUpperCase();
      if (b === 'color') {
        return {
          get: () => clamp(Number(state.parts[a].params.color ?? 0.5), 0, 1),
          set: (v) => { state.parts[a].params.color = Math.round(clamp(v, 0, 1) * 1000) / 1000; },
          text: (v) => String(Math.round(v * 100)),
          label: 'TIMBRE', get name() { return nm(); }, get hint() { return modelInfo(a).timbre || 'Sans effet sur ce modèle : changez de modèle avec ◀ ▶.'; }, def: 0.5,
        };
      }
      if (b === 'gate') {
        const [lo, hi] = GATE_RANGE[a];
        const defGate = a === 'pad' ? 7.6 : (a === 'lead' ? 0.6 : 0.8);
        return {
          get: () => clamp(logInv(clamp(Number(state.parts[a].params.gate) || defGate, lo, hi), lo, hi), 0, 1),
          set: (v) => { state.parts[a].params.gate = Math.round(logMap(clamp(v, 0, 1), lo, hi) * 100) / 100; },
          text: (v) => `${logMap(v, lo, hi).toFixed(2).replace('.', ',')} pas`,
          label: 'GATE', get name() { return nm(); }, hint: 'Durée des notes, en pas de double-croche.', def: logInv(defGate, lo, hi),
        };
      }
      const k = pdef.knobs.find((x) => x.key === b);
      if (!k) return null;
      return {
        get: () => clamp(Number(state.parts[a].params[b]) || 0, 0, 1),
        set: (v) => { state.parts[a].params[b] = clamp(v, 0, 1); },
        text: (v) => String(Math.round(v * 100)),
        label: k.label, get name() { return nm(); }, hint: k.hint, def: 0.5,
      };
    }
    if (ns === 'm') {
      if (!PARTS[PART_INDEX[a]]) return null;
      const nm = () => pname(a).toUpperCase();
      if (b === 'gain') {
        return {
          get: () => clamp(Number(state.parts[a].gain ?? 1), 0, 1.5) / 1.5,
          set: (v) => { state.parts[a].gain = Math.round(clamp(v, 0, 1) * 150) / 100; },
          text: (v) => `${dbText(v * 1.5)} dB`,
          label: 'NIVEAU', get name() { return nm(); }, hint: 'Volume de la voie, de 0 à 150 %.', def: 1 / 1.5,
        };
      }
      if (b === 'pan') {
        return {
          get: () => (clamp(Number(state.parts[a].pan ?? 0), -1, 1) + 1) / 2,
          set: (v) => { state.parts[a].pan = Math.round((clamp(v, 0, 1) * 2 - 1) * 100) / 100; },
          text: (v) => panText(v * 2 - 1),
          label: 'PAN', get name() { return nm(); }, hint: 'Panoramique gauche / droite.', def: 0.5,
        };
      }
      return null;
    }
    if (ns === 'fx') {
      const info = {
        drive: ['DRIVE', 'Saturation douce du bus master.', 0.3],
        delay: ['DELAY', 'Départ vers le delay ping-pong en croche pointée.', 0.2],
        space: ['SPACE', 'Départ vers la réverbération.', 0.15],
        crush: ['CRUSH', 'Réduction de bits et d’échantillonnage du bus master : du grain au massacre.', 0],
        master: ['MASTER', 'Volume général du rack.', 1],
      }[a];
      if (!info) return null;
      return {
        get: () => clamp(Number(state.fx[a]) || 0, 0, 1),
        set: (v) => { state.fx[a] = Math.round(clamp(v, 0, 1) * 1000) / 1000; },
        text: (v) => (a === 'master' ? `${dbText(v)} dB` : `${Math.round(v * 100)} %`),
        label: info[0], name: 'BUS', hint: info[1], def: info[2],
      };
    }
    if (ns === 'g' && a === 'bpm') {
      return {
        get: () => clamp((state.bpm - 50) / 140, 0, 1),
        set: (v) => { state.bpm = clamp(Math.round(50 + clamp(v, 0, 1) * 140), 50, 190); },
        text: (v) => `${Math.round(50 + v * 140)} BPM`,
        label: 'BPM', name: 'CLOCK', hint: 'Tempo du rack, de 50 à 190 BPM.', def: 80 / 140,
      };
    }
    if (ns === 'g' && a === 'swing') {
      return {
        get: () => clamp((Number(state.swing) || 0) / 0.45, 0, 1),
        set: (v) => { state.swing = Math.round(clamp(v, 0, 1) * 0.45 * 1000) / 1000; },
        text: (v) => `${Math.round(v * 45)} %`,
        label: 'SWING', name: 'CLOCK', hint: 'Retarde les doubles-croches paires.', def: 0,
      };
    }
    return null;
  }

  const ctlCache = new Map();
  function ctl(id) {
    if (!ctlCache.has(id)) ctlCache.set(id, ctlDef(id));
    return ctlCache.get(id);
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

  function knobHtml(id, size = 'md', tone = 'dark', label) {
    const c = ctl(id);
    if (!c) return '';
    const lab = label || c.label;
    return `<div class="kn kn-${size} kn-${tone}" role="slider" tabindex="0" data-ctl="${id}" data-label="${lab}" aria-label="${c.name} ${lab}" aria-valuemin="0" aria-valuemax="100">${KNOB_SVG}<span class="kn-lab">${lab}</span></div>`;
  }

  function faderHtml(id, meter, stereo = false) {
    const c = ctl(id);
    if (!c) return '';
    const marks = id === 'fx:master'
      ? [[0, '0'], [-6, '−6'], [-12, '−12'], [-24, '−24']].map(([db, t]) => [Math.pow(10, db / 20), t])
      : [[3.5, '+3'], [0, '0'], [-6, '−6'], [-12, '−12'], [-24, '−24']].map(([db, t]) => [Math.pow(10, db / 20) / 1.5, t]);
    const scale = marks.map(([v, t]) => `<span style="bottom:${(v * 100).toFixed(1)}%">${t}</span>`).join('');
    const tracks = stereo
      ? '<span class="fd-track"><span class="fd-meter" data-meter="L"></span></span><span class="fd-track"><span class="fd-meter" data-meter="R"></span></span>'
      : `<span class="fd-track"><span class="fd-meter" data-meter="${meter}"></span></span>`;
    return `<div class="fader${stereo ? ' stereo' : ''}" data-ctl="${id}" data-label="${c.label}" role="slider" tabindex="0" aria-label="${c.name} ${c.label}" aria-valuemin="0" aria-valuemax="100">${tracks}<span class="fd-thumb"></span><span class="fd-scale">${scale}</span></div>`;
  }

  function paintCtlEl(el, v, c) {
    if (el.classList.contains('kn')) {
      const g = el.querySelector('.kn-ptr');
      if (g) g.setAttribute('transform', `rotate(${(-135 + v * 270).toFixed(1)} 24 24)`);
    } else if (el.classList.contains('fader')) {
      el.style.setProperty('--v', v.toFixed(4));
    }
    el.setAttribute('aria-valuenow', String(Math.round(v * 100)));
    el.setAttribute('aria-valuetext', c.text(v));
  }

  function updateCtl(id) {
    const c = ctl(id);
    if (!c) return;
    const v = c.get();
    for (const el of document.querySelectorAll(`[data-ctl="${id}"]`)) paintCtlEl(el, v, c);
    for (const el of document.querySelectorAll(`[data-ctl-text="${id}"]`)) el.textContent = c.text(v);
  }

  function updateAllCtls() {
    const ids = new Set();
    for (const el of document.querySelectorAll('[data-ctl], [data-ctl-text]')) ids.add(el.dataset.ctl || el.dataset.ctlText);
    ids.forEach(updateCtl);
  }

  function afterCtl(id) {
    if (id === 'g:bpm' || id === 'g:swing') renderTempoBits();
    else if (id === 'fx:master') renderRackTabs();
    else if (id === 'fx:drive' || id === 'fx:delay' || id === 'fx:space' || id === 'fx:crush') renderLcds();
  }

  function applyCtl(id, v, delay = 90) {
    const c = ctl(id);
    if (!c) return;
    c.set(clamp(v, 0, 1));
    updateCtl(id);
    afterCtl(id);
    scheduleRender({ delay });
  }

  function ctlLabel(el, c) {
    return `${c.name} · ${el.dataset.label || c.label}`;
  }

  // Bulle de valeur au-dessus d'un contrôle
  function showTip(el, text) {
    if (!els.tip || !el) return;
    const r = el.getBoundingClientRect();
    els.tip.textContent = text;
    els.tip.style.left = `${Math.round(r.left + r.width / 2)}px`;
    els.tip.style.top = `${Math.round(r.top - 6)}px`;
    els.tip.classList.add('show');
  }

  function hideTip() {
    if (els.tip) els.tip.classList.remove('show');
  }

  function setInspector(text) {
    if (els.inspectorText) els.inspectorText.textContent = text;
  }

  // -------------------------------------------------------------------------
  // Modules du rack
  // -------------------------------------------------------------------------

  const MOD_H = 278;
  const MODULE_DEFS = [
    { id: 'clock', title: 'clock', w: 150 },
    { id: 'seq', title: 'multi seq', w: 440 },
    { id: 'kick', part: 'kick', title: 'kick', w: 150 },
    { id: 'clap', part: 'clap', title: 'clap', w: 150 },
    { id: 'hat', part: 'hat', title: 'metal', w: 150 },
    { id: 'bass', part: 'bass', title: 'acid', w: 250, dark: true },
    { id: 'lead', part: 'lead', title: 'lead', w: 200 },
    { id: 'pad', part: 'pad', title: 'chord', w: 220 },
    { id: 'mix', title: 'mix 6', w: 400 },
    { id: 'drive', title: 'drive', w: 110 },
    { id: 'delay', title: 'tape delay', w: 170 },
    { id: 'space', title: 'space', w: 170 },
    { id: 'out', title: 'output', w: 150 },
  ];
  const MODULE_BY_ID = Object.fromEntries(MODULE_DEFS.map((d) => [d.id, d]));
  const DEFAULT_LAYOUT = {
    clock: [30, 30], seq: [196, 30], kick: [652, 30], clap: [818, 30], hat: [984, 30],
    bass: [30, 358], lead: [296, 358], pad: [512, 358], mix: [748, 358],
    drive: [502, 686], delay: [628, 686], space: [814, 686], out: [1000, 686],
  };
  const worldSize = { w: 1200, h: 940 };
  const modRefs = { mods: {}, leds: {}, lcd: {}, seqmini: null, meters: [], stepCells: [] };
  const lastNote = { bass: '', lead: '', pad: '' };

  function layoutOf(id) {
    const l = state.layout && state.layout[id];
    if (Array.isArray(l) && l.length === 2 && Number.isFinite(l[0]) && Number.isFinite(l[1])) return l;
    return DEFAULT_LAYOUT[id] || [30, 30];
  }

  function modEffect(id) {
    if (id === 'bass' || id === 'lead') return 'ouvre le filtre (jusqu’à +2,2 octaves) et baisse le volume au rythme de la source';
    if (id === 'pad') return 'pompe le volume (ducking) au rythme de la source';
    return 'hache le volume au rythme de la source';
  }

  function jackHint(id) {
    const [m, r, p] = id.split(':');
    if (PART_INDEX[m] !== undefined) {
      const n = pname(m);
      if (r === 'env') return `ENV ${n} — enveloppe d’activité de la voie. Glissez vers une entrée MOD pour moduler.`;
      if (r === 'mod') return `MOD ${n} — reçoit une enveloppe : ${modEffect(m)}.`;
      if (r === 'trig') return `TRIG ${n} — déclenchements du séquenceur (retirer le câble coupe la voie).`;
      if (r === 'cv') return `${m === 'pad' ? 'CHD' : 'CV'} ${n} — hauteur des notes depuis le séquenceur.`;
      if (r === 'out') return `OUT ${n} — audio vers la tranche ${PART_INDEX[m] + 1} du mix (retirer le câble met la voie hors circuit).`;
    }
    if (m === 'seq') {
      if (r === 'g') return `GATE ${pname(p)} — déclenche la voie ${pname(p)}.`;
      if (r === 'cv') return `${p === 'pad' ? 'CHD' : 'CV'} ${pname(p)} — notes de la voie ${pname(p)}.`;
      if (r === 'clk') return 'CLK — horloge en doubles-croches.';
      if (r === 'rst') return 'RST — remise à zéro à chaque mesure.';
    }
    if (m === 'clock') return r === 'reset' ? 'RST — remise à zéro de l’horloge.' : `Sortie d’horloge ${r === 's16' ? 'double-croche' : (r === 'q' ? 'noire' : 'mesure')}.`;
    if (m === 'mix') {
      if (r === 'in') return `Entrée ${PART_INDEX[p] + 1} du mix — audio de ${pname(p)}.`;
      if (r === 'main') return 'MAIN — somme des six voies vers le drive.';
      if (r === 'send') return 'SEND — départ d’effets vers le tape delay.';
    }
    if (m === 'drive') return r === 'ret' ? 'RET — retour de la réverbération.' : (r === 'in' ? 'Entrée du bus master.' : 'Sortie du bus master vers output.');
    if (m === 'delay') return r === 'in' ? 'Entrée du delay ping-pong.' : 'Sortie du delay vers space.';
    if (m === 'space') return r === 'in' ? 'Entrée de la réverbération.' : 'Sortie de la réverbération vers le drive.';
    if (m === 'out') return 'Entrée de la sortie stéréo.';
    return '';
  }

  function jackHtml(id, label, dir) {
    return `<button type="button" class="jk jk-${dir}" data-jack="${id}" data-dir="${dir}" aria-label="${label} — ${dir === 'in' ? 'entrée' : 'sortie'}"><span class="jk-hole"></span><span class="jk-lab">${label}</span></button>`;
  }

  function bayHtml(ins, outs) {
    return `<div class="mod-bay"><div class="bay-group ins">${ins.map(([id, l]) => jackHtml(id, l, 'in')).join('')}</div>${outs.length ? `<div class="bay-group outs">${outs.map(([id, l]) => jackHtml(id, l, 'out')).join('')}</div>` : ''}</div>`;
  }

  function modelSelHtml(part, ftype) {
    const seg = ftype ? `<span class="seg-mini mm-filter" title="Type de filtre">${FILTER_TYPES.map((f, i) => `<button type="button" class="mbtn" data-act="ftype" data-part="${part}" data-ftype="${i}">${f}</button>`).join('')}</span>` : '';
    return `<div class="mod-model"><span class="mm-sel"><button type="button" class="mbtn mm-arrow prev" data-act="model" data-part="${part}" data-dir="-1" aria-label="Modèle précédent"></button><span class="mm-name" data-model-name="${part}">—</span><button type="button" class="mbtn mm-arrow next" data-act="model" data-part="${part}" data-dir="1" aria-label="Modèle suivant"></button></span><span class="mm-idx" data-model-idx="${part}"></span>${seg}</div>`;
  }

  function moduleHtml(def) {
    let body = '';
    let ins = [];
    let outs = [];
    const part = def.part;
    if (def.id === 'clock') {
      body = `<div class="lcd" data-lcd="clock">130 BPM</div>
        <div class="mod-row center">${knobHtml('g:bpm', 'lg', 'orange')}</div>
        <div class="mod-row split">${knobHtml('g:swing', 'sm')}<button type="button" class="mbtn" data-act="run" title="Lire / pause"><span class="mbtn-led"></span>RUN</button></div>`;
      ins = [['clock:reset', 'RST']];
      outs = [['clock:s16', '1/16'], ['clock:q', '1/4'], ['clock:bar', 'BAR']];
    } else if (def.id === 'seq') {
      body = `<div class="mod-row split"><div class="lcd lcd-inline" data-lcd="seq">—</div><span class="seg-mini"><button type="button" class="mbtn" data-act="pat" data-pattern="A" title="Afficher le motif A">A</button><button type="button" class="mbtn" data-act="pat" data-pattern="B" title="Afficher le motif B">B</button></span></div>
        <div class="sq-mini" data-seqmini></div>`;
      ins = [['seq:clk', 'CLK'], ['seq:rst', 'RST']];
      outs = PARTS.map((p) => [`seq:g:${p.id}`, `G·${PART_LETTER[p.id]}`]).concat([['seq:cv:bass', 'CV·B'], ['seq:cv:lead', 'CV·L'], ['seq:cv:pad', 'CHD']]);
    } else if (part === 'kick' || part === 'clap' || part === 'hat') {
      const pdef = PARTS[PART_INDEX[part]];
      const prim = PRIMARY_KNOB[part];
      body = `${modelSelHtml(part, false)}<div class="mod-row center">${knobHtml(`p:${part}:${prim}`, 'lg', 'orange')}</div>
        <div class="mod-row">${pdef.knobs.filter((k) => k.key !== prim).map((k) => knobHtml(`p:${part}:${k.key}`, 'md')).join('')}</div>`;
      ins = [[`${part}:trig`, 'TRIG'], [`${part}:mod`, 'MOD']];
      outs = [[`${part}:env`, 'ENV'], [`${part}:out`, 'OUT']];
    } else if (part === 'bass' || part === 'lead') {
      const head = part === 'bass'
        ? '<div class="led7"><span data-note="bass">- - -</span><small data-wave="bass">SAW</small></div>'
        : '<div class="lcd" data-lcd="lead">—</div>';
      body = `${modelSelHtml(part, true)}${head}
        <div class="mod-row">${knobHtml(`p:${part}:cutoff`, 'lg', 'orange')}${knobHtml(`p:${part}:res`, 'md')}${knobHtml(`p:${part}:env`, 'md')}</div>
        <div class="mod-row split">${knobHtml(`p:${part}:decay`, 'sm')}${knobHtml(`p:${part}:gate`, 'sm')}<span class="mm-slot"><span class="seg-mini mm-waves" title="Forme d’onde">${WAVES.map((w, i) => `<button type="button" class="mbtn" data-act="wave" data-part="${part}" data-wave="${i}">${w}</button>`).join('')}</span><span class="mm-timbre">${knobHtml(`p:${part}:color`, 'sm')}</span></span></div>`;
      ins = [[`${part}:trig`, 'TRIG'], [`${part}:cv`, 'CV'], [`${part}:mod`, 'MOD']];
      outs = [[`${part}:env`, 'ENV'], [`${part}:out`, 'OUT']];
    } else if (part === 'pad') {
      body = `${modelSelHtml('pad', false)}<div class="lcd" data-lcd="pad">—</div>
        <div class="mod-row">${knobHtml('p:pad:cutoff', 'lg', 'orange')}${knobHtml('p:pad:attack', 'md')}${knobHtml('p:pad:release', 'md')}</div>
        <div class="mod-row split">${knobHtml('p:pad:detune', 'sm')}${knobHtml('p:pad:gate', 'sm')}<span class="mm-timbre">${knobHtml('p:pad:color', 'sm')}</span></div>`;
      ins = [['pad:trig', 'TRIG'], ['pad:cv', 'CHD'], ['pad:mod', 'MOD']];
      outs = [['pad:env', 'ENV'], ['pad:out', 'OUT']];
    } else if (def.id === 'mix') {
      body = `<div class="mix-strips">${PARTS.map((p, i) => `<div class="mix-ch" data-mixch="${p.id}" style="--c:${PART_COLORS[p.id]}"><span class="mix-ch-head"><i></i>${i + 1} ${PART_LETTER[p.id]}</span><div class="mix-ch-row">${knobHtml(`m:${p.id}:gain`, 'md', 'dark', 'LVL')}<span class="mtr" data-meter="${p.id}"><i></i></span></div>${knobHtml(`m:${p.id}:pan`, 'sm', 'dark', 'PAN')}<span class="mix-ch-btns"><button type="button" class="mbtn" data-act="mute" data-part="${p.id}" title="Couper ${pname(p.id)}">M</button><button type="button" class="mbtn solo" data-act="solo" data-part="${p.id}" title="Solo ${pname(p.id)}">S</button></span></div>`).join('')}</div>`;
      ins = PARTS.map((p, i) => [`mix:in:${p.id}`, String(i + 1)]);
      outs = [['mix:main', 'MAIN'], ['mix:send', 'SEND']];
    } else if (def.id === 'drive') {
      body = `<div class="lcd" data-lcd="drive">SOFT CLIP</div><div class="mod-row center">${knobHtml('fx:drive', 'lg', 'orange')}</div><div class="mod-row center">${knobHtml('fx:crush', 'sm', 'dark', 'CRUSH')}</div>`;
      ins = [['drive:in', 'IN'], ['drive:ret', 'RET']];
      outs = [['drive:out', 'OUT']];
    } else if (def.id === 'delay') {
      body = `<div class="lcd" data-lcd="delay">1/8. PING-PONG</div><div class="mod-row center">${knobHtml('fx:delay', 'lg', 'orange', 'SEND')}</div>`;
      ins = [['delay:in', 'IN']];
      outs = [['delay:out', 'OUT']];
    } else if (def.id === 'space') {
      body = `<div class="lcd" data-lcd="space">HALL · SCHROEDER<small>RÉVERBÉRATION STÉRÉO</small></div><div class="mod-row center">${knobHtml('fx:space', 'lg', 'orange', 'SPACE')}</div>`;
      ins = [['space:in', 'IN']];
      outs = [['space:out', 'OUT']];
    } else if (def.id === 'out') {
      body = `<div class="mod-row center">${knobHtml('fx:master', 'md', 'orange', 'LEVEL')}</div><div class="out-meters"><span class="mtr" data-meter="L"><i></i></span><svg class="orb" viewBox="0 0 100 100" aria-hidden="true"><g class="orb-g"><circle cx="50" cy="50" r="44"/><ellipse cx="50" cy="50" rx="44" ry="13"/><ellipse cx="50" cy="50" rx="44" ry="29"/><line x1="6" y1="50" x2="94" y2="50"/><ellipse class="orb-m" cx="50" cy="50" rx="44" ry="44"/><ellipse class="orb-m" cx="50" cy="50" rx="31" ry="44"/><ellipse class="orb-m" cx="50" cy="50" rx="16" ry="44"/><ellipse class="orb-m" cx="50" cy="50" rx="2" ry="44"/></g></svg><span class="mtr" data-meter="R"><i></i></span></div>`;
      ins = [['out:in', 'IN']];
    }
    const [x, y] = layoutOf(def.id);
    const badges = part ? '<span class="mod-badge b-mute">MUTE</span><span class="mod-badge b-lock">LOCK</span>' : '';
    return `<article class="mod mod-${def.id}${def.dark ? ' mod-dark' : ''}" data-mod="${def.id}"${part ? ` data-part="${part}"` : ''} style="left:${x}px;top:${y}px;width:${def.w}px;height:${MOD_H}px">
      <header class="mod-head"><span class="mod-brand">M-${pad2(MODULE_DEFS.indexOf(def) + 1)}</span><span class="mod-title"${part ? ` data-mod-title="${part}"` : ''}>//${(part ? pname(part) : def.title).toUpperCase()}_</span>${badges}<span class="mod-led" data-led="${def.id}"></span></header>
      <div class="mod-body">${body}</div>
      ${bayHtml(ins, outs)}
      <footer class="mod-foot"><span class="mod-code" aria-hidden="true"></span>MW/SYS · ${def.id.toUpperCase()}</footer>
    </article>`;
  }

  function refreshMeterEls() {
    modRefs.meters = $$('[data-meter]');
  }

  function buildRack() {
    els.modules.innerHTML = MODULE_DEFS.map(moduleHtml).join('');
    modRefs.mods = {};
    for (const el of $$('.mod', els.modules)) modRefs.mods[el.dataset.mod] = el;
    modRefs.leds = {};
    for (const el of $$('[data-led]', els.modules)) modRefs.leds[el.dataset.led] = el;
    modRefs.lcd = {};
    for (const el of $$('[data-lcd]', els.modules)) modRefs.lcd[el.dataset.lcd] = el;
    modRefs.seqmini = $('[data-seqmini]', els.modules);
    refreshMeterEls();
    positionModules();
  }

  function positionModules() {
    for (const def of MODULE_DEFS) {
      const el = modRefs.mods[def.id];
      if (!el) continue;
      const [x, y] = layoutOf(def.id);
      el.style.left = `${x}px`;
      el.style.top = `${y}px`;
    }
    updateWorldSize();
  }

  function updateWorldSize() {
    let w = 0;
    let h = 0;
    for (const def of MODULE_DEFS) {
      const [x, y] = layoutOf(def.id);
      w = Math.max(w, x + def.w);
      h = Math.max(h, y + MOD_H);
    }
    worldSize.w = Math.max(900, w + 90);
    worldSize.h = Math.max(600, h + 130);
    els.world.style.width = `${worldSize.w}px`;
    els.world.style.height = `${worldSize.h}px`;
    applyZoom();
  }

  function applyZoom() {
    const z = ui.zoom || 1;
    els.world.style.transform = `scale(${z})`;
    els.sizer.style.width = `${Math.ceil(worldSize.w * z)}px`;
    els.sizer.style.height = `${Math.ceil(worldSize.h * z)}px`;
    els.rack.style.setProperty('--z', String(z));
    if (els.zoomReadout) els.zoomReadout.textContent = `${Math.round(z * 100)} %`;
  }

  function setZoom(next, ax, ay) {
    const z0 = ui.zoom || 1;
    const z = clamp(Math.round(next * 100) / 100, ZOOM_MIN, ZOOM_MAX);
    if (z === z0) return;
    const r = els.rack.getBoundingClientRect();
    const px = Number.isFinite(ax) ? ax : r.width / 2;
    const py = Number.isFinite(ay) ? ay : r.height / 2;
    const wx = (els.rack.scrollLeft + px) / z0;
    const wy = (els.rack.scrollTop + py) / z0;
    ui.zoom = z;
    applyZoom();
    els.rack.scrollLeft = wx * z - px;
    els.rack.scrollTop = wy * z - py;
    updateRulers();
    saveUiPrefs();
  }

  function fitZoom(widthOnly = false) {
    const r = els.rack.getBoundingClientRect();
    if (!r.width || !r.height) return;
    const zw = (r.width - 16) / worldSize.w;
    const zh = (r.height - 16) / worldSize.h;
    const z = clamp(widthOnly ? zw : Math.min(zw, zh), ZOOM_MIN, widthOnly ? 1 : 1.2);
    ui.zoom = Math.round(z * 100) / 100;
    applyZoom();
    els.rack.scrollLeft = 0;
    els.rack.scrollTop = 0;
    saveUiPrefs();
  }

  function renderLcds() {
    const L = modRefs.lcd;
    if (L.clock) L.clock.innerHTML = `${state.bpm} BPM<small>SWING ${Math.round((Number(state.swing) || 0) * 100)} % · 4/4</small>`;
    if (L.seq) L.seq.textContent = `${keyLabel()} · motif ${editPattern} · 16 pas`;
    const voiceTag = (id) => {
      const m = modelOf(id);
      if (m === 0) return WAVES[(Math.round(Number(state.parts[id].params.wave) || 0) % 4 + 4) % 4];
      return MODELS[id][m].name.toUpperCase();
    };
    const ft = (id) => FILTER_TYPES[(Math.round(Number(state.parts[id].params.ftype) || 0) % 3 + 3) % 3];
    const bassWave = modRefs.mods.bass && $('[data-wave="bass"]', modRefs.mods.bass);
    if (bassWave && bassWave.tagName === 'SMALL') bassWave.textContent = `${voiceTag('bass')} · ${ft('bass')}`;
    if (L.lead) L.lead.innerHTML = `${voiceTag('lead')} · ${lastNote.lead || noteName(state.parts.lead.root)}<small>MONO · ${FILTER_NAMES[['LP', 'BP', 'HP'].indexOf(ft('lead'))].toUpperCase()} 2 PÔLES</small>`;
    if (L.pad) {
      const labels = [];
      for (const cell of state.parts.pad.steps) {
        if (cell.on && Array.isArray(cell.chord) && cell.chord.length) {
          const l = chordLabel(cell.chord, state.parts.pad.root);
          if (!labels.includes(l)) labels.push(l);
        }
      }
      L.pad.innerHTML = `${labels.slice(0, 4).join(' · ') || 'AUCUN ACCORD'}<small>${lastNote.pad ? 'JOUE ' + lastNote.pad : keyLabel()}</small>`;
    }
    if (L.delay) L.delay.innerHTML = `1/8. PING-PONG<small>${Math.round((0.75 * 60000) / state.bpm)} MS · ${Math.round(state.fx.delay * 100)} %</small>`;
    if (L.drive) L.drive.innerHTML = `${state.fx.crush > 0.01 ? 'CLIP + CRUSH' : 'SOFT CLIP'}<small>${Math.round(state.fx.drive * 100)} %${state.fx.crush > 0.01 ? ' · ' + Math.round(state.fx.crush * 100) + ' %' : ''}</small>`;
    const note = modRefs.mods.bass && $('[data-note="bass"]', modRefs.mods.bass);
    if (note) note.textContent = lastNote.bass || noteName(state.parts.bass.root);
  }

  function renderSeqMini() {
    const box = modRefs.seqmini;
    if (!box) return;
    const anySolo = anySoloOn();
    box.innerHTML = PARTS.map((p) => {
      const st = state.parts[p.id];
      const steps = patternSteps(st);
      const beats = [0, 1, 2, 3].map((b) => `<span class="sqm-beat">${[0, 1, 2, 3].map((k) => {
        const i = b * 4 + k;
        const c = steps[i];
        return `<button type="button" class="sqm-cell${c.on ? ' on' : ''}${c.on && c.accent ? ' acc' : ''}" data-part="${p.id}" data-step="${i}" aria-label="${pname(p.id)} pas ${i + 1}"></button>`;
      }).join('')}</span>`).join('');
      return `<div class="sqm-row${isAudible(p.id, anySolo) ? '' : ' off'}" style="--c:${PART_COLORS[p.id]}"><span class="sqm-lab">${PART_LETTER[p.id]}</span>${beats}</div>`;
    }).join('');
    refreshStepCells();
  }

  function updateModules() {
    const anySolo = anySoloOn();
    for (const p of PARTS) {
      const st = state.parts[p.id];
      const el = modRefs.mods[p.id];
      if (!st || !el) continue;
      el.classList.toggle('off', !st.active);
      el.classList.toggle('muted', st.active && (st.muted || (anySolo && !st.solo)));
      el.classList.toggle('locked', !!st.locked);
      const m = modelOf(p.id);
      const info = MODELS[p.id][m];
      const title = $('[data-mod-title]', el);
      if (title) title.textContent = `//${pname(p.id).toUpperCase()}_`;
      const mn = $('[data-model-name]', el);
      if (mn) mn.textContent = info.name.toUpperCase();
      const mi = $('[data-model-idx]', el);
      if (mi) mi.textContent = `${m + 1}/${MODELS[p.id].length}`;
      el.classList.toggle('model-base', m === 0);
      el.classList.toggle('no-timbre', !info.timbre);
      if (p.id === 'bass' || p.id === 'lead') {
        const w = (Math.round(Number(st.params.wave) || 0) % 4 + 4) % 4;
        for (const b of $$('[data-act="wave"]', el)) b.classList.toggle('on', Number(b.dataset.wave) === w);
        const f = (Math.round(Number(st.params.ftype) || 0) % 3 + 3) % 3;
        for (const b of $$('[data-act="ftype"]', el)) b.classList.toggle('on', Number(b.dataset.ftype) === f);
      }
      const ch = modRefs.mods.mix && $(`[data-mixch="${p.id}"]`, modRefs.mods.mix);
      if (ch) {
        ch.classList.toggle('off', !isAudible(p.id, anySolo));
        const m = $('[data-act="mute"]', ch);
        const s = $('[data-act="solo"]', ch);
        if (m) m.classList.toggle('on', !!st.muted);
        if (s) s.classList.toggle('on', !!st.solo);
      }
    }
    if (modRefs.mods.seq) {
      for (const b of $$('[data-act="pat"]', modRefs.mods.seq)) b.classList.toggle('on', b.dataset.pattern === editPattern);
    }
    renderSeqMini();
    renderLcds();
  }

  // -------------------------------------------------------------------------
  // Câbles : modèle, dessin, branchement
  // -------------------------------------------------------------------------

  let cableModel = [];
  let selCable = null;
  let dragCable = null;

  function tint(hex, amt) {
    const n = parseInt(hex.slice(1), 16);
    const mix = (c) => Math.round(c + (255 - c) * amt);
    const r = mix((n >> 16) & 255);
    const g = mix((n >> 8) & 255);
    const b = mix(n & 255);
    return '#' + ((1 << 24) + (r << 16) + (g << 8) + b).toString(16).slice(1);
  }

  function cableKey(c) {
    return `${c.from}>${c.to}`;
  }

  function computeCables() {
    const list = [];
    const anySolo = anySoloOn();
    const add = (from, to, kind, color, extra = {}) => list.push(Object.assign({ from, to, kind, color }, extra));
    add('clock:s16', 'seq:clk', 'clock', CLOCK_COLOR);
    add('clock:bar', 'seq:rst', 'clock', tint(CLOCK_COLOR, 0.35));
    for (const p of PARTS) {
      const st = state.parts[p.id];
      if (!st.active) continue;
      const dim = !isAudible(p.id, anySolo);
      if (!st.muted) add(`seq:g:${p.id}`, `${p.id}:trig`, 'gate', PART_COLORS[p.id], { part: p.id, dim });
      if (p.id === 'bass' || p.id === 'lead' || p.id === 'pad') add(`seq:cv:${p.id}`, `${p.id}:cv`, 'cv', tint(PART_COLORS[p.id], 0.4), { part: p.id, dim });
      add(`${p.id}:out`, `mix:in:${p.id}`, 'audio', PART_COLORS[p.id], { part: p.id, dim });
    }
    add('mix:main', 'drive:in', 'bus', BUS_COLOR);
    add('mix:send', 'delay:in', 'bus', tint(BUS_COLOR, 0.3));
    add('delay:out', 'space:in', 'bus', FX_COLOR);
    add('space:out', 'drive:ret', 'bus', tint(FX_COLOR, 0.3));
    add('drive:out', 'out:in', 'bus', BUS_COLOR);
    state.cables.forEach(([a, b], i) => {
      if (!PARTS[a] || !PARTS[b]) return;
      add(`${PARTS[a].id}:env`, `${PARTS[b].id}:mod`, 'mod', MOD_COLORS[i % MOD_COLORS.length], { index: i, a, b });
    });
    return list;
  }

  function describeCable(c) {
    const [fm, fr] = c.from.split(':');
    const [tm] = c.to.split(':');
    switch (c.kind) {
      case 'mod': return [`${pname(fm)} ENV → ${pname(tm)} MOD`, CABLE_FX_TEXT[tm]];
      case 'gate': return [`seq G·${PART_LETTER[c.part]} → ${pname(c.part)} TRIG`, 'retirer = couper la voie'];
      case 'audio': return [`${pname(c.part)} OUT → mix ${PART_INDEX[c.part] + 1}`, 'retirer = voie hors circuit'];
      case 'cv': return [`seq ${c.part === 'pad' ? 'CHD' : 'CV'} → ${pname(c.part)}`, 'hauteur des notes (fixe)'];
      case 'clock': return [fr === 'bar' ? 'clock BAR → seq RST' : 'clock 1/16 → seq CLK', 'horloge (fixe)'];
      default: {
        const name = (m) => (MODULE_BY_ID[m] ? MODULE_BY_ID[m].title : m);
        return [`${name(fm)} → ${name(tm)}`, 'bus d’effets (fixe)'];
      }
    }
  }

  function cablePath(p1, p2) {
    const [x1, y1] = p1;
    const [x2, y2] = p2;
    const dx = x2 - x1;
    const dist = Math.hypot(dx, y2 - y1);
    const sag = clamp(dist * 0.32 + 22, 26, 190);
    const c1x = x1 + dx * 0.28;
    const c2x = x2 - dx * 0.28;
    return `M${x1.toFixed(1)} ${y1.toFixed(1)} C${c1x.toFixed(1)} ${(y1 + sag).toFixed(1)} ${c2x.toFixed(1)} ${(y2 + sag).toFixed(1)} ${x2.toFixed(1)} ${y2.toFixed(1)}`;
  }

  function cableMid(c) {
    const [x1, y1] = c.p1;
    const [x2, y2] = c.p2;
    const dx = x2 - x1;
    const dist = Math.hypot(dx, y2 - y1);
    const sag = clamp(dist * 0.32 + 22, 26, 190);
    const c1 = [x1 + dx * 0.28, y1 + sag];
    const c2 = [x2 - dx * 0.28, y2 + sag];
    return [(x1 + 3 * c1[0] + 3 * c2[0] + x2) / 8, (y1 + 3 * c1[1] + 3 * c2[1] + y2) / 8];
  }

  function worldRect() {
    return els.world.getBoundingClientRect();
  }

  function jackEl(id) {
    return els.modules.querySelector(`.jk[data-jack="${id}"]`);
  }

  function jackCenter(id, wr, z) {
    const el = jackEl(id);
    const hole = el && el.querySelector('.jk-hole');
    if (!hole) return null;
    const r = hole.getBoundingClientRect();
    return [(r.left + r.width / 2 - wr.left) / z, (r.top + r.height / 2 - wr.top) / z];
  }

  function clientToWorld(x, y) {
    const wr = worldRect();
    const z = ui.zoom || 1;
    return [(x - wr.left) / z, (y - wr.top) / z];
  }

  let cableRaf = null;
  function requestCables() {
    if (cableRaf != null) return;
    cableRaf = requestAnimationFrame(() => {
      cableRaf = null;
      drawCables();
    });
  }

  function drawCables() {
    const svg = els.cables;
    if (!svg || !state.parts || !state.parts.kick) return;
    svg.setAttribute('viewBox', `0 0 ${worldSize.w} ${worldSize.h}`);
    svg.setAttribute('width', String(worldSize.w));
    svg.setAttribute('height', String(worldSize.h));
    const wr = worldRect();
    const z = ui.zoom || 1;
    cableModel = computeCables();
    const trace = tracePart;
    let out = '';
    for (const el of $$('.jk.plugged', els.modules)) {
      el.classList.remove('plugged');
      el.style.removeProperty('--c');
    }
    cableModel.forEach((c, i) => {
      const p1 = jackCenter(c.from, wr, z);
      const p2 = jackCenter(c.to, wr, z);
      if (!p1 || !p2) return;
      c.p1 = p1;
      c.p2 = p2;
      const d = cablePath(p1, p2);
      const key = cableKey(c);
      const touches = trace && (c.from.split(':')[0] === trace || c.to.split(':')[0] === trace || (c.part && c.part === trace));
      const cls = ['cab', `cab-${c.kind}`];
      if (c.dim) cls.push('dim');
      if (selCable === key) cls.push('sel');
      if (hoverCable === key) cls.push('hot');
      if (trace) cls.push(touches ? 'hot' : 'fade');
      out += `<g class="${cls.join(' ')}" data-cable="${i}" style="--c:${c.color}"><path class="cab-shade" d="${d}"/><path class="cab-line" d="${d}"/><path class="cab-flow" d="${d}"/><path class="cab-hit" d="${d}" pathLength="100"/><circle class="cab-plug" cx="${p1[0].toFixed(1)}" cy="${p1[1].toFixed(1)}" r="5.4"/><circle class="cab-plug-core" cx="${p1[0].toFixed(1)}" cy="${p1[1].toFixed(1)}" r="2"/><circle class="cab-plug" cx="${p2[0].toFixed(1)}" cy="${p2[1].toFixed(1)}" r="5.4"/><circle class="cab-plug-core" cx="${p2[0].toFixed(1)}" cy="${p2[1].toFixed(1)}" r="2"/></g>`;
      for (const id of [c.from, c.to]) {
        const j = jackEl(id);
        if (j) {
          j.classList.add('plugged');
          j.style.setProperty('--c', c.color);
        }
      }
    });
    if (dragCable && dragCable.moved) {
      const p1 = jackCenter(dragCable.jack, wr, z);
      if (p1) {
        const p2 = dragCable.cur;
        const pair = dragCable.dir === 'out' ? [p1, p2] : [p2, p1];
        const d = cablePath(pair[0], pair[1]);
        out += `<g class="cab cab-temp hot" style="--c:var(--accent)"><path class="cab-shade" d="${d}"/><path class="cab-line" d="${d}"/><circle class="cab-plug" cx="${p2[0].toFixed(1)}" cy="${p2[1].toFixed(1)}" r="5.4"/></g>`;
      }
    }
    svg.innerHTML = out;
    renderCablePop();
  }

  function renderCablePop() {
    const pop = els.cablePop;
    if (!pop) return;
    const c = selCable ? cableModel.find((x) => cableKey(x) === selCable) : null;
    if (!c || !c.p1) {
      pop.hidden = true;
      return;
    }
    const [mx, my] = cableMid(c);
    const [title, effect] = describeCable(c);
    const removable = c.kind === 'mod' || c.kind === 'audio' || c.kind === 'gate';
    pop.style.setProperty('--c', c.color);
    pop.style.left = `${mx.toFixed(1)}px`;
    pop.style.top = `${my.toFixed(1)}px`;
    const src = c.from.split(':')[0];
    pop.innerHTML = `<i></i><span>${title}</span><small>${effect}</small><button type="button" data-cab-src="${src}" title="Aller à la source" aria-label="Aller au module source">SRC</button>${removable ? '<button type="button" data-cab-del title="Retirer ce câble (Suppr)" aria-label="Retirer ce câble"><svg class="ic"><use href="#i-x"/></svg></button>' : ''}`;
    pop.hidden = false;
  }

  function selectCable(key) {
    selCable = key;
    const c = key ? cableModel.find((x) => cableKey(x) === key) : null;
    if (c) {
      const [title, effect] = describeCable(c);
      setInspector(`CÂBLE ${title} — ${effect}.`);
    }
    requestCables();
    renderCableList();
  }

  function removeSelectedCable() {
    const c = selCable ? cableModel.find((x) => cableKey(x) === selCable) : null;
    if (!c) return;
    selCable = null;
    if (c.kind === 'mod') {
      removeCableAt(c.index);
    } else if (c.kind === 'audio') {
      pushUndo();
      state.parts[c.part].active = false;
      if (!state.exclude.includes(c.part)) state.exclude.push(c.part);
      syncUi();
      scheduleRender({ delay: 30 });
      toast(`${pname(c.part)} hors circuit. Rebranchez OUT → mix ${PART_INDEX[c.part] + 1} pour la réactiver.`, 3200);
    } else if (c.kind === 'gate') {
      pushUndo();
      state.parts[c.part].muted = true;
      state.parts[c.part].solo = false;
      syncUi();
      scheduleRender({ delay: 30 });
      toast(`${pname(c.part)} coupé : plus de gate. Rebranchez G·${PART_LETTER[c.part]} → TRIG pour l’entendre.`, 3200);
    } else {
      toast('Câble fixe : horloge, CV et bus d’effets sont gérés par le moteur.', 2600);
      requestCables();
    }
  }

  function jackDir(id) {
    const el = jackEl(id);
    return el ? el.dataset.dir : '';
  }

  function jackCandidates(id) {
    const [m, r, p] = id.split(':');
    const out = [];
    if (PART_INDEX[m] !== undefined) {
      if (r === 'env') PARTS.forEach((q) => { if (q.id !== m) out.push(`${q.id}:mod`); });
      else if (r === 'mod') PARTS.forEach((q) => { if (q.id !== m) out.push(`${q.id}:env`); });
      else if (r === 'out') out.push(`mix:in:${m}`);
      else if (r === 'trig') out.push(`seq:g:${m}`);
    } else if (m === 'mix' && r === 'in') {
      out.push(`${p}:out`);
    } else if (m === 'seq' && r === 'g') {
      out.push(`${p}:trig`);
    }
    return out;
  }

  function updatePatchUi() {
    const cands = new Set(patchSel ? jackCandidates(patchSel) : []);
    for (const j of $$('.jk', els.modules)) {
      j.classList.toggle('sel', j.dataset.jack === patchSel);
      j.classList.toggle('cand', cands.has(j.dataset.jack));
    }
    els.workspace.classList.toggle('patching', !!patchSel || !!(dragCable && dragCable.moved));
  }

  function addModCable(fromPart, toPart, { toggle = true } = {}) {
    const a = PART_INDEX[fromPart];
    const b = PART_INDEX[toPart];
    if (!Number.isInteger(a) || !Number.isInteger(b) || a === b) {
      toast('Un module ne peut pas se moduler lui-même.', 2200);
      return false;
    }
    const existing = state.cables.findIndex(([x, y]) => x === a && y === b);
    if (existing >= 0) {
      if (!toggle) return false;
      removeCableAt(existing);
      return true;
    }
    if (state.cables.length >= 12) {
      toast('Limite de 12 câbles de modulation atteinte.', 2200);
      return false;
    }
    pushUndo();
    state.cables.push([a, b]);
    state.cables.sort((x, y) => x[1] - y[1] || x[0] - y[0]);
    patchSel = null;
    syncUi();
    scheduleRender({ delay: 30 });
    toast(`Câble ${pname(fromPart)} ENV → ${pname(toPart)} MOD : ${CABLE_FX_TEXT[toPart]}.`);
    return true;
  }

  function addOrRemoveCable(fromId, toId) {
    return addModCable(fromId, toId, { toggle: true });
  }

  function removeCableAt(index) {
    if (!state.cables[index]) return;
    pushUndo();
    const [a, b] = state.cables[index];
    state.cables.splice(index, 1);
    patchSel = null;
    selCable = null;
    syncUi();
    scheduleRender({ delay: 30 });
    toast(`Câble ${pname(PARTS[a].id)} → ${pname(PARTS[b].id)} retiré.`);
  }

  function connectJacks(a, b) {
    patchSel = null;
    if (!a || !b || a === b) {
      updatePatchUi();
      return;
    }
    let from = a;
    let to = b;
    if (jackDir(a) === 'in' && jackDir(b) === 'out') {
      from = b;
      to = a;
    }
    if (jackDir(from) !== 'out' || jackDir(to) !== 'in') {
      updatePatchUi();
      toast('Reliez une sortie (case sombre) à une entrée.', 2400);
      return;
    }
    const [fm, fr, fp] = from.split(':');
    const [tm, tr, tp] = to.split(':');
    if (fr === 'env' && tr === 'mod' && PART_INDEX[fm] !== undefined && PART_INDEX[tm] !== undefined) {
      addModCable(fm, tm);
      updatePatchUi();
      return;
    }
    if (fr === 'out' && tm === 'mix' && tr === 'in' && PART_INDEX[fm] !== undefined) {
      if (fm !== tp) {
        toast(`Chaque voix a sa tranche : branchez ${pname(fm)} OUT sur l’entrée ${PART_INDEX[fm] + 1} du mix.`, 3000);
      } else if (state.parts[fm].active) {
        toast('Ce câble est déjà branché.', 2000);
      } else {
        pushUndo();
        activatePart(fm);
        syncUi();
        scheduleRender({ delay: 30 });
        toast(`${pname(fm)} de retour dans le circuit.`);
      }
      updatePatchUi();
      return;
    }
    if (fm === 'seq' && fr === 'g' && tr === 'trig' && PART_INDEX[tm] !== undefined) {
      if (fp !== tm) {
        toast(`La piste G·${PART_LETTER[fp]} pilote ${pname(fp)} : branchez-la sur TRIG de ${pname(fp)}.`, 3000);
      } else if (state.parts[tm].active && !state.parts[tm].muted) {
        toast('Ce câble est déjà branché.', 2000);
      } else {
        pushUndo();
        if (!state.parts[tm].active) activatePart(tm);
        state.parts[tm].muted = false;
        syncUi();
        scheduleRender({ delay: 30 });
        toast(`${pname(tm)} reçoit de nouveau ses gates.`);
      }
      updatePatchUi();
      return;
    }
    const exists = computeCables().some((c) => c.from === from && c.to === to);
    updatePatchUi();
    toast(exists ? 'Ce câble est déjà branché.' : 'Ce lien n’existe pas dans le moteur : seuls ENV → MOD, OUT → mix et G → TRIG se rebranchent.', 3400);
  }

  function handleJackClick(id) {
    if (!patchSel) {
      patchSel = id;
      selCable = null;
      const cands = jackCandidates(id);
      setInspector(cands.length ? `${jackHint(id)} Choisissez maintenant la prise à relier.` : `${jackHint(id)} (câble fixe)`);
      updatePatchUi();
      requestCables();
      return;
    }
    if (patchSel === id) {
      patchSel = null;
      updatePatchUi();
      return;
    }
    connectJacks(patchSel, id);
  }

  function renderCableList() {
    if (!els.cableList) return;
    const count = state.cables.length;
    if (els.cablesCount) els.cablesCount.textContent = String(count);
    const fixed = computeCables().filter((c) => c.kind !== 'mod').length;
    const summary = `<p class="cable-summary">${fixed} câbles de signal en plus : horloge, gates, CV, audio et bus d’effets.</p>`;
    if (!count) {
      els.cableList.innerHTML = `<div class="cable-empty">Aucun câble de modulation. Glissez une sortie <b>ENV</b> vers une entrée <b>MOD</b> dans le rack.</div>${summary}`;
      return;
    }
    els.cableList.innerHTML = state.cables.map(([a, b], i) => {
      const A = PARTS[a];
      const B = PARTS[b];
      if (!A || !B) return '';
      const key = `${A.id}:env>${B.id}:mod`;
      return `<div class="cable-row${selCable === key ? ' sel' : ''}" data-cable="${i}" data-key="${key}" style="--c:${MOD_COLORS[i % MOD_COLORS.length]}"><span class="cable-num">${pad2(i + 1)}</span><span class="cable-sw"></span><span class="cable-path">${pname(A.id)} ENV<span>→</span>${pname(B.id)} MOD</span><span class="cable-fx">${CABLE_FX_TEXT[B.id]}</span><button type="button" class="cable-del" data-del="${i}" title="Retirer ce câble" aria-label="Retirer le câble ${pname(A.id)} vers ${pname(B.id)}"><svg class="ic"><use href="#i-x"/></svg></button></div>`;
    }).join('') + summary;
  }

  function updateTraceUi() {
    els.workspace.classList.toggle('has-trace', !!tracePart);
    for (const def of MODULE_DEFS) {
      const el = modRefs.mods[def.id];
      if (!el) continue;
      let linked = false;
      if (tracePart) {
        linked = def.id === tracePart || cableModel.some((c) => {
          const a = c.from.split(':')[0];
          const b = c.to.split(':')[0];
          return (a === tracePart && b === def.id) || (b === tracePart && a === def.id);
        });
      }
      el.classList.toggle('trace', linked);
    }
    requestCables();
  }

  // -------------------------------------------------------------------------
  // Barre de génération : styles, parties, onglets de racks
  // -------------------------------------------------------------------------

  function buildStyleChips() {
    const list = ['any', 'norules'].concat(STYLES.filter((s) => !s.chaos).map((s) => s.id));
    els.styleChips.innerHTML = list.map((id, n) => `<button type="button" class="chip" data-style="${id}" style="--dot:${styleDot(id)}" title="${id === 'any' ? 'Tous les styles : chaque Aléatoire tire un style au hasard' : `${styleName(id)} — double-clic : nouveau rack tout de suite`}"><i></i><span class="chip-n">${pad2(n)}</span>${styleName(id)}</button>`).join('');
  }

  function updateStyleChips() {
    for (const btn of $$('.chip', els.styleChips)) {
      const id = btn.dataset.style;
      btn.classList.toggle('active', id === ui.pickStyle);
      btn.classList.toggle('current', id === state.styleId);
      btn.setAttribute('aria-pressed', id === ui.pickStyle ? 'true' : 'false');
    }
    if (els.randomLabel) els.randomLabel.textContent = ui.pickStyle === 'any' ? 'Aléatoire' : `Aléatoire ${styleWord(ui.pickStyle || state.styleId)}`;
  }

  function pickStyle(id) {
    if (id !== 'any' && !STYLES.some((s) => s.id === id)) return;
    ui.pickStyle = id;
    saveUiPrefs();
    updateStyleChips();
    setInspector(id === 'any' ? 'Style : tous. Appuyez sur Aléatoire (R) : chaque rack tire un style au hasard.' : `Style ${styleName(id)} choisi. Appuyez sur Aléatoire (R) pour un nouveau rack.`);
  }

  function renderPartChips() {
    els.partChips.innerHTML = PARTS.map((p) => {
      const st = state.parts[p.id];
      return `<button type="button" class="pchip${st.active ? ' on' : ''}${st.active && st.muted ? ' muted' : ''}" data-part="${p.id}" style="--c:${PART_COLORS[p.id]}" aria-pressed="${st.active ? 'true' : 'false'}" title="${st.active ? 'Retirer' : 'Ajouter'} ${PART_TITLE[p.id]} (module ${pname(p.id)})${st.locked ? ' — verrouillé' : ''}"><i></i>${PART_TITLE[p.id]}${st.locked ? '<svg class="ic"><use href="#i-lock"/></svg>' : ''}</button>`;
    }).join('');
  }

  function renderRackTabs() {
    if (!els.rackTabs) return;
    els.rackTabs.innerHTML = rackSlots.map((r, i) => {
      if (!r) return '';
      const active = i === activeRack;
      const src = active ? state : r;
      const master = src.fx && Number.isFinite(Number(src.fx.master)) ? Number(src.fx.master) : 1;
      return `<div class="rtab${active ? ' active' : ''}" role="tab" aria-selected="${active ? 'true' : 'false'}" data-rack="${i}">
        <button type="button" class="rtab-main" data-rack="${i}" title="Rack ${i + 1} — ${styleName(src.styleId)}"><span class="rtab-name">RACK_${pad2(i + 1)}</span><span class="rtab-style">${styleName(src.styleId)} · ${src.bpm} BPM</span></button>
        <span class="rtab-db" title="Volume master">${dbText(master)}</span>
        <button type="button" class="rtab-x" data-close="${i}" title="Fermer le rack ${i + 1}" aria-label="Fermer le rack ${i + 1}"><svg class="ic"><use href="#i-x"/></svg></button>
        <span class="rtab-meter" aria-hidden="true"><i></i></span>
      </div>`;
    }).join('');
  }

  function addRack() {
    const slot = rackSlots.findIndex((r, i) => !r && i !== activeRack);
    if (slot < 0) {
      toast(`Maximum ${MAX_RACKS} racks : fermez un onglet pour en créer un autre.`, 2600);
      return;
    }
    switchRack(slot);
  }

  function closeRack(i) {
    storeActiveRack();
    const filled = rackSlots.map((r, k) => (r ? k : -1)).filter((k) => k >= 0);
    if (filled.length <= 1) {
      toast('Il faut au moins un rack.', 2000);
      return;
    }
    const removed = deepCopy(rackSlots[i]);
    if (i === activeRack) {
      const others = filled.filter((k) => k !== i);
      const j = others.find((k) => k > i) ?? others[others.length - 1];
      rackSlots[i] = null;
      activeRack = j;
      undoStack.length = 0;
      patchSel = null;
      tracePart = null;
      selCable = null;
      selectedStep = null;
      replaceState(deepCopy(rackSlots[j]));
      syncUi();
      restartRender();
    } else {
      rackSlots[i] = null;
      renderRackTabs();
    }
    saveSession();
    toast(`Rack ${i + 1} fermé.`, 5000, {
      label: 'Rétablir',
      fn: () => {
        if (rackSlots[i]) return;
        rackSlots[i] = removed;
        storeActiveRack();
        switchRack(i);
      },
    });
  }

  // -------------------------------------------------------------------------
  // Parties : activer, couper, solo, verrou, relance
  // -------------------------------------------------------------------------

  const FALLBACK_KIND = { kick: 'four', clap: 'back2', hat: 'off8', bass: 'roll16', lead: 'arp', pad: 'chord' };

  function activatePart(id) {
    const st = state.parts[id];
    st.active = true;
    state.exclude = (state.exclude || []).filter((x) => x !== id);
    const empty = (arr) => !arr || !arr.some((c) => c.on && (id !== 'pad' || (Array.isArray(c.chord) && c.chord.length)));
    if (empty(st.steps) && empty(st.stepsB)) {
      const base = styleOf(state);
      const kind = base[id] && base[id] !== 'none' ? base[id] : FALLBACK_KIND[id];
      const style = Object.assign({}, base, { [id]: kind });
      const rng = mulberry32(newSeed());
      const scale = SCALES[state.scaleName].notes;
      const a = makePartPattern(id, style, rng, scale);
      const b = makePartPattern(id, style, rng, scale);
      st.steps = a.steps;
      st.stepsB = b.steps;
      if (id === 'pad' && a.gate) st.params.gate = a.gate;
    }
    ensureArrangementActive(id);
  }

  function partAction(id, act) {
    const st = state.parts[id];
    if (!st) return;
    const name = pname(id);
    if (act === 'reroll') {
      if (st.locked) {
        toast(`${name} est verrouillé : déverrouillez-le d’abord.`, 2400);
        return;
      }
      rerollPartUi(id);
      return;
    }
    pushUndo();
    if (act === 'lock') {
      st.locked = !st.locked;
      toast(st.locked ? `${name} verrouillé : Aléatoire, Variation et Boutons ne le touchent plus.` : `${name} déverrouillé.`, 2400);
    } else if (act === 'toggle') {
      if (st.active) {
        st.active = false;
        if (!state.exclude.includes(id)) state.exclude.push(id);
        toast(`${PART_TITLE[id]} retiré du rack (gardé hors circuit au prochain Aléatoire).`, 2600);
      } else {
        activatePart(id);
        toast(`${PART_TITLE[id]} ajouté au rack.`, 2000);
      }
    } else if (act === 'mute') {
      st.muted = !st.muted;
      if (st.muted) st.solo = false;
    } else if (act === 'solo') {
      st.solo = !st.solo;
      if (st.solo) st.muted = false;
    }
    syncUi();
    scheduleRender({ delay: 40 });
  }

  function toggleStep(id, idx) {
    const st = state.parts[id];
    const steps = st && patternSteps(st);
    const cell = steps && steps[idx];
    if (!cell) return;
    pushUndo();
    if (id === 'pad') {
      if (cell.on) {
        cell.on = false;
      } else {
        cell.on = true;
        if (!Array.isArray(cell.chord) || !cell.chord.length) cell.chord = defaultPadChord(idx);
      }
    } else {
      cell.on = !cell.on;
      if (cell.on) {
        if (!Number.isFinite(cell.note)) cell.note = 0;
        if (id === 'hat') { cell.open = false; cell.accent = false; }
      }
    }
    if (id === 'bass' || id === 'lead') {
      if (cell.on) selectedStep = { part: id, step: idx };
      else if (selectedStep && selectedStep.part === id && selectedStep.step === idx) selectedStep = null;
    }
    if (!st.active) activatePart(id);
    syncUi();
    scheduleRender({ delay: 50 });
  }

  function nudgeNote(id, idx, delta) {
    if (id !== 'bass' && id !== 'lead') return false;
    const st = state.parts[id];
    const cell = st && patternSteps(st)[idx];
    if (!cell || !cell.on) return false;
    pushUndo();
    cell.note = clamp(cell.note + delta, -12, 24);
    selectedStep = { part: id, step: idx };
    syncUi();
    scheduleRender({ delay: 90 });
    return true;
  }

  function setEditPattern(p) {
    const next = p === 'B' ? 'B' : 'A';
    if (next === editPattern) return;
    editPattern = next;
    renderSequencer();
    updateModules();
    toast(next === 'B' ? 'Motif B affiché : modifiez la variante.' : 'Motif A affiché : modifiez le motif principal.', 2000);
  }

  function clearRack() {
    pushUndo();
    let kept = 0;
    for (const p of PARTS) {
      const st = state.parts[p.id];
      if (st.locked) { kept++; continue; }
      for (const arr of [st.steps, st.stepsB]) {
        for (const c of arr) {
          c.on = false;
          c.accent = false;
          c.slide = false;
          c.open = false;
          if (p.id === 'pad') c.chord = [];
        }
      }
    }
    state.cables = [];
    selectedStep = null;
    selCable = null;
    syncUi();
    scheduleRender({ delay: 0 });
    toast(`Rack effacé : motifs vides et câbles de modulation retirés${kept ? ` (${kept} partie${kept > 1 ? 's' : ''} verrouillée${kept > 1 ? 's' : ''} gardée${kept > 1 ? 's' : ''})` : ''}. Cliquez des pas pour écrire.`, 3600);
  }

  // -------------------------------------------------------------------------
  // Panneau Séquenceur
  // -------------------------------------------------------------------------

  function refreshStepCells() {
    const cols = Array.from({ length: 16 }, () => []);
    for (const el of document.querySelectorAll('.sq-cell[data-step], .sqm-cell[data-step]')) {
      const i = Number(el.dataset.step);
      if (i >= 0 && i < 16) cols[i].push(el);
    }
    modRefs.stepCells = cols;
  }

  function updatePatternToggle() {
    if (!els.patToggle) return;
    for (const btn of $$('[data-pattern]', els.patToggle)) {
      btn.setAttribute('aria-pressed', btn.dataset.pattern === editPattern ? 'true' : 'false');
    }
  }

  function partButtons(id, st, withExtra = true) {
    let html = `<button type="button" class="mini${st.muted ? ' on' : ''}" data-act="mute" data-part="${id}" aria-pressed="${st.muted ? 'true' : 'false'}" title="Couper ${pname(id)}">M</button><button type="button" class="mini solo${st.solo ? ' on' : ''}" data-act="solo" data-part="${id}" aria-pressed="${st.solo ? 'true' : 'false'}" title="Solo ${pname(id)}">S</button>`;
    if (withExtra) {
      html += `<button type="button" class="mini lock${st.locked ? ' on' : ''}" data-act="lock" data-part="${id}" aria-pressed="${st.locked ? 'true' : 'false'}" title="${st.locked ? 'Déverrouiller' : 'Verrouiller'} ${pname(id)}"><svg class="ic"><use href="#i-lock"/></svg></button><button type="button" class="mini reroll" data-act="reroll" data-part="${id}" title="Relancer seulement ${pname(id)}"><svg class="ic"><use href="#i-reroll"/></svg></button>`;
    }
    return html;
  }

  function renderSequencer() {
    updatePatternToggle();
    const anySolo = anySoloOn();
    let html = `<div class="sq-ruler"><span></span><div class="sq-steps">${[0, 1, 2, 3].map((b) => `<span>${[0, 1, 2, 3].map((k) => `<em class="${k === 0 ? 'beat' : ''}">${b * 4 + k + 1}</em>`).join('')}</span>`).join('')}</div></div>`;
    for (const p of PARTS) {
      const st = state.parts[p.id];
      const steps = patternSteps(st);
      const beats = [0, 1, 2, 3].map((b) => `<div class="sq-beat">${[0, 1, 2, 3].map((k) => {
        const i = b * 4 + k;
        const cell = steps[i];
        let cls = 'sq-cell';
        if (cell.on) cls += ' on';
        if (cell.on && cell.accent) cls += ' acc';
        if (cell.on && cell.slide) cls += ' sld';
        if (cell.on && cell.open) cls += ' open';
        if (selectedStep && selectedStep.part === p.id && selectedStep.step === i) cls += ' selected';
        let label = '';
        if (cell.on) {
          if (p.id === 'bass' || p.id === 'lead') label = noteName(st.root + cell.note);
          else if (p.id === 'pad' && Array.isArray(cell.chord) && cell.chord.length) label = chordLabel(cell.chord, st.root);
        }
        return `<button type="button" class="${cls}" data-part="${p.id}" data-step="${i}" aria-pressed="${cell.on ? 'true' : 'false'}" aria-label="${pname(p.id)}, motif ${editPattern}, pas ${i + 1}${cell.on ? ', actif' : ', vide'}">${label}</button>`;
      }).join('')}</div>`).join('');
      html += `<div class="sq-row${isAudible(p.id, anySolo) ? '' : ' off'}" data-part="${p.id}" style="--c:${PART_COLORS[p.id]}"><div class="sq-head"><span class="sq-sw"></span><span class="sq-name">${PART_TITLE[p.id]}${editPattern === 'B' ? ' · B' : ''}</span><span class="sq-btns">${partButtons(p.id, st)}</span></div><div class="sq-steps">${beats}</div></div>`;
    }
    els.seqInner.innerHTML = html;
    refreshStepCells();
    applyPlayhead(lastStep);
    updateKeysNote();
  }

  function updateKeysNote() {
    if (!els.keysNote) return;
    if (selectedStep) {
      const st = state.parts[selectedStep.part];
      const cell = st && patternSteps(st)[selectedStep.step];
      if (cell) {
        els.keysNote.textContent = cell.on
          ? `${pname(selectedStep.part)} · pas ${selectedStep.step + 1} · ${noteName(st.root + (cell.note | 0))} — touchez une note`
          : `${pname(selectedStep.part)} · pas ${selectedStep.step + 1} vide — activez-le pour écrire`;
        return;
      }
    }
    els.keysNote.textContent = 'Cliquez un pas BASS ou LEAD actif, puis une touche';
  }

  // -------------------------------------------------------------------------
  // Panneau Arrangeur
  // -------------------------------------------------------------------------

  function autoPoints() {
    const n = state.bars;
    const vals = Array.from({ length: n }, (_, i) => clamp(Number(state.automation[i] ?? 0.5), 0, 1));
    const pts = vals.map((v, i) => `${(((i + 0.5) / n) * 100).toFixed(2)},${((1 - v) * 100).toFixed(2)}`);
    const first = `0,${((1 - vals[0]) * 100).toFixed(2)}`;
    const last = `100,${((1 - vals[n - 1]) * 100).toFixed(2)}`;
    return { vals, line: [first].concat(pts, [last]).join(' ') };
  }

  function paintAuto() {
    const box = els.arrangeGrid && $('#ar-auto', els.arrangeGrid);
    if (!box) return;
    const { vals, line } = autoPoints();
    const poly = $('polyline', box);
    const fill = $('polygon', box);
    if (poly) poly.setAttribute('points', line);
    if (fill) fill.setAttribute('points', `0,100 ${line} 100,100`);
    for (const pt of $$('.auto-pt', box)) {
      const i = Number(pt.dataset.auto);
      const v = vals[i];
      pt.style.top = `calc(6px + ${(1 - v).toFixed(3)} * (100% - 12px))`;
      pt.setAttribute('aria-valuenow', String(Math.round(v * 100)));
      pt.title = `Filtre · mesure ${i + 1} : ${Math.round(v * 100)}`;
    }
  }

  function renderArrange() {
    if (!els.arrangeGrid) return;
    const bars = state.bars;
    const anySolo = anySoloOn();
    let html = `<div class="ar-ruler"><div class="ar-corner"><b>Arrangement</b>A → B → vide</div><div class="ar-bars">${Array.from({ length: bars }, (_, i) => `<span class="ar-bar" data-bar="${i}">${i + 1}</span>`).join('')}</div></div>`;
    for (const p of PARTS) {
      const st = state.parts[p.id];
      const row = state.arrange[p.id] || Array(bars).fill(1);
      const cells = Array.from({ length: bars }, (_, i) => {
        const val = st.active ? clamp(Math.round(Number(row[i] ?? 1)), 0, 2) : 0;
        if (val === 0) {
          return `<button type="button" class="clip off" data-part="${p.id}" data-bar="${i}" aria-label="${pname(p.id)}, mesure ${i + 1} : vide"><span class="clip-tag">·</span></button>`;
        }
        const steps = val === 2 ? (st.stepsB || st.steps) : st.steps;
        const mini = steps.map((c) => `<i${c.on ? ' class="on"' : ''}></i>`).join('');
        return `<button type="button" class="clip ${val === 2 ? 'b' : 'a'}" data-part="${p.id}" data-bar="${i}" aria-label="${pname(p.id)}, mesure ${i + 1} : motif ${val === 2 ? 'B' : 'A'}"><span class="clip-tag">${pname(p.id)} · ${val === 2 ? 'B' : 'A'}</span><span class="clip-mini">${mini}</span></button>`;
      }).join('');
      html += `<div class="ar-row${isAudible(p.id, anySolo) ? '' : ' off'}" data-part="${p.id}" style="--c:${PART_COLORS[p.id]}"><div class="ar-track"><span class="sq-sw"></span><span class="sq-name">${PART_TITLE[p.id]}</span><span class="sq-btns">${partButtons(p.id, st, false)}</span></div><div class="ar-cells">${cells}</div></div>`;
    }
    const fades = Array.from({ length: bars }, (_, i) => (state.fades && state.fades[i] ? 1 : 0));
    html += `<div class="ar-row"><div class="ar-sub"><b>Fondus</b>liaison à l’entrée de la mesure</div><div class="ar-cells">${fades.map((v, i) => `<button type="button" class="fade-btn${v ? ' on' : ''}" data-fade="${i}" aria-pressed="${v ? 'true' : 'false'}" title="Fondu à l’entrée de la mesure ${i + 1}">${v ? '≈' : '·'}</button>`).join('')}</div></div>`;
    const { vals, line } = autoPoints();
    html += `<div class="ar-row"><div class="ar-sub"><b>Filtre</b>automation · acid, lead, chord</div><div class="ar-auto" id="ar-auto"><svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true"><polygon points="0,100 ${line} 100,100"/><polyline points="${line}"/></svg>${vals.map((v, i) => `<button type="button" class="auto-pt" data-auto="${i}" role="slider" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${Math.round(v * 100)}" aria-label="Filtre, mesure ${i + 1}" title="Filtre · mesure ${i + 1} : ${Math.round(v * 100)}" style="left:${(((i + 0.5) / bars) * 100).toFixed(2)}%;top:calc(6px + ${(1 - v).toFixed(3)} * (100% - 12px))"></button>`).join('')}</div></div>`;
    html += '<div class="ar-overlay" aria-hidden="true"><div class="ar-playhead" id="ar-playhead"></div></div>';
    els.arrangeGrid.innerHTML = html;
    els.arrangeGrid.classList.toggle('live-arr', wantPlay);
    lastBar = -2;
    setPlayingBar(wantPlay && isReady && player.playing ? barAtTime(playbackPosition()) : -1);
  }

  // -------------------------------------------------------------------------
  // Panneau Mixeur
  // -------------------------------------------------------------------------

  function renderMixer() {
    if (!els.mixList) return;
    const anySolo = anySoloOn();
    const strips = PARTS.map((p, i) => {
      const st = state.parts[p.id];
      return `<div class="strip${isAudible(p.id, anySolo) ? '' : ' off'}" data-part="${p.id}" style="--c:${PART_COLORS[p.id]}"><div class="strip-name"><i></i>${PART_TITLE[p.id]}</div><div class="strip-db" data-ctl-text="m:${p.id}:gain"></div>${faderHtml(`m:${p.id}:gain`, `f-${p.id}`)}${knobHtml(`m:${p.id}:pan`, 'sm', 'dark', 'PAN')}<div class="strip-btns">${partButtons(p.id, st, false)}</div><div class="strip-num">${i + 1}</div></div>`;
    }).join('');
    const bus = `<div class="strip bus"><div class="strip-name">Bus FX</div><div class="bus-knobs">${knobHtml('fx:drive', 'md', 'dark', 'DRIVE')}${knobHtml('fx:delay', 'md', 'dark', 'DELAY')}${knobHtml('fx:space', 'md', 'dark', 'SPACE')}${knobHtml('fx:crush', 'md', 'dark', 'CRUSH')}</div><div class="strip-num bus">FX</div></div>`;
    const master = `<div class="strip master"><div class="strip-name">Master</div><div class="strip-db" data-ctl-text="fx:master"></div>${faderHtml('fx:master', 'L', true)}<div class="strip-num bus">ST</div></div>`;
    els.mixList.innerHTML = strips + bus + master;
    refreshMeterEls();
  }

  // -------------------------------------------------------------------------
  // Méta, tempo, synchronisation générale
  // -------------------------------------------------------------------------

  function renderDuration() {
    if (els.metaDuration) els.metaDuration.textContent = `${fmtSec(currentDuration || estimateDuration())} s`;
  }

  function renderTempoBits() {
    renderLcds();
    if (els.metaTempo) els.metaTempo.textContent = `${state.bpm} BPM · swing ${Math.round((Number(state.swing) || 0) * 100)} %`;
    if (document.activeElement !== els.bpmInput) els.bpmInput.value = String(state.bpm);
    renderDuration();
    renderRackTabs();
  }

  function rackRating() {
    const parts = PARTS.filter((p) => state.parts[p.id] && state.parts[p.id].active).length;
    return clamp(Math.round((parts + state.cables.length) / 2.2), 1, 5);
  }

  function renderMeta() {
    if (els.rackId) els.rackId.textContent = pad2(activeRack + 1);
    if (els.rating) {
      const r = rackRating();
      els.rating.textContent = '★'.repeat(r) + '☆'.repeat(5 - r);
      els.rating.setAttribute('aria-label', `Densité du rack : ${r} sur 5`);
    }
    if (els.keyTag) els.keyTag.textContent = `${keyLabel()} · ${seedHex(state.seed)}`;
    if (els.metaStyle) els.metaStyle.textContent = styleName(state.styleId);
    if (els.metaKey) els.metaKey.textContent = keyLabel();
    if (els.metaSeed) els.metaSeed.textContent = seedHex(state.seed);
    if (els.metaCables) els.metaCables.textContent = `${state.cables.length} de modulation`;
    renderTempoBits();
    renderTicker();
  }

  function syncUi() {
    if (selCable && !computeCables().some((c) => cableKey(c) === selCable)) selCable = null;
    updateStyleChips();
    renderPartChips();
    positionModules();
    updateModules();
    renderSequencer();
    renderArrange();
    renderMixer();
    updateAllCtls();
    renderCableList();
    renderBank();
    renderMeta();
    updatePatchUi();
    updateUndoButton();
    if (racksReady) {
      storeActiveRack();
      renderRackTabs();
      scheduleSave();
    }
    requestCables();
    if (tracePart) updateTraceUi();
  }

  // -------------------------------------------------------------------------
  // Thème et panneau du bas
  // -------------------------------------------------------------------------

  function applyTheme() {
    document.documentElement.setAttribute('data-theme', ui.theme);
    const meta = $('meta[name="theme-color"]');
    if (meta) meta.setAttribute('content', ui.theme === 'dark' ? '#0b0b0a' : '#d9d6cb');
  }

  function toggleTheme() {
    ui.theme = ui.theme === 'dark' ? 'light' : 'dark';
    applyTheme();
    saveUiPrefs();
    requestCables();
    updateRulers();
    buildTextures();
  }

  function isNarrow() {
    return window.matchMedia('(max-width: 900px)').matches;
  }

  function applyDock() {
    els.dock.classList.toggle('collapsed', !ui.dockOpen);
    els.dock.style.setProperty('--dock-h', `${ui.dockH}px`);
    for (const t of $$('.dock-tab', els.dock)) {
      const on = t.dataset.tab === ui.dockTab;
      t.classList.toggle('active', on);
      t.setAttribute('aria-selected', on ? 'true' : 'false');
    }
    for (const p of $$('.pane', els.dock)) p.hidden = p.dataset.pane !== ui.dockTab;
    for (const b of $$('.rail-btn')) {
      const v = b.dataset.view;
      b.classList.toggle('active', v === 'rack' ? !ui.dockOpen : (ui.dockOpen && v === ui.dockTab));
    }
    if (els.dockToggle) els.dockToggle.setAttribute('aria-label', ui.dockOpen ? 'Replier le panneau' : 'Déplier le panneau');
  }

  function openDock(tab) {
    if (DOCK_TABS.includes(tab)) ui.dockTab = tab;
    ui.dockOpen = true;
    applyDock();
    saveUiPrefs();
  }

  // -------------------------------------------------------------------------
  // Décor du thème Blame! : mégastructure, règles, oscilloscope, bandeau
  // (tout est dessiné par le code, aucune image)
  // -------------------------------------------------------------------------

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
    if (!rx || !ry || ui.theme !== 'dark') return;
    const z = ui.zoom || 1;
    const step = 120;
    const sx = els.rack.scrollLeft / z;
    const sy = els.rack.scrollTop / z;
    const wpx = els.rack.clientWidth / z;
    const hpx = els.rack.clientHeight / z;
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
    if (!line || ui.theme !== 'dark') return;
    const n = 60;
    let pts = '';
    if (player.anL && wantPlay && player.playing) {
      if (!scopeBuf) scopeBuf = new Float32Array(player.anL.fftSize);
      player.anL.getFloatTimeDomainData(scopeBuf);
      const stepN = Math.floor(scopeBuf.length / n);
      for (let i = 0; i < n; i++) pts += `${((i / (n - 1)) * 120).toFixed(1)},${(14 - clamp(scopeBuf[i * stepN] * 26, -13, 13)).toFixed(1)} `;
    } else {
      for (let i = 0; i < n; i++) pts += `${((i / (n - 1)) * 120).toFixed(1)},${(14 + (Math.random() - 0.5) * 0.8).toFixed(1)} `;
    }
    line.setAttribute('points', pts.trim());
  }

  function flickerNetGene(any) {
    const el = $('#netgene');
    if (!el || ui.theme !== 'dark') return;
    const blocks = '░▒▓█';
    let t = '';
    for (let i = 0; i < 6; i++) t += blocks[Math.floor(Math.random() * (any ? 4 : 2))];
    el.textContent = t;
  }

  function renderTicker() {
    const el = $('#ticker');
    if (!el) return;
    const parts = [
      `RACK_${pad2(activeRack + 1)}`,
      `${styleName(state.styleId).toUpperCase()} ${state.bpm} BPM`,
      keyLabel().toUpperCase(),
      `GRAINE ${seedHex(state.seed)}`,
      `${state.cables.length} CÂBLE(S) DE MODULATION`,
      'NET TERMINAL GENE : NON DÉTECTÉ',
      'SAFEGUARD : VEILLE',
      'ÉMETTEUR GRAVITATIONNEL : HORS LIGNE',
      'NIVEAU 03 · SECTEUR MW-7 · 超構造体',
      'MOTEUR RUST · WAV 24 BITS · STEMS · MIDI',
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
    if (texturesDone || ui.theme !== 'dark') return;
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
    if (!el || !els.randomBtn) return;
    const r = els.randomBtn.getBoundingClientRect();
    if (!r.width) return;
    el.style.left = `${Math.round(r.left - 120)}px`;
    el.style.top = `${Math.round(r.top - 80)}px`;
    el.style.width = `${Math.round(r.width + 260)}px`;
    el.style.height = `${Math.round(r.height + 160)}px`;
  }

  function applyCableMode() {
    els.workspace.classList.toggle('cables-mono', ui.cables === 'mono');
    if (els.cableModeBtn) {
      els.cableModeBtn.textContent = ui.cables === 'mono' ? 'CÂBLES MONO' : 'CÂBLES COULEUR';
      els.cableModeBtn.setAttribute('aria-pressed', ui.cables === 'mono' ? 'true' : 'false');
    }
  }

  // Aller à la source : centre le rack sur un module et le fait clignoter.
  function focusModule(id) {
    const el = modRefs.mods[id];
    if (!el) return;
    const [x, y] = layoutOf(id);
    const def = MODULE_BY_ID[id];
    const z = ui.zoom || 1;
    const r = els.rack.getBoundingClientRect();
    els.rack.scrollTo({ left: Math.max(0, (x + def.w / 2) * z - r.width / 2), top: Math.max(0, (y + MOD_H / 2) * z - r.height / 2), behavior: 'smooth' });
    el.classList.remove('flash');
    void el.offsetWidth;
    el.classList.add('flash');
    setTimeout(() => el.classList.remove('flash'), 1400);
    tracePart = id;
    updateTraceUi();
    setInspector(`SOURCE : ${(def.part ? pname(def.part) : def.title).toUpperCase()} — clic droit à nouveau sur le module pour arrêter le suivi.`);
  }

  // Banque : racks prêts, toujours le même son (style + graine fixes).
  const BANK = [
    { name: 'Cathédrale de béton', style: 'industrial', seed: 0x5e1f0a21, text: 'Kick sec, métal qui hache, nappe sombre.' },
    { name: 'Couloir 4096', style: 'techno', seed: 0x40960001, text: 'Techno droite, basse roulante.' },
    { name: 'Rouille acide', style: 'acid', seed: 0xac1d0303, text: 'Ligne acid résonante, clap rare.' },
    { name: 'Silo sans fond', style: 'dub', seed: 0xd0b5110f, text: 'Dub lent, delay long, accords.' },
    { name: 'Androïde en veille', style: 'ambient', seed: 0x0a2b0b17, text: 'Pas de clap, nappes qui respirent.' },
    { name: 'Signal perdu', style: 'idm', seed: 0x1d0d1e55, text: 'Rythmes cassés, lead nerveux.' },
    { name: 'Ville verticale', style: 'trance', seed: 0x7a11c17e, text: 'Arpège qui monte, nappe large.' },
    { name: 'Usine 07', style: 'ebm', seed: 0xeb0e0707, text: 'EBM froide et martelée.' },
    { name: 'Escalier infini', style: 'breaks', seed: 0xb4eac5e5, text: 'Breaks sales, basse funk.' },
    { name: 'Ruine électrique', style: 'electro', seed: 0xe1ec7240, text: 'Electro sèche, arpège carré.' },
    { name: 'Quai des machines', style: 'garage', seed: 0x9a4a6e01, text: 'Shuffle garage, stabs courts.' },
    { name: 'Hors protocole', style: 'norules', seed: 0x0b1a3e09, text: 'Sans règles : chaque partie vient d’ailleurs.' },
  ];

  function renderBank() {
    if (!els.bank) return;
    els.bank.innerHTML = BANK.map((b, i) => `<button type="button" class="bank-card${state.seed === b.seed && state.styleId === b.style ? ' on' : ''}" data-bank="${i}"><span class="bank-n">#${pad2(i + 1)}</span><b>${b.name}</b><small>${styleName(b.style)} · ${seedHex(b.seed)}</small><span class="bank-t">${b.text}</span></button>`).join('');
  }

  function loadPreset(i) {
    const b = BANK[i];
    if (!b) return;
    pushUndo();
    generateTrack(b.style, b.seed >>> 0, { keepLocked: true });
    syncUi();
    restartRender();
    toast(`Banque : « ${b.name} » chargé dans le rack ${activeRack + 1}.`, 2600);
  }

  // MIDI learn (Web MIDI) : un bouton choisi + un contrôle tourné = une liaison.
  const MIDI_KEY = 'modulawrecked-midi';
  const midi = { access: null, learn: false, target: null, map: {}, lastUndo: 0 };

  function loadMidiMap() {
    try {
      const raw = JSON.parse(localStorage.getItem(MIDI_KEY) || '{}');
      if (raw && typeof raw === 'object') for (const [k, v] of Object.entries(raw)) if (typeof v === 'string' && ctl(v)) midi.map[k] = v;
    } catch (_) { /* rien */ }
  }

  function saveMidiMap() {
    try { localStorage.setItem(MIDI_KEY, JSON.stringify(midi.map)); } catch (_) { /* rien */ }
  }

  function onMidiMessage(e) {
    const d = e.data;
    if (!d || d.length < 3 || (d[0] & 0xf0) !== 0xb0) return;
    const key = `${(d[0] & 0x0f) + 1}:${d[1]}`;
    if (midi.learn && midi.target) {
      for (const k of Object.keys(midi.map)) if (midi.map[k] === midi.target) delete midi.map[k];
      midi.map[key] = midi.target;
      saveMidiMap();
      const c = ctl(midi.target);
      toast(`MIDI : CC ${d[1]} (canal ${(d[0] & 0x0f) + 1}) → ${c ? c.name + ' ' + c.label : midi.target}.`, 2600);
      markLearnTarget(null);
      return;
    }
    const id = midi.map[key];
    if (!id) return;
    const now = performance.now();
    if (now - midi.lastUndo > 900) pushUndo();
    midi.lastUndo = now;
    applyCtl(id, d[2] / 127, 120);
  }

  function attachMidiInputs() {
    if (!midi.access) return;
    midi.access.inputs.forEach((input) => { input.onmidimessage = onMidiMessage; });
  }

  function markLearnTarget(id) {
    midi.target = id;
    for (const el of $$('.learn-target')) el.classList.remove('learn-target');
    if (id) for (const el of document.querySelectorAll(`[data-ctl="${id}"]`)) el.classList.add('learn-target');
  }

  async function toggleMidiLearn() {
    if (!midi.learn) {
      if (!navigator.requestMIDIAccess) {
        toast('Web MIDI indisponible dans ce navigateur (Chrome ou Edge sur ordinateur).', 3600);
        return;
      }
      if (!midi.access) {
        setInspector('MIDI : autorisez l’accès aux appareils MIDI dans la fenêtre du navigateur…');
        try {
          midi.access = await navigator.requestMIDIAccess();
          midi.access.onstatechange = attachMidiInputs;
          attachMidiInputs();
        } catch (err) {
          toast('Accès MIDI refusé : ' + ((err && err.message) || 'autorisation manquante'), 3600);
          return;
        }
      }
      let n = 0;
      midi.access.inputs.forEach(() => { n++; });
      midi.learn = true;
      setInspector(n ? 'MIDI LEARN : cliquez un bouton ou un fader, puis tournez un contrôle de votre appareil MIDI.' : 'MIDI LEARN : aucun appareil MIDI détecté. Branchez-en un, puis cliquez un bouton.');
    } else {
      midi.learn = false;
      markLearnTarget(null);
      setInspector(`MIDI LEARN terminé · ${Object.keys(midi.map).length} liaison(s).`);
    }
    document.body.classList.toggle('midi-learning', midi.learn);
    els.midiLearnBtn.setAttribute('aria-pressed', midi.learn ? 'true' : 'false');
  }

  function setTool(tool) {
    ui.tool = tool === 'hand' ? 'hand' : 'select';
    for (const b of $$('[data-tool]')) b.classList.toggle('active', b.dataset.tool === ui.tool);
    els.rack.classList.toggle('tool-hand', ui.tool === 'hand');
  }

  // -------------------------------------------------------------------------
  // Lumières, vumètres et notes pendant la lecture
  // -------------------------------------------------------------------------

  const meterEnv = { kick: 0, clap: 0, hat: 0, bass: 0, lead: 0, pad: 0 };
  const masterLevel = { L: 0, R: 0 };
  let anBuf = null;
  let lastTrig = -1;

  function readMaster() {
    if (!player.anL || !player.anR || !wantPlay || !player.playing) {
      masterLevel.L *= 0.8;
      masterLevel.R *= 0.8;
      return;
    }
    if (!anBuf) anBuf = new Float32Array(player.anL.fftSize);
    const peakOf = (an) => {
      an.getFloatTimeDomainData(anBuf);
      let pk = 0;
      for (let i = 0; i < anBuf.length; i++) {
        const a = Math.abs(anBuf[i]);
        if (a > pk) pk = a;
      }
      return pk > 0.0002 ? clamp((20 * Math.log10(pk) + 48) / 48, 0, 1) : 0;
    };
    masterLevel.L = Math.max(peakOf(player.anL), masterLevel.L * 0.9);
    masterLevel.R = Math.max(peakOf(player.anR), masterLevel.R * 0.9);
  }

  function paintMeters() {
    for (const el of modRefs.meters) {
      const k = el.dataset.meter;
      let v = 0;
      if (k === 'L' || k === 'R') v = masterLevel[k];
      else if (k.startsWith('f-')) v = meterEnv[k.slice(2)] || 0;
      else v = meterEnv[k] || 0;
      el.style.setProperty('--m', v.toFixed(3));
    }
    const tabMeter = els.rackTabs && $('.rtab.active .rtab-meter', els.rackTabs);
    if (tabMeter) tabMeter.style.setProperty('--m', Math.max(masterLevel.L, masterLevel.R).toFixed(3));
    paintScope();
    const lvl = Math.max(masterLevel.L, masterLevel.R);
    if (modRefs.leds.out) modRefs.leds.out.classList.toggle('on', lvl > 0.55);
    paintOrb(lvl);
  }

  let orbPhase = 0;
  function paintOrb(lvl) {
    const g = modRefs.mods.out && modRefs.mods.out.querySelector('.orb-g');
    if (!g) return;
    if (wantPlay && player.playing) orbPhase += 0.012 + lvl * 0.03;
    const ms = g.querySelectorAll('.orb-m');
    ms.forEach((m, k) => {
      const a = orbPhase + (k * Math.PI) / ms.length;
      m.setAttribute('rx', (Math.abs(Math.cos(a)) * 44).toFixed(2));
    });
    g.setAttribute('transform', `translate(50 50) scale(${(0.86 + lvl * 0.14).toFixed(3)}) translate(-50 -50)`);
  }

  function resetMeters() {
    for (const k of Object.keys(meterEnv)) meterEnv[k] = 0;
    masterLevel.L = 0;
    masterLevel.R = 0;
    lastTrig = -1;
    for (const id of Object.keys(modRefs.leds)) modRefs.leds[id].classList.remove('on');
    lastNote.bass = '';
    lastNote.lead = '';
    lastNote.pad = '';
    paintMeters();
    renderLcds();
  }

  function triggerAt(globalStep) {
    if (globalStep === lastTrig) return;
    lastTrig = globalStep;
    if (globalStep < 0) return;
    const bar = Math.floor(globalStep / 16) % state.bars;
    const step = globalStep % 16;
    const anySolo = anySoloOn();
    let any = false;
    let lcdDirty = false;
    for (const p of PARTS) {
      const st = state.parts[p.id];
      let cell = null;
      if (isAudible(p.id, anySolo)) {
        const clip = clamp(Math.round(Number((state.arrange[p.id] || [])[bar] ?? 1)), 0, 2);
        if (clip > 0) {
          const steps = clip === 2 ? (st.stepsB || st.steps) : st.steps;
          const c = steps[step];
          if (c && c.on && (p.id !== 'pad' || (Array.isArray(c.chord) && c.chord.length))) cell = c;
        }
      }
      const led = modRefs.leds[p.id];
      if (led) led.classList.toggle('on', !!cell);
      if (!cell) continue;
      any = true;
      meterEnv[p.id] = Math.min(1, (cell.accent ? 1 : 0.8) * (0.45 + 0.55 * clamp(Number(st.gain ?? 1), 0, 1.5) / 1.5) + 0.12);
      if (p.id === 'bass' || p.id === 'lead') {
        lastNote[p.id] = noteName(st.root + (cell.note | 0));
        lcdDirty = true;
      } else if (p.id === 'pad') {
        lastNote.pad = chordLabel(cell.chord, st.root);
        lcdDirty = true;
      }
    }
    if (modRefs.leds.clock) modRefs.leds.clock.classList.toggle('on', step % 4 === 0);
    if (modRefs.leds.seq) modRefs.leds.seq.classList.toggle('on', any);
    if (step % 2 === 0) flickerNetGene(any);
    if (modRefs.leds.mix) modRefs.leds.mix.classList.toggle('on', any);
    if (modRefs.leds.drive) modRefs.leds.drive.classList.toggle('on', any && state.fx.drive > 0.05);
    if (modRefs.leds.delay) modRefs.leds.delay.classList.toggle('on', step % 4 === 3 && state.fx.delay > 0.02);
    if (modRefs.leds.space) modRefs.leds.space.classList.toggle('on', any && state.fx.space > 0.02);
    if (lcdDirty) renderLcds();
  }

  function setPosReadout(globalStep) {
    if (!els.posReadout) return;
    const bars = $$('i', els.posBars);
    if (globalStep < 0) {
      els.posReadout.textContent = '1.1.1';
      bars.forEach((b) => { b.classList.remove('on', 'past'); });
      return;
    }
    const bar = Math.floor(globalStep / 16);
    const step = globalStep % 16;
    els.posReadout.textContent = `${bar + 1}.${Math.floor(step / 4) + 1}.${(step % 4) + 1}`;
    bars.forEach((b, i) => {
      b.classList.toggle('on', i === bar);
      b.classList.toggle('past', i < bar);
    });
  }

  // -------------------------------------------------------------------------
  // Lecture et rendu audio
  // -------------------------------------------------------------------------

  // Le rack est rendu en WAV par le moteur Rust dans un Web Worker, puis lu
  // avec Web Audio. Chaque nouveau rendu est fondu enchaîné avec l'ancien à
  // la même position musicale : modifier un réglage ne coupe jamais le son.

  let currentUrl = null;
  let currentBlob = null;
  let currentDuration = 0;
  let isReady = false;
  let wantPlay = false;
  let renderBusy = false;
  let renderTimer = null;
  let lastStep = -1;
  let lastBar = -1;
  let playheadRaf = null;
  let toastTimer = null;

  const CROSSFADE = 0.045;

  const player = {
    ctx: null,
    master: null,
    buffer: null,
    bodyDur: 0,
    bufferDur: 0,
    bars: 0,
    sources: new Set(),
    playing: false,
    anchorPos: 0,
    anchorTime: 0,
    nextLoopAt: 0,
    position: 0,
    loopTimer: null,
    swaps: 0,
    lastSwap: null,
    bufferId: 0,
  };

  function audioCtx() {
    if (!player.ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) throw new Error('Web Audio non disponible dans ce navigateur');
      player.ctx = new AC();
      player.master = player.ctx.createGain();
      player.master.gain.value = 1;
      player.master.connect(player.ctx.destination);
      try {
        const split = player.ctx.createChannelSplitter(2);
        player.anL = player.ctx.createAnalyser();
        player.anR = player.ctx.createAnalyser();
        player.anL.fftSize = 1024;
        player.anR.fftSize = 1024;
        player.master.connect(split);
        split.connect(player.anL, 0);
        split.connect(player.anR, 1);
      } catch (_) { /* vumètre facultatif */ }
    }
    return player.ctx;
  }

  function modTime(a, n) {
    if (!(n > 0)) return 0;
    return ((a % n) + n) % n;
  }

  function decodeWav(arrayBuffer) {
    const view = new DataView(arrayBuffer);
    const u8 = new Uint8Array(arrayBuffer);
    const tag = (o) => String.fromCharCode(u8[o], u8[o + 1], u8[o + 2], u8[o + 3]);
    if (arrayBuffer.byteLength < 44 || tag(0) !== 'RIFF' || tag(8) !== 'WAVE') throw new Error('WAV invalide');
    let pos = 12;
    let fmt = null;
    let dataOff = -1;
    let dataLen = 0;
    while (pos + 8 <= u8.length) {
      const id = tag(pos);
      const size = view.getUint32(pos + 4, true);
      if (id === 'fmt ') {
        fmt = {
          format: view.getUint16(pos + 8, true),
          channels: view.getUint16(pos + 10, true),
          sampleRate: view.getUint32(pos + 12, true),
          bits: view.getUint16(pos + 22, true),
        };
      } else if (id === 'data') {
        dataOff = pos + 8;
        dataLen = Math.min(size, u8.length - dataOff);
        break;
      }
      pos += 8 + size + (size & 1);
    }
    if (!fmt || dataOff < 0 || fmt.format !== 1) throw new Error('WAV PCM non pris en charge');
    const bytesPer = fmt.bits >> 3;
    if (bytesPer < 1 || bytesPer > 4 || !fmt.channels) throw new Error('WAV ' + fmt.bits + ' bits non pris en charge');
    const channels = fmt.channels;
    const frameBytes = bytesPer * channels;
    const frames = Math.floor(dataLen / frameBytes);
    const ctx = audioCtx();
    const buf = ctx.createBuffer(channels, frames, fmt.sampleRate);
    for (let c = 0; c < channels; c++) {
      const out = buf.getChannelData(c);
      let p = dataOff + c * bytesPer;
      if (fmt.bits === 24) {
        for (let i = 0; i < frames; i++, p += frameBytes) {
          let v = u8[p] | (u8[p + 1] << 8) | (u8[p + 2] << 16);
          if (v & 0x800000) v |= ~0xFFFFFF;
          out[i] = v / 8388608;
        }
      } else if (fmt.bits === 16) {
        for (let i = 0; i < frames; i++, p += frameBytes) out[i] = view.getInt16(p, true) / 32768;
      } else if (fmt.bits === 8) {
        for (let i = 0; i < frames; i++, p += frameBytes) out[i] = (u8[p] - 128) / 128;
      } else {
        for (let i = 0; i < frames; i++, p += frameBytes) out[i] = view.getInt32(p, true) / 2147483648;
      }
    }
    return buf;
  }

  function playerPositionAt(t) {
    if (!player.buffer || !(player.bodyDur > 0)) return 0;
    if (!player.playing) return player.position;
    return modTime(player.anchorPos + (t - player.anchorTime), player.bodyDur);
  }

  function playbackPosition() {
    if (!player.buffer || !(player.bodyDur > 0)) return 0;
    if (!player.playing) return player.position;
    return playerPositionAt(audioCtx().currentTime);
  }

  function spawnSource(buffer, at, offset, fadeIn) {
    const ctx = audioCtx();
    const node = ctx.createBufferSource();
    node.buffer = buffer;
    const gain = ctx.createGain();
    node.connect(gain);
    gain.connect(player.master);
    const g = gain.gain;
    if (fadeIn > 0) {
      g.setValueAtTime(0.0001, at);
      g.linearRampToValueAtTime(1, at + fadeIn);
    } else {
      g.setValueAtTime(1, at);
    }
    const entry = { node, gain, startAt: at, stopAt: at + Math.max(0.01, buffer.duration - offset) };
    player.sources.add(entry);
    node.onended = () => {
      player.sources.delete(entry);
      try { node.disconnect(); gain.disconnect(); } catch (_) { /* ignore */ }
    };
    node.start(at, offset);
    return entry;
  }

  function fadeOutSources(entries, now, endAt) {
    for (const s of entries) {
      try {
        const g = s.gain.gain;
        if (typeof g.cancelAndHoldAtTime === 'function') g.cancelAndHoldAtTime(now);
        else { g.cancelScheduledValues(now); g.setValueAtTime(g.value || 1, now); }
        g.linearRampToValueAtTime(0.0001, endAt);
      } catch (_) { /* ignore */ }
      try { s.node.stop(endAt + 0.01); } catch (_) { /* ignore */ }
    }
  }

  function scheduleLoopSources() {
    if (!player.playing || !player.buffer || !(player.bodyDur > 0)) return;
    const ctx = audioCtx();
    const now = ctx.currentTime;
    const horizon = now + 1.5;
    let guard = 0;
    while (player.nextLoopAt < horizon && guard < 8) {
      const at = Math.max(player.nextLoopAt, now + 0.02);
      spawnSource(player.buffer, at, 0, 0);
      player.nextLoopAt += player.bodyDur;
      guard++;
    }
  }

  async function resumePlayback() {
    const ctx = audioCtx();
    if (ctx.state === 'suspended') {
      try { await ctx.resume(); } catch (_) { /* ignore */ }
    }
    if (!player.buffer || !(player.bodyDur > 0)) return false;
    if (player.playing) return true;
    const pos = modTime(player.position, player.bodyDur);
    const startAt = ctx.currentTime + 0.03;
    player.playing = true;
    spawnSource(player.buffer, startAt, pos, 0.008);
    player.anchorPos = pos;
    player.anchorTime = startAt;
    player.nextLoopAt = startAt + Math.max(0.01, player.bodyDur - pos);
    if (player.loopTimer == null) player.loopTimer = setInterval(scheduleLoopSources, 250);
    scheduleLoopSources();
    startPlayheadLoop();
    return true;
  }

  function pausePlayback() {
    if (!player.playing) return;
    const ctx = audioCtx();
    const now = ctx.currentTime;
    player.position = playerPositionAt(now);
    player.playing = false;
    if (player.loopTimer != null) { clearInterval(player.loopTimer); player.loopTimer = null; }
    const entries = Array.from(player.sources);
    player.sources = new Set();
    fadeOutSources(entries, now, now + 0.02);
    player.anchorPos = player.position;
    player.anchorTime = now;
  }

  function haltPlayback() {
    if (player.loopTimer != null) { clearInterval(player.loopTimer); player.loopTimer = null; }
    if (player.ctx) {
      const now = player.ctx.currentTime;
      const entries = Array.from(player.sources);
      player.sources = new Set();
      fadeOutSources(entries, now, now + 0.015);
    }
    player.playing = false;
    player.position = 0;
    player.anchorPos = 0;
    player.anchorTime = player.ctx ? player.ctx.currentTime : 0;
  }

  function applyBuffer(buffer, bodyDur, bars) {
    const ctx = audioCtx();
    const now = ctx.currentTime;
    const hadBuffer = !!player.buffer && player.bodyDur > 0;
    if (hadBuffer && player.playing) {
      const startAt = now + 0.03;
      const oldPos = playerPositionAt(startAt);
      const newPos = modTime((oldPos / player.bodyDur) * bodyDur, bodyDur);
      const oldEntries = Array.from(player.sources);
      player.sources = new Set();
      fadeOutSources(oldEntries, now, startAt + CROSSFADE);
      const prevBodyDur = player.bodyDur;
      player.buffer = buffer;
      player.bodyDur = bodyDur;
      player.bufferDur = buffer.duration;
      player.bars = bars;
      spawnSource(buffer, startAt, newPos, CROSSFADE);
      player.anchorPos = newPos;
      player.anchorTime = startAt;
      player.position = newPos;
      player.nextLoopAt = startAt + Math.max(0.01, bodyDur - newPos);
      player.swaps++;
      player.lastSwap = { at: now, oldEnd: startAt + CROSSFADE, newStart: startAt, newOffset: newPos, oldBody: prevBodyDur, newBody: bodyDur };
      scheduleLoopSources();
      return;
    }
    let newPos = 0;
    if (hadBuffer) {
      const frac = (player.position || 0) / player.bodyDur;
      newPos = modTime(frac * bodyDur, bodyDur);
    }
    player.buffer = buffer;
    player.bodyDur = bodyDur;
    player.bufferDur = buffer.duration;
    player.bars = bars;
    player.position = newPos;
    player.anchorPos = newPos;
    player.anchorTime = now;
    player.nextLoopAt = now + Math.max(0.01, bodyDur - newPos);
  }

  function audioCompat() {
    return {
      get src() { return currentUrl || ''; },
      get currentTime() { return playbackPosition(); },
      get duration() { return player.bufferDur || 0; },
      get paused() { return !(wantPlay && player.playing); },
      get loop() { return true; },
    };
  }

  function bodyDuration() {
    return state.bars * 16 * (60 / state.bpm / 4);
  }

  function estimateDuration() {
    return bodyDuration() + 1.6;
  }

  let toastAction = null;

  function toast(message, ms = 2600, action = null) {
    if (!els.toast) return;
    els.toastText.textContent = message;
    toastAction = action && typeof action.fn === 'function' ? action.fn : null;
    if (els.toastAct) {
      els.toastAct.hidden = !toastAction;
      els.toastAct.textContent = toastAction ? action.label : '';
    }
    els.toast.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => els.toast.classList.remove('show'), ms);
  }

  function setStatus(text, kind = '') {
    if (!els.statusText) return;
    els.statusText.textContent = text;
    els.statusDot.className = 'status-dot' + (kind ? ' ' + kind : '');
  }

  function syncTransport() {
    els.playBtn.classList.toggle('is-playing', wantPlay);
    els.playBtn.innerHTML = `<svg class="ic"><use href="#i-${wantPlay ? 'pause' : 'play'}"/></svg>`;
    els.playBtn.setAttribute('aria-label', wantPlay ? 'Mettre en pause' : 'Lire');
    els.workspace.classList.toggle('live', wantPlay);
    if (els.arrangeGrid) els.arrangeGrid.classList.toggle('live-arr', wantPlay);
    const run = modRefs.mods.clock && $('[data-act="run"]', modRefs.mods.clock);
    if (run) run.classList.toggle('on', wantPlay);
  }

  function onRenderError(err) {
    console.error(err);
    if (!player.playing) wantPlay = false;
    setStatus(player.playing ? 'LECTURE' : 'ERREUR', player.playing ? 'live' : 'error');
    syncTransport();
    toast('Rendu impossible : ' + (err && err.message ? err.message : 'erreur inconnue'), 3600);
  }

  function scheduleRender({ delay = 120 } = {}) {
    if (racksReady) {
      storeActiveRack();
      scheduleSave();
    }
    if (renderTimer) clearTimeout(renderTimer);
    renderTimer = setTimeout(() => {
      renderTimer = null;
      requestRender();
    }, delay);
  }

  let renderActive = null;
  let renderQueue = null;
  let lastRenderedKey = null;
  let renderJobId = 0;

  function requestRender() {
    const payload = serializeState();
    const key = JSON.stringify(payload);
    if (!renderActive && !renderQueue && isReady && key === lastRenderedKey) {
      return Promise.resolve(currentBlob);
    }
    return new Promise((resolve, reject) => {
      if (renderQueue) {
        renderQueue.payload = payload;
        renderQueue.key = key;
        renderQueue.resolvers.push({ resolve, reject });
        return;
      }
      if (renderActive) {
        renderQueue = { payload, key, resolvers: [{ resolve, reject }] };
        return;
      }
      launchRenderJob(payload, key, [{ resolve, reject }]);
    });
  }

  function launchRenderJob(payload, key, resolvers) {
    const job = { payload, key, resolvers };
    renderActive = job;
    renderBusy = true;
    const jobId = ++renderJobId;
    setStatus('RENDU…', 'busy');

    (async () => {
      let failure = null;
      try {
        const blob = await window.ModulaEngine.render(payload);
        const buffer = decodeWav(await blob.arrayBuffer());
        if (!buffer || !(buffer.duration > 0)) throw new Error('rendu vide');
        const bodyDur = payload.bars * 16 * (60 / payload.bpm / 4);
        currentBlob = blob;
        isReady = true;
        currentDuration = buffer.duration;
        lastRenderedKey = key;
        const oldUrl = currentUrl;
        currentUrl = URL.createObjectURL(blob);
        if (oldUrl) setTimeout(() => URL.revokeObjectURL(oldUrl), 2000);
        renderDuration();
        player.bufferId = jobId;
        applyBuffer(buffer, bodyDur, payload.bars);
        if (wantPlay && !player.playing) {
          try {
            await resumePlayback();
          } catch (err) {
            wantPlay = false;
            syncTransport();
            toast('Lecture impossible : ' + (err.message || 'erreur inconnue'), 3600);
          }
        }
      } catch (err) {
        failure = err || new Error('rendu impossible');
      }

      if (renderActive === job) renderActive = null;
      if (failure) {
        resolvers.forEach((r) => r.reject(failure));
        onRenderError(failure);
      } else {
        resolvers.forEach((r) => r.resolve(currentBlob));
      }

      if (renderQueue) {
        const next = renderQueue;
        renderQueue = null;
        launchRenderJob(next.payload, next.key, next.resolvers);
        return;
      }
      renderBusy = false;
      if (wantPlay && player.playing) {
        setStatus('LECTURE', 'live');
      } else if (player.buffer && !failure) {
        setStatus('PRÊT');
      }
      syncTransport();
      if (!wantPlay || !player.playing) applyPlayhead(-1);
    })();
  }

  function performRender() {
    if (renderTimer) { clearTimeout(renderTimer); renderTimer = null; }
    return requestRender();
  }

  async function togglePlay() {
    if (wantPlay) {
      wantPlay = false;
      if (player.playing) pausePlayback();
      syncTransport();
      applyPlayhead(-1);
      setPlayingBar(-1);
      setStatus('PAUSE');
      return;
    }
    wantPlay = true;
    syncTransport();
    if (player.buffer) {
      try {
        await resumePlayback();
        setStatus('LECTURE', 'live');
      } catch (err) {
        wantPlay = false;
        syncTransport();
        setStatus('PRÊT');
        toast('Lecture impossible : ' + (err.message || 'erreur inconnue'), 3600);
      }
      return;
    }
    if (renderTimer) { clearTimeout(renderTimer); renderTimer = null; }
    if (!renderActive && !renderQueue) requestRender();
    setStatus('RENDU…', 'busy');
  }

  function stopPlayback() {
    wantPlay = false;
    haltPlayback();
    applyPlayhead(-1);
    setPlayingBar(-1);
    setPosReadout(-1);
    syncTransport();
    setStatus('PRÊT');
  }

  // -------------------------------------------------------------------------
  // Tête de lecture, lumières et vumètres
  // -------------------------------------------------------------------------

  function slotDuration() {
    const body = player.bodyDur > 0 ? player.bodyDur : bodyDuration();
    const bars = player.bars > 0 ? player.bars : state.bars;
    return { body, bars, slot: body / (bars * 16) };
  }

  function globalStepAt(t) {
    const { body, bars, slot } = slotDuration();
    if (!Number.isFinite(t) || t < 0 || !(body > 0)) return -1;
    return Math.floor((t % body) / slot) % (bars * 16);
  }

  function barAtTime(t) {
    if (!Number.isFinite(t) || t <= 0) return 0;
    const { body, bars } = slotDuration();
    return Math.max(0, Math.min(bars - 1, Math.floor(t / (body / bars))));
  }

  function setPlayingBar(bar) {
    if (bar === lastBar) return;
    lastBar = bar;
    if (!els.arrangeGrid) return;
    for (const el of $$('.ar-bar', els.arrangeGrid)) el.classList.toggle('live', Number(el.dataset.bar) === bar);
  }

  function applyPlayhead(step) {
    const cols = modRefs.stepCells || [];
    if (lastStep >= 0 && cols[lastStep]) for (const n of cols[lastStep]) n.classList.remove('now');
    for (const n of $$('.sq-cell.now, .sqm-cell.now')) n.classList.remove('now');
    if (step >= 0 && cols[step]) for (const n of cols[step]) n.classList.add('now');
    lastStep = step;
  }

  function moveArrangePlayhead(t) {
    const ph = els.arrangeGrid && $('#ar-playhead', els.arrangeGrid);
    if (!ph) return;
    const { body } = slotDuration();
    const frac = body > 0 && t >= 0 ? (t % body) / body : 0;
    ph.style.left = `${(frac * 100).toFixed(3)}%`;
  }

  function tick() {
    playheadRaf = null;
    readMaster();
    for (const k of Object.keys(meterEnv)) meterEnv[k] *= 0.88;
    if (!wantPlay || !player.playing) {
      paintMeters();
      if (masterLevel.L > 0.01 || masterLevel.R > 0.01 || Object.values(meterEnv).some((v) => v > 0.01)) {
        playheadRaf = requestAnimationFrame(tick);
      } else {
        resetMeters();
      }
      return;
    }
    scheduleLoopSources();
    const t = playbackPosition();
    const g = globalStepAt(t);
    const step = g < 0 ? -1 : g % 16;
    if (step !== lastStep) applyPlayhead(step);
    if (g !== lastTrig) {
      triggerAt(g);
      setPosReadout(g);
    }
    setPlayingBar(barAtTime(t));
    moveArrangePlayhead(t);
    paintMeters();
    playheadRaf = requestAnimationFrame(tick);
  }

  function startPlayheadLoop() {
    if (playheadRaf == null) playheadRaf = requestAnimationFrame(tick);
  }

  // -------------------------------------------------------------------------
  // Actions principales
  // -------------------------------------------------------------------------

  function partLabel(id) {
    const p = PARTS.find((x) => x.id === id);
    return p ? p.name : id;
  }

  function restartRender() {
    // Le nouveau rack prend la suite du précédent par fondu enchaîné :
    // la lecture continue sans repartir de zéro ni se couper.
    scheduleRender({ delay: 0 });
  }

  function randomizeStyle(styleId) {
    pushUndo();
    generateTrack(styleId, newSeed());
    syncUi();
    restartRender();
    toast('Nouveau rack ' + styleWord(styleId) + '.', 1800);
  }

  function doVariation() {
    try {
      varyTrack();
      patchSel = null;
      syncUi();
      restartRender();
      toast('Variation du rack — même patch, nouveau rythme.');
    } catch (err) {
      console.error(err);
      toast('Variation impossible : ' + err.message, 3200);
    }
  }

  function doKnobs() {
    try {
      rerollKnobs();
      syncUi();
      scheduleRender({ restart: false, delay: 0 });
      toast('Boutons relancés.');
    } catch (err) {
      console.error(err);
      toast('Action impossible : ' + err.message, 3200);
    }
  }

  function doSounds() {
    try {
      rerollSounds();
      syncUi();
      scheduleRender({ restart: false, delay: 0 });
      const list = PARTS.filter((p) => state.parts[p.id].active && !state.parts[p.id].locked).map((p) => modelInfo(p.id).name).join(' · ');
      toast(`Sons relancés : ${list}.`, 2600);
    } catch (err) {
      console.error(err);
      toast('Action impossible : ' + err.message, 3200);
    }
  }

  function rerollPartUi(partId) {
    try {
      rerollPart(partId);
      syncUi();
      scheduleRender({ restart: false, delay: 0 });
      toast(partLabel(partId) + ' relancé.');
    } catch (err) {
      console.error(err);
      toast('Action impossible : ' + err.message, 3200);
    }
  }

  function baseName() {
    const style = getStyle(state.styleId);
    return `modulawrecked-${style.id}-${seedHex(state.seed).replace('#', '').toLowerCase()}`;
  }

  function downloadBlob(blob, filename) {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.style.display = 'none';
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 6000);
  }

  let exportBusy = false;

  async function exportWav() {
    try {
      await performRender();
      if (!currentBlob) throw new Error('aucun rendu disponible');
      const name = baseName() + '.wav';
      downloadBlob(currentBlob, name);
      toast('Mix WAV exporté : ' + name, 3200);
    } catch (err) {
      console.error(err);
      toast('Export impossible : ' + (err.message || 'erreur inconnue'), 3600);
    }
  }

  // -------------------------------------------------------------------------
  // Stems (ZIP de 6 WAV, sans compression) et MIDI (SMF format 1)
  // -------------------------------------------------------------------------

  const CRC_TABLE = (() => {
    const table = new Uint32Array(256);
    for (let n = 0; n < 256; n++) {
      let c = n;
      for (let k = 0; k < 8; k++) c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
      table[n] = c >>> 0;
    }
    return table;
  })();

  function crc32(bytes) {
    let c = 0xffffffff;
    for (let i = 0; i < bytes.length; i++) c = CRC_TABLE[(c ^ bytes[i]) & 0xff] ^ (c >>> 8);
    return (c ^ 0xffffffff) >>> 0;
  }

  function buildZipStore(files) {
    const enc = new TextEncoder();
    const now = new Date();
    const dosTime = ((now.getHours() & 0x1f) << 11) | ((now.getMinutes() & 0x3f) << 5) | ((Math.floor(now.getSeconds() / 2)) & 0x1f);
    const dosDate = (((now.getFullYear() - 1980) & 0x7f) << 9) | (((now.getMonth() + 1) & 0x0f) << 5) | (now.getDate() & 0x1f);
    const parts = [];
    const central = [];
    let offset = 0;
    for (const file of files) {
      const name = enc.encode(file.name);
      const data = file.data instanceof Uint8Array ? file.data : new Uint8Array(file.data);
      const crc = crc32(data);
      const local = new Uint8Array(30 + name.length);
      const lv = new DataView(local.buffer);
      lv.setUint32(0, 0x04034b50, true);
      lv.setUint16(4, 20, true);
      lv.setUint16(6, 0x0800, true);
      lv.setUint16(8, 0, true);
      lv.setUint16(10, dosTime, true);
      lv.setUint16(12, dosDate, true);
      lv.setUint32(14, crc, true);
      lv.setUint32(18, data.length, true);
      lv.setUint32(22, data.length, true);
      lv.setUint16(26, name.length, true);
      lv.setUint16(28, 0, true);
      local.set(name, 30);
      parts.push(local, data);
      const cd = new Uint8Array(46 + name.length);
      const cv = new DataView(cd.buffer);
      cv.setUint32(0, 0x02014b50, true);
      cv.setUint16(4, 20, true);
      cv.setUint16(6, 20, true);
      cv.setUint16(8, 0x0800, true);
      cv.setUint16(10, 0, true);
      cv.setUint16(12, dosTime, true);
      cv.setUint16(14, dosDate, true);
      cv.setUint32(16, crc, true);
      cv.setUint32(20, data.length, true);
      cv.setUint32(24, data.length, true);
      cv.setUint16(28, name.length, true);
      cv.setUint16(30, 0, true);
      cv.setUint16(32, 0, true);
      cv.setUint16(34, 0, true);
      cv.setUint16(36, 0, true);
      cv.setUint32(38, 0, true);
      cv.setUint32(42, offset, true);
      cd.set(name, 46);
      central.push(cd);
      offset += local.length + data.length;
    }
    const centralSize = central.reduce((sum, c) => sum + c.length, 0);
    const eocd = new Uint8Array(22);
    const ev = new DataView(eocd.buffer);
    ev.setUint32(0, 0x06054b50, true);
    ev.setUint16(4, 0, true);
    ev.setUint16(6, 0, true);
    ev.setUint16(8, files.length, true);
    ev.setUint16(10, files.length, true);
    ev.setUint32(12, centralSize, true);
    ev.setUint32(16, offset, true);
    ev.setUint16(20, 0, true);
    return new Blob([...parts, ...central, eocd], { type: 'application/zip' });
  }

  async function exportStems() {
    if (exportBusy) { toast('Export déjà en cours.', 2000); return; }
    exportBusy = true;
    const btns = $$('[data-act^="export-"], #rec');
    btns.forEach((b) => { b.disabled = true; });
    try {
      const base = serializeState();
      const nameBase = baseName();
      const files = [];
      for (let i = 0; i < PARTS.length; i++) {
        const p = PARTS[i];
        setStatus(`STEM ${i + 1}/6…`, 'busy');
        const blob = await window.ModulaEngine.render(Object.assign({}, base, { stem: p.id }));
        const data = new Uint8Array(await blob.arrayBuffer());
        files.push({ name: `${pad2(i + 1)}-${p.id}.wav`, data });
      }
      const zip = buildZipStore(files);
      downloadBlob(zip, nameBase + '-stems.zip');
      toast('Stems exportés : 6 pistes WAV 24 bits dans un ZIP.', 3200);
      const live = wantPlay && player.playing;
      setStatus(live ? 'LECTURE' : 'PRÊT', live ? 'live' : '');
    } catch (err) {
      console.error(err);
      onRenderError(err);
      toast('Export des stems impossible : ' + (err.message || 'erreur inconnue'), 3600);
    } finally {
      exportBusy = false;
      btns.forEach((b) => { b.disabled = false; });
    }
  }

  function mwMidi() {
    const PPQ = 480;
    const STEP = 120;
    const BAR = STEP * 16;
    const vlq = (n) => {
      let v = Math.max(0, Math.round(n));
      const bytes = [v & 0x7f];
      v = Math.floor(v / 128);
      while (v > 0) { bytes.unshift((v & 0x7f) | 0x80); v = Math.floor(v / 128); }
      return bytes;
    };
    const enc = new TextEncoder();
    const chunk = (id, data) => {
      const out = new Uint8Array(8 + data.length);
      for (let i = 0; i < 4; i++) out[i] = id.charCodeAt(i);
      new DataView(out.buffer).setUint32(4, data.length, false);
      out.set(data, 8);
      return out;
    };
    const trackChunk = (events) => {
      events.sort((a, b) => a.tick - b.tick);
      const data = [];
      let last = 0;
      for (const ev of events) {
        const delta = Math.max(0, Math.round(ev.tick) - last);
        data.push(...vlq(delta), ...ev.bytes);
        last += delta;
      }
      data.push(...vlq(0), 0xff, 0x2f, 0x00);
      return chunk('MTrk', new Uint8Array(data));
    };
    const nameEvent = (name) => {
      const bytes = Array.from(enc.encode(name));
      return [0xff, 0x03, ...vlq(bytes.length), ...bytes];
    };
    const anySolo = PARTS.some((p) => state.parts[p.id].solo);
    const tempo = Math.round(60000000 / clamp(Number(state.bpm) || 120, 40, 240));
    const tracks = [];
    {
      const ev = [];
      ev.push({ tick: 0, bytes: nameEvent('ModulaWrecked') });
      ev.push({ tick: 0, bytes: [0xff, 0x51, 0x03, (tempo >> 16) & 0xff, (tempo >> 8) & 0xff, tempo & 0xff] });
      ev.push({ tick: 0, bytes: [0xff, 0x58, 0x04, 0x04, 0x02, 0x18, 0x08] });
      tracks.push(trackChunk(ev));
    }
    const DEFS = {
      kick: { ch: 9, drum: 36, gate: 0.5, swing: false },
      clap: { ch: 9, drum: 39, gate: 0.5, swing: true },
      hat: { ch: 9, drum: 42, gate: 0.5, swing: true },
      bass: { ch: 0, gate: null, swing: true },
      lead: { ch: 1, gate: null, swing: true },
      pad: { ch: 2, gate: null, swing: false },
    };
    for (const p of PARTS) {
      const st = state.parts[p.id];
      const def = DEFS[p.id];
      const events = [];
      events.push({ tick: 0, bytes: nameEvent(`MW ${p.name}`) });
      const program = p.id === 'bass' ? 38 : (p.id === 'lead' ? 80 : (p.id === 'pad' ? 89 : 0));
      events.push({ tick: 0, bytes: [0xc0 + def.ch, program] });
      const mixGain = clamp(Number.isFinite(Number(st.gain)) ? Number(st.gain) : 1, 0, 1.5);
      const mixPan = clamp(Number.isFinite(Number(st.pan)) ? Number(st.pan) : 0, -1, 1);
      if (!def.drum) {
        events.push({ tick: 0, bytes: [0xb0 + def.ch, 10, Math.round((mixPan + 1) * 63.5)] });
        events.push({ tick: 0, bytes: [0xb0 + def.ch, 7, Math.min(127, Math.round(mixGain * 100))] });
      }
      const audible = st.active && (anySolo ? st.solo : !st.muted);
      if (audible) {
        const row = state.arrange[p.id] || Array(state.bars).fill(1);
        const gateSteps = def.drum ? def.gate : clamp(Number(st.params.gate) || 0.8, 0.2, 16);
        for (let bar = 0; bar < state.bars; bar++) {
          const clip = clamp(Math.round(Number(row[bar] ?? 1)), 0, 2);
          if (clip === 0) continue;
          const steps = clip === 2 ? (st.stepsB || st.steps) : st.steps;
          const barTick = bar * BAR;
          if (!def.drum) {
            const cc = Math.round(clamp(Number(state.automation[bar] ?? 0.5), 0, 1) * 127);
            events.push({ tick: barTick, bytes: [0xb0 + def.ch, 74, cc] });
          }
          for (let s = 0; s < 16; s++) {
            const cell = steps[s];
            if (!cell || !cell.on) continue;
            const jitter = def.swing && s % 2 === 1 ? state.swing * 0.32 * STEP : 0;
            const tick = Math.round(barTick + s * STEP + jitter);
            if (def.drum) {
              const note = p.id === 'hat' ? (cell.open ? 46 : 42) : def.drum;
              const vel = p.id === 'hat' ? (cell.accent ? 108 : 84) : (cell.accent ? 118 : 92);
              const velScaled = clamp(Math.round(vel * mixGain), 1, 127);
              events.push({ tick, bytes: [0x90 + def.ch, note, velScaled] });
              events.push({ tick: tick + Math.max(30, Math.round(STEP * gateSteps)), bytes: [0x80 + def.ch, note, 0] });
            } else if (p.id === 'pad') {
              const dur = Math.max(1, Math.round(gateSteps * STEP));
              const chord = Array.isArray(cell.chord) && cell.chord.length ? cell.chord : defaultPadChord(s);
              for (const iv of chord.slice(0, 6)) {
                const note = clamp(Math.round(st.root + iv), 0, 127);
                events.push({ tick, bytes: [0x90 + def.ch, note, cell.accent ? 104 : 82] });
                events.push({ tick: tick + dur, bytes: [0x80 + def.ch, note, 0] });
              }
            } else {
              const note = clamp(Math.round(st.root + (cell.note | 0)), 0, 127);
              const dur = Math.max(1, Math.round(gateSteps * STEP));
              const vel = cell.accent ? 118 : 92;
              events.push({ tick, bytes: [0x90 + def.ch, note, vel] });
              events.push({ tick: tick + dur, bytes: [0x80 + def.ch, note, 0] });
            }
          }
        }
      }
      tracks.push(trackChunk(events));
    }
    const header = new Uint8Array(14);
    header.set([0x4d, 0x54, 0x68, 0x64], 0);
    const hv = new DataView(header.buffer);
    hv.setUint32(4, 6, false);
    hv.setUint16(8, 1, false);
    hv.setUint16(10, tracks.length, false);
    hv.setUint16(12, PPQ, false);
    const total = header.length + tracks.reduce((sum, t) => sum + t.length, 0);
    const out = new Uint8Array(total);
    let pos = 0;
    out.set(header, pos); pos += header.length;
    for (const t of tracks) { out.set(t, pos); pos += t.length; }
    return out;
  }

  function exportMidi() {
    try {
      const bytes = mwMidi();
      const name = baseName() + '.mid';
      downloadBlob(new Blob([bytes], { type: 'audio/midi' }), name);
      toast('MIDI exporté : ' + name, 3200);
    } catch (err) {
      console.error(err);
      toast('Export MIDI impossible : ' + (err.message || 'erreur inconnue'), 3600);
    }
  }

  // -------------------------------------------------------------------------
  // Clavier d'écriture (écoute Web Audio) et projet JSON
  // -------------------------------------------------------------------------

  const KEY_WHITE_SEMI = [0, 2, 4, 5, 7, 9, 11];
  const KEY_NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
  const KEYBOARD_BASE = 48;
  let auditionCtx = null;

  function buildKeyboard() {
    if (!els.keys) return;
    const whiteCount = 14;
    const whiteW = 100 / whiteCount;
    const blackW = whiteW * 0.62;
    let html = '';
    const blackAfter = new Set([0, 1, 3, 4, 5]);
    for (let oct = 0; oct < 2; oct++) {
      for (let i = 0; i < 7; i++) {
        const whiteIdx = oct * 7 + i;
        const semi = KEY_WHITE_SEMI[i];
        const midi = KEYBOARD_BASE + oct * 12 + semi;
        const left = whiteIdx * whiteW;
        const octNum = Math.floor(midi / 12) - 1;
        html += `<button type="button" class="key white" data-midi="${midi}" style="left:${left.toFixed(3)}%;width:${whiteW.toFixed(3)}%" title="${KEY_NAMES[semi]}${octNum}" aria-label="Note ${KEY_NAMES[semi]}${octNum}">${i === 0 || i === 3 ? KEY_NAMES[semi] + octNum : ''}</button>`;
        if (blackAfter.has(i)) {
          const bMidi = midi + 1;
          const bLeft = (whiteIdx + 1) * whiteW - blackW / 2;
          const bOct = Math.floor(bMidi / 12) - 1;
          html += `<button type="button" class="key black" data-midi="${bMidi}" style="left:${bLeft.toFixed(3)}%;width:${blackW.toFixed(3)}%" title="${KEY_NAMES[semi + 1]}${bOct}" aria-label="Note ${KEY_NAMES[semi + 1]}${bOct}">${KEY_NAMES[semi + 1]}</button>`;
        }
      }
    }
    els.keys.innerHTML = html;
  }

  function auditionNote(midi, partId) {
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      if (!auditionCtx) auditionCtx = new AC();
      if (auditionCtx.state === 'suspended') auditionCtx.resume().catch(() => {});
      const t = auditionCtx.currentTime;
      const osc = auditionCtx.createOscillator();
      const filt = auditionCtx.createBiquadFilter();
      const gain = auditionCtx.createGain();
      osc.type = partId === 'bass' ? 'sawtooth' : 'triangle';
      osc.frequency.value = 440 * Math.pow(2, (midi - 69) / 12);
      filt.type = 'lowpass';
      filt.frequency.value = partId === 'bass' ? 900 : 2200;
      filt.Q.value = 4;
      gain.gain.setValueAtTime(0.0001, t);
      gain.gain.exponentialRampToValueAtTime(0.14, t + 0.012);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.32);
      osc.connect(filt);
      filt.connect(gain);
      gain.connect(auditionCtx.destination);
      osc.start(t);
      osc.stop(t + 0.34);
    } catch (_) { /* écoute facultative */ }
  }

  function exportProject() {
    try {
      const payload = buildSessionPayload();
      const name = baseName() + '-session.json';
      downloadBlob(new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' }), name);
      toast('Session exportée : ' + name, 3200);
    } catch (err) {
      console.error(err);
      toast('Export JSON impossible : ' + (err.message || 'erreur inconnue'), 3600);
    }
  }

  function setBpmValue(nextBpm, { fromInput = false } = {}) {
    const bpm = clamp(Math.round(Number(nextBpm) || state.bpm), 50, 190);
    if (bpm !== state.bpm) {
      pushUndo();
      state.bpm = bpm;
      updateCtl('g:bpm');
      renderTempoBits();
      scheduleRender({ delay: fromInput ? 80 : 180 });
    }
    if (!fromInput || Number(els.bpmInput.value) !== bpm) els.bpmInput.value = String(bpm);
  }

  // -------------------------------------------------------------------------
  // Événements
  // -------------------------------------------------------------------------

  const CONTROL_SEL = '[data-ctl], .jk, button, input, a, select, .sqm-cell';
  let ctlDrag = null;
  let modDrag = null;
  let panDrag = null;
  let dockDrag = null;
  let autoDrag = null;

  function bindControls() {
    // Boutons rotatifs et faders : glisser verticalement, molette, flèches, double-clic.
    document.addEventListener('pointerdown', (e) => {
      const el = e.target.closest('[data-ctl]');
      if (!el) return;
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      const id = el.dataset.ctl;
      const c = ctl(id);
      if (!c) return;
      e.preventDefault();
      e.stopPropagation();
      if (midi.learn) {
        markLearnTarget(id);
        setInspector(`MIDI LEARN : ${ctlLabel(el, c)} choisi — tournez maintenant un contrôle MIDI.`);
        return;
      }
      try { el.focus({ preventScroll: true }); } catch (_) { /* ignore */ }
      const fader = el.classList.contains('fader');
      const track = fader ? el.querySelector('.fd-track') : null;
      ctlDrag = { el, id, c, pid: e.pointerId, y: e.clientY, v0: c.get(), pushed: false, fader, h: track ? track.getBoundingClientRect().height : 0 };
      try { el.setPointerCapture(e.pointerId); } catch (_) { /* ignore */ }
      el.classList.add('dragging');
      showTip(el, `${el.dataset.label || c.label} · ${c.text(c.get())}`);
      setInspector(`${ctlLabel(el, c)} — ${c.hint}`);
    }, true);

    document.addEventListener('pointermove', (e) => {
      if (!ctlDrag || e.pointerId !== ctlDrag.pid) return;
      const dy = ctlDrag.y - e.clientY;
      if (!ctlDrag.pushed && Math.abs(dy) < 2) return;
      if (!ctlDrag.pushed) {
        pushUndo();
        ctlDrag.pushed = true;
      }
      const sens = ctlDrag.fader ? 1 / Math.max(60, ctlDrag.h) : (e.shiftKey ? 0.0015 : 0.005);
      const v = clamp(ctlDrag.v0 + dy * sens, 0, 1);
      applyCtl(ctlDrag.id, v, 80);
      showTip(ctlDrag.el, `${ctlDrag.el.dataset.label || ctlDrag.c.label} · ${ctlDrag.c.text(v)}`);
    });

    const endCtl = (e) => {
      if (!ctlDrag || (e && e.pointerId !== undefined && e.pointerId !== ctlDrag.pid)) return;
      const moved = ctlDrag.pushed;
      ctlDrag.el.classList.remove('dragging');
      ctlDrag = null;
      hideTip();
      if (moved) scheduleRender({ delay: 0 });
    };
    document.addEventListener('pointerup', endCtl);
    document.addEventListener('pointercancel', endCtl);

    document.addEventListener('wheel', (e) => {
      const el = e.target.closest('[data-ctl]');
      if (!el || !e.deltaY) return;
      const c = ctl(el.dataset.ctl);
      if (!c) return;
      e.preventDefault();
      pushUndo();
      const v = clamp(c.get() + (e.deltaY < 0 ? 1 : -1) * (e.shiftKey ? 0.01 : 0.025), 0, 1);
      applyCtl(el.dataset.ctl, v, 140);
      showTip(el, `${el.dataset.label || c.label} · ${c.text(v)}`);
      clearTimeout(bindControls.tipTimer);
      bindControls.tipTimer = setTimeout(hideTip, 700);
    }, { passive: false });

    document.addEventListener('keydown', (e) => {
      const el = e.target && e.target.closest ? e.target.closest('[data-ctl]') : null;
      if (!el) return;
      const keys = ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Home', 'End'];
      if (!keys.includes(e.key)) return;
      const c = ctl(el.dataset.ctl);
      if (!c) return;
      e.preventDefault();
      e.stopPropagation();
      const cur = c.get();
      let v = cur;
      if (e.key === 'ArrowUp' || e.key === 'ArrowRight') v = cur + (e.shiftKey ? 0.1 : 0.025);
      else if (e.key === 'ArrowDown' || e.key === 'ArrowLeft') v = cur - (e.shiftKey ? 0.1 : 0.025);
      else if (e.key === 'Home') v = 0;
      else if (e.key === 'End') v = 1;
      pushUndo();
      applyCtl(el.dataset.ctl, v, 100);
      showTip(el, `${el.dataset.label || c.label} · ${c.text(clamp(v, 0, 1))}`);
      clearTimeout(bindControls.tipTimer);
      bindControls.tipTimer = setTimeout(hideTip, 900);
    }, true);

    document.addEventListener('dblclick', (e) => {
      const el = e.target.closest('[data-ctl]');
      if (!el) return;
      const c = ctl(el.dataset.ctl);
      if (!c) return;
      e.preventDefault();
      pushUndo();
      applyCtl(el.dataset.ctl, c.def, 20);
      toast(`${ctlLabel(el, c)} remis à ${c.text(c.def)}.`, 1800);
    });

    document.addEventListener('pointerover', (e) => {
      if (ctlDrag || modDrag || dragCable) return;
      const el = e.target.closest && e.target.closest('[data-ctl]');
      if (el) {
        const c = ctl(el.dataset.ctl);
        if (c) setInspector(`${ctlLabel(el, c)} : ${c.text(c.get())} — ${c.hint} Glisser, molette ou flèches · double-clic : défaut.`);
        return;
      }
      const jack = e.target.closest && e.target.closest('.jk');
      if (jack && !patchSel) setInspector(jackHint(jack.dataset.jack));
    });

    document.addEventListener('focusin', (e) => {
      const el = e.target.closest && e.target.closest('[data-ctl]');
      if (!el) return;
      const c = ctl(el.dataset.ctl);
      if (c) setInspector(`${ctlLabel(el, c)} : ${c.text(c.get())} — ${c.hint}`);
    });
  }

  function bindCanvas() {
    const rack = els.rack;

    rack.addEventListener('pointerdown', (e) => {
      if (e.target.closest('[data-ctl]')) return;
      const jack = e.target.closest('.jk');
      if (jack && e.button === 0) {
        e.preventDefault();
        const [x, y] = clientToWorld(e.clientX, e.clientY);
        dragCable = { jack: jack.dataset.jack, dir: jack.dataset.dir, pid: e.pointerId, sx: e.clientX, sy: e.clientY, cur: [x, y], moved: false, drop: null };
        try { rack.setPointerCapture(e.pointerId); } catch (_) { /* ignore */ }
        return;
      }
      const wantsPan = e.button === 1 || (e.button === 0 && ui.tool === 'hand');
      const onModule = e.target.closest('.mod');
      if (!wantsPan && e.button === 0 && onModule && !e.target.closest(CONTROL_SEL)) {
        const head = e.target.closest('.mod-head');
        if (e.pointerType === 'touch' && !head) return;
        const id = onModule.dataset.mod;
        const [x0, y0] = layoutOf(id);
        modDrag = { id, el: onModule, pid: e.pointerId, sx: e.clientX, sy: e.clientY, x0, y0, moved: false };
        try { rack.setPointerCapture(e.pointerId); } catch (_) { /* ignore */ }
        e.preventDefault();
        return;
      }
      if (wantsPan || (e.button === 0 && !onModule && e.pointerType !== 'touch')) {
        if (e.target.closest('button, input, a')) return;
        panDrag = { pid: e.pointerId, sx: e.clientX, sy: e.clientY, sl: rack.scrollLeft, st: rack.scrollTop, moved: false };
        try { rack.setPointerCapture(e.pointerId); } catch (_) { /* ignore */ }
        e.preventDefault();
      }
    });

    rack.addEventListener('pointermove', (e) => {
      if (els.coords && e.pointerType === 'mouse') {
        const [cx, cy] = clientToWorld(e.clientX, e.clientY);
        els.coords.textContent = `X ${String(Math.max(0, Math.round(cx))).padStart(4, '0')} · Y ${String(Math.max(0, Math.round(cy))).padStart(4, '0')}`;
      }
      if (dragCable && e.pointerId === dragCable.pid) {
        if (!dragCable.moved && Math.hypot(e.clientX - dragCable.sx, e.clientY - dragCable.sy) < 5) return;
        if (!dragCable.moved) {
          dragCable.moved = true;
          patchSel = dragCable.jack;
          updatePatchUi();
        }
        dragCable.cur = clientToWorld(e.clientX, e.clientY);
        const under = document.elementFromPoint(e.clientX, e.clientY);
        const target = under && under.closest ? under.closest('.jk') : null;
        const drop = target && target.dataset.jack !== dragCable.jack ? target.dataset.jack : null;
        if (drop !== dragCable.drop) {
          for (const j of $$('.jk.drop', els.modules)) j.classList.remove('drop');
          if (target && drop) target.classList.add('drop');
          dragCable.drop = drop;
        }
        requestCables();
        return;
      }
      if (modDrag && e.pointerId === modDrag.pid) {
        const z = ui.zoom || 1;
        const dx = (e.clientX - modDrag.sx) / z;
        const dy = (e.clientY - modDrag.sy) / z;
        if (!modDrag.moved && Math.hypot(dx, dy) < 3) return;
        if (!modDrag.moved) {
          modDrag.moved = true;
          pushUndo();
          modDrag.el.classList.add('dragging');
        }
        const x = Math.max(0, Math.round((modDrag.x0 + dx) / 6) * 6);
        const y = Math.max(0, Math.round((modDrag.y0 + dy) / 6) * 6);
        if (!state.layout || typeof state.layout !== 'object') state.layout = {};
        state.layout[modDrag.id] = [x, y];
        modDrag.el.style.left = `${x}px`;
        modDrag.el.style.top = `${y}px`;
        requestCables();
        return;
      }
      if (panDrag && e.pointerId === panDrag.pid) {
        const dx = e.clientX - panDrag.sx;
        const dy = e.clientY - panDrag.sy;
        if (!panDrag.moved && Math.hypot(dx, dy) < 3) return;
        if (!panDrag.moved) {
          panDrag.moved = true;
          rack.classList.add('panning');
        }
        rack.scrollLeft = panDrag.sl - dx;
        rack.scrollTop = panDrag.st - dy;
      }
    });

    const endDrag = (e) => {
      if (dragCable && (!e || e.pointerId === dragCable.pid)) {
        const d = dragCable;
        dragCable = null;
        for (const j of $$('.jk.drop', els.modules)) j.classList.remove('drop');
        if (d.moved) {
          patchSel = null;
          if (e && e.type === 'pointerup' && d.drop) connectJacks(d.jack, d.drop);
          else updatePatchUi();
          requestCables();
        } else if (e && e.type === 'pointerup') {
          handleJackClick(d.jack);
        }
        return;
      }
      if (modDrag && (!e || e.pointerId === modDrag.pid)) {
        const d = modDrag;
        modDrag = null;
        d.el.classList.remove('dragging');
        if (d.moved) {
          updateWorldSize();
          storeActiveRack();
          scheduleSave();
          requestCables();
        }
        return;
      }
      if (panDrag && (!e || e.pointerId === panDrag.pid)) {
        const moved = panDrag.moved;
        panDrag = null;
        rack.classList.remove('panning');
        if (!moved && e && e.type === 'pointerup') clearSelection();
      }
    };
    rack.addEventListener('pointerup', endDrag);
    rack.addEventListener('pointercancel', endDrag);
    rack.addEventListener('lostpointercapture', (e) => {
      if ((dragCable && e.pointerId === dragCable.pid) || (modDrag && e.pointerId === modDrag.pid) || (panDrag && e.pointerId === panDrag.pid)) endDrag(e);
    });

    rack.addEventListener('wheel', (e) => {
      if (!(e.ctrlKey || e.metaKey)) return;
      if (e.target.closest('[data-ctl]')) return;
      e.preventDefault();
      const r = rack.getBoundingClientRect();
      setZoom((ui.zoom || 1) * Math.exp(-e.deltaY * 0.0022), e.clientX - r.left, e.clientY - r.top);
    }, { passive: false });

    // Boutons internes aux modules
    els.modules.addEventListener('click', (e) => {
      const cell = e.target.closest('.sqm-cell');
      if (cell) {
        toggleStep(cell.dataset.part, Number(cell.dataset.step));
        return;
      }
      const btn = e.target.closest('button[data-act]');
      if (!btn) return;
      const act = btn.dataset.act;
      if (act === 'run') {
        togglePlay().catch((err) => onRenderError(err));
      } else if (act === 'pat') {
        setEditPattern(btn.dataset.pattern);
      } else if (act === 'wave') {
        const id = btn.dataset.part;
        const w = Number(btn.dataset.wave);
        if (Math.round(Number(state.parts[id].params.wave) || 0) === w) return;
        pushUndo();
        state.parts[id].params.wave = w;
        updateModules();
        scheduleRender({ delay: 30 });
        setInspector(`${pname(id)} : forme d’onde ${WAVES[w]}.`);
      } else if (act === 'model') {
        const id = btn.dataset.part;
        const n = MODELS[id].length;
        pushUndo();
        state.parts[id].params.model = (modelOf(id) + Number(btn.dataset.dir) + n) % n;
        if (!Number.isFinite(Number(state.parts[id].params.color))) state.parts[id].params.color = 0.5;
        updateModules();
        renderCableList();
        scheduleRender({ delay: 30 });
        const info = modelInfo(id);
        setInspector(`${PART_TITLE[id]} · modèle ${modelOf(id) + 1}/${n} ${info.name.toUpperCase()} — ${info.hint}`);
      } else if (act === 'ftype') {
        const id = btn.dataset.part;
        const f = Number(btn.dataset.ftype);
        if (Math.round(Number(state.parts[id].params.ftype) || 0) === f) return;
        pushUndo();
        state.parts[id].params.ftype = f;
        updateModules();
        scheduleRender({ delay: 30 });
        setInspector(`${pname(id)} : filtre ${FILTER_NAMES[f]}.`);
      } else if (act === 'mute' || act === 'solo') {
        partAction(btn.dataset.part, act);
      }
    });

    els.modules.addEventListener('wheel', (e) => {
      const cell = e.target.closest('.sqm-cell');
      if (!cell || !e.deltaY) return;
      if (nudgeNote(cell.dataset.part, Number(cell.dataset.step), e.deltaY < 0 ? 1 : -1)) e.preventDefault();
    }, { passive: false });

    els.modules.addEventListener('contextmenu', (e) => {
      const mod = e.target.closest('.mod');
      if (!mod) return;
      e.preventDefault();
      const id = mod.dataset.mod;
      tracePart = tracePart === id ? null : id;
      updateTraceUi();
      if (tracePart) {
        const links = cableModel.filter((c) => c.from.split(':')[0] === id || c.to.split(':')[0] === id).map((c) => describeCable(c)[0]);
        setInspector(links.length ? `SUIVI ${MODULE_BY_ID[id].title} : ${links.join(' · ')}` : `SUIVI ${MODULE_BY_ID[id].title} : aucun câble.`);
      } else {
        setInspector('Suivi désactivé.');
      }
    });

    // Câbles : survol, sélection, suppression
    els.cables.addEventListener('pointerover', (e) => {
      const g = e.target.closest('.cab');
      if (!g || dragCable) return;
      const c = cableModel[Number(g.dataset.cable)];
      if (!c) return;
      hoverCable = cableKey(c);
      const [title, effect] = describeCable(c);
      setInspector(`CÂBLE ${title} — ${effect}.`);
      requestCables();
    });
    els.cables.addEventListener('pointerout', (e) => {
      const g = e.target.closest('.cab');
      if (!g) return;
      hoverCable = -1;
      requestCables();
    });
    els.cables.addEventListener('pointerdown', (e) => {
      if (e.target.closest('.cab-hit')) e.stopPropagation();
    });
    els.cables.addEventListener('click', (e) => {
      const g = e.target.closest('.cab');
      if (!g) return;
      const c = cableModel[Number(g.dataset.cable)];
      if (!c) return;
      e.stopPropagation();
      const key = cableKey(c);
      selectCable(selCable === key ? null : key);
    });
    els.cables.addEventListener('contextmenu', (e) => {
      const g = e.target.closest('.cab');
      if (!g) return;
      const c = cableModel[Number(g.dataset.cable)];
      if (!c) return;
      e.preventDefault();
      e.stopPropagation();
      selCable = cableKey(c);
      removeSelectedCable();
    });
    els.cablePop.addEventListener('pointerdown', (e) => e.stopPropagation());
    els.cablePop.addEventListener('click', (e) => {
      const srcBtn = e.target.closest('[data-cab-src]');
      if (srcBtn) {
        focusModule(srcBtn.dataset.cabSrc);
        return;
      }
      if (e.target.closest('[data-cab-del]')) removeSelectedCable();
    });

    // Outils flottants
    for (const b of $$('[data-tool]')) b.addEventListener('click', () => setTool(b.dataset.tool));
    for (const b of $$('[data-zoom]')) {
      b.addEventListener('click', () => {
        const k = b.dataset.zoom;
        if (k === 'in') setZoom((ui.zoom || 1) * 1.2);
        else if (k === 'out') setZoom((ui.zoom || 1) / 1.2);
        else if (k === 'reset') setZoom(1);
        else if (k === 'fit') fitZoom(false);
      });
    }
    els.layoutReset.addEventListener('click', () => {
      pushUndo();
      state.layout = {};
      positionModules();
      storeActiveRack();
      scheduleSave();
      requestCables();
      toast('Modules rangés à leur place d’origine.', 2000);
    });
  }

  function clearSelection() {
    let changed = false;
    if (patchSel) { patchSel = null; changed = true; }
    if (selCable) { selCable = null; changed = true; }
    if (tracePart) { tracePart = null; updateTraceUi(); changed = true; }
    if (changed) {
      updatePatchUi();
      renderCableList();
      requestCables();
    }
  }

  function bindDock() {
    for (const t of $$('.dock-tab', els.dock)) {
      t.addEventListener('click', () => {
        if (ui.dockTab === t.dataset.tab && ui.dockOpen) return;
        openDock(t.dataset.tab);
      });
    }
    els.dockToggle.addEventListener('click', () => {
      ui.dockOpen = !ui.dockOpen;
      applyDock();
      saveUiPrefs();
    });
    for (const b of $$('.rail-btn')) {
      b.addEventListener('click', () => {
        const v = b.dataset.view;
        if (v === 'rack') {
          ui.dockOpen = !ui.dockOpen;
        } else if (ui.dockOpen && ui.dockTab === v) {
          ui.dockOpen = false;
        } else {
          ui.dockTab = v;
          ui.dockOpen = true;
        }
        applyDock();
        saveUiPrefs();
      });
    }
    els.dockGrip.addEventListener('pointerdown', (e) => {
      if (isNarrow()) return;
      dockDrag = { pid: e.pointerId, sy: e.clientY, h0: els.dock.getBoundingClientRect().height };
      try { els.dockGrip.setPointerCapture(e.pointerId); } catch (_) { /* ignore */ }
      e.preventDefault();
    });
    els.dockGrip.addEventListener('pointermove', (e) => {
      if (!dockDrag || e.pointerId !== dockDrag.pid) return;
      const max = Math.max(180, window.innerHeight - 300);
      ui.dockH = Math.round(clamp(dockDrag.h0 + (dockDrag.sy - e.clientY), 150, max));
      els.dock.style.setProperty('--dock-h', `${ui.dockH}px`);
    });
    const endDock = () => {
      if (!dockDrag) return;
      dockDrag = null;
      saveUiPrefs();
    };
    els.dockGrip.addEventListener('pointerup', endDock);
    els.dockGrip.addEventListener('pointercancel', endDock);

    // Séquenceur
    els.patToggle.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-pattern]');
      if (btn) setEditPattern(btn.dataset.pattern);
    });
    els.seqInner.addEventListener('click', (e) => {
      const act = e.target.closest('button[data-act]');
      if (act) {
        partAction(act.dataset.part, act.dataset.act);
        return;
      }
      const cell = e.target.closest('.sq-cell');
      if (cell) toggleStep(cell.dataset.part, Number(cell.dataset.step));
    });
    els.seqInner.addEventListener('wheel', (e) => {
      const cell = e.target.closest('.sq-cell');
      if (!cell || !e.deltaY) return;
      if (nudgeNote(cell.dataset.part, Number(cell.dataset.step), e.deltaY < 0 ? 1 : -1)) e.preventDefault();
    }, { passive: false });
    els.seqInner.addEventListener('keydown', (e) => {
      if (e.key !== 'ArrowUp' && e.key !== 'ArrowDown') return;
      const cell = e.target.closest('.sq-cell');
      if (!cell) return;
      const id = cell.dataset.part;
      const idx = Number(cell.dataset.step);
      if (nudgeNote(id, idx, (e.key === 'ArrowUp' ? 1 : -1) * (e.shiftKey ? 12 : 1))) {
        e.preventDefault();
        e.stopPropagation();
        const next = els.seqInner.querySelector(`.sq-cell[data-part="${id}"][data-step="${idx}"]`);
        if (next) next.focus({ preventScroll: true });
      }
    });
    els.keys.addEventListener('click', (e) => {
      const key = e.target.closest('.key');
      if (!key) return;
      const midi = Number(key.dataset.midi);
      if (!Number.isFinite(midi)) return;
      key.classList.add('hit');
      setTimeout(() => key.classList.remove('hit'), 160);
      const partId = selectedStep && selectedStep.part;
      const st = partId ? state.parts[partId] : null;
      const cell = st && selectedStep ? patternSteps(st)[selectedStep.step] : null;
      if (cell && cell.on && (partId === 'bass' || partId === 'lead')) {
        pushUndo();
        cell.note = clamp(midi - st.root, -24, 36);
        auditionNote(midi, partId);
        setInspector(`${pname(partId)} · pas ${selectedStep.step + 1} réglé sur ${noteName(midi)}.`);
        syncUi();
        scheduleRender({ delay: 70 });
      } else {
        auditionNote(midi, partId || 'lead');
        setInspector(`Écoute ${noteName(midi)} · cliquez un pas BASS ou LEAD actif pour écrire cette note.`);
      }
    });

    // Arrangeur
    els.arrangeGrid.addEventListener('click', (e) => {
      const act = e.target.closest('button[data-act]');
      if (act) {
        partAction(act.dataset.part, act.dataset.act);
        return;
      }
      const fadeBtn = e.target.closest('.fade-btn');
      if (fadeBtn) {
        const bar = Number(fadeBtn.dataset.fade);
        if (!Number.isInteger(bar) || bar < 0 || bar >= state.bars) return;
        pushUndo();
        state.fades[bar] = state.fades[bar] ? 0 : 1;
        setInspector(`Fondu mesure ${bar + 1} : ${state.fades[bar] ? 'activé' : 'coupé'}.`);
        syncUi();
        scheduleRender({ delay: 40 });
        return;
      }
      const clip = e.target.closest('.clip[data-part]');
      if (!clip) return;
      const id = clip.dataset.part;
      const bar = Number(clip.dataset.bar);
      const st = state.parts[id];
      if (!st) return;
      pushUndo();
      if (!st.active) activatePart(id);
      if (!Array.isArray(state.arrange[id])) state.arrange[id] = Array(state.bars).fill(1);
      const row = state.arrange[id];
      const cur = clamp(Math.round(Number(row[bar] ?? 1)), 0, 2);
      row[bar] = cur === 1 ? 2 : (cur === 2 ? 0 : 1);
      syncUi();
      scheduleRender({ delay: 50 });
    });
    els.arrangeGrid.addEventListener('pointerdown', (e) => {
      const pt = e.target.closest('.auto-pt');
      if (!pt) return;
      e.preventDefault();
      const box = pt.closest('.ar-auto');
      autoDrag = { pt, box, i: Number(pt.dataset.auto), pid: e.pointerId, pushed: false };
      try { pt.setPointerCapture(e.pointerId); } catch (_) { /* ignore */ }
      pt.classList.add('dragging');
    });
    els.arrangeGrid.addEventListener('pointermove', (e) => {
      if (!autoDrag || e.pointerId !== autoDrag.pid) return;
      const r = autoDrag.box.getBoundingClientRect();
      const v = clamp(1 - (e.clientY - r.top - 6) / Math.max(1, r.height - 12), 0, 1);
      if (!autoDrag.pushed) {
        pushUndo();
        autoDrag.pushed = true;
      }
      state.automation[autoDrag.i] = Math.round(v * 100) / 100;
      paintAuto();
      showTip(autoDrag.pt, `Filtre · mesure ${autoDrag.i + 1} · ${Math.round(v * 100)}`);
      scheduleRender({ delay: 140 });
    });
    const endAuto = () => {
      if (!autoDrag) return;
      autoDrag.pt.classList.remove('dragging');
      const pushed = autoDrag.pushed;
      autoDrag = null;
      hideTip();
      if (pushed) scheduleRender({ delay: 0 });
    };
    els.arrangeGrid.addEventListener('pointerup', endAuto);
    els.arrangeGrid.addEventListener('pointercancel', endAuto);
    els.arrangeGrid.addEventListener('keydown', (e) => {
      const pt = e.target.closest('.auto-pt');
      if (!pt || (e.key !== 'ArrowUp' && e.key !== 'ArrowDown')) return;
      e.preventDefault();
      e.stopPropagation();
      const i = Number(pt.dataset.auto);
      pushUndo();
      state.automation[i] = clamp(Math.round((Number(state.automation[i]) + (e.key === 'ArrowUp' ? 0.05 : -0.05)) * 100) / 100, 0, 1);
      paintAuto();
      scheduleRender({ delay: 120 });
    });

    // Mixeur
    els.mixList.addEventListener('click', (e) => {
      const act = e.target.closest('button[data-act]');
      if (act) partAction(act.dataset.part, act.dataset.act);
    });

    // Câbles
    els.cableList.addEventListener('click', (e) => {
      const del = e.target.closest('[data-del]');
      if (del) {
        removeCableAt(Number(del.dataset.del));
        return;
      }
      const row = e.target.closest('.cable-row');
      if (row) selectCable(selCable === row.dataset.key ? null : row.dataset.key);
    });
    els.cableList.addEventListener('pointerover', (e) => {
      const row = e.target.closest('.cable-row');
      if (!row) return;
      hoverCable = row.dataset.key;
      requestCables();
    });
    els.cableList.addEventListener('pointerleave', () => {
      hoverCable = -1;
      requestCables();
    });

    // Projet
    els.projectExport.addEventListener('click', exportProject);
    els.projectImport.addEventListener('click', () => els.projectFile.click());
    els.projectFile.addEventListener('change', async () => {
      const file = els.projectFile.files && els.projectFile.files[0];
      els.projectFile.value = '';
      if (!file) return;
      try {
        const data = JSON.parse(await file.text());
        applySessionData(data);
        toast('Session importée : ' + file.name, 3200);
      } catch (err) {
        console.error(err);
        toast('Import impossible : ' + (err.message || 'fichier invalide'), 3600);
      }
    });
  }

  function exportWavUi() {
    if (els.recBtn) els.recBtn.classList.add('busy');
    return exportWav().finally(() => { if (els.recBtn) els.recBtn.classList.remove('busy'); });
  }

  function bindEvents() {
    bindControls();
    bindCanvas();
    bindDock();

    els.playBtn.addEventListener('click', () => { togglePlay().catch((err) => onRenderError(err)); });
    els.stopBtn.addEventListener('click', stopPlayback);
    els.recBtn.addEventListener('click', () => { exportWavUi(); });
    els.bpmInput.addEventListener('change', () => setBpmValue(els.bpmInput.value, { fromInput: true }));
    els.bpmInput.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') { e.preventDefault(); els.bpmInput.blur(); }
    });
    els.themeBtn.addEventListener('click', toggleTheme);

    document.addEventListener('click', (e) => {
      const b = e.target.closest('[data-act^="export-"]');
      if (!b || b.disabled) return;
      if (b.dataset.act === 'export-wav') exportWavUi();
      else if (b.dataset.act === 'export-stems') exportStems();
      else if (b.dataset.act === 'export-midi') exportMidi();
    });

    els.styleChips.addEventListener('click', (e) => {
      const btn = e.target.closest('.chip');
      if (btn) pickStyle(btn.dataset.style);
    });
    els.styleChips.addEventListener('dblclick', (e) => {
      const btn = e.target.closest('.chip');
      if (!btn) return;
      pickStyle(btn.dataset.style);
      randomizeStyle(resolvePickStyle());
    });
    els.randomBtn.addEventListener('click', () => randomizeStyle(resolvePickStyle()));
    els.variationBtn.addEventListener('click', doVariation);
    els.knobsBtn.addEventListener('click', doKnobs);
    if (els.soundsBtn) els.soundsBtn.addEventListener('click', doSounds);
    els.undo.addEventListener('click', undoAction);
    els.clearBtn.addEventListener('click', clearRack);
    els.partChips.addEventListener('click', (e) => {
      const btn = e.target.closest('.pchip');
      if (btn) partAction(btn.dataset.part, 'toggle');
    });

    els.rackTabs.addEventListener('click', (e) => {
      const x = e.target.closest('[data-close]');
      if (x) {
        closeRack(Number(x.dataset.close));
        return;
      }
      const tab = e.target.closest('[data-rack]');
      if (tab) switchRack(Number(tab.dataset.rack));
    });
    els.rackAdd.addEventListener('click', addRack);
    els.bankBtn.addEventListener('click', () => openDock('bank'));
    els.bank.addEventListener('click', (e) => {
      const card = e.target.closest('[data-bank]');
      if (card) loadPreset(Number(card.dataset.bank));
    });
    els.cableModeBtn.addEventListener('click', () => {
      ui.cables = ui.cables === 'mono' ? 'color' : 'mono';
      applyCableMode();
      saveUiPrefs();
    });
    els.midiLearnBtn.addEventListener('click', () => { toggleMidiLearn(); });
    for (const box of [els.seqInner, els.arrangeGrid, els.mixList, els.partChips]) {
      box.addEventListener('contextmenu', (e) => {
        const row = e.target.closest('[data-part]');
        if (!row) return;
        e.preventDefault();
        focusModule(row.dataset.part);
      });
    }
    els.toastAct.addEventListener('click', () => {
      const fn = toastAction;
      toastAction = null;
      els.toast.classList.remove('show');
      if (fn) fn();
    });

    window.addEventListener('beforeunload', saveSession);

    document.addEventListener('keydown', (e) => {
      const t = e.target;
      const tag = t && t.tagName;
      const inputType = tag === 'INPUT' ? (t.type || '').toLowerCase() : '';
      const textEntry = tag === 'TEXTAREA' || tag === 'SELECT' || (tag === 'INPUT' && !['range', 'checkbox', 'radio', 'button'].includes(inputType)) || (t && t.isContentEditable);
      if (textEntry) return;
      const mod = e.metaKey || e.ctrlKey;
      const key = (e.key || '').toLowerCase();

      if (e.code === 'Space' && !mod && !e.altKey) {
        e.preventDefault();
        if (!e.repeat) togglePlay().catch((err) => onRenderError(err));
        return;
      }
      if (mod && key === 's') {
        e.preventDefault();
        if (!e.repeat) exportWavUi();
        return;
      }
      if (mod && key === 'z' && !e.shiftKey) {
        e.preventDefault();
        if (!e.repeat) undoAction();
        return;
      }
      if (e.key === 'Escape') {
        clearSelection();
        return;
      }
      if ((e.key === 'Delete' || e.key === 'Backspace') && selCable) {
        e.preventDefault();
        removeSelectedCable();
        return;
      }
      if (mod || e.altKey || e.repeat) return;
      if (key === 'r') { e.preventDefault(); randomizeStyle(resolvePickStyle()); }
      else if (key === 'v') { e.preventDefault(); doVariation(); }
      else if (key === 'k') { e.preventDefault(); doKnobs(); }
      else if (key === 's') { e.preventDefault(); doSounds(); }
      else if (key === 'z') { e.preventDefault(); undoAction(); }
      else if (key === '+' || key === '=') { e.preventDefault(); setZoom((ui.zoom || 1) * 1.2); }
      else if (key === '-') { e.preventDefault(); setZoom((ui.zoom || 1) / 1.2); }
      else if (key === '0') { e.preventDefault(); fitZoom(false); }
    });

    if ('ResizeObserver' in window) {
      const ro = new ResizeObserver(() => requestCables());
      ro.observe(els.modules);
    }
    if (document.fonts && document.fonts.ready) {
      document.fonts.ready.then(() => requestCables()).catch(() => {});
    }
  }

  // -------------------------------------------------------------------------
  // Démarrage
  // -------------------------------------------------------------------------

  async function init() {
    loadUiPrefs();
    applyTheme();
    buildStyleChips();
    buildKeyboard();
    let restored = false;
    try {
      const raw = localStorage.getItem(STORAGE_KEY) || localStorage.getItem('modulawrecked-session-v2');
      if (raw) restored = installSessionData(JSON.parse(raw));
    } catch (_) {
      restored = false;
    }
    if (!restored) {
      activeRack = 0;
      rackSlots.fill(null);
      state.exclude = [];
      state.layout = {};
      generateTrack(ui.pickStyle && ui.pickStyle !== 'any' ? ui.pickStyle : (ui.pickStyle === 'any' ? resolvePickStyle() : 'techno'), newSeed(), { keepLocked: false });
    }
    if (!ui.pickStyle) ui.pickStyle = state.styleId;
    buildRack();
    bindEvents();
    setTool('select');
    applyCableMode();
    loadMidiMap();
    buildMega();
    els.rack.addEventListener('scroll', () => requestAnimationFrame(updateRulers), { passive: true });
    window.addEventListener('resize', () => requestAnimationFrame(updateRulers));
    setTimeout(hideBoot, 3500);
    setTimeout(buildTextures, 60);
    window.addEventListener('resize', () => requestAnimationFrame(placeButtonStain));
    els.app.addEventListener('scroll', placeButtonStain, { passive: true });
    window.addEventListener('scroll', placeButtonStain, { passive: true });
    racksReady = true;
    storeActiveRack();
    applyDock();
    syncUi();
    syncTransport();
    updateUndoButton();
    setStatus('PRÊT');
    if (!ui.zoom) fitZoom(true);
    else applyZoom();
    requestAnimationFrame(() => { drawCables(); updateRulers(); });
    if (restored) setInspector('Session restaurée. Choisissez un style puis Aléatoire, ou continuez où vous en étiez.');
    try {
      if (window.ModulaEngine) {
        await window.ModulaEngine.warm();
        const mode = window.ModulaEngine.mode();
        if (els.engineTag) els.engineTag.textContent = mode === 'api' ? 'RUST · LOCAL' : 'RUST · WASM';
      }
      await performRender();
      hideBoot();
    } catch (err) {
      hideBoot();
      onRenderError(err);
    }
  }

  window.__modulaWrecked = {
    getState: () => state,
    getAudio: () => audioCompat(),
    serializeState,
    performRender,
    exportWav,
    exportStems,
    exportMidi,
    buildZipStore,
    buildMidi: mwMidi,
    addOrRemoveCable,
    connectJacks,
    computeCables: () => computeCables().map((c) => ({ from: c.from, to: c.to, kind: c.kind })),
    isPlaying: () => wantPlay && player.playing && !!player.ctx && player.ctx.state === 'running',
    getPlaybackInfo: () => ({
      wantPlay,
      playing: player.playing,
      ctxState: player.ctx ? player.ctx.state : 'none',
      position: playbackPosition(),
      bodyDur: player.bodyDur,
      bufferDur: player.bufferDur,
      swaps: player.swaps,
      lastSwap: player.lastSwap,
      sources: player.sources.size,
      bufferId: player.bufferId,
      worker: window.ModulaEngine && window.ModulaEngine.workerActive ? window.ModulaEngine.workerActive() : false,
    }),
    isRendering: () => renderBusy,
    getBlobSize: () => (currentBlob ? currentBlob.size : 0),
    getEngineMode: () => (window.ModulaEngine ? window.ModulaEngine.mode() : null),
    getPattern: () => editPattern,
    getPatchSel: () => patchSel,
    setPattern: (p) => setEditPattern(p),
    getRacks: () => rackSlots,
    getActiveRack: () => activeRack,
    switchRack,
    addRack,
    closeRack,
    buildSessionPayload,
    exportProject,
    applySessionData,
    saveSession,
    getTrace: () => tracePart,
    getSelectedStep: () => selectedStep,
    getInspector: () => (els.inspectorText ? els.inspectorText.textContent : ''),
    getUi: () => ({ ...ui }),
    setZoom,
    fitZoom,
    selectCable,
    removeSelectedCable,
    getSelectedCable: () => selCable,
    focusModule,
    loadPreset,
    getBank: () => BANK.map((b) => ({ name: b.name, style: b.style })),
  };

  init().catch((err) => {
    console.error(err);
    setStatus('ERREUR', 'error');
    toast('Démarrage impossible : ' + ((err && err.message) || 'erreur inconnue'), 4000);
  });
})();
