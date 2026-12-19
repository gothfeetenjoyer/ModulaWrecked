# ModulaWrecked — résumé complet du projet (pour reprendre dans un autre chat)

Dernière mise à jour : 19 décembre 2026 — version **1.3.0**.

- **Site en ligne (PC et téléphone) :** https://gothfeetenjoyer.github.io/ModulaWrecked/
- **Dépôt public :** https://github.com/gothfeetenjoyer/ModulaWrecked (branche `main`, compte GitHub `gothfeetenjoyer`)
- **Licence :** code MIT (`LICENSE`), polices sous SIL OFL 1.1 (`LICENSES/`).
- **Projet indépendant**, non affilié à Modu Rand. Aucun code, aucune image et aucune identité visuelle de Modu Rand ne sont réutilisés.

---

## 1. Origine et demandes de l’utilisateur (chronologie)

1. **15 déc. 13:09** — « En te basant sur https://modurand.com/ et leurs vidéos Instagram (instagram.com/modu_rand/), crée un knock-off de Modu Rand qui me permet de faire la même chose. Le mieux serait une appli locale programmée en Rust, mais propose autre chose si mieux. Esthétique très épurée, images libres de droit si besoin — **PAS D’IMAGE GÉNÉRÉE PAR IA**. »
2. **15 déc. 13:20** — « Ne repars pas de 0, va chercher des synthés sur GitHub pour t’aider (https://github.com/search?q=%2Fsynth&type=repositories). Esthétique **tout en noir et blanc**, inspos jointes, pas besoin de modules compliqués, ne pas respecter les inspos à la lettre. »
3. **15 déc. 14:06 / 14:08** — « Il faut que ça tourne sur un dépôt GitHub (mon GitHub est connecté) et soit hébergé dessus pour y accéder de partout (téléphone, PC). Le nom sera **ModulaWrecked (open source alternative to Modu Rand)**. Continue le développement : **les câbles doivent marcher, l’arrangeur, les stems + MIDI**. »
4. **15 déc. 14:59** — « Les fils de connexion ne se voient pas très bien. Continue le développement esthétique (comme les screens, un peu plus tech bizarre, nouvelles ère). S’il en reste, ajoute des options que Modu Rand a et pas ModulaWrecked. »
5. **16 déc. 18:50** — « Ça ne marche pas très bien : **ça se coupe quand je fais des changements**, ce n’est pas normal, trouve une solution même si c’est tout réécrire dans un autre langage pour que ce soit plus fluide. Chaque modification coupe tout. Aussi beaucoup de problèmes de design avec des éléments mal placés, va regarder, prends des captures, optimise, puis ship sur mon GitHub. »
6. **16 déc. 19:32** — « **Les câbles qui relient passent en dessous**, c’est le seul problème que j’ai, règle-le. » (capture mobile : câbles masqués sous les cartes de modules)
7. **19 déc. 02:05** — Demande de ce résumé exhaustif.

---

## 2. Ce que fait ModulaWrecked aujourd’hui (v1.3.0)

Générateur de racks modulaires aléatoires jouable dans le navigateur (et en local avec Rust natif) :

- **6 modules/parties :** KICK, CLAP, HAT, BASS, LEAD, PAD, chacun avec 4 boutons réglables (glisser vertical, molette, flèches, `Shift` pour les pas fins).
- **24 styles :** Techno, Acid, Electro, House, Breaks, Dub, Ambient, IDM, Trance, Industrial, Garage, Downtempo, Hard Techno, Schranz, Psytrance, Jungle, Drum & Bass, Footwork, Grime, Detroit, Chicago, Italo, Synthwave, EBM.
- **Génération / édition :**
  - `ALÉATOIRE` (`R`) : nouveau rack dans le style courant (seed unique).
  - `VARIATION` (`V`) : garde patch, câbles, arrangement, automation, fondus ; change motifs A/B et quelques boutons.
  - `BOUTONS` (`K`) : relance seulement les réglages.
  - `ANNULER` (`Z` ou `Ctrl/Cmd+Z`) : 40 étapes.
  - **Verrouillage (`L`)** par partie : protège une partie de ALÉATOIRE / VARIATION / BOUTONS et de sa relance `↻`.
- **Séquenceur :** 16 pas par motif, **motifs A et B** (sélecteur MOTIF A / B), notes, accents, slides, charley ouvert, accords de nappe ; mute `M`, solo `S`, lock `L` ; clic sur pas pour activer/couper ; molette/flèches pour la hauteur.
- **Clavier d’écriture :** 2 octaves (24 touches) avec écoute Web Audio ; règle la hauteur d’un pas BASS ou LEAD actif.
- **Câbles actifs :** chaque module a une entrée `IN` et une sortie `OUT` en bas de carte ; clic `OUT` puis `IN` (ou inverse) pour câbler ; recliquer annule ; retrait via le même trajet ou `×` dans la liste CÂBLAGES ; pas d’auto-câblage ; max 12 câbles ; plusieurs sources possibles vers une même entrée (enveloppes additionnées, plafonnées à 1). Un câble transporte l’enveloppe d’activité de la source (issue des pas, accents et gate, sur les motifs A/B joués).
  - Effets réels par entrée : BASS/LEAD → ouvre le filtre passe-bas (+2,2 oct. max) et baisse le volume (jusqu’à 38 %) ; PAD → ducking jusqu’à 86 % ; KICK/CLAP/HAT → hache le volume (72 / 80 / 82 %).
  - Un rack neuf reçoit automatiquement 2 à 4 câbles.
  - Affichage : gaine noire épaisse, âme claire, connecteurs, étiquettes numérotées dans la gouttière basse, flux animé en lecture, surbrillance au clic droit sur un module et depuis la liste CÂBLAGES, aide dans la barre INFO.
- **Arrangeur 8 mesures :** par module × mesure : `A` → `B` → `·` (muet) → `A` ; ligne **FILTRE** (automation 0–100 par mesure, −1,2 à +1,2 oct. sur BASS/LEAD/PAD, 50 = nominal) ; ligne **FONDU** (`≈` = fondu sortant 0,16 s sur la mesure précédente + montée 0,32 s sur la mesure marquée) ; mesure en cours surlignée.
- **Mixage :** volume (0–150 %) et panoramique (G/C/D) par voie + **MASTER** global (0–100 %).
- **Effets :** DRIVE, DELAY (ping-pong croche pointée), ESPACE (réverbération Schroeder), MASTER.
- **Racks en onglets :** 4 racks (`R01`–`R04`) avec patch, arrangement et mixage indépendants.
- **Session :** sauvegarde automatique navigateur (`localStorage`, clé `modulawrecked-session-v2`), **EXPORT .JSON** / **IMPORT .JSON** (session 4 racks ou rack unique).
- **Exports :**
  - **WAV** mix stéréo 44,1 kHz **24 bits**, 8 mesures + 1,6 s de queue, fondu de sortie, normalisé à 0,9 × MASTER ; nom `modulawrecked-<style>-<seed>.wav` ; rack actif seulement.
  - **STEMS .ZIP** : 6 WAV 24 bits alignés (`01-kick.wav` … `06-pad.wav`), avec volume/pan/départs FX/câbles/fondus/automation, master appliqué mais pas la normalisation du mix (chaque stem écrêté à 0,98 max) ; ZIP non compressé (~25 Mo pour 8 mesures à 128 BPM).
  - **MIDI .MID** : SMF format 1, 480 PPQ, 7 pistes (tempo/signature ; percussions canal 10 notes GM 36/39/42-46 ; BASS canal 1 prog 38 ; LEAD canal 2 prog 80 ; PAD canal 3 prog 89 accords) ; motifs A/B, mesures vides, mutes, swing respectés ; automation filtre en CC74 ; volume/pan en CC7/CC10 ; durée selon gate. Les fondus ne sont pas traduits en MIDI.
- **Raccourcis :** `Espace` lire/pause, `R`, `V`, `K`, `Z`/`Ctrl/Cmd+Z`, `Ctrl/Cmd+S` export WAV.
- **Lecture continue (v1.3.0, le gros correctif) :**
  - Le **même moteur Rust** est compilé en **WebAssembly** (`engine.wasm`) et exécuté dans un **Web Worker** (`engine-worker.js`) → l’interface reste fluide.
  - Le son est joué par **Web Audio** : le WAV rendu est décodé en `AudioBuffer` (lecteur PCM 24 bits maison). Les boucles sont programmées à l’avance (corps + queue qui se chevauche).
  - À chaque nouveau rendu, l’ancien et le nouveau son se **fondent enchaîné sur 45 ms**, à la même position musicale (ou même fraction de boucle si tempo/nombre de mesures change). Les rendus rapides sont **regroupés** (coalescés) : seul le dernier état est rendu.
  - Modifier un pas, un bouton, un câble, le tempo, le style, faire VARIATION / ANNULER / changer de rack **ne coupe jamais la lecture** (vérifié par tests : 9 modifications successives sans coupure).
  - `engine.js` gère le choix local/Web : API locale `POST /api/render` en mode natif, sinon WASM dans le worker. Objet de test exposé : `window.__modulaWrecked` (`getPlaybackInfo`, `isPlaying`, `getAudio`, `performRender`, `addOrRemoveCable`, `getBlobSize`, `isRendering`, `getEngineMode`).

---

## 3. Architecture et fichiers

```
.
├── .github/workflows/pages.yml   # compile le WASM + déploie GitHub Pages
├── Cargo.toml / Cargo.lock       # v1.3.0, zéro dépendance externe
├── LICENSE                       # MIT
├── LICENSES/                     # OFL Archivo, Archivo Black, IBM Plex Mono
├── .nojekyll
├── src/
│   ├── lib.rs                    # API WebAssembly exportée (mw_alloc, mw_render…)
│   ├── main.rs                   # serveur HTTP local (std seulement), /api/render, /api/health
│   ├── synth.rs                  # synthèse, câbles, arrangement, mixage, stems, WAV 24 bits
│   └── json.rs                   # parseur JSON minimal maison
├── index.html                    # interface (304 lignes), charge style.css?v=131 et app.js?v=131
├── style.css                     # styles noir/blanc technique (2 903 lignes)
├── app.js                        # interface, générateurs, arrangeur, câbles, MIDI/ZIP, session, lecture Web Audio (3 358 lignes)
├── engine.js                     # client moteur (API locale ou WASM worker) (155 lignes)
├── engine-worker.js              # worker de rendu WASM (59 lignes)
├── engine.wasm                   # généré, NON versionné (gitignoré)
├── README.md                     # documentation complète en français
├── files/                        # livrables du projet (voir §7)
└── lawrecked/                    # copie de travail temporaire (utilisée pour fabriquer le ZIP), à ignorer
```

- **Rust sans dépendance** : serveur TCP/HTTP maison, parseur JSON maison, synthèse hors ligne ; WASM sans `wasm-bindgen`.
- **Synthèse** : oscillateurs PolyBLEP, filtre TPT SVF, enveloppes, kick/clap/hat, basse et lead mono, nappe multi-oscillateurs détunés, delay ping-pong, réverbération Schroeder, saturation douce.
- **Interface** : HTML/CSS/JS natif, aucun framework, aucune image, aucun canvas (SVG + CSS seulement). Polices Google Fonts (Archivo, Archivo Black, IBM Plex Mono) avec polices de secours.
- **API locale :** `POST /api/render` (JSON de rack, réponse WAV `audio/wav` ou 400) ; `GET /api/health` → `{"ok":true,"engine":"modulawrecked-rust","version":"1.3.0"}`. `MODULAWRECKED_HOST` / `MODULAWRECKED_PORT` (défaut 127.0.0.1:3000).
- **Attention :** `src/main.rs` embarque `app.js` et `style.css` à la compilation (`include_bytes!`). Après modification de l’interface, il faut **recompiler** pour que la version native serve les nouveaux fichiers. `read_request` ignore la query string (`?v=131`).

### Commandes utiles

```bash
# Local natif
cargo run --release                     # http://127.0.0.1:3000

# Build WASM + binaire
export PATH="$HOME/.cargo/bin:$PATH"
rustup target add wasm32-unknown-unknown
cargo build --release --lib --target wasm32-unknown-unknown
cp target/wasm32-unknown-unknown/release/modulawrecked.wasm ./engine.wasm
cargo build --release --bin modulawrecked

# Archive ZIP des sources (depuis un dossier staging contenant modulawrecked/)
zip -q -r -X -D files/modulawrecked-source.zip modulawrecked   # -D : pas d’entrées de dossier
```

---

## 4. Histoire des versions et commits GitHub

Le dépôt public est la référence pour le site hébergé. Le dépôt git local de cet espace de travail (branche `freebuff/620669287ff136cef4ccef37`) n’a **pas de remote** ; il ne contient que `25307f8 Import cloud project files` et `86756bb Initial cloud project`. Les mises à jour GitHub ont été faites via l’intégration GitHub (`GITHUB_COMMIT_MULTIPLE_FILES`, `GITHUB_GET_REPOSITORY_CONTENT`) pour les petits fichiers et via une archive + workflow temporaire pour les gros (voir §5).

Commits sur `main` (du plus récent au plus ancien) :

| Commit | Date (UTC) | Message |
| --- | --- | --- |
| `70af1a6cfb` | 16/12 19:38 | Remove temporary sync workflow |
| `bab834bff4` | 16/12 19:38 | Route cables above modules through grid corridors |
| `85f4d0d4eb` | 16/12 19:38 | Use direct archive URL for sync |
| `af9d046799` | 16/12 19:37 | Temp sync workflow for cable routing fix |
| `80a0ae41f0` | 16/12 19:13 | v1.3.0 : deploiement du worker de rendu + nettoyage workflow temporaire |
| `de5890a951` | 16/12 19:12 | v1.3.0 : lecture continue sans coupure, cables en bus, interface optimisee |
| `61fcd3cfa7` | 16/12 19:12 | Temporaire : archive v1.3.0 sans workflow |
| `4c1e73ef5a` | 16/12 19:10 | Temporaire : lien direct archive v1.3.0 |
| `321ea4a7ef` | 16/12 19:09 | Temporaire : synchronisation v1.3.0 |
| `0ba2e16fa7` | 15/12 15:32 | Suppression du workflow temporaire d’assemblage (v1.2.0 en place) |
| `783bdf817d` | 15/12 15:30 | ModulaWrecked v1.2.0 — câbles lisibles, style technique, 24 styles, mixage, fondus, 4 racks, session, clavier |
| `761578ef00` | 15/12 15:29 | Ajout du workflow temporaire d’assemblage des sources v1.2.0 |
| `0bbe547519` | 15/12 14:53 | Remove temporary assembly workflow; deploy site |
| `738d0519e7` | 15/12 14:52 | Assemble app.js from temporary parts |
| `82d37ff8c6` | 15/12 14:52 | Add app.js part 3 and temporary assembly workflow |
| `25651fa8c1` | 15/12 14:51 | Add app.js part 2 (temporary assembly) |
| `5b9cc4db15` | 15/12 14:49 | Add app.js part 1 (temporary assembly) |
| `7c38d29abf` | 15/12 14:45 | Write French README: online use, cables, arranger, stems, MIDI, limits |
| `db1c4cc349` | 15/12 14:44 | Add Rust synthesis engine with cables, arranger, automation and stems |
| `59da15da1f` | 15/12 14:43 | Add black-and-white poster stylesheet |
| `1dc7453919` | 15/12 14:41 | Add HTML interface, local server, JSON parser and font licenses |
| `d30d7efaf0` | 15/12 14:39 | Add Rust engine, web engine wrapper and Pages workflow |
| `33fabe6642` | 15/12 14:38 | Initial commit |

Résumé par version :
- **v1.0 / v1.1 (15 déc.)** : première version complète — moteur Rust, 6 modules, générateur aléatoire, câbles actifs, arrangeur 8 mesures, stems, MIDI, WAV 24 bits, design noir et blanc, hébergement GitHub Pages + workflow de build WASM.
- **v1.2.0 (15 déc.)** : refonte esthétique « technique » (câbles plus lisibles, étiquettes, gouttière), ajout des options façon Modu Rand : 24 styles, motifs A/B, automation de filtre, mixage (volume/pan/master), fondus dans l’arrangeur, 4 racks en onglets, session sauvegardée + export/import JSON, clavier d’écoute, verrouillage des parties, barre INFO, aide au clic droit, surbrillance des câbles.
- **v1.3.0 (16 déc.)** : refonte de la lecture pour qu’elle **ne coupe plus jamais** (Web Audio + fondu 45 ms à position conservée + rendus coalescés + worker WASM), câbles routés dans un bus dédié sous les cartes, optimisations d’interface ; puis correctif des câbles **au-dessus des modules** (commit `bab834bff4`).

---

## 5. Déploiement et mises à jour GitHub (à connaître pour continuer)

- **Hébergement :** GitHub Pages. Le workflow `.github/workflows/pages.yml` se déclenche à chaque `push` sur `main` (ou manuellement) : installe Rust + cible `wasm32-unknown-unknown`, compile `engine.wasm`, copie `index.html`, `style.css`, `app.js`, `engine.js`, `engine-worker.js`, `engine.wasm`, `.nojekyll` dans `_site/`, puis déploie. Il n’y a **qu’un seul workflow** dans le dépôt (tous les workflows temporaires ont été supprimés).
- **`engine.wasm` n’est pas versionné** (dans `.gitignore`), il est produit par GitHub Actions (et en local par `cargo build`).
- **Cache navigateur :** `index.html` charge `style.css?v=131` et `app.js?v=131`. À chaque modification visible de l’interface, **incrémenter ce numéro** (par ex. `v=132`) pour forcer le rechargement sur GitHub Pages.
- **Méthode utilisée pour envoyer de gros fichiers :** l’intégration GitHub ne permet pas facilement de pousser un fichier de 140 Ko (`app.js`) en une fois ; la méthode qui a marché :
  1. créer l’archive `.tar.xz` des fichiers modifiés, l’envoyer sur tmpfiles.org et récupérer le **lien direct** (`https://tmpfiles.org/dl/<id>/<nom>.tar.xz` ; l’URL `tmpfiles.org/<id>/...` renvoie une page HTML) ;
  2. ajouter un workflow temporaire `sync.yml` (`on: push: paths: [sync.trigger]`, `permissions: contents: write`) qui lit l’URL dans `sync.trigger`, extrait l’archive et copie les fichiers puis commit + push ;
  3. déclencher en poussant `sync.trigger` avec l’URL ;
  4. supprimer `sync.yml` et `sync.trigger` (le workflow ne peut pas modifier `.github/workflows` lui-même) — de préférence supprimer le workflow temporaire via l’intégration GitHub ou un commit séparé ;
  5. vérifier que le workflow Pages du commit final est `success`, puis comparer les sha256 des fichiers hébergés et locaux.
  - L’archive ne doit **pas** contenir `.github/workflows`.
  - L’URL tmpfiles utilisée pour le dernier correctif est temporaire (expirée depuis) ; il faudra en créer une nouvelle si besoin.
  - Alternative plus simple dans un autre chat : cloner le dépôt, modifier, commit + push directement (le compte `gothfeetenjoyer` / intégration `github_lour-bundle` est connecté).
- **Dernier état déployé :** `70af1a6cfbb43fe17661cb5f98020bb12e8243e9` (contenu = `bab834bff4` + suppression du workflow temporaire). Le workflow Pages pour ce commit est passé en `success`. Fichiers hébergés identiques aux fichiers locaux (sha256 vérifié pour `index.html`, `style.css`, `app.js`). `README.md` du dépôt (`raw.githubusercontent.com`) identique au local ; `README.md` sous Pages renvoie 404 (non publié par `pages.yml`, c’est normal).

---

## 6. Dernier correctif (câbles au-dessus des modules) — détail technique

Problème signalé : sur mobile notamment, les câbles passaient sous les cartes de modules et étaient partiellement masqués.

Solution appliquée (`app.js`, `style.css`, `index.html`, `README.md`) :
- `drawCables()` réécrit :
  - Câbles dessinés **au-dessus des modules** : `.cables { z-index: 4 }`, prises `.cables-top { z-index: 6 }` (les cartes restent en dessous).
  - Routage **par couloirs** : les câbles descendent de la prise, circulent dans les espaces entre colonnes (`colGapX`) et entre rangées (`rowGapY`), puis dans le **bus/gouttière basse** sous la dernière rangée, et remontent vers la prise d’entrée. Ils ne traversent jamais le corps des cartes (seulement le bas des cartes au niveau des prises, profondeur mesurée max ≈ 25 px).
  - Trajet arrondi : `roundedCablePath(points, 9)` ; raccourci quand source et cible partagent la même rangée et le même couloir.
  - Grilles multi-lignes : `column-gap: 14px; row-gap: 18px` (≤ 1020 px et ≤ 640 px) pour laisser passer les câbles.
  - Conteneur SVG `#cables-top` ajouté dans `index.html`.
- Vérifications : Playwright Chromium headless sur desktop 1440 (6 colonnes), tablette 820 (3 colonnes), mobile 390 (2 colonnes) : câbles visibles au-dessus, `maxInsideFoot` ≈ 25 / 25 / 23,5 px (uniquement zone prises), 0 erreur JS, pas de débordement horizontal (`scrollW == innerW`), `node --check app.js` OK.
- Contrôle sur le site hébergé : mode WASM, câbles présents (3 sur desktop, 4 sur mobile), z-index 4, `maxFoot` 25 / 23,5, 0 erreur.

---

## 7. Fichiers livrés dans `files/`

| Fichier | Contenu |
| --- | --- |
| `README.md` | Copie de la documentation complète v1.3.0 (identique au `README.md` local et à celui du dépôt). |
| `RESUME-PROJET.md` | Ce résumé de reprise. |
| `modulawrecked-source.zip` | Archive v1.3.0 des sources (20 entrées, 138 623 octets) : `Cargo.toml`, `Cargo.lock`, `LICENSE`, `LICENSES/*`, `README.md`, `.gitignore`, `.nojekyll`, `.github/workflows/pages.yml`, `src/*`, `index.html`, `style.css`, `app.js`, `engine.js`, `engine-worker.js`. Test `unzip -t` OK, fichiers identiques aux sources locales. |
| `apercu-desktop.png` | Capture d’écran page entière desktop 1440 px, statut PRÊT, nouveau rendu des câbles. |
| `apercu-mobile.png` | Capture d’écran page entière mobile 390 px, statut PRÊT, nouveau rendu des câbles. |
| `demo-modulawrecked.wav` | Démo audio générée (v1, 4,2 Mo). |
| `demo-patch-noir.wav`, `patch-noir-source.zip` | Ancienne démo / sources intermédiaires (historique, pas la version finale). |
| `DIGITALIS…jpg`, `IP AXIS…jpg`, `9411820…jpg`, `téléchargement (7/8/9).jpg` | Images d’inspiration fournies par l’utilisateur (esthétique noir/blanc, UI technique). |

---

## 8. Vérifications faites et limites connues

Vérifié :
- Compilation native Rust et WASM, tests de continuité de lecture (9 modifications successives sans coupure), 24 styles, exports WAV / MIDI / ZIP / JSON, mode API locale, `node --check app.js`, `curl` sur le site hébergé, captures Playwright (desktop / tablette / mobile), cohérence sha256 local ↔ Pages.

Non vérifié / limites (à dire honnêtement si on reprend) :
- **Écoute réelle au casque** : l’équilibre sonore a été réglé par calculs/mesures (crêtes, niveaux, enveloppes), pas validé à l’oreille dans l’environnement de développement.
- **Navigateurs** : testé seulement en Chromium headless (desktop 1440 et mobile 390, plus contrôle de mise en page 320–1440). Safari, Firefox, iOS et Android réels non testés.
- **Compilation** : Linux x86_64 uniquement (natif + WASM) ; Windows et macOS non testés (code std uniquement, donc portable en principe).
- **Périmètre** : 8 mesures de 16 pas, 6 parties, 24 styles, 4 racks, 12 câbles max. Pas de VST3/AU, pas d’entrée MIDI matérielle ni MIDI learn, pas de pistes audio, pas de marché communautaire, automation limitée au filtre et aux fondus, pas de chargement d’échantillons.
- **En ligne** : nécessite Internet (page, WASM, polices Google Fonts) ; rendu WASM ~1 s pour 8 mesures dans un Web Worker ; sauvegarde locale au navigateur uniquement (pas de synchro entre appareils — utiliser export/import JSON).
- **MIDI** : banques GM variables selon les synthés ; CC74 non reconnu par tous les instruments ; fondus non traduits en MIDI.
- **Stems** : la somme des stems suit le mix à quelques différences près (saturation non linéaire du master) ; ZIP non compressé (~25 Mo).

---

## 9. Comment continuer dans un autre chat

- **Point de départ :** ouvrir le dépôt https://github.com/gothfeetenjoyer/ModulaWrecked et le lire (ou utiliser la copie locale de ce projet, identique au dernier commit `70af1a6cfb`). Le `README.md` décrit tout le fonctionnement et l’API.
- **Si un changement d’interface est fait :** penser à incrémenter `?v=131` dans `index.html` (les deux liens `style.css?v=...` et `app.js?v=...`) et à recompiler `src/main.rs` (il embarque `app.js`/`style.css`).
- **Si le moteur change :** recompiler le WASM (`cargo build --release --lib --target wasm32-unknown-unknown` → `engine.wasm`) ; le site hébergé le reconstruit seul via Actions.
- **Après un push sur `main` :** attendre la fin du workflow Pages, puis vérifier le site (et idéalement le numéro de version dans `index.html`/URL pour éviter le cache).
- **Idées non demandées / non faites** (à proposer seulement si l’utilisateur le souhaite) : polices auto-hébergées pour fonctionner hors ligne, test réel Safari/iOS, écoute au casque pour affiner le mix, MIDI learn, plus de mesures, etc.
- **Environnement de test Playwright (si l’espace de travail est recréé) :** Chromium dans `~/.cache/ms-playwright/chromium-1148/chrome-linux/chrome`, args `--no-sandbox --disable-dev-shm-usage --disable-gpu --autoplay-policy=no-user-gesture-required`, `LD_LIBRARY_PATH=/tmp/sysroot/usr/lib/x86_64-linux-gnu:/tmp/sysroot/lib/x86_64-linux-gnu`, `FONTCONFIG_FILE=/tmp/fonts.conf`, module dans `/tmp/pw/node_modules/playwright` ; ces chemins temporaires peuvent ne pas exister dans un autre chat — réinstaller si besoin. Scripts de test déjà écrits : `/tmp/pw/cableshots.js`, `/tmp/pw/hosted-cables.js`, `/tmp/pw/final-shots.js`.
- **API de test dans la page :** `window.__modulaWrecked`.

### Réponse finale envoyée à l’utilisateur lors du dernier correctif
Le site est à jour à l’adresse https://gothfeetenjoyer.github.io/ModulaWrecked/ (câbles visibles au-dessus des modules, sans recouvrir les boutons), avec les captures `files/apercu-desktop.png` et `files/apercu-mobile.png`, le ZIP `files/modulawrecked-source.zip` et le `README.md` à jour.
