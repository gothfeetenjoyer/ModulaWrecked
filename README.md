# ModulaWrecked

**Alternative open source à Modu Rand** — générateur de racks modulaires aléatoires, câbles actifs, arrangeur 8 mesures avec fondus, 24 styles, 4 racks en onglets, mixage, stems WAV 24 bits et export MIDI. Moteur Rust, lecture continue sans coupure pendant les modifications, interface noir et blanc technique, aucune image.

- **Version en ligne (PC et téléphone) :** https://gothfeetenjoyer.github.io/ModulaWrecked/
- **Code source :** https://github.com/gothfeetenjoyer/ModulaWrecked

> Projet indépendant et non affilié à Modu Rand. Aucun code, aucune image et aucune identité visuelle de Modu Rand ne sont utilisés.

---

## 1. Utilisation en ligne

Ouvrez https://gothfeetenjoyer.github.io/ModulaWrecked/ depuis n’importe quel navigateur récent, sur ordinateur ou téléphone.

- L’interface est statique (HTML/CSS/JS) et le **même moteur Rust** que la version locale est compilé en **WebAssembly** (`engine.wasm`).
- Le rendu WebAssembly tourne dans un **Web Worker** (`engine-worker.js`) : l’interface reste fluide pendant le calcul. La lecture utilise **Web Audio** : chaque nouveau rendu est fondu enchaîné avec le son en cours, à la même position musicale. Modifier un bouton, un pas, un câble, le tempo ou changer de rack **ne coupe jamais la lecture**.
- Tout le calcul audio se fait **dans votre navigateur** : aucun son n’est envoyé sur un serveur, aucun compte n’est nécessaire.
- Le site est hébergé gratuitement par **GitHub Pages**. À chaque envoi sur la branche `main`, GitHub Actions recompile le WebAssembly et republie le site.
- Les polices libres (Archivo, Archivo Black, IBM Plex Mono) sont chargées depuis Google Fonts ; des polices de secours sont prévues.

## 2. Utilisation locale (Rust natif)

Prérequis : [Rust](https://www.rust-lang.org/tools/install) stable (édition 2021). Aucune dépendance externe, aucun `npm`.

```bash
cargo run --release
```

Puis ouvrez **http://127.0.0.1:3000**.

- Variables facultatives : `MODULAWRECKED_HOST` (défaut `127.0.0.1`) et `MODULAWRECKED_PORT` (défaut `3000`).
- Le serveur local sert l’interface et rend l’audio avec le moteur natif (`POST /api/render`), plus rapide que le WebAssembly.
- `GET /api/health` renvoie `{"ok":true,"engine":"modulawrecked-rust","version":"1.3.0"}`.

Pour compiler soi-même le moteur Web et le site statique :

```bash
rustup target add wasm32-unknown-unknown
cargo build --release --lib --target wasm32-unknown-unknown
cp target/wasm32-unknown-unknown/release/modulawrecked.wasm engine.wasm
# Pour un site statique : index.html, style.css, app.js, engine.js, engine-worker.js, engine.wasm
```

`engine.wasm` n’est pas versionné : il est produit par la compilation ou par GitHub Actions.

## 3. Prise en main

1. Choisissez un **style** parmi **24** : Techno, Acid, Electro, House, Breaks, Dub, Ambient, IDM, Trance, Industrial, Garage, Downtempo, Hard Techno, Schranz, Psytrance, Jungle, Drum & Bass, Footwork, Grime, Detroit, Chicago, Italo, Synthwave, EBM.
2. Écoutez avec **LIRE** (ou la barre Espace). Le rack est généré avec un seed unique. Les câbles s’animent pendant la lecture.
3. **ALÉATOIRE** (`R`) crée un nouveau rack dans le style courant. **VARIATION** (`V`) garde le patch et les câbles, change les motifs A/B et quelques boutons. **BOUTONS** (`K`) relance seulement les réglages. **ANNULER** (`Z` ou `Ctrl/Cmd+Z`) revient en arrière (40 étapes).
4. Réglez les 4 boutons de chaque module (glisser verticalement, molette ou flèches, `Shift` pour les pas fins), le tempo, le **mixage** et les effets **DRIVE / DELAY / ESPACE / MASTER**.
5. Cliquez les pas du **séquenceur** pour les activer ou les couper ; molette ou flèches sur une note pour changer sa hauteur ; `M` coupe, `S` met en solo, `L` verrouille la partie.
6. Pour écrire une note : cliquez un pas **BASS** ou **LEAD** actif, puis une touche du **CLAVIER** en bas du séquenceur. La touche joue le son et règle la hauteur du pas.
7. Câblez les modules, agencez les 8 mesures dans l’**arrangeur**, puis exportez.

### Raccourcis clavier

| Touche | Action |
| --- | --- |
| `Espace` | Lire / pause |
| `R` | Nouveau rack aléatoire (style courant) |
| `V` | Variation du rack |
| `K` | Relancer les boutons |
| `Z` ou `Ctrl/Cmd+Z` | Annuler |
| `Ctrl/Cmd+S` | Exporter le mix WAV |

### Aide à la lecture et suivi des câbles

- La barre **INFO** sous l’en-tête du rack explique chaque bouton, chaque prise et chaque câble au survol ou au focus clavier.
- **Clic droit** sur un module : met en évidence ses câbles et les modules reliés, avec le détail dans la barre INFO.
- Cliquer une ligne de **CÂBLAGES** met aussi en évidence le câble correspondant dans le rack ; le survol d’une ligne éclaire son tracé.

### Nouvelles options de jeu

- **Verrouillage (`L`)** : une partie verrouillée n’est plus modifiée par **ALÉATOIRE**, **VARIATION**, **BOUTONS** ni par sa relance `↻`. Son arrangement est conservé.
- **Mixage** : volume (0 à 150 %) et panoramique (gauche / centre / droite) pour chacune des 6 voies, plus un **MASTER** global (0 à 100 %). Le mix, les stems et le MIDI reflètent ces réglages.
- **Fondus dans l’arrangeur** : la ligne **FONDU** ajoute une liaison par mesure (fonte de sortie de 0,16 s sur la mesure précédente et montée de 0,32 s sur la mesure marquée). Les fondus s’appliquent au mix et aux stems.
- **Racks en onglets** : 4 onglets de racks (`R01` à `R04`). Un onglet vide crée un nouveau rack ; les onglets gardent chacun leur patch, leur arrangement et leur mixage.
- **Projet** : la session (4 racks + onglet actif) est **sauvegardée automatiquement** dans le navigateur et restaurée à l’ouverture. **EXPORT .JSON** télécharge la session complète ; **IMPORT .JSON** recharge une session ou un rack unique.
- **Clavier d’écriture** : 2 octaves (24 touches) avec écoute Web Audio ; il sert à régler la hauteur d’un pas BASS ou LEAD actif.

## 4. Les câbles sont actifs

Chaque module a une entrée **IN** et une sortie **OUT** bien visibles en bas de sa carte. Les prises sont agrandies et les connecteurs restent visibles sur les jacks. Les câbles sont **tracés au-dessus des modules** : ils descendent de la prise, circulent dans les **couloirs entre les cartes** puis dans le **bus en bas du rack** (gouttière dédiée), et remontent vers la prise d’entrée. Le trajet évite le corps des modules : les boutons ne sont jamais recouverts. Gaine noire épaisse, âme claire, connecteurs aux deux bouts et **étiquettes numérotées** alignées dans la gouttière, reprises dans la liste **CÂBLAGES**. Pendant la lecture, un flux animé parcourt les câbles.

- Cliquez **OUT** sur le module source, puis **IN** sur le module destination. On peut aussi commencer par **IN** puis finir par **OUT**. Les prises sélectionnées et les prises candidates clignotent.
- Recliquer sur le même jack annule la sélection ; cliquer à côté annule aussi.
- Pour retirer un câble : cliquez le même trajet OUT → IN, ou utilisez le **×** dans le panneau **CÂBLAGES**.
- Un module ne peut pas se câbler à lui-même. Limite : 12 câbles. Plusieurs sources peuvent viser la même entrée (leurs enveloppes s’additionnent, plafonnées à 1).
- Un câble transporte l’**enveloppe d’activité** du module source (issue de ses pas, de ses accents et de sa gate, sur les motifs A/B réellement joués). Si la source est hors circuit ou coupée, elle ne module plus rien.

Effet réel dans le moteur Rust selon l’entrée de destination :

| Entrée | Effet du câble |
| --- | --- |
| **BASS**, **LEAD** | Ouvre le filtre passe-bas (jusqu’à +2,2 octaves au pic) et baisse le volume (jusqu’à 38 %). Exemple : `KICK → BASS`, `HAT → LEAD`. |
| **PAD** | Pompe / ducking : le volume est réduit jusqu’à 86 % au rythme de la source. Exemple classique : `KICK → PAD`. |
| **KICK**, **CLAP**, **HAT** | Hache le volume (réduction jusqu’à 72 %, 80 % et 82 %). Exemple : `HAT → CLAP`, `PAD → HAT`. |

Un rack neuf reçoit automatiquement 2 à 4 câbles choisis parmi les modules actifs.

## 5. Arrangeur (8 mesures)

- Chaque ligne correspond à un module ; chaque colonne à une mesure.
- Cliquez une case pour faire défiler : **A** (motif principal) → **B** (variante) → **·** (partie muette sur cette mesure) → **A**.
- La ligne **FONDU** ajoute un fondu / liaison à l’entrée de la mesure cliquée (`≈` activé, `·` coupé).
- Le motif **B** se modifie dans le séquenceur : utilisez le sélecteur **MOTIF A / B** en haut du séquenceur. Les deux motifs ont leurs propres 16 pas, notes, accents, slides, charley ouvert et accords de nappe.
- La ligne **FILTRE** est une automation par mesure (0 à 100) : elle ouvre ou ferme le filtre des parties **BASS**, **LEAD** et **PAD** (de −1,2 à +1,2 octave environ). 50 = réglage nominal.
- La mesure en cours est mise en évidence dans l’en-tête de l’arrangeur pendant la lecture.
- Un rack neuf reçoit une disposition, une courbe de filtre et parfois des fondus adaptés au style. **VARIATION** conserve l’arrangement, les câbles, l’automation et les fondus ; **ALÉATOIRE** régénère tout sauf les parties verrouillées.
- Réactiver une partie depuis **PARTIES** réactive ses mesures si elles étaient toutes vides ; pour la nappe, un accord par défaut est ajouté aux motifs A et B.

## 6. Exports

### Mix WAV

Bouton **EXPORTER .WAV** (ou **MIX .WAV**, ou `Ctrl/Cmd+S`) : WAV PCM stéréo 44,1 kHz, **24 bits**, 8 mesures + 1,6 s de queue, fondu de sortie, normalisé à une crête de 0,9 × MASTER. Nom : `modulawrecked-<style>-<seed>.wav`. L’export concerne le **rack actif**.

### Stems

Bouton **STEMS .ZIP** : 6 fichiers WAV 24 bits, même durée et même alignement que le mix :

`01-kick.wav`, `02-clap.wav`, `03-hat.wav`, `04-bass.wav`, `05-lead.wav`, `06-pad.wav`

- Chaque stem est la partie seule, avec son volume, son panoramique, ses départs delay/réverbération, sa modulation par câbles, les fondus et l’automation de filtre de l’arrangeur.
- Le master (saturation douce) est appliqué, mais **pas la normalisation du mix** : les niveaux relatifs entre stems sont conservés. Chaque stem n’est réduit que s’il dépasse 0,98 de crête.
- Une partie inactive, coupée ou muette produit un stem silencieux (ce qui préserve l’alignement et permet de réimporter les 6 pistes telles quelles).
- Le ZIP n’est pas compressé (WAV déjà volumineux) : comptez environ 25 Mo pour 8 mesures à 128 BPM. La somme des stems suit le mix, aux différences près de la saturation non linéaire du master.

### MIDI

Bouton **MIDI .MID** : fichier Standard MIDI File format 1, 480 PPQ, 7 pistes :

- piste 0 : nom, tempo (BPM courant), signature 4/4 ;
- pistes 1 à 6 : KICK, CLAP, HAT (canal 10, notes GM 36 / 39 / 42 ou 46), BASS (canal 1, programme 38), LEAD (canal 2, programme 80), PAD (canal 3, programme 89, accords complets) ;
- les motifs A/B, les mesures vides, les parties coupées ou muettes et le swing sont respectés ;
- l’automation de filtre est écrite en **CC74** au début de chaque mesure sur BASS, LEAD et PAD ;
- le volume et le panoramique du mixage sont écrits en **CC7** et **CC10** sur BASS, LEAD et PAD ; le volume des percussions est appliqué à la vélocité ;
- la durée des notes suit les réglages de gate, le clap et le kick utilisent des durées courtes.

Les programmes sont des suggestions General MIDI : à remplacer par vos instruments dans votre DAW. Les fondus ne sont pas traduits en MIDI (seuls le mix et les stems les appliquent).

### Projet JSON

**EXPORT .JSON** télécharge la session complète (4 racks, onglet actif) dans `modulawrecked-<style>-<seed>-session.json`. **IMPORT .JSON** accepte ce format ou un fichier d’un seul rack. La session est aussi conservée automatiquement dans le stockage local du navigateur (clé `modulawrecked-session-v2`).

## 7. Comment c’est construit

```
.
├── .github/workflows/pages.yml   # compile le wasm + déploie GitHub Pages
├── Cargo.toml / Cargo.lock
├── LICENSE                      # MIT
├── LICENSES/                    # licences OFL des polices
├── src/
│   ├── lib.rs                   # bibliothèque + API WebAssembly exportée
│   ├── main.rs                  # serveur HTTP local (Rust std uniquement)
│   ├── synth.rs                 # synthèse, câbles, arrangement, mixage, stems, WAV
│   └── json.rs                  # analyseur JSON minimal
├── index.html
├── style.css
├── app.js                       # interface, générateurs, arrangeur, MIDI/ZIP, session, clavier, lecture Web Audio
├── engine.js                    # client moteur : API locale ou WebAssembly dans un Web Worker
├── engine-worker.js             # worker de rendu WebAssembly (hors fil principal)
└── engine.wasm                  # généré (non versionné)
```

- **Rust sans dépendance** : serveur TCP/HTTP maison, parseur JSON maison, synthèse hors ligne. WebAssembly sans `wasm-bindgen` : quelques fonctions exportées (`mw_alloc`, `mw_render`, etc.) et un wrapper JS minimal.
- **Synthèse** : oscillateurs à bande limitée (PolyBLEP), filtre d’état variable (TPT SVF), enveloppes, boîte à rythmes kick/clap/hat, basse et lead monophoniques, nappe multi-oscillateurs détunés, delay ping-pong croche pointée, réverbération de Schroeder, saturation douce.
- **Câbles** : enveloppes calculées mesure par mesure d’après les motifs A/B et les accents ; modulation appliquée dans les voix (BASS/LEAD) ou en sortie de partie (KICK, CLAP, HAT, PAD).
- **Mixage** : gain et panoramique par partie, master global, fondus par mesure, départs delay/réverbération, saturation douce, normalisation du mix ou niveaux relatifs des stems.
- **Export** : WAV 24 bits écrit à la main ; ZIP « store » et MIDI écrits en JavaScript, sans bibliothèque.
- **Lecture continue** : le WAV rendu est décodé en `AudioBuffer` (lecteur PCM 24 bits maison) et joué par Web Audio. Les boucles sont programmées à l’avance (corps + queue qui se chevauche). Quand un nouveau rendu arrive, l’ancien son et le nouveau se croisent sur 45 ms à la même position musicale (ou à la même fraction de boucle si le tempo ou le nombre de mesures change). Les rendus rapides sont regroupés : seul le dernier état est rendu, sans jamais interrompre le son.
- **Interface** : HTML/CSS/JS natif, noir et blanc, typographie technique, châssis sombre, grille, repères, code-barres et SVG. Aucune image, aucun canvas, aucun framework. Les polices Archivo, Archivo Black et IBM Plex Mono sont sous licence SIL Open Font License (voir `LICENSES/`), servies par Google Fonts.
- **Session** : 4 racks en onglets, sauvegarde automatique `localStorage`, export/import JSON, clavier d’écoute Web Audio.

### API locale

`POST /api/render` accepte un JSON de rack :

```json
{
  "bpm": 128, "bars": 8, "swing": 0.1, "seed": 20261215,
  "fx": { "drive": 0.34, "delay": 0.2, "space": 0.2, "master": 1.0 },
  "parts": [{ "id": "kick", "enabled": true, "root": 36, "gain": 1.0, "pan": 0.0, "params": {}, "steps": [], "steps_b": [] }],
  "clips": { "kick": [1, 1, 1, 1, 1, 1, 1, 2] },
  "cables": [[0, 3], [0, 5]],
  "automation": [0.3, 0.45, 0.6, 0.7, 0.65, 0.55, 0.7, 0.8],
  "fades": [0, 0, 0, 0, 1, 0, 0, 0],
  "stem": "kick"
}
```

`parts` contient jusqu’à 8 entrées parmi `kick`, `clap`, `hat`, `bass`, `lead`, `pad` (16 pas chacune dans `steps` et `steps_b`). `clips` vaut 0 (vide), 1 (motif A) ou 2 (motif B). `cables` est une liste de paires `[sortie, entrée]` en indices 0..5 (`kick, clap, hat, bass, lead, pad`). `gain` par partie va de 0 à 2 (défaut 1), `pan` de −1 à 1 (défaut 0). `fades` : 8 valeurs 0/1 (fondu à l’entrée de chaque mesure). `fx.master` va de 0 à 1 (défaut 1). `stem` est facultatif (`kick`…`pad`) ; sans lui, la réponse est le mix complet. Réponse : `audio/wav` (24 bits, stéréo, 44,1 kHz). Erreur de JSON ou de rack : HTTP 400.

## 8. Limites et points vérifiés

- **Écoute** : l’équilibre sonore a été réglé par calculs et mesures (crêtes, niveaux par partie, enveloppes), pas validé à l’oreille au casque dans cet environnement. Les stems et le mix sont déterministes pour un même JSON.
- **Navigateurs testés** : Chromium (desktop 1440 px et mobile 390 px, plus contrôle de mise en page de 320 à 1440 px). Safari, Firefox, iOS et Android réels n’ont pas été testés ici.
- **Compilation** : Linux x86_64 (native et WebAssembly) vérifiée. Windows et macOS n’ont pas été compilés ici ; le code n’utilise que la bibliothèque standard Rust.
- **Périmètre** : 8 mesures de 16 pas, 6 parties, 24 styles, 4 racks, jusqu’à 12 câbles. Pas de VST3/AU, pas d’entrée MIDI matérielle ni de MIDI learn, pas de pistes audio, pas de marché communautaire, automation limitée au filtre et aux fondus, pas de chargement d’échantillons.
- **Version en ligne** : nécessite Internet (page, WebAssembly, polices Google Fonts) ; le rendu WebAssembly prend environ 1 seconde pour 8 mesures sur un ordinateur récent, dans un Web Worker : l’interface et la lecture restent fluides, et le nouveau son arrive par fondu enchaîné. La sauvegarde automatique est locale au navigateur (pas de synchronisation entre appareils) ; utilisez **EXPORT / IMPORT .JSON** pour transférer une session.
- **Continuité de lecture** : vérifiée dans Chromium en mesurant la position de lecture pendant des modifications (pas, boutons, câbles, tempo, style, variation, annuler, clavier, changement de rack) : la lecture ne s’arrête jamais et les sources se chevauchent pendant le fondu. Le rendu audio n’a pas été écouté au casque dans cet environnement.
- **MIDI** : les banques GM varient selon les synthétiseurs ; le CC74 n’est pas reconnu par tous les instruments.

## 9. Licence

Code sous licence **MIT** (voir `LICENSE`). Polices sous **SIL OFL 1.1** (voir `LICENSES/`). Modu Rand et les éventuelles marques citées appartiennent à leurs propriétaires respectifs ; ModulaWrecked est un projet indépendant.
