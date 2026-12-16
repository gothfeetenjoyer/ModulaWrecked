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
  const PART_NAMES = PARTS.map((p) => p.name);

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
  const MAX_RACKS = 4;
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
    state.fx = state.fx || {};
    const fxNum = (v, d, lo, hi) => clamp(Number.isFinite(Number(v)) ? Number(v) : d, lo, hi);
    state.fx.drive = fxNum(state.fx.drive, 0.3, 0, 1);
    state.fx.delay = fxNum(state.fx.delay, 0.2, 0, 1);
    state.fx.space = fxNum(state.fx.space, 0.15, 0, 1);
    state.fx.master = fxNum(state.fx.master, 1, 0, 1);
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

  function renderRackTabs() {
    if (!els.rackTabs) return;
    els.rackTabs.innerHTML = Array.from({ length: MAX_RACKS }, (_, i) => {
      const r = rackSlots[i];
      const active = i === activeRack;
      const seed = r && Number.isFinite(Number(r.seed)) ? seedHex(r.seed).slice(0, 5) : 'VIDE';
      return `<button type="button" class="rack-tab${active ? ' active' : ''}${r ? '' : ' empty'}" role="tab" aria-selected="${active ? 'true' : 'false'}" data-rack="${i}" title="${r ? 'Rack ' + pad2(i + 1) : 'Créer un rack dans l’onglet ' + pad2(i + 1)}"><span>${r ? 'R' : '+ R'}${pad2(i + 1)}</span><span class="tab-seed">${seed}</span></button>`;
    }).join('');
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
    if (target && validRack(target)) {
      replaceState(deepCopy(target));
    } else {
      generateTrack(state.styleId, newSeed(), { keepLocked: false });
    }
    storeActiveRack();
    updateUndoButton();
    syncUi();
    if (!player.playing) {
      applyPlayhead(-1);
      setPlayingBar(-1);
      els.barReadout.textContent = '01';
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
    els.barReadout.textContent = '01';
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
    const style = getStyle(styleId);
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

    const kinds = { kick: style.kick, clap: style.clap, hat: style.hat, bass: style.bass, lead: style.lead, pad: style.pad };
    const patterns = buildPatterns(style, rng, scale);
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
        params: makePartParams(id, style, rng, null, kinds),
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
    const style = getStyle(old.styleId);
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
      if ('wave' in old.parts[id].params) hidden.wave = old.parts[id].params.wave;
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

  function rerollKnobs() {
    pushUndo();
    const style = getStyle(state.styleId);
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

  function rerollPart(partId) {
    const st = state.parts[partId];
    if (!st || st.locked) return;
    pushUndo();
    const style = getStyle(state.styleId);
    const rng = mulberry32(newSeed());
    const scale = SCALES[state.scaleName].notes;
    const kinds = { kick: style.kick, clap: style.clap, hat: style.hat, bass: style.bass, lead: style.lead, pad: style.pad, padGate: st.params.gate };
    const patA = makePartPattern(partId, style, rng, scale);
    const patB = makePartPattern(partId, style, rng, scale);
    if (partId === 'pad') kinds.padGate = patA.gate;
    const fresh = makePartParams(partId, style, rng, null, kinds);
    const hidden = {};
    if ('wave' in st.params) hidden.wave = st.params.wave;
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
      fx: { drive: state.fx.drive, delay: state.fx.delay, space: state.fx.space, master: Number.isFinite(Number(state.fx.master)) ? clamp(Number(state.fx.master), 0, 1) : 1 },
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
  // Références DOM et construction de l'interface
  // -------------------------------------------------------------------------

  const els = {
    styleChips: $('#style-chips'), modules: $('#modules'), cables: $('#cables'), cablesTop: $('#cables-top'), rack: $('#rack'),
    seqInner: $('#seq-inner'), partList: $('#part-list'),
    playBtn: $('#play'), playIcon: $('#play-icon'), playLabel: $('#play-label'), stopBtn: $('#stop'),
    bpmInput: $('#bpm-input'), bpmDown: $('#bpm-down'), bpmUp: $('#bpm-up'),
    barReadout: $('#bar-readout'), deckStyle: $('#deck-style'), deckStyleNum: $('#deck-style-num'),
    statusDot: $('#status-dot'), statusText: $('#status-text'),
    randomBtn: $('#random'), variationBtn: $('#variation'), knobsBtn: $('#knobs'), undo: $('#undo'), exportBtn: $('#export'),
    exportMix: $('#export-mix'), exportStemsBtn: $('#export-stems'), exportMidiBtn: $('#export-midi'),
    rackSeed: $('#rack-seed'), rackMeta: $('#rack-meta'), boardHint: $('#board-hint'),
    rackTabs: $('#rack-tabs'), inspectorText: $('#inspector-text'),
    cableList: $('#cable-list'), cablesCount: $('#cables-count'),
    mixList: $('#mix-list'), keys: $('#keys'), keysNote: $('#keys-note'),
    patToggle: $('#pat-toggle'), arrangeGrid: $('#arrange-grid'),
    projectExport: $('#project-export'), projectImport: $('#project-import'), projectFile: $('#project-file'),
    metaStyle: $('#meta-style'), metaKey: $('#meta-key'), metaTempo: $('#meta-tempo'), metaSeed: $('#meta-seed'), metaDuration: $('#meta-duration'),
    toast: $('#toast'),
  };
  const knobRefs = {};

  function dialSvg() {
    let ticks = '';
    for (let i = 0; i <= 8; i++) {
      const major = i % 2 === 0;
      const a = ((135 + i * 33.75) * Math.PI) / 180;
      const r1 = major ? 31 : 30;
      const r2 = major ? 28 : 29;
      const x1 = 32 + Math.cos(a) * r1;
      const y1 = 32 + Math.sin(a) * r1;
      const x2 = 32 + Math.cos(a) * r2;
      const y2 = 32 + Math.sin(a) * r2;
      ticks += `<line class="dial-tick${major ? '' : ' minor'}" x1="${x1.toFixed(2)}" y1="${y1.toFixed(2)}" x2="${x2.toFixed(2)}" y2="${y2.toFixed(2)}"/>`;
    }
    return `<svg viewBox="0 0 64 64" aria-hidden="true" focusable="false">
      <path class="dial-track" d="M 15.74 48.26 A 23 23 0 1 1 48.26 48.26"/>
      <path class="dial-value" d="M 15.74 48.26 A 23 23 0 1 1 48.26 48.26" pathLength="100" stroke-dasharray="0 100"/>
      ${ticks}
      <circle class="dial-cap" cx="32" cy="32" r="15"/>
      <line class="dial-needle" x1="32" y1="32" x2="32" y2="19"/>
    </svg>`;
  }

  function buildModules() {
    els.modules.innerHTML = '';
    for (const p of PARTS) {
      const card = document.createElement('article');
      card.className = 'module';
      card.dataset.part = p.id;
      card.dataset.hint = `${p.num} ${p.name} — ${p.desc} Clic droit : suivre ses câbles.`;
      const knobsHtml = p.knobs.map((k) => `<div class="knob" role="slider" tabindex="0" data-part="${p.id}" data-key="${k.key}" data-hint="${p.name} · ${k.label} — ${k.hint}" aria-label="${p.name} — ${k.label}" aria-valuemin="0" aria-valuemax="100" aria-valuenow="0" title="${k.hint} — Glisser verticalement, molette ou flèches.">${dialSvg()}<span class="knob-label">${k.label}</span><span class="knob-val">00</span></div>`).join('');
      card.innerHTML = `<header class="module-top"><span class="module-num">${p.num}</span><span class="module-type">${p.type}</span></header>
        <div class="module-name">${p.name}</div>
        <div class="module-desc">${p.desc}</div>
        <div class="knobs">${knobsHtml}</div>
        <footer class="module-foot"><button type="button" class="jack in" data-jack="in" data-part="${p.id}" data-hint="ENTRÉE ${p.name} — reçoit une enveloppe : ${CABLE_FX[p.id].toLowerCase()}. Cliquez pour câbler, clic droit pour suivre." title="${p.name} — entrée : reçoit une enveloppe (${CABLE_FX[p.id].toLowerCase()})" aria-label="Entrée ${p.name} : cliquer pour câbler"><i></i>IN</button><span class="module-led" aria-hidden="true"></span><button type="button" class="jack out" data-jack="out" data-part="${p.id}" data-hint="SORTIE ${p.name} — envoie l’enveloppe du module vers une entrée IN. Cliquez pour câbler, clic droit pour suivre." title="${p.name} — sortie : envoie son enveloppe vers une entrée" aria-label="Sortie ${p.name} : cliquer pour câbler">OUT<i></i></button></footer>`;
      els.modules.appendChild(card);
      knobRefs[p.id] = {};
      for (const kdef of p.knobs) {
        const el = $('.knob[data-key="' + kdef.key + '"]', card);
        knobRefs[p.id][kdef.key] = {
          root: el, needle: $('.dial-needle', el), arc: $('.dial-value', el), out: $('.knob-val', el),
          partName: p.name, label: kdef.label, hint: kdef.hint,
        };
        bindKnob(el, p.id, kdef.key);
      }
    }
  }

  function updateKnobUI(partId, key, value) {
    const ref = knobRefs[partId] && knobRefs[partId][key];
    if (!ref) return;
    const v = clamp(Number(value) || 0, 0, 1);
    const pct = Math.round(v * 100);
    ref.needle.setAttribute('transform', `rotate(${(-135 + v * 270).toFixed(1)} 32 32)`);
    ref.arc.setAttribute('stroke-dasharray', `${(v * 100).toFixed(1)} 100`);
    ref.out.textContent = pad2(pct);
    ref.root.setAttribute('aria-valuenow', String(pct));
    ref.root.setAttribute('aria-valuetext', `${ref.label}, ${pct} sur 100`);
  }

  function setKnobValue(partId, key, value) {
    const v = clamp(value, 0, 1);
    state.parts[partId].params[key] = v;
    updateKnobUI(partId, key, v);
  }

  function updateModules() {
    for (const p of PARTS) {
      const st = state.parts[p.id];
      if (!st) continue;
      const card = els.modules.querySelector('.module[data-part="' + p.id + '"]');
      if (card) card.classList.toggle('off', !st.active);
      for (const k of p.knobs) updateKnobUI(p.id, k.key, st.params[k.key]);
    }
  }

  // -------------------------------------------------------------------------
  // Câblages : cliquer OUT puis IN (ou IN puis OUT) pour créer / retirer
  // -------------------------------------------------------------------------

  function renderCableList() {
    if (!els.cableList) return;
    const count = state.cables.length;
    if (els.cablesCount) els.cablesCount.textContent = `${count} CÂBLE${count > 1 ? 'S' : ''}`;
    if (!count) {
      els.cableList.innerHTML = '<div class="cable-empty">Aucun câble.<br>Le rack joue droit : cliquez OUT puis IN.</div>';
      return;
    }
    els.cableList.innerHTML = state.cables.map(([a, b], i) => {
      const from = PARTS[a];
      const to = PARTS[b];
      if (!from || !to) return '';
      return `<div class="cable-row" data-cable="${i}" data-from="${from.id}" data-hint="CÂBLE ${from.name} → ${to.name} : ${CABLE_FX[to.id].toLowerCase()}."><span class="cable-num">${pad2(i + 1)}</span><span class="cable-path">${from.name}<span class="arrow">→</span>${to.name}</span><span class="cable-fx">${CABLE_FX[to.id]}</span><button type="button" class="tag-btn cable-del" data-cable="${i}" title="Retirer le câble ${from.name} → ${to.name}" aria-label="Retirer le câble ${from.name} vers ${to.name}">×</button></div>`;
    }).join('');
  }

  function updatePatchUi() {
    for (const btn of $$('.jack', els.modules)) {
      const dir = btn.dataset.jack;
      const id = btn.dataset.part;
      const selected = !!patchSel && patchSel.dir === dir && patchSel.part === id;
      const candidate = !!patchSel && patchSel.dir !== dir && patchSel.part !== id;
      btn.classList.toggle('sel', selected);
      btn.classList.toggle('candidate', candidate);
      btn.setAttribute('aria-pressed', selected ? 'true' : 'false');
    }
    const board = els.rack ? els.rack.closest('.rack-board') : null;
    if (board) board.classList.toggle('is-patching', !!patchSel);
    if (els.boardHint) {
      els.boardHint.textContent = patchSel
        ? `CÂBLAGE : ${PART_NAMES[PART_INDEX[patchSel.part]]} — CHOISIR ${patchSel.dir === 'out' ? 'UNE ENTRÉE IN' : 'UNE SORTIE OUT'}`
        : 'CLIQUER OUT PUIS IN POUR CÂBLER';
    }
  }

  function addOrRemoveCable(fromId, toId) {
    const a = PART_INDEX[fromId];
    const b = PART_INDEX[toId];
    if (!Number.isInteger(a) || !Number.isInteger(b) || a === b) {
      toast('Impossible de câbler un module à lui-même.', 2200);
      return false;
    }
    const existing = state.cables.findIndex(([x, y]) => x === a && y === b);
    if (existing < 0 && state.cables.length >= 12) {
      toast('Limite de 12 câbles atteinte.', 2200);
      return false;
    }
    pushUndo();
    if (existing >= 0) {
      state.cables.splice(existing, 1);
      toast(`Câble ${PART_NAMES[a]} → ${PART_NAMES[b]} retiré.`);
    } else {
      state.cables.push([a, b]);
      state.cables.sort((x, y) => x[1] - y[1] || x[0] - y[0]);
      toast(`Câble ${PART_NAMES[a]} → ${PART_NAMES[b]} ajouté.`);
    }
    patchSel = null;
    syncUi();
    scheduleRender({ restart: false, delay: 40 });
    return true;
  }

  function removeCableAt(index) {
    if (!state.cables[index]) return;
    pushUndo();
    const [a, b] = state.cables[index];
    state.cables.splice(index, 1);
    patchSel = null;
    syncUi();
    scheduleRender({ restart: false, delay: 40 });
    toast(`Câble ${PART_NAMES[a]} → ${PART_NAMES[b]} retiré.`);
  }

  function handleJackClick(btn) {
    const dir = btn.dataset.jack;
    const id = btn.dataset.part;
    if (!dir || !id || !state.parts[id]) return;
    if (!patchSel) {
      patchSel = { dir, part: id };
      updatePatchUi();
      return;
    }
    if (patchSel.dir === dir) {
      patchSel = patchSel.part === id ? null : { dir, part: id };
      updatePatchUi();
      return;
    }
    const fromId = patchSel.dir === 'out' ? patchSel.part : id;
    const toId = patchSel.dir === 'in' ? patchSel.part : id;
    if (fromId === toId) {
      patchSel = null;
      updatePatchUi();
      toast('Impossible de câbler un module à lui-même.', 2200);
      return;
    }
    addOrRemoveCable(fromId, toId);
  }

  // -------------------------------------------------------------------------
  // Arrangeur : clips A / B / vide par mesure + automation de filtre
  // -------------------------------------------------------------------------

  function renderArrange() {
    if (!els.arrangeGrid) return;
    const bars = state.bars;
    let html = `<div class="arr-row arr-head"><div class="arr-label"><span class="arr-label-main">MESURE</span><small>${bars} MESURES · 4 TEMPS</small></div><div class="arr-cells">${Array.from({ length: bars }, (_, i) => `<span class="arr-bar" data-bar="${i}">${pad2(i + 1)}</span>`).join('')}</div></div>`;
    for (const p of PARTS) {
      const st = state.parts[p.id];
      const row = state.arrange[p.id] || Array(bars).fill(1);
      const cells = Array.from({ length: bars }, (_, i) => {
        const val = st.active ? clamp(Math.round(Number(row[i] ?? 1)), 0, 2) : 0;
        const cls = val === 0 ? 'clip off' : (val === 2 ? 'clip b' : 'clip a');
        const label = val === 0 ? '·' : (val === 2 ? 'B' : 'A');
        const desc = val === 0 ? 'vide' : (val === 2 ? 'motif B' : 'motif A');
        return `<button type="button" class="${cls}" data-part="${p.id}" data-bar="${i}" title="${p.name} · mesure ${pad2(i + 1)} : ${desc} — cliquer pour changer" aria-label="${p.name}, mesure ${i + 1} : ${desc}">${label}</button>`;
      }).join('');
      html += `<div class="arr-row${st.active ? '' : ' is-off'}" data-part="${p.id}"><div class="arr-label"><span class="arr-num">${p.num}</span><span class="arr-name">${p.name}</span></div><div class="arr-cells">${cells}</div></div>`;
    }
    const fades = Array.from({ length: bars }, (_, i) => (state.fades && state.fades[i] ? 1 : 0));
    html += `<div class="arr-row arr-fade"><div class="arr-label"><span class="arr-label-main">FONDU</span><small>LIAISON PAR MESURE</small></div><div class="arr-cells fade-cells">${fades.map((v, i) => `<button type="button" class="fade-btn${v ? ' on' : ''}" data-fade="${i}" aria-pressed="${v ? 'true' : 'false'}" title="Fondu à l’entrée de la mesure ${pad2(i + 1)} — cliquer pour activer ou couper" aria-label="Fondu mesure ${i + 1}">${v ? '≈' : '·'}</button>`).join('')}</div></div>`;
    const auto = Array.from({ length: bars }, (_, i) => Math.round(clamp(Number(state.automation[i] ?? 0.5), 0, 1) * 100));
    html += `<div class="arr-row arr-auto"><div class="arr-label"><span class="arr-label-main">FILTRE</span><small>OUVERTURE PAR MESURE</small></div><div class="arr-cells auto-cells">${auto.map((v, i) => `<div class="auto-cell"><input type="range" data-auto="${i}" min="0" max="100" step="1" value="${v}" aria-label="Ouverture du filtre, mesure ${i + 1}" title="Ouverture du filtre — mesure ${pad2(i + 1)} : ${v}%"><output data-auto-out="${i}">${pad2(v)}</output></div>`).join('')}</div></div>`;
    els.arrangeGrid.innerHTML = html;
    lastBar = -2;
    setPlayingBar(wantPlay && isReady && player.playing ? barAtTime(playbackPosition()) : -1);
  }

  function bindKnob(el, partId, key) {
    let drag = null;
    el.addEventListener('pointerdown', (e) => {
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      try { el.setPointerCapture(e.pointerId); } catch (_) { /* ignore */ }
      drag = { id: e.pointerId, y: e.clientY, val: state.parts[partId].params[key], pushed: false };
      e.preventDefault();
      el.focus({ preventScroll: true });
    });
    el.addEventListener('pointermove', (e) => {
      if (!drag || e.pointerId !== drag.id) return;
      const dy = drag.y - e.clientY;
      if (Math.abs(dy) < 2) return;
      if (!drag.pushed) { pushUndo(); drag.pushed = true; }
      const next = clamp(drag.val + dy * (e.shiftKey ? 0.002 : 0.005), 0, 1);
      setKnobValue(partId, key, next);
      scheduleRender({ restart: false, delay: 70 });
    });
    const end = (e) => {
      if (!drag || (e && e.pointerId !== undefined && e.pointerId !== drag.id)) return;
      const moved = drag.pushed;
      drag = null;
      if (moved) scheduleRender({ restart: false, delay: 0 });
    };
    el.addEventListener('pointerup', end);
    el.addEventListener('pointercancel', end);
    el.addEventListener('lostpointercapture', () => { if (drag) end(); });
    el.addEventListener('wheel', (e) => {
      if (!e.deltaY) return;
      e.preventDefault();
      const cur = state.parts[partId].params[key];
      const dir = e.deltaY < 0 ? 1 : -1;
      pushUndo();
      setKnobValue(partId, key, clamp(cur + dir * (e.shiftKey ? 0.01 : 0.025), 0, 1));
      scheduleRender({ restart: false, delay: 140 });
    }, { passive: false });
    el.addEventListener('keydown', (e) => {
      const keys = ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Home', 'End'];
      if (!keys.includes(e.key)) return;
      e.preventDefault();
      e.stopPropagation();
      const cur = state.parts[partId].params[key];
      let v = cur;
      if (e.key === 'ArrowUp' || e.key === 'ArrowRight') v = cur + (e.shiftKey ? 0.1 : 0.025);
      else if (e.key === 'ArrowDown' || e.key === 'ArrowLeft') v = cur - (e.shiftKey ? 0.1 : 0.025);
      else if (e.key === 'Home') v = 0;
      else if (e.key === 'End') v = 1;
      pushUndo();
      setKnobValue(partId, key, clamp(v, 0, 1));
      scheduleRender({ restart: false, delay: 100 });
    });
  }

  function buildStyleChips() {
    els.styleChips.innerHTML = STYLES.map((s, i) => `<button type="button" class="style-chip" data-style="${s.id}" title="Générer un nouveau rack ${s.label}"><span class="chip-num">${pad2(i + 1)}</span>${s.label}</button>`).join('');
    els.styleChips.addEventListener('click', (e) => {
      const btn = e.target.closest('.style-chip');
      if (!btn) return;
      randomizeStyle(btn.dataset.style);
    });
  }

  function updateStyleChips() {
    $$('.style-chip', els.styleChips).forEach((btn) => {
      const active = btn.dataset.style === state.styleId;
      btn.classList.toggle('active', active);
      btn.setAttribute('aria-pressed', active ? 'true' : 'false');
    });
  }

  function renderPartsPanel() {
    els.partList.innerHTML = PARTS.map((p) => {
      const st = state.parts[p.id];
      return `<div class="part-row${st.active ? '' : ' is-off'}" data-part="${p.id}">
        <span class="part-num">${p.num}</span>
        <button type="button" class="part-name" data-act="toggle" data-part="${p.id}" aria-pressed="${st.active}" title="${st.active ? 'Retirer' : 'Activer'} la partie ${p.name}">${p.name}</button>
        <span class="part-tags">
          <button type="button" class="tag-btn m${st.muted ? ' on' : ''}" data-act="mute" data-part="${p.id}" aria-pressed="${st.muted}" title="${st.muted ? 'Réactiver' : 'Couper'} ${p.name}">M</button>
          <button type="button" class="tag-btn s${st.solo ? ' on' : ''}" data-act="solo" data-part="${p.id}" aria-pressed="${st.solo}" title="Solo ${p.name}">S</button>
          <button type="button" class="tag-btn reroll" data-act="reroll" data-part="${p.id}" title="Relancer seulement ${p.name}" aria-label="Relancer ${p.name}">↻</button>
          <button type="button" class="tag-btn lock${st.locked ? ' on' : ''}" data-act="lock" data-part="${p.id}" aria-pressed="${st.locked ? 'true' : 'false'}" title="${st.locked ? 'Déverrouiller' : 'Verrouiller'} ${p.name} (protégé contre Aléatoire, Variation et Relance)" aria-label="${st.locked ? 'Déverrouiller' : 'Verrouiller'} ${p.name}">L</button>
        </span>
      </div>`;
    }).join('');
  }

  function renderMixerPanel() {
    if (!els.mixList) return;
    const anySolo = PARTS.some((p) => state.parts[p.id].solo);
    els.mixList.innerHTML = PARTS.map((p) => {
      const st = state.parts[p.id];
      const gainPct = Math.round(clamp(Number(st.gain ?? 1), 0, 1.5) * 100);
      const panVal = Math.round(clamp(Number(st.pan ?? 0), -1, 1) * 100);
      const panTxt = panVal === 0 ? 'C' : (panVal < 0 ? 'L' + Math.abs(panVal) : 'R' + panVal);
      const audible = st.active && (anySolo ? st.solo : !st.muted);
      return `<div class="mix-row${audible ? '' : ' is-off'}" data-part="${p.id}">
        <div class="mix-id"><span class="mix-num">${p.num}</span><span class="mix-name">${p.name}</span></div>
        <div class="mix-sliders">
          <label class="mix-ctl"><span>VOL</span><input type="range" data-mix="gain" data-part="${p.id}" min="0" max="150" step="1" value="${gainPct}" style="--fill:${((gainPct / 1.5) || 0).toFixed(1)}%" aria-label="Volume ${p.name}"><output data-mix-out="gain">${gainPct}</output></label>
          <label class="mix-ctl"><span>PAN</span><input type="range" data-mix="pan" data-part="${p.id}" min="-100" max="100" step="1" value="${panVal}" style="--fill:${(((panVal + 100) / 2) || 0).toFixed(1)}%" aria-label="Panoramique ${p.name}"><output data-mix-out="pan">${panTxt}</output></label>
        </div>
      </div>`;
    }).join('');
  }

  function renderFxSliders() {
    for (const key of ['drive', 'delay', 'space', 'master']) {
      const input = $('#fx-' + key);
      const out = $('#fx-' + key + '-out');
      const pct = Math.round(clamp(state.fx[key], 0, 1) * 100);
      if (input) {
        input.value = String(pct);
        input.style.setProperty('--fill', pct + '%');
        if (out) out.textContent = pad2(pct);
      }
    }
  }

  function renderMeta() {
    const style = getStyle(state.styleId);
    const idx = STYLES.indexOf(style);
    els.deckStyle.textContent = style.label;
    els.deckStyleNum.textContent = `${pad2(idx + 1)}/${pad2(STYLES.length)}`;
    els.rackSeed.textContent = seedHex(state.seed);
    els.metaStyle.textContent = style.label;
    els.metaKey.textContent = `${NOTE_NAMES[((state.keyRoot % 12) + 12) % 12]} ${SCALES[state.scaleName].label}`;
    els.metaTempo.textContent = `${state.bpm} BPM`;
    els.metaSeed.textContent = seedHex(state.seed);
    els.metaDuration.textContent = fmtSec(estimateDuration()) + ' S';
    els.rackMeta.textContent = `${PARTS.length} MODULES · ${state.cables.length} CÂBLE${state.cables.length > 1 ? 'S' : ''} · 16 PAS`;
    if (document.activeElement !== els.bpmInput) els.bpmInput.value = String(state.bpm);
  }

  function roundedCablePath(points, radius) {
    const pts = [];
    for (const pt of points) {
      const last = pts[pts.length - 1];
      if (!last || Math.abs(pt[0] - last[0]) > 0.6 || Math.abs(pt[1] - last[1]) > 0.6) pts.push(pt);
    }
    if (pts.length < 2) return '';
    let d = `M ${pts[0][0].toFixed(1)} ${pts[0][1].toFixed(1)}`;
    for (let k = 1; k < pts.length - 1; k++) {
      const prev = pts[k - 1];
      const cur = pts[k];
      const next = pts[k + 1];
      const v1x = prev[0] - cur[0];
      const v1y = prev[1] - cur[1];
      const v2x = next[0] - cur[0];
      const v2y = next[1] - cur[1];
      const l1 = Math.hypot(v1x, v1y);
      const l2 = Math.hypot(v2x, v2y);
      const rr = Math.min(radius, l1 / 2, l2 / 2);
      if (rr < 0.6) {
        d += ` L ${cur[0].toFixed(1)} ${cur[1].toFixed(1)}`;
        continue;
      }
      const ax = cur[0] + (v1x / l1) * rr;
      const ay = cur[1] + (v1y / l1) * rr;
      const bx = cur[0] + (v2x / l2) * rr;
      const by = cur[1] + (v2y / l2) * rr;
      d += ` L ${ax.toFixed(1)} ${ay.toFixed(1)} Q ${cur[0].toFixed(1)} ${cur[1].toFixed(1)} ${bx.toFixed(1)} ${by.toFixed(1)}`;
    }
    const end = pts[pts.length - 1];
    d += ` L ${end[0].toFixed(1)} ${end[1].toFixed(1)}`;
    return d;
  }

  function drawCables() {
    if (!els.cables || !state.cables) return;
    const stage = els.rack;
    const w = stage.clientWidth;
    const h = stage.clientHeight;
    if (!w || !h) return;
    for (const svgEl of [els.cables, els.cablesTop]) {
      if (!svgEl) continue;
      svgEl.setAttribute('viewBox', `0 0 ${w} ${h}`);
      svgEl.setAttribute('width', String(w));
      svgEl.setAttribute('height', String(h));
    }
    const r = stage.getBoundingClientRect();
    const cards = PARTS.map((p) => els.modules.querySelector('.module[data-part="' + p.id + '"]'));
    const selected = patchSel ? PART_INDEX[patchSel.part] : -1;
    const tracing = tracePart ? PART_INDEX[tracePart] : -1;
    const padBottom = parseFloat(getComputedStyle(stage).paddingBottom) || 72;
    const gutterTop = h - padBottom;
    const tagY = h - 18;
    const total = state.cables.length;
    const cols = Math.max(1, (getComputedStyle(els.modules).gridTemplateColumns || '').split(' ').filter(Boolean).length);
    const rows = Math.ceil(PARTS.length / cols);
    const lastRow = rows - 1;
    const cardGeo = cards.map((card) => {
      if (!card) return null;
      const cr = card.getBoundingClientRect();
      return { left: cr.left - r.left, right: cr.right - r.left, top: cr.top - r.top, bottom: cr.bottom - r.top };
    });
    // Centres des couloirs entre colonnes et entre rangées : les câbles y circulent
    // au-dessus des modules sans jamais recouvrir un bouton.
    const colGapX = [];
    for (let c = 0; c < cols - 1; c++) {
      let rightEdge = -Infinity;
      let leftEdge = Infinity;
      for (let idx = 0; idx < PARTS.length; idx++) {
        const g = cardGeo[idx];
        if (!g) continue;
        if (idx % cols === c) rightEdge = Math.max(rightEdge, g.right);
        if (idx % cols === c + 1) leftEdge = Math.min(leftEdge, g.left);
      }
      colGapX[c] = isFinite(rightEdge) && isFinite(leftEdge) ? (rightEdge + leftEdge) / 2 : 0;
    }
    const rowGapY = [];
    for (let rr = 0; rr < lastRow; rr++) {
      let bottomEdge = -Infinity;
      let topEdge = Infinity;
      for (let idx = 0; idx < PARTS.length; idx++) {
        const g = cardGeo[idx];
        if (!g) continue;
        const rowIdx = Math.floor(idx / cols);
        if (rowIdx === rr) bottomEdge = Math.max(bottomEdge, g.bottom);
        if (rowIdx === rr + 1) topEdge = Math.min(topEdge, g.top);
      }
      rowGapY[rr] = isFinite(bottomEdge) && isFinite(topEdge) ? (bottomEdge + topEdge) / 2 : 0;
    }
    let svg = '';
    let top = '';
    state.cables.forEach(([a, b], i) => {
      const ca = cards[a];
      const cb = cards[b];
      if (!ca || !cb) return;
      const ja = ca.querySelector('.jack.out i');
      const jb = cb.querySelector('.jack.in i');
      if (!ja || !jb) return;
      const ra = ja.getBoundingClientRect();
      const rb = jb.getBoundingClientRect();
      const x1 = ra.left + ra.width / 2 - r.left;
      const y1 = ra.top + ra.height / 2 - r.top;
      const x2 = rb.left + rb.width / 2 - r.left;
      const y2 = rb.top + rb.height / 2 - r.top;
      const laneY = Math.min(h - 34, gutterTop + 10 + (i % 3) * 6);
      const srcRow = Math.floor(a / cols);
      const srcCol = a % cols;
      const tgtRow = Math.floor(b / cols);
      const tgtCol = b % cols;
      const pts = [[x1, y1]];
      let srcChannel = x1;
      let srcGapY = laneY;
      if (srcRow < lastRow && colGapX.length) {
        srcChannel = srcCol < cols - 1 ? colGapX[srcCol] : colGapX[cols - 2];
        srcGapY = rowGapY[srcRow];
        pts.push([x1, srcGapY]);
        pts.push([srcChannel, srcGapY]);
      } else {
        pts.push([x1, laneY]);
      }
      const tgtChannel = tgtCol > 0 ? colGapX[tgtCol - 1] : colGapX[0];
      const shortcut = tgtRow < lastRow && srcRow < lastRow && colGapX.length &&
        Math.abs(rowGapY[srcRow] - rowGapY[tgtRow]) < 1 && Math.abs(srcChannel - tgtChannel) < 1;
      if (tgtRow < lastRow && colGapX.length) {
        const tgtGapY = rowGapY[tgtRow];
        if (shortcut) {
          while (pts.length > 2) pts.pop();
          pts.push([x2, tgtGapY]);
          pts.push([x2, y2]);
        } else {
          pts.push([srcChannel, laneY]);
          pts.push([tgtChannel, laneY]);
          pts.push([tgtChannel, tgtGapY]);
          pts.push([x2, tgtGapY]);
          pts.push([x2, y2]);
        }
      } else {
        pts.push([srcChannel, laneY]);
        pts.push([x2, laneY]);
        pts.push([x2, y2]);
      }
      const d = roundedCablePath(pts, 9);
      const same = selected >= 0 && (a === selected || b === selected);
      const traced = tracing >= 0 && (a === tracing || b === tracing);
      const hot = same || traced || hoverCable === i;
      const dim = (tracing >= 0 && !traced) || (hoverCable >= 0 && hoverCable !== i);
      const cls = 'cable-group' + (hot ? ' hot' : '') + (dim ? ' dim' : '');
      const tagX = total > 0 ? (w * (i + 1)) / (total + 1) : w / 2;
      svg += `<g class="${cls}" data-cable="${i}">
        <path class="cable-shadow" d="${d}"/>
        <path class="cable-core" d="${d}"/>
        <g class="cable-tag"><circle cx="${tagX.toFixed(1)}" cy="${tagY.toFixed(1)}" r="9.5"/><text x="${tagX.toFixed(1)}" y="${(tagY + 2.7).toFixed(1)}">${pad2(i + 1)}</text></g>
      </g>`;
      top += `<g class="${cls}" data-cable="${i}">
        <circle class="cable-plug" cx="${x1.toFixed(1)}" cy="${y1.toFixed(1)}" r="6.5"/>
        <circle class="cable-plug dest" cx="${x2.toFixed(1)}" cy="${y2.toFixed(1)}" r="6.5"/>
      </g>`;
    });
    els.cables.innerHTML = svg;
    if (els.cablesTop) els.cablesTop.innerHTML = top;
  }

  function setInspector(text) {
    if (els.inspectorText) els.inspectorText.textContent = text;
  }

  function updateTraceUi() {
    const idx = tracePart ? PART_INDEX[tracePart] : -1;
    if (els.rack) els.rack.classList.toggle('has-trace', idx >= 0);
    for (const card of $$('.module', els.modules)) {
      const pi = PART_INDEX[card.dataset.part];
      const linked = idx >= 0 && (pi === idx || state.cables.some(([a, b]) => (a === idx && b === pi) || (b === idx && a === pi)));
      card.classList.toggle('trace', !!linked);
    }
    requestAnimationFrame(drawCables);
  }

  function updateKeysNote() {
    if (!els.keysNote) return;
    if (selectedStep) {
      const st = state.parts[selectedStep.part];
      const cell = st && patternSteps(st)[selectedStep.step];
      if (cell) {
        els.keysNote.textContent = cell.on
          ? `PAS ${partLabel(selectedStep.part)} ${pad2(selectedStep.step + 1)} · ${noteName(st.root + (cell.note | 0))} — CLIQUER UNE TOUCHE`
          : `PAS ${partLabel(selectedStep.part)} ${pad2(selectedStep.step + 1)} VIDE — ACTIVEZ-LE POUR ÉCRIRE`;
        return;
      }
    }
    els.keysNote.textContent = 'CLIQUEZ UN PAS BASS OU LEAD ACTIF, PUIS UNE TOUCHE';
  }

  function syncUi() {
    updateStyleChips();
    updateModules();
    renderPartsPanel();
    renderMixerPanel();
    renderSequencer();
    renderArrange();
    renderCableList();
    renderFxSliders();
    renderMeta();
    updatePatchUi();
    updateUndoButton();
    if (racksReady) {
      storeActiveRack();
      renderRackTabs();
      scheduleSave();
    }
    requestAnimationFrame(drawCables);
  }

  // -------------------------------------------------------------------------
  // Séquenceur
  // -------------------------------------------------------------------------

  function updatePatternToggle() {
    if (!els.patToggle) return;
    for (const btn of $$('.pat-btn', els.patToggle)) {
      const active = btn.dataset.pattern === editPattern;
      btn.classList.toggle('active', active);
      btn.setAttribute('aria-pressed', active ? 'true' : 'false');
    }
  }

  function renderSequencer() {
    updatePatternToggle();
    const anySolo = PARTS.some((p) => state.parts[p.id].solo);
    const headCells = Array.from({ length: 16 }, (_, i) => `<span class="seq-head-cell${i % 4 === 0 ? ' beat' : ''}">${pad2(i + 1)}</span>`).join('');
    let html = `<div class="seq-head"><span class="seq-head-label" aria-hidden="true"></span><div class="seq-head-steps">${headCells}</div></div>`;

    for (const p of PARTS) {
      const st = state.parts[p.id];
      const audible = st.active && (anySolo ? st.solo : !st.muted);
      const steps = patternSteps(st);
      const cells = steps.map((cell, i) => {
        let cls = 'step';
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
        const pitchHint = (p.id === 'bass' || p.id === 'lead') ? ' — molette ou flèches : hauteur' : '';
        const title = `${p.name} · motif ${editPattern} · pas ${pad2(i + 1)}${cell.on ? ' · actif' : ' · vide'}${pitchHint}`;
        return `<button type="button" class="${cls}" data-part="${p.id}" data-step="${i}" aria-pressed="${cell.on ? 'true' : 'false'}" title="${title}" aria-label="${p.name}, motif ${editPattern}, pas ${i + 1}${cell.on ? ', actif' : ', vide'}">${label ? `<span class="step-note">${label}</span>` : ''}</button>`;
      }).join('');
      html += `<div class="seq-row${audible ? '' : ' is-off'}" data-part="${p.id}"><div class="seq-label"><span class="seq-num">${p.num}</span><span class="seq-name">${p.name}${editPattern === 'B' ? ' · B' : ''}</span></div><div class="seq-steps">${cells}</div></div>`;
    }
    els.seqInner.innerHTML = html;
    applyPlayhead(lastStep);
    updateKeysNote();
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

  function toast(message, ms = 2600) {
    if (!els.toast) return;
    els.toast.textContent = message;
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
    els.playIcon.textContent = wantPlay ? '❚❚' : '▶';
    els.playLabel.textContent = wantPlay ? 'PAUSE' : 'LIRE';
    els.playBtn.setAttribute('aria-label', wantPlay ? 'Mettre en pause' : 'Lire');
    els.rack.classList.toggle('live', wantPlay);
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
        els.metaDuration.textContent = fmtSec(currentDuration || estimateDuration()) + ' S';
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
    els.barReadout.textContent = '01';
    syncTransport();
    setStatus('PRÊT');
  }

  // -------------------------------------------------------------------------
  // Tête de lecture
  // -------------------------------------------------------------------------

  function stepAtTime(t) {
    const body = player.bodyDur > 0 ? player.bodyDur : bodyDuration();
    const bars = player.bars > 0 ? player.bars : state.bars;
    if (!Number.isFinite(t) || t < 0 || t >= body || !(body > 0)) return -1;
    const slot = body / (bars * 16);
    return Math.floor((t % body) / slot) % 16;
  }

  function barAtTime(t) {
    if (!Number.isFinite(t) || t <= 0) return 0;
    const body = player.bodyDur > 0 ? player.bodyDur : bodyDuration();
    const bars = player.bars > 0 ? player.bars : state.bars;
    return Math.max(0, Math.min(bars - 1, Math.floor(t / (body / bars))));
  }

  function setPlayingBar(bar) {
    if (bar === lastBar) return;
    lastBar = bar;
    if (!els.arrangeGrid) return;
    for (const el of $$('.arr-bar', els.arrangeGrid)) {
      el.classList.toggle('live', Number(el.dataset.bar) === bar);
    }
  }

  function applyPlayhead(step) {
    for (const n of $$('.step.playing', els.seqInner)) n.classList.remove('playing');
    if (step >= 0) {
      for (const n of $$('.step[data-step="' + step + '"]', els.seqInner)) n.classList.add('playing');
    }
    lastStep = step;
  }

  function updatePlayhead() {
    if (wantPlay && isReady && player.playing) {
      const t = playbackPosition();
      applyPlayhead(stepAtTime(t));
      const bar = barAtTime(t);
      els.barReadout.textContent = pad2(bar + 1);
      setPlayingBar(bar);
    } else {
      applyPlayhead(-1);
      setPlayingBar(-1);
    }
  }

  function tick() {
    playheadRaf = null;
    if (!wantPlay || !player.playing) return;
    scheduleLoopSources();
    const t = playbackPosition();
    const step = stepAtTime(t);
    if (step !== lastStep) applyPlayhead(step);
    const bar = barAtTime(t);
    els.barReadout.textContent = pad2(bar + 1);
    setPlayingBar(bar);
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
    toast('Nouveau rack ' + getStyle(styleId).label + '.');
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
    const btns = [els.exportStemsBtn, els.exportMix, els.exportMidiBtn].filter(Boolean);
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
      els.metaTempo.textContent = bpm + ' BPM';
      scheduleRender({ restart: wantPlay, delay: fromInput ? 80 : 180 });
    }
    if (!fromInput || Number(els.bpmInput.value) !== bpm) els.bpmInput.value = String(bpm);
  }

  // -------------------------------------------------------------------------
  // Événements
  // -------------------------------------------------------------------------

  function bindEvents() {
    els.playBtn.addEventListener('click', () => { togglePlay().catch((err) => onRenderError(err)); });
    els.stopBtn.addEventListener('click', stopPlayback);

    els.bpmDown.addEventListener('click', () => setBpmValue(state.bpm - 1));
    els.bpmUp.addEventListener('click', () => setBpmValue(state.bpm + 1));
    els.bpmInput.addEventListener('change', () => setBpmValue(els.bpmInput.value, { fromInput: true }));
    els.bpmInput.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') { e.preventDefault(); els.bpmInput.blur(); }
    });

    els.randomBtn.addEventListener('click', () => randomizeStyle(state.styleId));
    els.variationBtn.addEventListener('click', doVariation);
    els.knobsBtn.addEventListener('click', doKnobs);
    els.undo.addEventListener('click', undoAction);
    els.exportBtn.addEventListener('click', () => { exportWav(); });
    if (els.exportMix) els.exportMix.addEventListener('click', () => { exportWav(); });
    if (els.exportStemsBtn) els.exportStemsBtn.addEventListener('click', () => { exportStems(); });
    if (els.exportMidiBtn) els.exportMidiBtn.addEventListener('click', () => { exportMidi(); });

    if (els.rackTabs) {
      els.rackTabs.addEventListener('click', (e) => {
        const btn = e.target.closest('.rack-tab');
        if (btn) switchRack(Number(btn.dataset.rack));
      });
    }
    els.modules.addEventListener('click', (e) => {
      const jack = e.target.closest('.jack');
      if (jack) handleJackClick(jack);
    });
    els.modules.addEventListener('contextmenu', (e) => {
      const card = e.target.closest('.module');
      if (!card) return;
      e.preventDefault();
      const id = card.dataset.part;
      tracePart = tracePart === id ? null : id;
      updateTraceUi();
      if (tracePart) {
        const idx = PART_INDEX[id];
        const links = state.cables
          .filter(([a, b]) => a === idx || b === idx)
          .map(([a, b]) => `${PART_NAMES[a]}→${PART_NAMES[b]}`);
        setInspector(links.length ? `SUIVI ${PART_NAMES[idx]} : ${links.join(' · ')}` : `SUIVI ${PART_NAMES[idx]} : AUCUN CÂBLE.`);
        toast(links.length ? `Liens ${PART_NAMES[idx]} : ${links.join(', ')}.` : `${PART_NAMES[idx]} n’a aucun câble.`, 2200);
      } else {
        setInspector('SUIVI DÉSACTIVÉ.');
      }
    });
    const hintFrom = (target) => {
      if (!target || !target.closest) return '';
      const jack = target.closest('.jack');
      if (jack) return jack.dataset.hint || '';
      const knob = target.closest('.knob');
      if (knob) return knob.dataset.hint || '';
      const card = target.closest('.module');
      return card ? (card.dataset.hint || '') : '';
    };
    const showHint = (e) => {
      const hint = hintFrom(e.target);
      if (hint) setInspector(hint);
    };
    els.modules.addEventListener('pointerover', showHint);
    els.modules.addEventListener('focusin', showHint);
    els.rack.addEventListener('click', (e) => {
      if (e.target.closest('.jack')) return;
      if (!patchSel && !tracePart) return;
      patchSel = null;
      tracePart = null;
      updatePatchUi();
      updateTraceUi();
    });
    if (els.cableList) {
      els.cableList.addEventListener('click', (e) => {
        const btn = e.target.closest('.cable-del');
        if (btn) {
          removeCableAt(Number(btn.dataset.cable));
          return;
        }
        const row = e.target.closest('.cable-row');
        if (row && row.dataset.from) {
          tracePart = tracePart === row.dataset.from ? null : row.dataset.from;
          updateTraceUi();
          setInspector(tracePart ? (row.dataset.hint || '') : 'SUIVI DÉSACTIVÉ.');
        }
      });
      els.cableList.addEventListener('pointerover', (e) => {
        const row = e.target.closest('.cable-row');
        if (!row) return;
        const i = Number(row.dataset.cable);
        if (!Number.isInteger(i)) return;
        hoverCable = i;
        if (row.dataset.hint) setInspector(row.dataset.hint);
        requestAnimationFrame(drawCables);
      });
      els.cableList.addEventListener('pointerout', (e) => {
        const row = e.target.closest('.cable-row');
        if (!row) return;
        if (row.contains(e.relatedTarget)) return;
        hoverCable = -1;
        requestAnimationFrame(drawCables);
      });
      els.cableList.addEventListener('mouseleave', () => {
        hoverCable = -1;
        requestAnimationFrame(drawCables);
      });
    }
    if (els.projectExport) els.projectExport.addEventListener('click', exportProject);
    if (els.projectImport && els.projectFile) {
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
    if (els.keys) {
      els.keys.addEventListener('click', (e) => {
        const key = e.target.closest('.key');
        if (!key) return;
        const midi = Number(key.dataset.midi);
        if (!Number.isFinite(midi)) return;
        const partId = selectedStep && selectedStep.part;
        const st = partId ? state.parts[partId] : null;
        const cell = st && selectedStep ? patternSteps(st)[selectedStep.step] : null;
        if (cell && cell.on && (partId === 'bass' || partId === 'lead')) {
          pushUndo();
          cell.note = clamp(midi - st.root, -24, 36);
          auditionNote(midi, partId);
          setInspector(`${partLabel(partId)} · pas ${pad2(selectedStep.step + 1)} réglé sur ${noteName(midi)}.`);
          syncUi();
          scheduleRender({ restart: false, delay: 70 });
        } else {
          auditionNote(midi, partId || 'lead');
          setInspector(`ÉCOUTE ${noteName(midi)} · cliquez un pas BASS ou LEAD pour écrire cette note.`);
        }
      });
    }
    if (els.patToggle) {
      els.patToggle.addEventListener('click', (e) => {
        const btn = e.target.closest('.pat-btn');
        if (!btn) return;
        const next = btn.dataset.pattern === 'B' ? 'B' : 'A';
        if (next === editPattern) return;
        editPattern = next;
        renderSequencer();
        toast(next === 'B' ? 'Motif B affiché : modifiez la variante.' : 'Motif A affiché : modifiez le motif principal.');
      });
    }
    if (els.arrangeGrid) {
      els.arrangeGrid.addEventListener('click', (e) => {
        const fadeBtn = e.target.closest('.fade-btn');
        if (fadeBtn) {
          const bar = Number(fadeBtn.dataset.fade);
          if (!Number.isInteger(bar) || bar < 0 || bar >= state.bars) return;
          pushUndo();
          if (!Array.isArray(state.fades)) state.fades = Array(state.bars).fill(0);
          state.fades[bar] = state.fades[bar] ? 0 : 1;
          setInspector(`FONDU MESURE ${pad2(bar + 1)} : ${state.fades[bar] ? 'ACTIVÉ' : 'COUPÉ'}.`);
          syncUi();
          scheduleRender({ restart: false, delay: 40 });
          return;
        }
        const btn = e.target.closest('.clip[data-part]');
        if (!btn) return;
        const id = btn.dataset.part;
        const bar = Number(btn.dataset.bar);
        const st = state.parts[id];
        if (!st) return;
        if (!st.active) { toast(`${partLabel(id)} est hors circuit : réactivez-le dans PARTIES.`, 2600); return; }
        if (!Array.isArray(state.arrange[id])) state.arrange[id] = Array(state.bars).fill(1);
        const row = state.arrange[id];
        const cur = clamp(Math.round(Number(row[bar] ?? 1)), 0, 2);
        pushUndo();
        row[bar] = cur === 1 ? 2 : (cur === 2 ? 0 : 1);
        syncUi();
        scheduleRender({ restart: false, delay: 50 });
      });
      let autoTouched = false;
      els.arrangeGrid.addEventListener('input', (e) => {
        const input = e.target.closest('input[data-auto]');
        if (!input) return;
        const idx = Number(input.dataset.auto);
        if (!Number.isInteger(idx) || idx < 0 || idx >= state.bars) return;
        const val = clamp(Math.round(Number(input.value) || 0), 0, 100);
        if (!autoTouched) { pushUndo(); autoTouched = true; }
        state.automation[idx] = val / 100;
        const out = input.parentElement && input.parentElement.querySelector('output');
        if (out) out.textContent = pad2(val);
        scheduleRender({ restart: false, delay: 140 });
      });
      els.arrangeGrid.addEventListener('change', (e) => {
        if (!e.target.closest('input[data-auto]')) return;
        autoTouched = false;
        scheduleRender({ restart: false, delay: 20 });
      });
    }

    els.partList.addEventListener('click', (e) => {
      const btn = e.target.closest('button[data-act]');
      if (!btn) return;
      const id = btn.dataset.part;
      const act = btn.dataset.act;
      const st = state.parts[id];
      if (!st) return;
      if (act === 'reroll') {
        if (st.locked) { toast(`${partLabel(id)} est verrouillé : déverrouillez-le (L).`, 2400); return; }
        rerollPartUi(id);
        return;
      }
      pushUndo();
      if (act === 'lock') {
        st.locked = !st.locked;
        setInspector(`${partLabel(id)} : ${st.locked ? 'VERROUILLÉ — ALÉATOIRE, VARIATION ET RELANCE LE PROTÈGENT' : 'DÉVERROUILLÉ'}.`);
        toast(st.locked ? `${partLabel(id)} verrouillé.` : `${partLabel(id)} déverrouillé.`, 2000);
      } else if (act === 'toggle') {
        st.active = !st.active;
        if (st.active) {
          ensureArrangementActive(id);
          if (id === 'pad') {
            for (const arr of [st.steps, st.stepsB]) {
              if (!arr) continue;
              if (!arr.some((x) => x.on && Array.isArray(x.chord) && x.chord.length)) {
                const idx = arr === st.stepsB ? 8 : 0;
                arr[idx].on = true;
                arr[idx].chord = defaultPadChord(idx);
              }
            }
          }
        }
      } else if (act === 'mute') {
        st.muted = !st.muted;
        if (st.muted) st.solo = false;
      } else if (act === 'solo') {
        st.solo = !st.solo;
        if (st.solo) st.muted = false;
      }
      syncUi();
      scheduleRender({ restart: false, delay: 40 });
    });

    els.seqInner.addEventListener('click', (e) => {
      const btn = e.target.closest('.step');
      if (!btn) return;
      const id = btn.dataset.part;
      const idx = Number(btn.dataset.step);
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
      if (!st.active) {
        st.active = true;
        ensureArrangementActive(id);
      }
      syncUi();
      scheduleRender({ restart: false, delay: 50 });
    });

    els.seqInner.addEventListener('wheel', (e) => {
      const btn = e.target.closest('.step');
      if (!btn) return;
      const id = btn.dataset.part;
      if (id !== 'bass' && id !== 'lead') return;
      const idx = Number(btn.dataset.step);
      const st = state.parts[id];
      const steps = st && patternSteps(st);
      const cell = steps && steps[idx];
      if (!cell || !cell.on) return;
      e.preventDefault();
      pushUndo();
      cell.note = clamp(cell.note + (e.deltaY < 0 ? 1 : -1), -12, 24);
      syncUi();
      scheduleRender({ restart: false, delay: 90 });
    }, { passive: false });

    els.seqInner.addEventListener('keydown', (e) => {
      if (e.key !== 'ArrowUp' && e.key !== 'ArrowDown') return;
      const btn = e.target.closest('.step');
      if (!btn) return;
      const id = btn.dataset.part;
      if (id !== 'bass' && id !== 'lead') return;
      const idx = Number(btn.dataset.step);
      const st = state.parts[id];
      const steps = st && patternSteps(st);
      const cell = steps && steps[idx];
      if (!cell || !cell.on) return;
      e.preventDefault();
      e.stopPropagation();
      pushUndo();
      const delta = (e.key === 'ArrowUp' ? 1 : -1) * (e.shiftKey ? 12 : 1);
      cell.note = clamp(cell.note + delta, -12, 24);
      syncUi();
      const nextBtn = els.seqInner.querySelector('.step[data-part="' + id + '"][data-step="' + idx + '"]');
      if (nextBtn) nextBtn.focus({ preventScroll: true });
      scheduleRender({ restart: false, delay: 80 });
    });

    const fxTouched = new Set();
    for (const key of ['drive', 'delay', 'space', 'master']) {
      const input = $('#fx-' + key);
      if (!input) continue;
      input.addEventListener('input', () => {
        const pct = clamp(Number(input.value) || 0, 0, 100);
        if (!fxTouched.has(key)) { pushUndo(); fxTouched.add(key); }
        state.fx[key] = pct / 100;
        input.style.setProperty('--fill', pct + '%');
        const out = $('#fx-' + key + '-out');
        if (out) out.textContent = pad2(pct);
        scheduleRender({ restart: false, delay: 140 });
      });
      input.addEventListener('change', () => {
        fxTouched.delete(key);
        scheduleRender({ restart: false, delay: 20 });
      });
    }

    const mixTouched = new Set();
    if (els.mixList) {
      els.mixList.addEventListener('input', (e) => {
        const input = e.target.closest('input[data-mix]');
        if (!input) return;
        const id = input.dataset.part;
        const key = input.dataset.mix;
        const st = state.parts[id];
        if (!st) return;
        const raw = Number(input.value) || 0;
        const tk = key + ':' + id;
        if (!mixTouched.has(tk)) { pushUndo(); mixTouched.add(tk); }
        const out = input.parentElement && input.parentElement.querySelector('output');
        if (key === 'gain') {
          st.gain = clamp(raw / 100, 0, 1.5);
          input.style.setProperty('--fill', ((raw / 1.5) || 0).toFixed(1) + '%');
          if (out) out.textContent = String(Math.round(raw));
        } else {
          st.pan = clamp(raw / 100, -1, 1);
          input.style.setProperty('--fill', (((raw + 100) / 2) || 0).toFixed(1) + '%');
          if (out) out.textContent = raw === 0 ? 'C' : (raw < 0 ? 'L' + Math.abs(raw) : 'R' + raw);
        }
        setInspector(`${partLabel(id)} · ${key === 'gain' ? 'VOLUME' : 'PANORAMIQUE'} : ${out ? out.textContent : raw}.`);
        scheduleRender({ restart: false, delay: 120 });
      });
      els.mixList.addEventListener('change', (e) => {
        const input = e.target.closest('input[data-mix]');
        if (!input) return;
        mixTouched.delete(input.dataset.mix + ':' + input.dataset.part);
        scheduleRender({ restart: false, delay: 20 });
      });
    }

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
        if (!e.repeat) exportWav();
        return;
      }
      if (mod && key === 'z' && !e.shiftKey) {
        e.preventDefault();
        if (!e.repeat) undoAction();
        return;
      }
      if (mod || e.altKey || e.repeat) return;
      if (key === 'r') { e.preventDefault(); randomizeStyle(state.styleId); }
      else if (key === 'v') { e.preventDefault(); doVariation(); }
      else if (key === 'k') { e.preventDefault(); doKnobs(); }
      else if (key === 'z') { e.preventDefault(); undoAction(); }
    });

    window.addEventListener('resize', () => requestAnimationFrame(drawCables));
    if ('ResizeObserver' in window) {
      const ro = new ResizeObserver(() => requestAnimationFrame(drawCables));
      ro.observe(els.rack);
      ro.observe(els.modules);
    }
    if (document.fonts && document.fonts.ready) {
      document.fonts.ready.then(() => drawCables()).catch(() => {});
    }
  }

  // -------------------------------------------------------------------------
  // Démarrage
  // -------------------------------------------------------------------------

  async function init() {
    buildStyleChips();
    buildModules();
    buildKeyboard();
    bindEvents();
    let restored = false;
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) restored = installSessionData(JSON.parse(raw));
    } catch (_) {
      restored = false;
    }
    if (!restored) {
      activeRack = 0;
      rackSlots.fill(null);
      generateTrack('techno', newSeed(), { keepLocked: false });
    }
    racksReady = true;
    storeActiveRack();
    syncUi();
    syncTransport();
    updateUndoButton();
    setStatus('PRÊT');
    if (restored) setInspector('SESSION RESTAURÉE · 4 RACKS EN ONGLETS · EXPORT / IMPORT JSON DANS PROJET');
    try {
      if (window.ModulaEngine) await window.ModulaEngine.warm();
      await performRender();
    } catch (err) {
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
    setPattern: (p) => { editPattern = p === 'B' ? 'B' : 'A'; renderSequencer(); },
    getRacks: () => rackSlots,
    getActiveRack: () => activeRack,
    switchRack,
    buildSessionPayload,
    exportProject,
    applySessionData,
    saveSession,
    getTrace: () => tracePart,
    getSelectedStep: () => selectedStep,
    getInspector: () => (els.inspectorText ? els.inspectorText.textContent : ''),
  };

  init().catch((err) => {
    console.error(err);
    setStatus('ERREUR', 'error');
    toast('Démarrage impossible : ' + ((err && err.message) || 'erreur inconnue'), 4000);
  });
})();
