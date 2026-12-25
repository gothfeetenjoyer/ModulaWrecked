# ModulaWrecked

**Alternative open source et gratuite à Modu Rand : un DAW modulaire dans le navigateur.** Choisissez un style, appuyez sur Aléatoire : un patch complet est construit (modules, câbles, réglages, motifs) et joue en temps réel. Suivez n’importe quel câble, tournez n’importe quel bouton, rebranchez tout à la main.

- **Version en ligne (PC et téléphone) :** https://gothfeetenjoyer.github.io/ModulaWrecked/
- **Code source :** https://github.com/gothfeetenjoyer/ModulaWrecked

> Projet indépendant et non affilié à Modu Rand. Aucun code, aucune image et aucune identité visuelle de Modu Rand ne sont utilisés.

---

## Nouveautés de la v5.1

- **Aléatoire qui sonne mieux** : chaque partie a sa recette (enveloppes, filtres, résonances dans des plages musicales), lignes de basse qui évitent le kick (roulante, contretemps, syncopée…), clap et caisse claire toujours sur le backbeat dans les styles structurés.
- **AUTO MIX** : le mélangeur mesure la sonie de chaque voie (pondération K, comme les vumètres LUFS) pendant 4 mesures et règle son gain d’entrée ; kick devant, basse juste derrière, charleys et nappes en retrait.
- **Écho et réverbération en départ/retour** : kick et basse restent secs, sidechain du kick sur la basse et les nappes, plus de bourdons dus à un LFO branché sur un VCA.
- **Mélangeur stéréo** (prise R par voie) : nappes, unisson et chorus gardent leur largeur.
- **Corrections** : son qui ne partait pas sur iPhone, groove décalé après un Aléatoire pendant la lecture, coupure de 0,2 s au premier wavetable, réverbération recréée à chaque changement, « toc » à chaque note des basses carrées, clic du duck, fichiers en cache mélangés après une mise à jour.
- **2,5 à 3 fois moins de calcul** (la nappe coûtait 12 % d’un cœur à elle seule) : bien plus fluide sur téléphone.
- **Derniers tirages** dans la Banque : revenez à un Aléatoire précédent en un clic.

## Nouveautés de la v5

- **Son en temps réel** : le moteur tourne dans un AudioWorklet, chaque bouton s’entend immédiatement.
- **Patch libre** : 47 modules à ajouter, déplacer, dupliquer ou supprimer ; n’importe quelle sortie se branche sur n’importe quelle entrée.
- **Aléatoire construit le patch** selon le style (26 styles + Sans règles) : quels modules, comment ils sont câblés, leurs réglages et leurs motifs. Un rack fait souvent 20 à 35 modules et 30 à 60 câbles.
- **Arrangeur** : clips de variation, glissés de réglages, fondus, automation dessinée de n’importe quel bouton, mode morceau de 8 à 64 mesures.
- **MIDI** : MIDI learn sur tous les boutons, module MIDI IN (jouer au clavier), module MIDI OUT (envoyer des notes vers un DAW ou une machine).
- **Exports** : mix WAV 24 bits, stems par partie dans un ZIP, fichier MIDI par partie, session .json, **lien de partage** qui contient le rack.
- **Jusqu’à 16 racks** joués ensemble, avec leur mixeur. Banque de 12 racks prêts à jouer.
- Thème **Blame!** sombre par défaut (textures et mégastructure dessinées par le code), thème clair épuré avec câbles colorés.

## 1. Utilisation en ligne

Ouvrez https://gothfeetenjoyer.github.io/ModulaWrecked/ dans un navigateur récent (Chrome, Edge, Firefox, Safari), sur ordinateur ou téléphone. Tout le son est calculé dans votre navigateur : rien n’est envoyé sur un serveur, aucun compte n’est nécessaire. La session est gardée automatiquement dans le navigateur.

## 2. Utilisation locale

N’importe quel serveur de fichiers statiques suffit (les modules JavaScript ne se chargent pas depuis `file://`) :

```bash
python3 -m http.server 8000      # puis http://127.0.0.1:8000
```

Ou avec Rust, sans aucune dépendance : `cargo run --release` puis http://127.0.0.1:3000 (variables `MODULAWRECKED_HOST` et `MODULAWRECKED_PORT`). Le serveur Rust sert aussi l’ancien moteur de rendu de la v4 (`POST /api/render`).

## 3. Prise en main

1. Choisissez un **style** puis **Aléatoire** (`R`) : nouveau patch, nouveau tempo, nouvelle gamme.
2. **Variation** (`V`) garde le patch et change motifs et réglages, en force **S** (subtile), **M** (moyenne) ou **W** (sauvage). **Boutons aléatoires** (`K`) relance tous les réglages.
3. Les **parties** (Kick, Snare, Clap, Hat, Cymbal, Perc, Bass, Lead, Pad, Atmos) ajoutent ou retirent un petit patch branché sur une voie du mélangeur. Le **cadenas** protège une partie : elle survit à Aléatoire, Variation et Boutons aléatoires.
4. **Effacer** vide le rack (horloge, mélangeur et sortie gardés) pour partir de zéro.
5. **+** à côté des onglets ajoute un rack ; chaque rack a son bouton marche/arrêt et son solo.

## 4. Le rack modulaire

- **Câbler** : glissez d’une sortie vers une entrée. Plusieurs câbles sur une entrée s’additionnent. Tirer depuis une entrée branchée décroche le câble. Clic sur un câble puis Suppr pour le retirer, double-clic sur une prise pour retirer tous ses câbles.
- **Boutons** : glisser verticalement (Maj pour plus de précision), molette, flèches, double-clic pour la valeur par défaut. Survoler un bouton ou une prise affiche ce qu’il fait et où il est branché.
- **Modules** : la barre de gauche ouvre la bibliothèque par catégorie. Glissez un module par sa tête, clic droit pour le dupliquer, relancer ses réglages ou le supprimer. Le bouton **Ranger** remet tout en ordre.
- **Séquenceurs** : la grille de batterie (6 pistes, clic pour un pas, re-clic pour un accent), le pas à pas (note et vélocité à glisser, gate, répétitions) et le séquenceur acid (note, octave, accent, glissé) s’éditent directement dans leur panneau.
- **Sampler** : bouton **Charger** pour jouer vos propres fichiers audio (gardés dans le navigateur), sinon un son intégré synthétisé.
- **Zoom** : Ctrl/Cmd + molette, boutons de la barre d’outils, ou deux doigts sur téléphone.

| Catégorie | Modules |
|---|---|
| Séquenceurs | clock, drum seq, step seq, acid seq, euclid, chance, quantizer, midi in, midi out |
| Sources | vco, unison, fm osc, noise, acid voice, pluck, drift pad, texture, wavetable, sampler |
| Batterie | kick, snare, clap, metal, fm perc |
| Filtres & formes | vcf, lpg, fold, tube, ring mod, vocoder |
| Modulation | lfo, adsr, function, wander, vca, cv mix |
| Effets | tape delay, sky reverb, crush, duck, grains, looper, comp, eq, ensemble |
| Mixage | mix 8, out |

Conventions de signal : audio autour de ±1, hauteur en 1 V/octave (0 = do4), gates et trigs à 0 ou à la valeur de la vélocité, modulations bipolaires ±1 ou unipolaires 0 à 1.

## 5. Arrangeur et automation

- **Capturer** fige l’état du rack dans un clip ; **+ Var** crée un clip de variation (force S/M/W).
- Peignez les clips sur la ligne du temps (outil **Clip**). Une mesure vide coupe le rack. **Glissé** fait passer les réglages d’un clip à l’autre pendant la mesure, **Fondu** fait monter ou descendre le volume.
- Clic droit sur un bouton du rack → **Automatiser** : une ligne apparaît sous le rack, dessinez la valeur mesure par mesure (clic droit pour effacer un point).
- Le bouton **BOUCLE / MORCEAU** du transport (ou **Mode morceau** dans l’arrangeur) joue l’arrangement sur 8, 16, 32 ou 64 mesures. Les exports suivent ce mode.

## 6. MIDI

- **MIDI learn** (en haut) : cliquez un bouton du rack puis tournez un contrôleur. Les affectations sont gardées et listées dans le panneau **MIDI**.
- **MIDI IN** (bibliothèque SEQ) : sorties hauteur, gate, vélocité et molette de modulation, pour jouer le rack au clavier.
- **MIDI OUT** : branchez une hauteur et un gate, les notes partent vers la sortie choisie dans le panneau MIDI.
- Le MIDI matériel demande un navigateur qui gère Web MIDI (Chrome, Edge, Opera).

## 7. Exports et partage

- **WAV** (ou `Ctrl/Cmd + S`) : mix stéréo 24 bits / 48 kHz, 8 mesures ou tout le morceau, plus 2,5 s de queue.
- **Stems** : une piste WAV 24 bits par voie de mélangeur (chaque partie seule, effets compris) et le mix, dans un ZIP.
- **MIDI** : notes capturées pendant le rendu, une piste par partie (batterie sur le canal 10, notes GM).
- **Projet** : toute la session (racks, clips, automation) dans un fichier .json, à rouvrir avec le bouton d’import.
- **Partager** : copie un lien qui contient le rack affiché, compressé dans l’adresse. L’ouvrir ajoute le rack dans un nouvel onglet.

## 8. Raccourcis

| Touche | Action |
|---|---|
| `Espace` | Lecture / stop |
| `R` | Aléatoire |
| `V` | Variation |
| `K` | Boutons aléatoires |
| `Z` ou `Ctrl/Cmd + Z` | Annuler |
| `Suppr` | Retirer le câble choisi |
| `Ctrl/Cmd + S` | Export WAV |
| `Échap` | Fermer la bibliothèque ou le menu |

## 9. Comment c’est construit

- `engine/worklet.js` : moteur temps réel (AudioWorklet). Chaque rack est un graphe de modules calculé par blocs de 128 échantillons, dans l’ordre du signal ; une boucle de rétroaction prend un bloc de retard. Le même moteur fait les exports dans un `OfflineAudioContext`.
- `engine/defs.js` : définition des 47 modules (réglages, prises, catégories), partagée par l’interface et le moteur.
- `gen.js` : styles, parties et générateur de patchs (déterministe pour un style et une graine donnés).
- `app.js` : interface (panneaux générés depuis les définitions, câblage, arrangeur, MIDI, exports). `decor.js` : décor Blame!.
- `src/` : serveur local Rust et moteur de rendu de la v4 ; l’interface v4 est gardée dans `legacy/`.
- Sans dépendance : ni framework, ni `npm`, ni CDN.

## 10. Limites et points vérifiés

- **Écoute** : niveaux réglés par mesures (crêtes, RMS, absence de NaN pour chaque module et pour des patchs générés dans tous les styles), pas validés à l’oreille au casque dans cet environnement.
- **Performances** : un patch généré de 30 modules utilise environ 5 à 12 % d’un cœur de processeur (mesuré dans Node et Chrome sur ordinateur). Plusieurs gros racks en même temps peuvent saturer un téléphone ancien.
- **Navigateurs testés** : Chrome (ordinateur 1600 px et téléphone 390 px, thèmes sombre et clair). Safari, Firefox, iOS et Android réels n’ont pas été testés ici. Le MIDI matériel n’a pas été testé avec un vrai contrôleur (simulé dans les tests).
- **Pas encore** : plugin VST3/AU, application mobile, boutique communautaire, pistes audio dans l’arrangeur.

## 11. Licence

Code sous licence **MIT** (voir `LICENSE`). Polices sous **SIL OFL 1.1** (voir `LICENSES/`). Modu Rand et les éventuelles marques citées appartiennent à leurs propriétaires respectifs ; ModulaWrecked est un projet indépendant.
