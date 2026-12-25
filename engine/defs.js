// Définitions des modules de MODULAWRECKED v5.
// Ce fichier est partagé par l'interface (panneaux, prises, réglages)
// et par le moteur temps réel (valeurs par défaut, entrées normalisées).
//
// Conventions de signal :
//  - audio : environ ±1 ;
//  - hauteur : 1 V/oct, 0 = do4 (261,63 Hz) ;
//  - gate / trig : 0 ou la vélocité (0 à 1), front montant au-dessus de 0,1 ;
//  - modulation : bipolaire ±1 (LFO) ou unipolaire 0 à 1 (enveloppes).

export const CATS = [
  ['seq', 'Séquenceurs'],
  ['src', 'Sources'],
  ['drum', 'Batterie'],
  ['filt', 'Filtres & formes'],
  ['mod', 'Modulation'],
  ['fx', 'Effets'],
  ['mix', 'Mixage'],
];

export const SCALES = [
  ['mineur', [0, 2, 3, 5, 7, 8, 10]],
  ['majeur', [0, 2, 4, 5, 7, 9, 11]],
  ['dorien', [0, 2, 3, 5, 7, 9, 10]],
  ['phrygien', [0, 1, 3, 5, 7, 8, 10]],
  ['penta m', [0, 3, 5, 7, 10]],
  ['penta M', [0, 2, 4, 7, 9]],
  ['harm. m', [0, 2, 3, 5, 7, 8, 11]],
  ['blues', [0, 3, 5, 6, 7, 10]],
  ['chroma', [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11]],
];

export const CHORDS = [
  ['min', [0, 3, 7]],
  ['maj', [0, 4, 7]],
  ['min7', [0, 3, 7, 10]],
  ['maj7', [0, 4, 7, 11]],
  ['sus2', [0, 2, 7]],
  ['sus4', [0, 5, 7]],
  ['min9', [0, 3, 7, 10, 14]],
  ['dim', [0, 3, 6]],
  ['quinte', [0, 7, 12]],
];

export const NOTE_NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];

// Divisions synchronisées, exprimées en doubles croches.
export const SYNC_DIVS = [
  ['libre', 0], ['1/16', 1], ['1/8', 2], ['1/4', 4], ['1/2', 8], ['1 mes.', 16], ['2 mes.', 32], ['4 mes.', 64],
];
export const DELAY_DIVS = [['1/16', 1], ['1/8', 2], ['3/16', 3], ['1/4', 4], ['3/8', 6], ['1/2', 8]];

// Fabrique un réglage. o : { step, curve: 'exp', unit, opts, rnd, size, hide }
// rnd : false (jamais tiré au hasard) ou [bas, haut] en fraction de la plage.
const P = (l, min, max, def, o = {}) => ({ l, min, max, def, ...o });
const E = (l, opts, def = 0, o = {}) => ({ l, min: 0, max: opts.length - 1, def, step: 1, opts, ...o });
const B = (l, def = 0, o = {}) => ({ l, min: 0, max: 1, def, step: 1, bool: true, ...o });

const LVL = () => P('LEVEL', 0, 1.2, 0.8, { rnd: false });

function mixerParams() {
  const p = {};
  for (let i = 1; i <= 8; i++) {
    p[`lv${i}`] = P(`LVL ${i}`, 0, 1.2, 0.8, { rnd: false, hide: true });
    p[`pan${i}`] = P(`PAN ${i}`, -1, 1, 0, { rnd: [0.3, 0.7], hide: true });
    p[`snd${i}`] = P(`FX ${i}`, 0, 1, 0, { rnd: [0, 0.5], hide: true });
    p[`mu${i}`] = B(`M ${i}`, 0, { rnd: false, hide: true });
    p[`so${i}`] = B(`S ${i}`, 0, { rnd: false, hide: true });
    // Gain d'entrée réglé par le mixage automatique (0 = à mesurer).
    p[`tr${i}`] = P(`TRIM ${i}`, 0, 8, 0, { rnd: false, hide: true });
  }
  p.master = P('MASTER', 0, 1.2, 0.9, { rnd: false });
  p.auto = B('AUTO MIX', 0, { rnd: false });
  return p;
}

export const DEFS = {
  // ---------------------------------------------------------------- séquenceurs
  clock: {
    cat: 'seq', title: 'clock', w: 150, ui: 'clock',
    hint: 'Horloge maître : impulsions au tempo du projet (doubles croches, croches, noires, triolets, mesure) et reset au départ.',
    params: {},
    ins: [],
    outs: [['s16', '1/16'], ['s8', '1/8'], ['s4', '1/4'], ['t16', '1/16T'], ['t8', '1/8T'], ['bar', 'BAR'], ['reset', 'RESET']],
  },
  drumseq: {
    cat: 'seq', title: 'drum seq', w: 400, ui: 'drumgrid',
    hint: 'Grille de batterie 6 pistes × 16 pas. Clic : pas, deuxième clic : accent. Chaque sortie envoie un trig dont la hauteur est la vélocité.',
    params: {
      len: P('LENGTH', 1, 16, 16, { step: 1, rnd: false }),
      fill: P('FILL', 0, 1, 0.1, { rnd: [0, 0.5] }),
      drop: P('DROP', 0, 1, 0, { rnd: [0, 0.3] }),
      ratch: P('RATCHET', 0, 1, 0.1, { rnd: [0, 0.4] }),
    },
    ins: [['clk', 'CLK'], ['reset', 'RESET']],
    outs: [['a', 'A'], ['b', 'B'], ['c', 'C'], ['d', 'D'], ['e', 'E'], ['f', 'F']],
  },
  stepseq: {
    cat: 'seq', title: 'step seq', w: 380, ui: 'stepgrid',
    hint: 'Séquenceur mélodique 16 pas : note, vélocité, gate et répétitions par pas. CHANCE saute des pas, HUMAN décale la vélocité.',
    params: {
      len: P('LENGTH', 1, 16, 16, { step: 1, rnd: false }),
      glen: P('GATE LEN', 0.05, 1, 0.5, { rnd: [0.1, 0.8] }),
      chance: P('CHANCE', 0, 1, 1, { rnd: [0.6, 1] }),
      human: P('HUMAN', 0, 1, 0.1, { rnd: [0, 0.5] }),
      root: P('ROOT', 24, 72, 48, { step: 1, unit: 'note', rnd: false }),
      scale: E('SCALE', SCALES.map((s) => s[0]), 0, { rnd: false }),
    },
    ins: [['clk', 'CLK'], ['reset', 'RESET'], ['trans', 'TRANS']],
    outs: [['cv', 'CV'], ['gate', 'GATE'], ['vel', 'VEL'], ['acc', 'ACC']],
  },
  acidseq: {
    cat: 'seq', title: 'acid seq', w: 380, ui: 'acidgrid',
    hint: 'Séquenceur de basse acide : note, octave, accent et glissé par pas. Un glissé lie le pas au suivant sans relancer la note.',
    params: {
      len: P('LENGTH', 1, 16, 16, { step: 1, rnd: false }),
      transp: P('TRANSP', -12, 12, 0, { step: 1, unit: 'st', rnd: false }),
      root: P('ROOT', 24, 60, 36, { step: 1, unit: 'note', rnd: false }),
    },
    ins: [['clk', 'CLK'], ['reset', 'RESET']],
    outs: [['cv', 'CV'], ['gate', 'GATE'], ['acc', 'ACC'], ['slide', 'SLIDE']],
  },
  euclid: {
    cat: 'seq', title: 'euclid', w: 130,
    hint: 'Rythme euclidien : répartit HITS coups le plus régulièrement possible sur STEPS pas, décalés de ROT.',
    params: {
      steps: P('STEPS', 1, 16, 16, { step: 1, rnd: [0.5, 1] }),
      hits: P('HITS', 0, 16, 5, { step: 1, rnd: [0.15, 0.6] }),
      rot: P('ROT', 0, 15, 0, { step: 1 }),
      prob: P('PROB', 0, 1, 1, { rnd: [0.7, 1] }),
    },
    ins: [['clk', 'CLK'], ['reset', 'RESET']],
    outs: [['trig', 'TRIG'], ['inv', 'INV']],
  },
  chance: {
    cat: 'seq', title: 'chance', w: 150,
    hint: 'Générateur aléatoire musical à mémoire : boucle de LEN notes dans la gamme, CHANGE la fait évoluer, DENSITY règle le nombre de notes.',
    params: {
      len: P('LEN', 2, 16, 8, { step: 1, rnd: [0.2, 1] }),
      dens: P('DENSITY', 0, 1, 0.6, { rnd: [0.3, 0.9] }),
      change: P('CHANGE', 0, 1, 0.1, { rnd: [0, 0.4] }),
      range: P('RANGE', 0, 3, 1, { rnd: [0.15, 0.6] }),
      root: P('ROOT', 24, 72, 48, { step: 1, unit: 'note', rnd: false }),
      scale: E('SCALE', SCALES.map((s) => s[0]), 0, { rnd: false }),
    },
    ins: [['clk', 'CLK'], ['reset', 'RESET']],
    outs: [['cv', 'CV'], ['gate', 'GATE'], ['rnd', 'RND']],
  },
  quant: {
    cat: 'seq', title: 'quantizer', w: 120,
    hint: 'Aligne n’importe quelle tension sur la note la plus proche de la gamme choisie.',
    params: {
      root: P('ROOT', 0, 11, 0, { step: 1, unit: 'pc', rnd: false }),
      scale: E('SCALE', SCALES.map((s) => s[0]), 0, { rnd: false }),
      trans: P('TRANS', -12, 12, 0, { step: 1, unit: 'st', rnd: false }),
    },
    ins: [['in', 'IN']],
    outs: [['out', 'OUT']],
  },

  // ---------------------------------------------------------------- sources
  vco: {
    cat: 'src', title: 'vco', w: 150,
    hint: 'Oscillateur : quatre formes d’onde simultanées, FM exponentielle et largeur d’impulsion modulable.',
    params: {
      oct: P('OCT', -3, 3, 0, { step: 1, rnd: false }),
      tune: P('TUNE', -12, 12, 0, { unit: 'st', rnd: false }),
      fine: P('FINE', -1, 1, 0, { unit: 'st', rnd: [0.4, 0.6] }),
      pw: P('PW', 0.05, 0.95, 0.5, { rnd: [0.2, 0.8] }),
      fm: P('FM', 0, 1, 0, { rnd: [0, 0.4] }),
    },
    ins: [['pitch', 'V/OCT'], ['fm', 'FM'], ['pwm', 'PWM']],
    outs: [['saw', 'SAW'], ['sq', 'SQR'], ['tri', 'TRI'], ['sin', 'SIN']],
  },
  unison: {
    cat: 'src', title: 'unison', w: 130,
    hint: 'Sept scies désaccordées : leads larges, basses reese, nappes. SPREAD écarte les voix, WIDTH les répartit en stéréo.',
    params: {
      oct: P('OCT', -3, 3, 0, { step: 1, rnd: false }),
      spread: P('SPREAD', 0, 1, 0.35, { rnd: [0.1, 0.8] }),
      width: P('WIDTH', 0, 1, 0.7, { rnd: [0.3, 1] }),
      sub: P('SUB', 0, 1, 0, { rnd: [0, 0.6] }),
    },
    ins: [['pitch', 'V/OCT']],
    outs: [['l', 'L'], ['r', 'R']],
  },
  fmosc: {
    cat: 'src', title: 'fm osc', w: 140,
    hint: 'Oscillateur FM à deux opérateurs : basses percutantes, cloches, métal. RATIO règle le modulateur, INDEX sa force.',
    params: {
      oct: P('OCT', -3, 3, 0, { step: 1, rnd: false }),
      ratio: E('RATIO', ['0.5', '1', '1.5', '2', '3', '3.5', '4', '5', '7'], 3, { rnd: [0, 1] }),
      index: P('INDEX', 0, 10, 2, { rnd: [0.05, 0.6] }),
      fb: P('FEEDBK', 0, 1, 0, { rnd: [0, 0.5] }),
      amt: P('CV AMT', 0, 1, 0.5, { rnd: [0.2, 1] }),
    },
    ins: [['pitch', 'V/OCT'], ['index', 'INDEX']],
    outs: [['out', 'OUT']],
  },
  noise: {
    cat: 'src', title: 'noise', w: 120,
    hint: 'Bruits blanc, rose et rouge, plus un échantillonneur-bloqueur : chaque trig fige une valeur aléatoire.',
    params: { slew: P('SLEW', 0, 1, 0, { rnd: [0, 0.6] }) },
    ins: [['trig', 'TRIG']],
    outs: [['white', 'WHITE'], ['pink', 'PINK'], ['red', 'RED'], ['sh', 'S&H']],
  },
  acid: {
    cat: 'src', title: 'acid voice', w: 270,
    hint: 'Voix de basse acide complète : oscillateur, filtre résonant à enveloppe, accent, glissé et saturation.',
    params: {
      cutoff: P('CUTOFF', 0, 1, 0.35, { size: 'lg', rnd: [0.15, 0.6] }),
      res: P('RESO', 0, 1, 0.6, { rnd: [0.3, 0.95] }),
      env: P('ENV MOD', 0, 1, 0.55, { rnd: [0.2, 0.9] }),
      decay: P('DECAY', 0, 1, 0.4, { rnd: [0.1, 0.8] }),
      accent: P('ACCENT', 0, 1, 0.6, { rnd: [0.3, 1] }),
      drive: P('DRIVE', 0, 1, 0.3, { rnd: [0, 0.8] }),
      glide: P('GLIDE', 0, 1, 0.4, { rnd: [0.2, 0.7] }),
      tune: P('TUNE', -12, 12, 0, { unit: 'st', rnd: false }),
      wave: E('WAVE', ['SAW', 'SQR'], 0, { rnd: [0, 1] }),
      level: LVL(),
    },
    ins: [['pitch', 'PITCH'], ['gate', 'GATE'], ['acc', 'ACC'], ['slide', 'SLIDE'], ['cut', 'CUT']],
    outs: [['out', 'OUT']],
  },
  pluck: {
    cat: 'src', title: 'pluck', w: 130,
    hint: 'Corde pincée (Karplus-Strong) : harpe, guitare, marimba selon DECAY et TONE.',
    params: {
      oct: P('OCT', -2, 2, 0, { step: 1, rnd: false }),
      decay: P('DECAY', 0, 1, 0.5, { rnd: [0.2, 0.9] }),
      tone: P('TONE', 0, 1, 0.6, { rnd: [0.2, 1] }),
      level: LVL(),
    },
    ins: [['pitch', 'V/OCT'], ['trig', 'TRIG']],
    outs: [['out', 'OUT']],
  },
  pad: {
    cat: 'src', title: 'drift pad', w: 220,
    hint: 'Nappe d’accords : cinq moteurs (strings, organ, glass, vox, drone), accord construit sur la note reçue.',
    params: {
      model: E('MODEL', ['strings', 'organ', 'glass', 'vox', 'drone'], 0, { rnd: [0, 1] }),
      chord: E('CHORD', CHORDS.map((c) => c[0]), 2, { rnd: [0, 1] }),
      cutoff: P('CUTOFF', 0, 1, 0.45, { size: 'lg', rnd: [0.2, 0.7] }),
      attack: P('ATTACK', 0, 1, 0.4, { rnd: [0.1, 0.8] }),
      release: P('RELEASE', 0, 1, 0.5, { rnd: [0.2, 0.9] }),
      detune: P('DETUNE', 0, 1, 0.4, { rnd: [0.1, 0.8] }),
      color: P('TIMBRE', 0, 1, 0.5, { rnd: [0.1, 0.9] }),
      level: LVL(),
    },
    ins: [['pitch', 'V/OCT'], ['gate', 'GATE'], ['cut', 'CUT']],
    outs: [['l', 'L'], ['r', 'R']],
  },
  texture: {
    cat: 'src', title: 'texture', w: 130,
    hint: 'Fond sonore vivant : craquements de vinyle, poussière, souffle de bande, pluie ou parasites.',
    params: {
      type: E('TYPE', ['crackle', 'dust', 'hiss', 'rain', 'static'], 0, { rnd: [0, 1] }),
      dens: P('DENSITY', 0, 1, 0.4, { rnd: [0.1, 0.8] }),
      tone: P('TONE', 0, 1, 0.5, { rnd: [0.2, 0.8] }),
      level: P('LEVEL', 0, 1.2, 0.5, { rnd: false }),
    },
    ins: [],
    outs: [['l', 'L'], ['r', 'R']],
  },

  // ---------------------------------------------------------------- batterie
  kick: {
    cat: 'drum', title: 'kick', w: 140,
    hint: 'Grosse caisse : 808 (rond), 909 (claquant), rumble (traîne saturée), hard (écrasé).',
    params: {
      model: E('MODEL', ['808', '909', 'rumble', 'hard'], 0, { rnd: [0, 1] }),
      tune: P('TUNE', 0, 1, 0.45, { size: 'lg', rnd: [0.2, 0.7] }),
      decay: P('DECAY', 0, 1, 0.45, { rnd: [0.2, 0.8] }),
      click: P('CLICK', 0, 1, 0.4, { rnd: [0.1, 0.8] }),
      drive: P('DRIVE', 0, 1, 0.3, { rnd: [0, 0.8] }),
      level: LVL(),
    },
    ins: [['trig', 'TRIG'], ['pitch', 'PITCH']],
    outs: [['out', 'OUT']],
  },
  snare: {
    cat: 'drum', title: 'snare', w: 140,
    hint: 'Caisse claire analogique : peau accordée et timbre de bruit. Modèles snare, rim et tom.',
    params: {
      model: E('MODEL', ['snare', 'rim', 'tom'], 0, { rnd: [0, 0.6] }),
      tune: P('TUNE', 0, 1, 0.4, { size: 'lg', rnd: [0.2, 0.8] }),
      decay: P('DECAY', 0, 1, 0.4, { rnd: [0.2, 0.8] }),
      snappy: P('SNAPPY', 0, 1, 0.7, { rnd: [0.3, 1] }),
      tone: P('TONE', 0, 1, 0.5, { rnd: [0.2, 0.9] }),
      level: LVL(),
    },
    ins: [['trig', 'TRIG']],
    outs: [['out', 'OUT']],
  },
  clap: {
    cat: 'drum', title: 'clap', w: 130,
    hint: 'Clap analogique : trois claquements puis une queue de salle.',
    params: {
      decay: P('DECAY', 0, 1, 0.4, { size: 'lg', rnd: [0.2, 0.8] }),
      tone: P('TONE', 0, 1, 0.55, { rnd: [0.2, 0.9] }),
      spread: P('SPREAD', 0, 1, 0.5, { rnd: [0.2, 0.9] }),
      body: P('BODY', 0, 1, 0.3, { rnd: [0, 0.7] }),
      level: LVL(),
    },
    ins: [['trig', 'TRIG']],
    outs: [['out', 'OUT']],
  },
  hats: {
    cat: 'drum', title: 'metal', w: 140,
    hint: 'Charleston et cymbales : metal (carrés désaccordés), noise, ride, shaker. L’entrée OPEN joue la version ouverte, coupée par le prochain trig fermé.',
    params: {
      model: E('MODEL', ['metal', 'noise', 'ride', 'shaker'], 0, { rnd: [0, 1] }),
      tune: P('TUNE', 0, 1, 0.5, { rnd: [0.2, 0.8] }),
      decay: P('DECAY', 0, 1, 0.3, { size: 'lg', rnd: [0.1, 0.6] }),
      odec: P('OPEN DEC', 0, 1, 0.5, { rnd: [0.2, 0.9] }),
      tone: P('TONE', 0, 1, 0.6, { rnd: [0.3, 1] }),
      level: P('LEVEL', 0, 1.2, 0.6, { rnd: false }),
    },
    ins: [['trig', 'TRIG'], ['open', 'OPEN']],
    outs: [['out', 'OUT']],
  },
  perc: {
    cat: 'drum', title: 'fm perc', w: 140,
    hint: 'Percussion FM : du tom au bloc de bois et au métal, avec chute de hauteur et bruit d’attaque.',
    params: {
      tune: P('TUNE', 0, 1, 0.4, { size: 'lg', rnd: [0.1, 0.9] }),
      ratio: P('RATIO', 0.5, 7, 1.4, { rnd: [0, 1] }),
      index: P('INDEX', 0, 1, 0.4, { rnd: [0, 0.9] }),
      decay: P('DECAY', 0, 1, 0.3, { rnd: [0.05, 0.6] }),
      bend: P('BEND', 0, 1, 0.4, { rnd: [0, 1] }),
      noise: P('NOISE', 0, 1, 0.2, { rnd: [0, 0.6] }),
      level: LVL(),
    },
    ins: [['trig', 'TRIG'], ['pitch', 'PITCH']],
    outs: [['out', 'OUT']],
  },

  // ---------------------------------------------------------------- filtres & formes
  vcf: {
    cat: 'filt', title: 'vcf', w: 150,
    hint: 'Filtre résonant passe-bas, passe-bande ou passe-haut, en 12 ou 24 dB, avec entrée de modulation de fréquence.',
    params: {
      freq: P('FREQ', 30, 16000, 1200, { curve: 'exp', unit: 'Hz', size: 'lg', rnd: [0.25, 0.75] }),
      res: P('RESO', 0, 1, 0.3, { rnd: [0, 0.85] }),
      amt: P('CV AMT', -1, 1, 0.5, { rnd: [0.55, 1] }),
      drive: P('DRIVE', 0, 1, 0.1, { rnd: [0, 0.6] }),
      type: E('TYPE', ['LP', 'BP', 'HP'], 0, { rnd: false }),
      slope: E('SLOPE', ['12', '24'], 0, { rnd: [0, 1] }),
    },
    ins: [['in', 'IN'], ['cv', 'FREQ CV']],
    outs: [['out', 'OUT']],
  },
  lpg: {
    cat: 'filt', title: 'lpg', w: 120,
    hint: 'Low pass gate façon vactrol : un trig ouvre ensemble le volume et la brillance, puis tout se referme doucement.',
    params: {
      decay: P('DECAY', 0, 1, 0.35, { size: 'lg', rnd: [0.1, 0.7] }),
      res: P('RESO', 0, 1, 0.2, { rnd: [0, 0.7] }),
      bright: P('BRIGHT', 0, 1, 0.6, { rnd: [0.3, 1] }),
    },
    ins: [['in', 'IN'], ['trig', 'TRIG'], ['cv', 'CV']],
    outs: [['out', 'OUT']],
  },
  fold: {
    cat: 'filt', title: 'fold', w: 120,
    hint: 'Wavefolder : replie le signal sur lui-même pour ajouter des harmoniques, de chaud à agressif.',
    params: {
      amt: P('FOLD', 0, 1, 0.3, { size: 'lg', rnd: [0.05, 0.7] }),
      sym: P('SYM', -1, 1, 0, { rnd: [0.3, 0.7] }),
      cvamt: P('CV AMT', 0, 1, 0.4, { rnd: [0.1, 0.9] }),
    },
    ins: [['in', 'IN'], ['cv', 'CV']],
    outs: [['out', 'OUT']],
  },
  dist: {
    cat: 'filt', title: 'tube', w: 140,
    hint: 'Saturation stéréo : tube, écrêtage dur, repli ou asymétrique, avec filtre de tonalité et mélange.',
    params: {
      drive: P('DRIVE', 0, 1, 0.4, { size: 'lg', rnd: [0.1, 0.8] }),
      curve: E('CURVE', ['tube', 'hard', 'fold', 'asym'], 0, { rnd: [0, 1] }),
      tone: P('TONE', 0, 1, 0.7, { rnd: [0.3, 1] }),
      mix: P('MIX', 0, 1, 1, { rnd: [0.5, 1] }),
    },
    ins: [['l', 'L'], ['r', 'R', 'l']],
    outs: [['l', 'L'], ['r', 'R']],
  },
  ring: {
    cat: 'filt', title: 'ring mod', w: 110,
    hint: 'Modulateur en anneau : multiplie deux signaux pour des timbres métalliques et des cloches.',
    params: { mix: P('MIX', 0, 1, 0.7, { size: 'lg', rnd: [0.3, 1] }) },
    ins: [['a', 'A'], ['b', 'B']],
    outs: [['out', 'OUT']],
  },

  // ---------------------------------------------------------------- modulation
  lfo: {
    cat: 'mod', title: 'lfo', w: 120,
    hint: 'Oscillateur lent : sinus, triangle, scie, carré. SYNC le cale sur le tempo (calé sur la mesure en lecture).',
    params: {
      rate: P('RATE', 0.02, 20, 0.5, { curve: 'exp', unit: 'Hz', size: 'lg', rnd: [0.1, 0.6] }),
      sync: E('SYNC', SYNC_DIVS.map((d) => d[0]), 0, { rnd: [0, 1] }),
      amp: P('AMP', 0, 1, 1, { rnd: [0.4, 1] }),
    },
    ins: [['reset', 'RESET'], ['rate', 'RATE']],
    outs: [['sin', 'SIN'], ['tri', 'TRI'], ['saw', 'SAW'], ['sq', 'SQR']],
  },
  adsr: {
    cat: 'mod', title: 'adsr', w: 140,
    hint: 'Enveloppe classique attaque, déclin, maintien, relâchement, déclenchée par un gate.',
    params: {
      a: P('ATTACK', 0.001, 4, 0.005, { curve: 'exp', unit: 's', rnd: [0, 0.4] }),
      d: P('DECAY', 0.005, 4, 0.25, { curve: 'exp', unit: 's', rnd: [0.1, 0.6] }),
      s: P('SUSTAIN', 0, 1, 0.5, { rnd: [0, 0.9] }),
      r: P('RELEASE', 0.005, 6, 0.3, { curve: 'exp', unit: 's', rnd: [0.1, 0.6] }),
    },
    ins: [['gate', 'GATE']],
    outs: [['env', 'ENV'], ['inv', 'INV']],
  },
  func: {
    cat: 'mod', title: 'function', w: 120,
    hint: 'Générateur de fonction : montée puis descente à chaque trig. CYCLE le fait boucler comme un LFO. EOC sort une impulsion à la fin.',
    params: {
      rise: P('RISE', 0.001, 5, 0.01, { curve: 'exp', unit: 's', rnd: [0, 0.5] }),
      fall: P('FALL', 0.005, 8, 0.3, { curve: 'exp', unit: 's', rnd: [0.1, 0.7] }),
      shape: P('SHAPE', -1, 1, 0, { rnd: [0.2, 0.8] }),
      cycle: B('CYCLE', 0, { rnd: [0, 1] }),
    },
    ins: [['trig', 'TRIG']],
    outs: [['out', 'OUT'], ['eoc', 'EOC']],
  },
  wander: {
    cat: 'mod', title: 'wander', w: 110,
    hint: 'Modulation aléatoire lente et sans répétition, sur deux sorties indépendantes.',
    params: {
      rate: P('RATE', 0.02, 8, 0.3, { curve: 'exp', unit: 'Hz', size: 'lg', rnd: [0.1, 0.6] }),
      smooth: P('SMOOTH', 0, 1, 0.7, { rnd: [0.3, 1] }),
      amp: P('AMP', 0, 1, 1, { rnd: [0.4, 1] }),
    },
    ins: [],
    outs: [['a', 'A'], ['b', 'B']],
  },
  vca: {
    cat: 'mod', title: 'vca', w: 110,
    hint: 'Amplificateur commandé en tension : le dernier étage d’une voix. Sans câble sur CV, il reste ouvert.',
    params: { gain: P('GAIN', 0, 1.5, 1, { size: 'lg', rnd: false }) },
    ins: [['in', 'IN'], ['cv', 'CV', 1]],
    outs: [['out', 'OUT']],
  },
  cvmix: {
    cat: 'mod', title: 'cv mix', w: 120,
    hint: 'Mélangeur de modulations : quatre entrées avec atténuverteurs (négatif = inversé) et une tension fixe.',
    params: {
      k1: P('A', -1, 1, 1, { rnd: [0, 1] }),
      k2: P('B', -1, 1, 0.5, { rnd: [0, 1] }),
      k3: P('C', -1, 1, 0.5, { rnd: [0, 1] }),
      k4: P('D', -1, 1, 0.5, { rnd: [0, 1] }),
      off: P('OFFSET', -1, 1, 0, { rnd: [0.4, 0.6] }),
    },
    ins: [['a', 'A'], ['b', 'B'], ['c', 'C'], ['d', 'D']],
    outs: [['out', 'OUT']],
  },

  // ---------------------------------------------------------------- effets
  delay: {
    cat: 'fx', title: 'tape delay', w: 170,
    hint: 'Écho à bande calé sur le tempo, aller-retour stéréo, pleurage et filtre dans la réinjection.',
    params: {
      time: E('TIME', DELAY_DIVS.map((d) => d[0]), 2, { rnd: [0, 1] }),
      fb: P('FEEDBK', 0, 0.95, 0.45, { size: 'lg', rnd: [0.2, 0.75] }),
      mix: P('MIX', 0, 1, 0.3, { rnd: [0.15, 0.6] }),
      tone: P('TONE', 0, 1, 0.5, { rnd: [0.2, 0.8] }),
      wow: P('WOW', 0, 1, 0.2, { rnd: [0, 0.6] }),
      ping: B('PING', 1, { rnd: [0, 1] }),
    },
    ins: [['l', 'L'], ['r', 'R', 'l']],
    outs: [['l', 'L'], ['r', 'R']],
  },
  reverb: {
    cat: 'fx', title: 'sky reverb', w: 170,
    hint: 'Réverbération stéréo : room, hall ou space. FREEZE fige la queue indéfiniment.',
    params: {
      type: E('TYPE', ['room', 'hall', 'space'], 1, { rnd: [0, 1] }),
      decay: P('DECAY', 0, 1, 0.55, { size: 'lg', rnd: [0.3, 0.9] }),
      damp: P('DAMP', 0, 1, 0.4, { rnd: [0.2, 0.7] }),
      pre: P('PRE', 0, 1, 0.1, { rnd: [0, 0.5] }),
      mix: P('MIX', 0, 1, 0.3, { rnd: [0.15, 0.5] }),
      freeze: B('FREEZE', 0, { rnd: false }),
    },
    ins: [['l', 'L'], ['r', 'R', 'l']],
    outs: [['l', 'L'], ['r', 'R']],
  },
  crush: {
    cat: 'fx', title: 'crush', w: 120,
    hint: 'Réduction de bits et d’échantillonnage : du grain numérique au massacre.',
    params: {
      bits: P('BITS', 2, 16, 10, { step: 1, size: 'lg', rnd: [0.2, 0.8] }),
      rate: P('RATE', 1, 32, 3, { step: 1, rnd: [0, 0.5] }),
      mix: P('MIX', 0, 1, 1, { rnd: [0.4, 1] }),
    },
    ins: [['l', 'L'], ['r', 'R', 'l']],
    outs: [['l', 'L'], ['r', 'R']],
  },
  duck: {
    cat: 'fx', title: 'duck', w: 120,
    hint: 'Sidechain : baisse le signal à chaque coup reçu sur SC (souvent le kick), puis le relâche.',
    params: {
      amt: P('AMOUNT', 0, 1, 0.6, { size: 'lg', rnd: [0.3, 0.9] }),
      rel: P('RELEASE', 0.02, 0.8, 0.18, { curve: 'exp', unit: 's', rnd: [0.2, 0.7] }),
    },
    ins: [['l', 'L'], ['r', 'R', 'l'], ['sc', 'SC']],
    outs: [['l', 'L'], ['r', 'R']],
  },

  // ---------------------------------------------------------------- mixage
  mixer: {
    cat: 'mix', title: 'mix 8', w: 430, ui: 'mixer',
    hint: 'Mélangeur 8 voies stéréo : niveau, panoramique, départ effet, mute et solo par voie. La prise R reçoit le canal droit d’une source stéréo. AUTO MIX mesure chaque voie au départ et règle son gain d’entrée pour un équilibre propre. La sortie FX alimente un écho ou une réverbération.',
    params: mixerParams(),
    ins: [1, 2, 3, 4, 5, 6, 7, 8].flatMap((i) => [[`in${i}`, `${i}`], [`r${i}`, `${i}R`, `in${i}`]]),
    outs: [['l', 'L'], ['r', 'R'], ['send', 'FX']],
  },
  output: {
    cat: 'mix', title: 'out', w: 130, ui: 'output',
    hint: 'Sortie du rack vers le master, avec vu-mètres.',
    params: { level: P('LEVEL', 0, 1.2, 0.9, { size: 'lg', rnd: false }) },
    ins: [['l', 'L'], ['r', 'R', 'l']],
    outs: [],
  },
};

export const WT_BANKS = ['analog', 'pwm', 'formant', 'organ', 'bell', 'vocal', 'digital', 'harsh', 'hollow', 'glass', 'sync', 'noise'];

// Modules ajoutés en v5 (sources, effets, MIDI).
Object.assign(DEFS, {
  wavetable: {
    cat: 'src', title: 'wavetable', w: 150,
    hint: 'Oscillateur à tables d’ondes : 12 banques de 8 formes, POS fait glisser de l’une à l’autre (modulable), CRUSH abîme le son.',
    params: {
      bank: E('BANK', WT_BANKS, 0, { rnd: [0, 1] }),
      pos: P('POS', 0, 1, 0.3, { size: 'lg', rnd: [0, 1] }),
      oct: P('OCT', -3, 3, 0, { step: 1, rnd: false }),
      amt: P('CV AMT', 0, 1, 0.5, { rnd: [0.2, 1] }),
      crush: P('CRUSH', 0, 1, 0, { rnd: [0, 0.4] }),
      sub: P('SUB', 0, 1, 0, { rnd: [0, 0.5] }),
    },
    ins: [['pitch', 'V/OCT'], ['pos', 'POS']],
    outs: [['out', 'OUT']],
  },
  sampler: {
    cat: 'src', title: 'sampler', w: 170, ui: 'sampler',
    hint: 'Joue un fichier WAV (bouton CHARGER) ou le son intégré. CHOP choisit une tranche au hasard à chaque coup, REV joue à l’envers.',
    params: {
      tune: P('TUNE', -24, 24, 0, { unit: 'st', size: 'lg', rnd: [0.35, 0.65] }),
      start: P('START', 0, 1, 0, { rnd: [0, 0.6] }),
      len: P('LENGTH', 0.02, 1, 1, { rnd: [0.1, 1] }),
      decay: P('DECAY', 0, 1, 1, { rnd: [0.3, 1] }),
      chop: P('CHOP', 0, 1, 0, { rnd: [0, 0.8] }),
      slices: P('SLICES', 2, 16, 8, { step: 1, rnd: [0.1, 1] }),
      rev: B('REV', 0, { rnd: [0, 1] }),
      level: LVL(),
    },
    ins: [['trig', 'TRIG'], ['pitch', 'V/OCT']],
    outs: [['out', 'OUT']],
  },
  grains: {
    cat: 'fx', title: 'grains', w: 160,
    hint: 'Granulaire : découpe le son entrant en grains, les rejoue décalés, transposés et éparpillés. FREEZE fige la mémoire.',
    params: {
      size: P('SIZE', 0.01, 0.4, 0.08, { curve: 'exp', unit: 's', size: 'lg', rnd: [0.2, 0.8] }),
      dens: P('DENSITY', 1, 60, 14, { curve: 'exp', rnd: [0.2, 0.8] }),
      pitch: E('PITCH', ['-12', '-7', '-5', '0', '+5', '+7', '+12'], 3, { rnd: [0, 1] }),
      spread: P('SPREAD', 0, 1, 0.4, { rnd: [0.1, 0.9] }),
      mix: P('MIX', 0, 1, 0.5, { rnd: [0.3, 0.8] }),
      freeze: B('FREEZE', 0, { rnd: false }),
    },
    ins: [['l', 'L'], ['r', 'R', 'l']],
    outs: [['l', 'L'], ['r', 'R']],
  },
  looper: {
    cat: 'fx', title: 'looper', w: 150,
    hint: 'Boucleur calé sur la mesure : REC enregistre (ou ajoute) le son entrant, REV le joue à l’envers, SPEED change la vitesse et la hauteur.',
    params: {
      bars: E('BARS', ['1', '2', '4'], 1, { rnd: false }),
      rec: B('REC', 0, { rnd: false }),
      fb: P('KEEP', 0, 1, 0.85, { rnd: [0.5, 1] }),
      speed: E('SPEED', ['×0.5', '×1', '×2'], 1, { rnd: [0, 1] }),
      rev: B('REV', 0, { rnd: [0, 1] }),
      mix: P('MIX', 0, 1, 0.5, { size: 'lg', rnd: [0.2, 0.8] }),
    },
    ins: [['l', 'L'], ['r', 'R', 'l'], ['rec', 'REC']],
    outs: [['l', 'L'], ['r', 'R']],
  },
  vocoder: {
    cat: 'filt', title: 'vocoder', w: 150,
    hint: 'Vocodeur 16 bandes : l’enveloppe du MODULATEUR (voix, batterie, bruit) sculpte le PORTEUR (un synthé riche).',
    params: {
      q: P('Q', 0, 1, 0.5, { rnd: [0.2, 0.9] }),
      rel: P('RELEASE', 0.005, 0.3, 0.04, { curve: 'exp', unit: 's', rnd: [0.1, 0.7] }),
      shift: P('SHIFT', -1, 1, 0, { rnd: [0.3, 0.7] }),
      mix: P('MIX', 0, 1, 1, { size: 'lg', rnd: [0.6, 1] }),
    },
    ins: [['car', 'CARRIER'], ['mod', 'MOD']],
    outs: [['out', 'OUT']],
  },
  comp: {
    cat: 'fx', title: 'comp', w: 140,
    hint: 'Compresseur stéréo : resserre la dynamique. SC compresse d’après un autre signal (sidechain).',
    params: {
      thr: P('THRESH', -40, 0, -14, { unit: 'dB', size: 'lg', rnd: [0.4, 0.8] }),
      ratio: P('RATIO', 1, 20, 4, { curve: 'exp', rnd: [0.2, 0.6] }),
      atk: P('ATTACK', 0.0005, 0.08, 0.008, { curve: 'exp', unit: 's', rnd: [0.2, 0.7] }),
      rel: P('RELEASE', 0.02, 1, 0.15, { curve: 'exp', unit: 's', rnd: [0.2, 0.7] }),
      gain: P('MAKEUP', 0, 18, 4, { unit: 'dB', rnd: [0.1, 0.4] }),
      mix: P('MIX', 0, 1, 1, { rnd: [0.6, 1] }),
    },
    ins: [['l', 'L'], ['r', 'R', 'l'], ['sc', 'SC']],
    outs: [['l', 'L'], ['r', 'R']],
  },
  eq: {
    cat: 'fx', title: 'eq', w: 140,
    hint: 'Égaliseur 3 bandes stéréo : graves, médiums (fréquence réglable) et aigus.',
    params: {
      low: P('LOW', -15, 15, 0, { unit: 'dB', rnd: [0.35, 0.65] }),
      mid: P('MID', -15, 15, 0, { unit: 'dB', rnd: [0.35, 0.65] }),
      freq: P('MID FREQ', 200, 6000, 1000, { curve: 'exp', unit: 'Hz', rnd: [0.2, 0.8] }),
      high: P('HIGH', -15, 15, 0, { unit: 'dB', rnd: [0.35, 0.65] }),
    },
    ins: [['l', 'L'], ['r', 'R', 'l']],
    outs: [['l', 'L'], ['r', 'R']],
  },
  chorus: {
    cat: 'fx', title: 'ensemble', w: 130,
    hint: 'Chorus d’ensemble stéréo : trois voix modulées qui élargissent et épaississent le son.',
    params: {
      rate: P('RATE', 0.05, 6, 0.6, { curve: 'exp', unit: 'Hz', rnd: [0.1, 0.6] }),
      depth: P('DEPTH', 0, 1, 0.5, { size: 'lg', rnd: [0.2, 0.9] }),
      mix: P('MIX', 0, 1, 0.5, { rnd: [0.3, 0.8] }),
    },
    ins: [['l', 'L'], ['r', 'R', 'l']],
    outs: [['l', 'L'], ['r', 'R']],
  },
  midiin: {
    cat: 'seq', title: 'midi in', w: 130,
    hint: 'Joue le rack depuis un clavier MIDI (ou un DAW) : hauteur, gate, vélocité et molette de modulation.',
    params: {
      chan: P('CHAN', 0, 16, 0, { step: 1, rnd: false }),
      oct: P('OCT', -3, 3, 0, { step: 1, rnd: false }),
    },
    ins: [],
    outs: [['pitch', 'PITCH'], ['gate', 'GATE'], ['vel', 'VEL'], ['mod', 'MOD']],
  },
  midiout: {
    cat: 'seq', title: 'midi out', w: 120,
    hint: 'Envoie des notes MIDI vers un DAW ou une machine : branchez une hauteur et un gate. Sortie choisie dans le panneau MIDI.',
    params: { chan: P('CHAN', 1, 16, 1, { step: 1, rnd: false }) },
    ins: [['pitch', 'PITCH'], ['gate', 'GATE'], ['vel', 'VEL', 0.8]],
    outs: [],
  },
});

// Position de bouton 0..1 ↔ valeur réelle.
export function toNorm(d, v) {
  if (d.curve === 'exp') return Math.log(v / d.min) / Math.log(d.max / d.min);
  return (v - d.min) / (d.max - d.min);
}

export function fromNorm(d, n) {
  n = Math.min(1, Math.max(0, n));
  let v = d.curve === 'exp' ? d.min * Math.pow(d.max / d.min, n) : d.min + n * (d.max - d.min);
  if (d.step) v = Math.round(v / d.step) * d.step;
  return v;
}

export function defaultParams(type) {
  const out = {};
  for (const [k, d] of Object.entries(DEFS[type].params)) out[k] = d.def;
  return out;
}
