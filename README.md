# ModulaWrecked

**Alternative open source et gratuite à Modu Rand** — choisissez un style, appuyez sur Aléatoire : un rack modulaire câblé arrive et joue. 13 modules sur une grille, câbles colorés et actifs que l’on rebranche à la souris, séquenceur A/B, arrangeur 8 mesures avec fondus et automation, mixeur, 24 styles + Tous + Sans règles, 8 racks en onglets, stems WAV 24 bits et MIDI. Moteur Rust (WebAssembly dans le navigateur), lecture continue sans coupure pendant les modifications, aucune image.

**v5 — refonte modulaire (en cours, branche `refonte-v5`)** : ModulaWrecked devient un vrai DAW modulaire. Le son est calculé **en temps réel** dans un AudioWorklet (on entend chaque bouton tourner), le rack accepte **n'importe quel module** (37 pour l'instant : séquenceurs, sources, batterie, filtres, modulation, effets, mixage) et **n'importe quel câble** d'une sortie vers une entrée. **Aléatoire construit le patch lui-même** selon le style : quels modules, comment ils sont câblés, leurs réglages et leurs motifs. Variation subtile / moyenne / sauvage, parties ajoutées ou retirées à la volée, verrouillage, jusqu'à 16 racks joués ensemble, export WAV 24 bits, sauvegarde de session en .json. L'ancienne interface v4 est gardée dans `legacy/` le temps de la transition.

**v4.0 — sons** : chaque voix a maintenant plusieurs **modèles de son**, choisis avec les flèches ◀ ▶ en haut du module. Kick **808 / 909 / rumble / hardkick**, clap **clap / snare / rim / tom**, hat **metal / noise / ride / shaker**, basse et lead **analog / supersaw / FM / PWM / fold / reese / pluck** (corde pincée Karplus-Strong), nappe **strings / organ / glass / vox / drone**. Nouveau bouton **TIMBRE**, filtre **LP / BP / HP**, onde **sinus**, effet **CRUSH** sur le bus et bouton **Sons aléatoires** (`S`). Chaque style a sa palette de modèles (hardkick en hard techno, reese en drum & bass, supersaw en trance…). Les anciens racks sonnent exactement comme avant (modèle 0 vérifié à l’octet près).

**v3.2 — textures** : papier sombre plié et granuleux, trame de points façon photocopie, bouts de papier collés et taches de trame qui débordent sur toute l’interface. Toutes ces textures sont calculées dans le navigateur au chargement (aucun fichier image, rien de généré par IA). Les rayures rouges ont été retirées.

**v3.1 — Blame! maximaliste (thème de base)** : noir mégastructure, textures et trames dessinées par le code (mégastructure en perspective derrière le rack, grain, lignes de balayage, acier hachuré, rivets), boutons à coins coupés, règles graduées, oscilloscope du master, bandeau défilant, écran de démarrage, câbles monochromes (modulation en rouge) et logo pixel art : un serpent-mégastructure enroulé en spirale. Le thème clair (bouton ◐) reste classique et épuré. Polices hébergées par le site lui-même (`fonts/`), plus de dépendance à Google Fonts.

**v3 — style mégastructure** : interface inspirée des interfaces de science-fiction post-apocalyptique (manga *Blame!*, jeu *NieR:Automata*) : papier gris-beige et encre (thème clair) ou noir et traits blancs (thème sombre), angles droits, étiquettes `//MONO_`, une seule couleur d’alerte rouge, titres en police Tektur. Nouveautés reprises de Modu Rand : **Banque** de racks prêts, **aller à la source** (clic droit), **MIDI learn**, câbles en couleurs sourdes ou **monochromes**.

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
- Les polices libres (Inter, IBM Plex Mono, Tektur, Silkscreen, UnifrakturCook) sont servies par le site lui-même depuis `fonts/` : rien n’est chargé depuis un autre serveur.

## 2. Utilisation locale (Rust natif)

Prérequis : [Rust](https://www.rust-lang.org/tools/install) stable (édition 2021). Aucune dépendance externe, aucun `npm`.

```bash
cargo run --release
```

Puis ouvrez **http://127.0.0.1:3000**.

- Variables facultatives : `MODULAWRECKED_HOST` (défaut `127.0.0.1`) et `MODULAWRECKED_PORT` (défaut `3000`).
- Le serveur local sert l’interface et rend l’audio avec le moteur natif (`POST /api/render`), plus rapide que le WebAssembly.
- `GET /api/health` renvoie `{"ok":true,"engine":"modulawrecked-rust","version":"4.0.0"}`.

Pour compiler soi-même le moteur Web et le site statique :

```bash
rustup target add wasm32-unknown-unknown
cargo build --release --lib --target wasm32-unknown-unknown
cp target/wasm32-unknown-unknown/release/modulawrecked.wasm engine.wasm
# Pour un site statique : index.html, style.css, app.js, engine.js, engine-worker.js, engine.wasm
```

`engine.wasm` n’est pas versionné : il est produit par la compilation ou par GitHub Actions.

## 3. Prise en main

L’écran reprend l’organisation d’un DAW modulaire : barre de transport en haut, barre de génération étiquetée (`//STYLE_`, `//GÉNÉRER_`, `//PARTIES_`), onglets de racks, grand rack câblé au centre, panneaux en bas (Séquenceur, Arrangeur, Mixeur, Câbles, Banque, Projet, Aide). Thème papier par défaut, thème noir avec le bouton ◐.

1. Choisissez un **style** parmi **24**, ou **Tous** (un style tiré au hasard à chaque fois), ou **Sans règles** (chaque partie pioche son caractère dans un style différent, tempo et sons tirés au hasard). Double-clic sur un style : nouveau rack tout de suite.
2. Appuyez sur **Aléatoire** (`R`) : un rack complet arrive, câblé et prêt à jouer. **Lire** (Espace) : les LED des modules clignotent, les vumètres bougent, les câbles de modulation s’animent.
3. **Variation** (`V`) garde le patch et les câbles, change les motifs A/B et quelques boutons. **Boutons aléatoires** (`K`) relance seulement les réglages. **Sons aléatoires** (`S`) change les modèles de son et leur timbre sans toucher aux motifs. **Annuler** (`Z` ou `Ctrl/Cmd+Z`, 40 étapes). **Effacer** vide tous les motifs et les câbles de modulation pour écrire à la main.
4. La ligne **Parties** ajoute ou retire Kick, Clap, Hat, Bass, Lead, Pad. Une partie retirée reste hors circuit aux prochains Aléatoire ; une partie ajoutée sans motif en reçoit un.
5. Tournez les boutons dans le rack (glisser verticalement, molette ou flèches, `Shift` pour les pas fins, **double-clic** : valeur par défaut). Une bulle affiche la valeur.
6. Dans le **Séquenceur** (ou directement sur la grille du module *multi seq*), cliquez les pas ; molette ou flèches sur une note pour changer sa hauteur ; `M` coupe, `S` solo, cadenas = verrou, ↻ = relancer la partie. Un pas BASS / LEAD actif + une touche du **Clavier** écrit la note.
7. Agencez les 8 mesures dans l’**Arrangeur**, réglez le **Mixeur**, puis exportez.

### Le rack

13 modules, chacun relié à une vraie fonction du moteur :

| Module | Rôle | Réglages |
| --- | --- | --- |
| **clock** | horloge, tempo et swing | BPM, SWING, RUN |
| **multi seq** | 6 pistes de 16 pas, motifs A/B | grille cliquable, A/B |
| **kick** | grosse caisse : 808, 909, rumble, hardkick | ◀ ▶ modèle, TUNE, DECAY, CLICK, DRIVE |
| **clap** | clap, snare, rim, tom | ◀ ▶ modèle, BODY, DECAY, TONE, NOISE |
| **hat** | metal, noise, ride, shaker | ◀ ▶ modèle, TUNE, DECAY, TONE, METAL |
| **bass** (module clair) | basse monophonique, écran LED de la note jouée | ◀ ▶ modèle, LP/BP/HP, CUTOFF, RESO, ENV MOD, DECAY, GATE, SAW/SQR/TRI/SIN (analog) ou TIMBRE |
| **lead** | lead monophonique | idem |
| **pad** | nappe d’accords, écran des accords : strings, organ, glass, vox, drone | ◀ ▶ modèle, CUTOFF, ATTACK, RELEASE, DETUNE, GATE, TIMBRE |
| **mix 6** | 6 tranches | niveau, panoramique, M, S, vumètre |
| **drive**, **tape delay**, **space**, **output** | bus master | DRIVE + CRUSH (bits et échantillonnage), départ delay (croche pointée ping-pong), réverbération, niveau + vumètre stéréo réel |

- Le titre de chaque module de voix suit son modèle (`//SUPERSAW_`, `//HARDKICK_`…). Les sept modèles de basse et de lead : **analog** (oscillateur et filtre résonant), **supersaw** (7 scies désaccordées), **FM** (2 opérateurs, rapport réglé par TIMBRE), **PWM** (deux carrés à largeur modulée), **fold** (wavefolder), **reese** (deux scies qui battent), **pluck** (corde pincée Karplus-Strong). Les modèles de nappe : **strings**, **organ** (tirettes, vibrato), **glass** (cloches FM), **vox** (formants A E I O U), **drone** (partiels qui dérivent).
- Les modules se **déplacent** en les glissant (la disposition est sauvegardée avec le rack). Le bouton ⊞ en bas à droite les remet en place.
- Outils en bas à droite : **sélection** / **main** (défilement), zoom −/+ (ou `Ctrl` + molette, `+`, `−`), **ajuster** (`0`).
- **Clic droit** sur un module : met en évidence ses câbles et les modules reliés. La barre **INFO** décrit chaque bouton, prise et câble au survol.
- Le vumètre de sortie et celui du master lisent le vrai signal joué ; les vumètres de tranche montrent l’activité de chaque voie (déclenchements, accent, niveau).

### Banque, source, MIDI learn

- **Banque** (bouton ou panneau) : 12 racks prêts, chacun un style et une graine fixes, donc toujours le même son. Un clic les charge dans le rack actif ; **Annuler** revient en arrière.
- **Aller à la source** : clic droit sur une voie du séquenceur, de l’arrangeur, du mixeur ou de la ligne Parties : le rack se centre sur le module, qui clignote. La bulle d’un câble a aussi un bouton **SRC**.
- **MIDI learn** (Chrome ou Edge sur ordinateur, Web MIDI) : activez-le, cliquez un bouton ou un fader, tournez un contrôle de votre appareil. Les liaisons sont gardées dans le navigateur. Non testé ici avec un vrai contrôleur.
- **Câbles COULEUR / MONO** (outils en bas à droite) : couleurs sourdes par voie, ou encre seule avec des motifs (plein, tirets, points) et la modulation en rouge.
- La densité du rack (★) compte les parties actives et les câbles de modulation ; la sphère filaire du module output tourne et grossit avec le niveau master réel.

### Raccourcis clavier

| Touche | Action |
| --- | --- |
| `Espace` | Lire / pause |
| `R` | Nouveau rack aléatoire (style choisi) |
| `V` | Variation du rack |
| `K` | Boutons aléatoires |
| `S` | Sons aléatoires |
| `Z` ou `Ctrl/Cmd+Z` | Annuler |
| `Ctrl/Cmd+S` | Exporter le mix WAV |
| `Suppr` / `Retour arrière` | Retirer le câble sélectionné |
| `Échap` | Annuler le câblage ou la sélection |
| `+` / `−` / `0` | Zoom avant / arrière / ajuster |

### Racks, mixage, projet

- **Racks en onglets** : jusqu’à **8** racks (`+` pour en créer un, `×` pour le fermer, avec **Rétablir** dans la notification). Chaque onglet garde son patch, son arrangement, son mixage et sa disposition, et affiche son style, son tempo et son volume master.
- **Verrouillage** : une partie verrouillée n’est plus modifiée par Aléatoire, Variation, Boutons aléatoires, Sons aléatoires, Effacer ni par sa relance.
- **Mixage** : volume (0 à 150 %) et panoramique pour chacune des 6 voies, bus FX (drive, delay, space, crush) et **MASTER**. Le mix, les stems et le MIDI reflètent ces réglages.
- **Projet** : la session est **sauvegardée automatiquement** dans le navigateur. **Exporter la session .JSON** / **Importer .JSON** (session complète ou rack seul ; les sessions 1.x s’ouvrent toujours).

## 4. Les câbles sont actifs

Le rack est entièrement câblé : horloge → séquenceur, gates et CV du séquenceur → voix, voix → mix, bus d’effets → sortie. Chaque câble a sa couleur, pend avec du mou et s’anime pendant la lecture.

- **Câbler** : glissez d’une prise à une autre (ou cliquez une prise puis la seconde). Les sorties sont sur fond sombre ; les prises compatibles clignotent.
- **Retirer** : cliquez un câble puis `Suppr` ou le **×** de la bulle, ou clic droit sur le câble.
- **ENV → MOD** (modulation, jusqu’à 12) : la sortie ENV d’une voie envoie son enveloppe d’activité (pas, accents, gate, motifs A/B réellement joués) vers l’entrée MOD d’une autre voie. Un module ne peut pas se moduler lui-même ; plusieurs sources sur la même entrée s’additionnent (plafond 1).
- **OUT → mix** : retirer ce câble met la voie hors circuit ; le rebrancher la remet.
- **G → TRIG** : retirer ce câble coupe la voie (mute) ; le rebrancher la rétablit.
- Horloge, CV et bus d’effets sont fixes : ils montrent le chemin réel du signal dans le moteur.

Effet réel des câbles de modulation dans le moteur Rust selon l’entrée MOD :

| Entrée MOD | Effet du câble |
| --- | --- |
| **acid**, **lead** | Ouvre le filtre passe-bas (jusqu’à +2,2 octaves au pic) et baisse le volume (jusqu’à 38 %). Exemple : `kick → acid`, `metal → lead`. |
| **chord** | Pompe / ducking : le volume est réduit jusqu’à 86 % au rythme de la source. Exemple classique : `kick → chord`. |
| **kick**, **clap**, **metal** | Hache le volume (réduction jusqu’à 72 %, 80 % et 82 %). |

Un rack neuf reçoit automatiquement 2 à 4 câbles de modulation choisis parmi les voies actives.

## 5. Arrangeur (8 mesures)

- Chaque ligne correspond à un module ; chaque colonne à une mesure.
- Chaque clip est coloré comme sa voie et montre ses 16 pas. Cliquez un clip pour faire défiler : **A** (motif principal) → **B** (variante, hachuré) → **·** (vide sur cette mesure) → **A**.
- La ligne **Fondus** ajoute un fondu / liaison à l’entrée de la mesure cliquée (`≈` activé, `·` coupé).
- Le motif **B** se modifie dans le séquenceur : utilisez le sélecteur **MOTIF A / B** en haut du séquenceur. Les deux motifs ont leurs propres 16 pas, notes, accents, slides, charley ouvert et accords de nappe.
- La ligne **Filtre** est une automation par mesure (0 à 100), dessinée comme une courbe : glissez ses points (ou flèches haut/bas). Elle ouvre ou ferme le filtre des voies **acid**, **lead** et **chord** (de −1,2 à +1,2 octave environ). 50 = réglage nominal.
- Une tête de lecture parcourt l’arrangement pendant la lecture ; la mesure en cours est mise en évidence.
- Un rack neuf reçoit une disposition, une courbe de filtre et parfois des fondus adaptés au style. **VARIATION** conserve l’arrangement, les câbles, l’automation et les fondus ; **ALÉATOIRE** régénère tout sauf les parties verrouillées.
- Réactiver une partie (ligne Parties, câble OUT → mix ou clic sur un clip) réactive ses mesures si elles étaient toutes vides et lui donne un motif si elle n’en avait pas.

## 6. Exports

### Mix WAV

Bouton **WAV** de la barre du haut, **Mix .WAV** dans Projet, le bouton rond d’enregistrement ou `Ctrl/Cmd+S` : WAV PCM stéréo 44,1 kHz, **24 bits**, 8 mesures + 1,6 s de queue, fondu de sortie, normalisé à une crête de 0,9 × MASTER. Nom : `modulawrecked-<style>-<seed>.wav`. L’export concerne le **rack actif**.

### Stems

Bouton **Stems** (ou **Stems .ZIP** dans Projet) : 6 fichiers WAV 24 bits, même durée et même alignement que le mix :

`01-kick.wav`, `02-clap.wav`, `03-hat.wav`, `04-bass.wav`, `05-lead.wav`, `06-pad.wav`

- Chaque stem est la partie seule, avec son volume, son panoramique, ses départs delay/réverbération, sa modulation par câbles, les fondus et l’automation de filtre de l’arrangeur.
- Le master (saturation douce) est appliqué, mais **pas la normalisation du mix** : les niveaux relatifs entre stems sont conservés. Chaque stem n’est réduit que s’il dépasse 0,98 de crête.
- Une partie inactive, coupée ou muette produit un stem silencieux (ce qui préserve l’alignement et permet de réimporter les 6 pistes telles quelles).
- Le ZIP n’est pas compressé (WAV déjà volumineux) : comptez environ 25 Mo pour 8 mesures à 128 BPM. La somme des stems suit le mix, aux différences près de la saturation non linéaire du master.

### MIDI

Bouton **MIDI** (ou **MIDI .MID** dans Projet) : fichier Standard MIDI File format 1, 480 PPQ, 7 pistes :

- piste 0 : nom, tempo (BPM courant), signature 4/4 ;
- pistes 1 à 6 : KICK, CLAP, HAT (canal 10, notes GM 36 / 39 / 42 ou 46), BASS (canal 1, programme 38), LEAD (canal 2, programme 80), PAD (canal 3, programme 89, accords complets) ;
- les motifs A/B, les mesures vides, les parties coupées ou muettes et le swing sont respectés ;
- l’automation de filtre est écrite en **CC74** au début de chaque mesure sur BASS, LEAD et PAD ;
- le volume et le panoramique du mixage sont écrits en **CC7** et **CC10** sur BASS, LEAD et PAD ; le volume des percussions est appliqué à la vélocité ;
- la durée des notes suit les réglages de gate, le clap et le kick utilisent des durées courtes.

Les programmes sont des suggestions General MIDI : à remplacer par vos instruments dans votre DAW. Les fondus ne sont pas traduits en MIDI (seuls le mix et les stems les appliquent).

### Projet JSON

**Exporter la session .JSON** télécharge la session complète (jusqu’à 8 racks, onglet actif, disposition des modules) dans `modulawrecked-<style>-<seed>-session.json`. **Importer .JSON** accepte ce format ou un fichier d’un seul rack. La session est aussi conservée automatiquement dans le stockage local du navigateur (clé `modulawrecked-session-v2`).

## 7. Comment c’est construit

```
.
├── .github/workflows/pages.yml   # compile le wasm + déploie GitHub Pages
├── Cargo.toml / Cargo.lock
├── LICENSE                      # MIT
├── LICENSES/                    # licences OFL des polices
├── fonts/                       # polices WOFF2 auto-hébergées
├── src/
│   ├── lib.rs                   # bibliothèque + API WebAssembly exportée
│   ├── main.rs                  # serveur HTTP local (Rust std uniquement)
│   ├── synth.rs                 # synthèse, câbles, arrangement, mixage, stems, WAV
│   └── json.rs                  # analyseur JSON minimal
├── index.html
├── style.css
├── app.js                       # générateurs, rack (modules, câbles, zoom), séquenceur, arrangeur, mixeur, MIDI/ZIP, session, lecture Web Audio
├── engine.js                    # client moteur : API locale ou WebAssembly dans un Web Worker
├── engine-worker.js             # worker de rendu WebAssembly (hors fil principal)
└── engine.wasm                  # généré (non versionné)
```

- **Rust sans dépendance** : serveur TCP/HTTP maison, parseur JSON maison, synthèse hors ligne. WebAssembly sans `wasm-bindgen` : quelques fonctions exportées (`mw_alloc`, `mw_render`, etc.) et un wrapper JS minimal.
- **Synthèse** : oscillateurs à bande limitée (PolyBLEP), filtre d’état variable (TPT SVF) passe-bas, passe-bande ou passe-haut, enveloppes, boîte à rythmes à 4 modèles par voix, 7 modèles de voix mono (supersaw 7 voix, FM 2 opérateurs, PWM, wavefolder, reese, Karplus-Strong), 5 modèles de nappe (scies, orgue additif, cloches FM, formants, partiels dérivants), delay ping-pong croche pointée, réverbération de Schroeder, saturation douce, réduction de bits et d’échantillonnage. Les niveaux de chaque modèle sont égalisés par mesure RMS.
- **Câbles** : enveloppes calculées mesure par mesure d’après les motifs A/B et les accents ; modulation appliquée dans les voix (BASS/LEAD) ou en sortie de partie (KICK, CLAP, HAT, PAD).
- **Mixage** : gain et panoramique par partie, master global, fondus par mesure, départs delay/réverbération, saturation douce, normalisation du mix ou niveaux relatifs des stems.
- **Export** : WAV 24 bits écrit à la main ; ZIP « store » et MIDI écrits en JavaScript, sans bibliothèque.
- **Lecture continue** : le WAV rendu est décodé en `AudioBuffer` (lecteur PCM 24 bits maison) et joué par Web Audio. Les boucles sont programmées à l’avance (corps + queue qui se chevauche). Quand un nouveau rendu arrive, l’ancien son et le nouveau se croisent sur 45 ms à la même position musicale (ou à la même fraction de boucle si le tempo ou le nombre de mesures change). Les rendus rapides sont regroupés : seul le dernier état est rendu, sans jamais interrompre le son.
- **Interface** : HTML/CSS/JS natif, sans framework ni image. Rack sur grille avec zoom et défilement, modules en HTML, boutons rotatifs, câbles et icônes en SVG (courbes de Bézier avec du mou), thèmes clair et sombre en variables CSS. Polices Inter, IBM Plex Mono, Tektur, Silkscreen et UnifrakturCook sous licence SIL Open Font License (voir `LICENSES/`), auto-hébergées dans `fonts/`.
- **Session** : 8 racks en onglets, sauvegarde automatique `localStorage` (préférences d’affichage dans `modulawrecked-ui`), export/import JSON, clavier d’écoute Web Audio.

### API locale

`POST /api/render` accepte un JSON de rack :

```json
{
  "bpm": 128, "bars": 8, "swing": 0.1, "seed": 20261215,
  "fx": { "drive": 0.34, "delay": 0.2, "space": 0.2, "crush": 0.0, "master": 1.0 },
  "parts": [{ "id": "kick", "enabled": true, "root": 36, "gain": 1.0, "pan": 0.0, "params": {}, "steps": [], "steps_b": [] }],
  "clips": { "kick": [1, 1, 1, 1, 1, 1, 1, 2] },
  "cables": [[0, 3], [0, 5]],
  "automation": [0.3, 0.45, 0.6, 0.7, 0.65, 0.55, 0.7, 0.8],
  "fades": [0, 0, 0, 0, 1, 0, 0, 0],
  "stem": "kick"
}
```

`parts` contient jusqu’à 8 entrées parmi `kick`, `clap`, `hat`, `bass`, `lead`, `pad` (16 pas chacune dans `steps` et `steps_b`). `clips` vaut 0 (vide), 1 (motif A) ou 2 (motif B). `cables` est une liste de paires `[sortie, entrée]` en indices 0..5 (`kick, clap, hat, bass, lead, pad`). `gain` par partie va de 0 à 2 (défaut 1), `pan` de −1 à 1 (défaut 0). `fades` : 8 valeurs 0/1 (fondu à l’entrée de chaque mesure). `fx.master` va de 0 à 1 (défaut 1), `fx.crush` de 0 à 1 (défaut 0). Dans `params`, `model` choisit le modèle de son (0 = son d’origine), `color` le TIMBRE (0 à 1, défaut 0,5), `ftype` le filtre de BASS / LEAD (0 passe-bas, 1 passe-bande, 2 passe-haut) et `wave` l’onde du modèle analog (0 scie, 1 carré, 2 triangle, 3 sinus). `stem` est facultatif (`kick`…`pad`) ; sans lui, la réponse est le mix complet. Réponse : `audio/wav` (24 bits, stéréo, 44,1 kHz). Erreur de JSON ou de rack : HTTP 400.

## 8. Limites et points vérifiés

- **Écoute** : l’équilibre sonore a été réglé par calculs et mesures (crêtes, niveaux RMS de chaque modèle, enveloppes), pas validé à l’oreille au casque dans cet environnement. Les stems et le mix sont déterministes pour un même JSON.
- **Navigateurs testés** : Chrome (desktop 1440 px et mobile 390 px, thèmes clair et sombre), avec le moteur Rust local. Safari, Firefox, iOS et Android réels n’ont pas été testés ici.
- **Compilation** : Linux x86_64 (native et WebAssembly) vérifiée. Windows et macOS n’ont pas été compilés ici ; le code n’utilise que la bibliothèque standard Rust.
- **Périmètre** : 8 mesures de 16 pas, 6 voies, 13 modules fixes, 24 styles + Tous + Sans règles, 8 racks (joués un à la fois), jusqu’à 12 câbles de modulation. Les autres câbles (horloge, CV, bus) sont fixes. Pas de VST3/AU, pas d’entrée MIDI matérielle ni de MIDI learn, pas de pistes audio, pas de marché communautaire, automation limitée au filtre et aux fondus, pas de chargement d’échantillons.
- **Version en ligne** : nécessite Internet pour charger la page et le WebAssembly (les polices sont servies par le site) ; le rendu WebAssembly prend environ 1 seconde pour 8 mesures sur un ordinateur récent, dans un Web Worker : l’interface et la lecture restent fluides, et le nouveau son arrive par fondu enchaîné. La sauvegarde automatique est locale au navigateur (pas de synchronisation entre appareils) ; utilisez **EXPORT / IMPORT .JSON** pour transférer une session.
- **Continuité de lecture** : vérifiée dans Chromium en mesurant la position de lecture pendant des modifications (pas, boutons, câbles, tempo, style, variation, annuler, clavier, changement de rack) : la lecture ne s’arrête jamais et les sources se chevauchent pendant le fondu. Le rendu audio n’a pas été écouté au casque dans cet environnement.
- **MIDI** : les banques GM varient selon les synthétiseurs ; le CC74 n’est pas reconnu par tous les instruments.

## 9. Licence

Code sous licence **MIT** (voir `LICENSE`). Polices sous **SIL OFL 1.1** (voir `LICENSES/`). Modu Rand et les éventuelles marques citées appartiennent à leurs propriétaires respectifs ; ModulaWrecked est un projet indépendant.
