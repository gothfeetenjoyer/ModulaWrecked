# ModulaWrecked

**Alternative open source à Modu Rand** — générateur de racks modulaires aléatoires, arrangeur 8 mesures, câbles actifs, stems WAV 24 bits et export MIDI. Moteur Rust, interface noir et blanc, aucune image.

- **Version en ligne (PC et téléphone) :** https://gothfeetenjoyer.github.io/ModulaWrecked/
- **Code source :** https://github.com/gothfeetenjoyer/ModulaWrecked

> Projet indépendant et non affilié à Modu Rand. Aucun code, aucune image et aucune identité visuelle de Modu Rand ne sont utilisés.

---

## 1. Utilisation en ligne

Ouvrez https://gothfeetenjoyer.github.io/ModulaWrecked/ depuis n’importe quel navigateur récent, sur ordinateur ou téléphone.

- L’interface est statique (HTML/CSS/JS) et le **même moteur Rust** que la version locale est compilé en **WebAssembly** (`engine.wasm`).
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
- `GET /api/health` renvoie `{"ok":true,"engine":"modulawrecked-rust","version":"1.1.0"}`.

Pour compiler soi-même le moteur Web et le site statique :

```bash
rustup target add wasm32-unknown-unknown
cargo build --release --lib --target wasm32-unknown-unknown
cp target/wasm32-unknown-unknown/release/modulawrecked.wasm engine.wasm
# Pour un site statique : index.html, style.css, app.js, engine.js, engine.wasm
```

`engine.wasm` n’est pas versionné : il est produit par la compilation ou par GitHub Actions.

## 3. Prise en main

1. Choisissez un **style** (12 styles : Techno, Acid, Electro, House, Breaks, Dub, Ambient, IDM, Trance, Industrial, Garage, Downtempo).
2. Écoutez avec **LIRE** (ou la barre Espace). Le rack est généré avec un seed unique.
3. **ALÉATOIRE** (`R`) crée un nouveau rack dans le style courant. **VARIATION** (`V`) garde le patch et les câbles, change les motifs A/B et quelques boutons. **BOUTONS** (`K`) relance seulement les réglages. **ANNULER** (`Z` ou `Ctrl/Cmd+Z`) revient en arrière (40 étapes).
4. Réglez les 4 boutons de chaque module (glisser verticalement, molette ou flèches, `Shift` pour les pas fins), le tempo, les effets **DRIVE / DELAY / ESPACE**.
5. Cliquez les pas du **séquenceur** pour les activer ou les couper ; molette ou flèches sur une note pour changer sa hauteur ; `M` coupe, `S` met en solo.
6. Câblez les modules, agencez les 8 mesures dans l’**arrangeur**, puis exportez.

### Raccourcis clavier

| Touche | Action |
| --- | --- |
| `Espace` | Lire / pause |
| `R` | Nouveau rack aléatoire (style courant) |
| `V` | Variation du rack |
| `K` | Relancer les boutons |
| `Z` ou `Ctrl/Cmd+Z` | Annuler |
| `Ctrl/Cmd+S` | Exporter le mix WAV |

## 4. Les câbles sont actifs

Chaque module a une entrée **IN** et une sortie **OUT** cliquables en bas de sa carte.

- Cliquez **OUT** sur le module source, puis **IN** sur le module destination. On peut aussi commencer par **IN** puis finir par **OUT**.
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

Un rack neuf reçoit automatiquement 2 à 4 câbles choisis parmi les modules actifs. Les câbles sont dessinés dans le rack et listés dans **CÂBLAGES** avec leur effet.

## 5. Arrangeur (8 mesures)

L’arrangeur en bas de page pilote les 8 mesures du morceau :

- Chaque ligne correspond à un module ; chaque colonne à une mesure.
- Cliquez une case pour faire défiler : **A** (motif principal) → **B** (variante) → **·** (partie muette sur cette mesure) → **A**.
- Le motif **B** se modifie dans le séquenceur : utilisez le sélecteur **MOTIF A / B** en haut du séquenceur. Les deux motifs ont leurs propres 16 pas, notes, accents, slides, charley ouvert et accords de nappe.
- La ligne **FILTRE** est une automation par mesure (0 à 100) : elle ouvre ou ferme le filtre des parties **BASS**, **LEAD** et **PAD** (de −1,2 à +1,2 octave environ). 50 = réglage nominal.
- La mesure en cours est mise en évidence dans l’en-tête de l’arrangeur pendant la lecture.
- Un rack neuf reçoit une disposition et une courbe de filtre adaptées au style. **VARIATION** conserve l’arrangement, les câbles et l’automation ; **ALÉATOIRE** régénère tout.
- Réactiver une partie depuis **PARTIES** réactive ses mesures si elles étaient toutes vides ; pour la nappe, un accord par défaut est ajouté aux motifs A et B.

## 6. Exports

### Mix WAV

Bouton **EXPORTER .WAV** (ou **MIX .WAV**, ou `Ctrl/Cmd+S`) : WAV PCM stéréo 44,1 kHz, **24 bits**, 8 mesures + 1,6 s de queue, fondu de sortie, normalisé à une crête de 0,9. Nom : `modulawrecked-<style>-<seed>.wav`.

### Stems

Bouton **STEMS .ZIP** : 6 fichiers WAV 24 bits, même durée et même alignement que le mix :

`01-kick.wav`, `02-clap.wav`, `03-hat.wav`, `04-bass.wav`, `05-lead.wav`, `06-pad.wav`

- Chaque stem est la partie seule, avec son niveau de mix, ses départs delay/réverbération, sa modulation par câbles et l’automation de filtre de l’arrangeur.
- Le master (saturation douce) est appliqué, mais **pas la normalisation du mix** : les niveaux relatifs entre stems sont conservés. Chaque stem n’est réduit que s’il dépasse 0,98 de crête.
- Une partie inactive, coupée ou muette produit un stem silencieux (ce qui préserve l’alignement et permet de réimporter les 6 pistes telles quelles).
- Le ZIP n’est pas compressé (WAV déjà volumineux) : comptez environ 26 Mo pour 8 mesures à 128 BPM. La somme des stems suit le mix, aux différences près de la saturation non linéaire du master.

### MIDI

Bouton **MIDI .MID** : fichier Standard MIDI File format 1, 480 PPQ, 7 pistes :

- piste 0 : nom, tempo (BPM courant), signature 4/4 ;
- pistes 1 à 6 : KICK, CLAP, HAT (canal 10, notes GM 36 / 39 / 42 ou 46), BASS (canal 1, programme 38), LEAD (canal 2, programme 80), PAD (canal 3, programme 89, accords complets) ;
- les motifs A/B, les mesures vides, les parties coupées ou muettes et le swing sont respectés ;
- l’automation de filtre est écrite en **CC74** au début de chaque mesure sur BASS, LEAD et PAD ;
- la durée des notes suit les réglages de gate, le clap et le kick utilisent des durées courtes.

Les programmes sont des suggestions General MIDI : à remplacer par vos instruments dans votre DAW.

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
│   ├── synth.rs                 # synthèse, câbles, arrangement, stems, WAV
│   └── json.rs                  # analyseur JSON minimal
├── index.html
├── style.css
├── app.js                       # interface, générateurs, arrangeur, MIDI/ZIP
├── engine.js                    # client moteur : API locale ou WebAssembly
└── engine.wasm                  # généré (non versionné)
```

- **Rust sans dépendance** : serveur TCP/HTTP maison, parseur JSON maison, synthèse hors ligne. WebAssembly sans `wasm-bindgen` : quelques fonctions exportées (`mw_alloc`, `mw_render`, etc.) et un wrapper JS minimal.
- **Synthèse** : oscillateurs à bande limitée (PolyBLEP), filtre d’état variable (TPT SVF), enveloppes, boîte à rythmes kick/clap/hat, basse et lead monophoniques, nappe multi-oscillateurs détunés, delay ping-pong croche pointée, réverbération de Schroeder, saturation douce.
- **Câbles** : enveloppes calculées mesure par mesure d’après les motifs A/B et les accents ; modulation appliquée dans les voix (BASS/LEAD) ou en sortie de partie (KICK, CLAP, HAT, PAD).
- **Export** : WAV 24 bits écrit à la main ; ZIP « store » et MIDI écrits en JavaScript, sans bibliothèque.
- **Interface** : HTML/CSS/JS natif, noir et blanc, typographie, grille de points et SVG. Aucune image, aucun canvas, aucun framework.
- **Idées de synthèse** : étude de projets open source (Soba, Rusty Synth, synthrs, rust-synth, etc.) ; le code est écrit spécifiquement pour ce projet.
- **Polices** : Archivo, Archivo Black et IBM Plex Mono, sous licence SIL Open Font License (voir `LICENSES/`), servies par Google Fonts.

### API locale

`POST /api/render` accepte un JSON de rack :

```json
{
  "bpm": 128, "bars": 8, "swing": 0.1, "seed": 20261215,
  "fx": { "drive": 0.34, "delay": 0.2, "space": 0.2 },
  "parts": [{ "id": "kick", "enabled": true, "root": 36, "params": {}, "steps": [], "steps_b": [] }],
  "clips": { "kick": [1,1,1,1,1,1,1,2] },
  "cables": [[0,3],[0,5]],
  "automation": [0.3,0.45,0.6,0.7,0.65,0.55,0.7,0.8],
  "stem": "kick"
}
```

`parts` contient jusqu’à 8 entrées parmi `kick`, `clap`, `hat`, `bass`, `lead`, `pad` (16 pas chacune dans `steps` et `steps_b`). `clips` vaut 0 (vide), 1 (motif A) ou 2 (motif B). `cables` est une liste de paires `[sortie, entrée]` en indices 0..5 (`kick, clap, hat, bass, lead, pad`). `stem` est facultatif (`kick`…`pad`) ; sans lui, la réponse est le mix complet. Réponse : `audio/wav` (24 bits, stéréo, 44,1 kHz). Erreur de JSON ou de rack : HTTP 400.

## 8. Limites et points vérifiés

- **Écoute** : l’équilibre sonore a été réglé par calculs et mesures (crêtes, niveaux par partie, enveloppes), pas validé à l’oreille au casque dans cet environnement. Les stems et le mix sont déterministes pour un même JSON.
- **Navigateurs testés** : Chromium (desktop 1440 px et mobile 390 px, plus contrôle de mise en page de 320 à 1440 px). Safari, Firefox, iOS et Android réels n’ont pas été testés ici.
- **Compilation** : Linux x86_64 (native et WebAssembly) vérifiée. Windows et macOS n’ont pas été compilés ici ; le code n’utilise que la bibliothèque standard Rust.
- **Format fixe** : 8 mesures de 16 pas, 6 parties, jusqu’à 12 câbles ; pas de sauvegarde de projet, pas de chargement de sample, pas d’entrée audio, pas de MIDI entrant.
- **Version en ligne** : nécessite Internet (page, WebAssembly, polices Google Fonts) ; le rendu WebAssembly est plus lent que le moteur natif mais reste inférieur à quelques secondes sur un ordinateur récent.
- **MIDI** : les banques GM varient selon les synthétiseurs ; le CC74 n’est pas reconnu par tous les instruments.

## 9. Licence

Code sous licence **MIT** (voir `LICENSE`). Polices sous **SIL OFL 1.1** (voir `LICENSES/`). Modu Rand et les éventuelles marques citées appartiennent à leurs propriétaires respectifs ; ModulaWrecked est un projet indépendant.
