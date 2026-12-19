//! Moteur de synthèse de MODULAWRECKED.
//!
//! Tout est rendu hors ligne en Rust : oscillateurs à bande limitée (PolyBLEP),
//! filtre résonant d'état variable (TPT SVF), enveloppes, boîte à rythmes,
//! nappe, delay ping-pong, réverbération et normalisation.
//! Les idées d'oscillateurs/filtres viennent de l'étude de projets open source
//! (Rusty Synth, synthrs, Soba) ; le code ci-dessous est écrit pour ce projet.

use std::collections::BTreeMap;
use std::f64::consts::PI;

use crate::json::Json;

pub const SR: u32 = 44_100;
const SRF: f64 = SR as f64;
const TAU: f64 = std::f64::consts::TAU;
const TAIL_SEC: f64 = 1.6;

#[derive(Clone, Debug)]
pub struct Step {
    pub on: bool,
    pub note: i32,
    pub accent: bool,
    pub slide: bool,
    pub open: bool,
    pub chord: Vec<i32>,
}

impl Default for Step {
    fn default() -> Self {
        Step {
            on: false,
            note: 0,
            accent: false,
            slide: false,
            open: false,
            chord: Vec::new(),
        }
    }
}

pub const PART_IDS: [&str; 6] = ["kick", "clap", "hat", "bass", "lead", "pad"];

pub fn part_index(id: &str) -> Option<usize> {
    PART_IDS.iter().position(|x| *x == id)
}

#[derive(Debug)]
pub struct Part {
    pub id: String,
    pub idx: usize,
    pub enabled: bool,
    pub root: i32,
    pub gain: f64,
    pub pan: f64,
    pub params: BTreeMap<String, f64>,
    pub steps: Vec<Step>,
    pub steps_b: Vec<Step>,
    pub clips: Vec<u8>,
}

#[derive(Debug)]
pub struct Fx {
    pub drive: f64,
    pub delay: f64,
    pub space: f64,
    pub master: f64,
    pub crush: f64,
}

#[derive(Debug)]
pub struct Song {
    pub bpm: f64,
    pub bars: usize,
    pub swing: f64,
    pub seed: u64,
    pub parts: Vec<Part>,
    pub fx: Fx,
    pub cables: Vec<(usize, usize)>,
    pub automation: Vec<f64>,
    pub fades: Vec<u8>,
    pub stem: Option<usize>,
}

fn clampf(v: f64, lo: f64, hi: f64) -> f64 {
    if v < lo {
        lo
    } else if v > hi {
        hi
    } else {
        v
    }
}

fn parse_steps(steps_json: Option<&[Json]>) -> Vec<Step> {
    let mut steps = Vec::with_capacity(16);
    for i in 0..16 {
        let mut st = Step::default();
        if let Some(sj) = steps_json.and_then(|arr| arr.get(i)) {
            st.on = sj.b("on", false);
            st.note = clampf(sj.f("note", 0.0).round(), -48.0, 48.0) as i32;
            st.accent = sj.b("accent", false);
            st.slide = sj.b("slide", false);
            st.open = sj.b("open", false);
            if let Some(arr) = sj.get("chord").and_then(Json::as_arr) {
                for n in arr.iter().filter_map(Json::as_f64).take(6) {
                    st.chord.push(clampf(n.round(), -36.0, 48.0) as i32);
                }
            }
        }
        steps.push(st);
    }
    steps
}

pub fn parse_song(root: &Json) -> Result<Song, String> {
    let bpm = clampf(root.f("bpm", 126.0), 40.0, 220.0);
    let bars = clampf(root.f("bars", 8.0).round(), 1.0, 16.0) as usize;
    let swing = clampf(root.f("swing", 0.0), 0.0, 0.6);
    let seed = root.f("seed", 1.0).abs() as u64;

    let parts_json = root
        .get("parts")
        .and_then(Json::as_arr)
        .ok_or_else(|| "champ « parts » manquant".to_string())?;
    if parts_json.len() > 8 {
        return Err("trop de parties".to_string());
    }

    let clips_root = root.get("clips");
    let mut parts: Vec<Part> = Vec::new();
    for pj in parts_json {
        let id = pj
            .get("id")
            .and_then(Json::as_str)
            .unwrap_or("")
            .to_string();
        let Some(idx) = part_index(&id) else { continue };
        if parts.iter().any(|p| p.idx == idx) {
            continue;
        }
        let enabled = pj.b("enabled", true);
        let root_note = clampf(pj.f("root", 36.0).round(), 0.0, 127.0) as i32;
        let gain = clampf(pj.f("gain", 1.0), 0.0, 2.0);
        let pan = clampf(pj.f("pan", 0.0), -1.0, 1.0);

        let mut params = BTreeMap::new();
        if let Some(Json::Obj(map)) = pj.get("params") {
            for (k, v) in map {
                if let Some(n) = v.as_f64() {
                    params.insert(k.clone(), clampf(n, -1000.0, 1000.0));
                }
            }
        }

        let steps = parse_steps(pj.get("steps").and_then(Json::as_arr));
        let steps_b = match pj.get("steps_b").and_then(Json::as_arr) {
            Some(arr) => parse_steps(Some(arr)),
            None => steps.clone(),
        };
        let clips = match clips_root
            .and_then(|c| c.get(&id))
            .and_then(Json::as_arr)
        {
            Some(arr) => (0..bars)
                .map(|b| {
                    let v = arr.get(b).and_then(Json::as_f64).unwrap_or(1.0);
                    clampf(v.round(), 0.0, 2.0) as u8
                })
                .collect(),
            None => vec![1u8; bars],
        };

        parts.push(Part {
            id,
            idx,
            enabled,
            root: root_note,
            gain,
            pan,
            params,
            steps,
            steps_b,
            clips,
        });
    }

    let mut cables: Vec<(usize, usize)> = Vec::new();
    if let Some(arr) = root.get("cables").and_then(Json::as_arr) {
        for pair in arr.iter().take(32) {
            let Some(pair) = pair.as_arr() else { continue };
            let a = pair.first().and_then(Json::as_f64).map(|v| v.round() as i64);
            let b = pair.get(1).and_then(Json::as_f64).map(|v| v.round() as i64);
            let (Some(a), Some(b)) = (a, b) else { continue };
            if !(0..6).contains(&a) || !(0..6).contains(&b) || a == b {
                continue;
            }
            let link = (a as usize, b as usize);
            if !cables.contains(&link) && cables.len() < 16 {
                cables.push(link);
            }
        }
    }

    let automation = match root.get("automation").and_then(Json::as_arr) {
        Some(arr) => (0..bars)
            .map(|b| clampf(arr.get(b).and_then(Json::as_f64).unwrap_or(0.5), 0.0, 1.0))
            .collect(),
        None => vec![0.5; bars],
    };
    let fades = match root.get("fades").and_then(Json::as_arr) {
        Some(arr) => (0..bars)
            .map(|b| if arr.get(b).and_then(Json::as_f64).unwrap_or(0.0) > 0.5 { 1u8 } else { 0u8 })
            .collect(),
        None => vec![0u8; bars],
    };
    let stem = root.get("stem").and_then(Json::as_str).and_then(part_index);

    let fx = Fx {
        drive: clampf(root.get("fx").map(|f| f.f("drive", 0.3)).unwrap_or(0.3), 0.0, 1.0),
        delay: clampf(root.get("fx").map(|f| f.f("delay", 0.2)).unwrap_or(0.2), 0.0, 1.0),
        space: clampf(root.get("fx").map(|f| f.f("space", 0.15)).unwrap_or(0.15), 0.0, 1.0),
        master: clampf(root.get("fx").map(|f| f.f("master", 1.0)).unwrap_or(1.0), 0.0, 1.0),
        crush: clampf(root.get("fx").map(|f| f.f("crush", 0.0)).unwrap_or(0.0), 0.0, 1.0),
    };

    Ok(Song {
        bpm,
        bars,
        swing,
        seed,
        parts,
        fx,
        cables,
        automation,
        fades,
        stem,
    })
}

// ---------------------------------------------------------------------------
// Générateur pseudo-aléatoire déterministe (bruit, pas les motifs)
// ---------------------------------------------------------------------------

struct Rng(u64);

impl Rng {
    fn new(seed: u64) -> Self {
        let s = (seed ^ 0xA076_1D64_78BD_642F).max(1);
        Rng(s)
    }

    fn next_u64(&mut self) -> u64 {
        let mut x = self.0;
        x ^= x >> 12;
        x ^= x << 25;
        x ^= x >> 27;
        self.0 = x;
        x.wrapping_mul(0x2545_F491_4F6C_DD1D)
    }

    fn bipolar(&mut self) -> f64 {
        ((self.next_u64() >> 11) as f64 / 9_007_199_254_740_992.0) * 2.0 - 1.0
    }
}

// ---------------------------------------------------------------------------
// DSP de base
// ---------------------------------------------------------------------------

#[derive(Clone, Default)]
struct Svf {
    ic1: f64,
    ic2: f64,
}

impl Svf {
    /// Filtre d'état variable (topologie à transformation de port).
    /// Retourne (passe-bas, passe-bande, passe-haut).
    #[inline]
    fn tick(&mut self, x: f64, cutoff: f64, k: f64) -> (f64, f64, f64) {
        let fc = clampf(cutoff, 15.0, SRF * 0.45);
        let k = clampf(k, 0.05, 2.2);
        let g = (PI * fc / SRF).tan();
        let a1 = 1.0 / (1.0 + g * (g + k));
        let a2 = g * a1;
        let a3 = g * a2;
        let v3 = x - self.ic2;
        let v1 = a1 * self.ic1 + a2 * v3;
        let v2 = self.ic2 + a2 * self.ic1 + a3 * v3;
        self.ic1 = 2.0 * v1 - self.ic1;
        self.ic2 = 2.0 * v2 - self.ic2;
        (v2, v1, x - k * v1 - v2)
    }
}

#[inline]
fn poly_blep(t: f64, dt: f64) -> f64 {
    if dt <= 0.0 {
        return 0.0;
    }
    if t < dt {
        let x = t / dt;
        x + x - x * x - 1.0
    } else if t > 1.0 - dt {
        let x = (t - 1.0) / dt;
        x * x + x + x + 1.0
    } else {
        0.0
    }
}

/// 0 = dent de scie, 1 = créneau, 2 = triangle, 3 = sinus.
#[inline]
fn osc(wave: u8, phase: f64, dt: f64) -> f64 {
    let p = phase - phase.floor();
    match wave {
        0 => 2.0 * p - 1.0 - poly_blep(p, dt),
        3 => (TAU * p).sin(),
        1 => {
            let mut v = if p < 0.5 { 1.0 } else { -1.0 };
            v += poly_blep(p, dt);
            v -= poly_blep(p - 0.5 + if p < 0.5 { 1.0 } else { 0.0 }, dt);
            v
        }
        _ => 1.0 - 4.0 * (p - 0.5).abs(),
    }
}

#[inline]
fn midi_hz(note: f64) -> f64 {
    440.0 * ((note - 69.0) / 12.0).exp2()
}

struct Bus {
    l: Vec<f64>,
    r: Vec<f64>,
}

impl Bus {
    fn new(n: usize) -> Self {
        Bus {
            l: vec![0.0; n],
            r: vec![0.0; n],
        }
    }
}

/// Ajoute un signal mono dans un bus stéréo avec panoramique égal en puissance.
fn add_mono(bus: &mut Bus, start: usize, gain: f64, pan: f64, src: &[f64]) {
    if src.is_empty() || start >= bus.l.len() {
        return;
    }
    let count = src.len().min(bus.l.len() - start);
    let angle = (clampf(pan, -1.0, 1.0) + 1.0) * (PI * 0.25);
    let gl = gain * angle.cos() * std::f64::consts::SQRT_2;
    let gr = gain * angle.sin() * std::f64::consts::SQRT_2;
    for i in 0..count {
        let s = src[i];
        bus.l[start + i] += s * gl;
        bus.r[start + i] += s * gr;
    }
}

fn event_start(step: usize, bar: usize, step_samples: f64, swing: f64, swung: bool) -> usize {
    let mut s = (bar * 16 + step) as f64 * step_samples;
    if swung && step % 2 == 1 {
        s += swing * 0.32 * step_samples;
    }
    s.max(0.0).round() as usize
}

// ---------------------------------------------------------------------------
// Modèles de son
// ---------------------------------------------------------------------------
//
// Chaque voix a plusieurs modèles (paramètre « model ») et un bouton TIMBRE
// (paramètre « color », 0 à 1). Le modèle 0 de chaque voix est le son
// d'origine : un rack sans « model » sonne exactement comme avant.

fn pmodel(p: &BTreeMap<String, f64>, count: u8) -> u8 {
    let m = p.get("model").copied().unwrap_or(0.0).round();
    if m.is_finite() && m >= 0.0 {
        (m as i64).rem_euclid(count as i64) as u8
    } else {
        0
    }
}

fn pcolor(p: &BTreeMap<String, f64>) -> f64 {
    clampf(p.get("color").copied().unwrap_or(0.5), 0.0, 1.0)
}

/// Sinus rapide pour une phase en tours (précision ~0,1 %), utilisé par les
/// nappes additives où des millions d'échantillons sont calculés.
#[inline]
fn fsin(p: f64) -> f64 {
    // Partie fractionnaire sans appel à floor (plus rapide en natif).
    let mut t = p - (p as i64) as f64;
    if t < 0.0 {
        t += 1.0;
    }
    let x = TAU * t - PI;
    let y = (4.0 / PI) * x - (4.0 / (PI * PI)) * x * x.abs();
    -(0.225 * (y * y.abs() - y) + y)
}

#[inline]
fn wrap(p: &mut f64) {
    if *p >= 1.0 {
        *p -= p.floor();
    }
}

// ---------------------------------------------------------------------------
// Boîte à rythmes
// ---------------------------------------------------------------------------

/// Kick : 0 = 808 (sinus, chute de hauteur), 1 = 909 (attaque claquante),
/// 2 = rumble (traîne grave saturée), 3 = hardkick (distorsion massive).
fn render_kick(bus: &mut Bus, start: usize, step: &Step, p: &BTreeMap<String, f64>, seed: u64) {
    let pv = |k: &str, d: f64| p.get(k).copied().unwrap_or(d);
    let model = pmodel(p, 4);
    let tune = pv("tune", 0.45);
    let decay = pv("decay", 0.45);
    let click = pv("click", 0.4);
    let drive = pv("drive", 0.3);
    let acc = if step.accent { 1.10 } else { 1.0 };

    let (base, sweep, pitch_tau_s, amp_tau_s, drive_gain, click_amt, rumble) = match model {
        1 => (
            48.0 + 20.0 * tune,
            3.6 + 2.4 * click,
            0.016,
            (0.09 + 0.30 * decay) * acc,
            1.4 + 3.2 * drive,
            0.9 * click + 0.15,
            0.0,
        ),
        2 => (
            40.0 + 18.0 * tune,
            2.4 + 1.6 * click,
            0.03,
            (0.10 + 0.22 * decay) * acc,
            1.0 + 2.0 * drive,
            0.4 * click,
            0.45 + 0.55 * decay,
        ),
        3 => (
            46.0 + 22.0 * tune,
            5.5 + 3.0 * click,
            0.055,
            (0.16 + 0.36 * decay) * acc,
            5.0 + 11.0 * drive,
            0.5 * click,
            0.0,
        ),
        _ => (
            42.0 + 22.0 * tune,
            2.3 + 2.0 * click + 0.25 * tune,
            0.032,
            (0.13 + 0.42 * decay) * acc,
            1.0 + 2.6 * drive,
            0.5 * click,
            0.0,
        ),
    };
    let rumble_s = if rumble > 0.0 { 0.35 + 1.1 * rumble } else { 0.0 };
    let len = ((((amp_tau_s * 5.5) + 0.03).max(rumble_s * 1.6) * SRF).min(2.6 * SRF)) as usize;
    let pitch_start = base * sweep;
    let pitch_tau = pitch_tau_s * SRF;
    let drive_norm = drive_gain.tanh();

    let mut phase = 0.0_f64;
    let mut rng = Rng::new(seed ^ 0x11);
    let mut click_hp = 0.0_f64;
    let mut rum_lp = Svf::default();
    let mut rum_bp = Svf::default();
    let mut out = vec![0.0_f64; len];

    for i in 0..len {
        let t = i as f64;
        let pitch = base + (pitch_start - base) * (-t / pitch_tau).exp();
        phase += pitch / SRF;
        if phase >= 1.0 {
            phase -= 1.0;
        }
        let amp = (1.0 - (-t / (0.0009 * SRF)).exp()) * (-t / (amp_tau_s * SRF)).exp();
        let mut body = (TAU * phase).sin();
        if model == 1 {
            body += 0.18 * (2.0 * TAU * phase).sin();
        }
        body *= amp;
        let n = rng.bipolar();
        let click_sig = if click_amt > 0.001 {
            click_hp = n - click_hp * 0.7;
            let tau = if model == 1 { 0.004 } else { 0.0024 };
            click_hp * click_amt * (-t / (tau * SRF)).exp()
        } else {
            0.0
        };
        let mut raw = body + click_sig;
        let mut y = match model {
            3 => {
                let x = raw * drive_gain;
                let a = x.tanh();
                let b = (x * 0.5 + 0.3).tanh() - 0.3_f64.tanh();
                (0.75 * a + 0.35 * b) / drive_norm.max(0.5) * 0.82
            }
            _ => ((raw * drive_gain).tanh() / drive_norm) * (1.0 - 0.12 * drive),
        };
        if rumble > 0.0 {
            // Traîne grave : bruit filtré accordé sur la fondamentale, saturé,
            // qui gonfle juste après l'attaque.
            let (lo, _, _) = rum_lp.tick(n, 160.0, 1.2);
            let (_, band, _) = rum_bp.tick(lo, base * 1.02, 0.22);
            let ts = t / SRF;
            let swell = if ts < 0.05 {
                ts / 0.05
            } else {
                (-(ts - 0.05) / (rumble_s * 0.45)).exp()
            };
            raw = (band * 7.0).tanh() * swell * 0.55 * rumble;
            y += raw;
        }
        out[i] = y;
    }
    add_mono(bus, start, 0.92, 0.0, &out);
}

/// Clap : 0 = clap, 1 = snare, 2 = rim, 3 = tom.
fn render_clap(bus: &mut Bus, start: usize, step: &Step, p: &BTreeMap<String, f64>, seed: u64) {
    let pv = |k: &str, d: f64| p.get(k).copied().unwrap_or(d);
    let model = pmodel(p, 4);
    let body = pv("body", 0.2);
    let decay = pv("decay", 0.35);
    let tone = pv("tone", 0.55);
    let noise_amt = pv("noise", 0.8);
    let acc: f64 = if step.accent { 1.14 } else { 1.0 };
    let mut rng = Rng::new(seed ^ 0x22);

    match model {
        1 => {
            // Caisse claire : deux modes de peau + timbre de bruit.
            let tail = (0.06 + 0.26 * decay) * SRF * acc.sqrt();
            let skin_tau = (0.04 + 0.09 * body) * SRF;
            let len = ((tail * 4.5).max(skin_tau * 5.0).min(1.4 * SRF)) as usize;
            let f1 = 170.0 + 80.0 * body;
            let f2 = f1 * 1.62;
            let hp_hz = 1400.0 + 3600.0 * tone;
            let mut hp = Svf::default();
            let mut bp = Svf::default();
            let (mut p1, mut p2) = (0.0_f64, 0.25_f64);
            let mut out = vec![0.0_f64; len];
            for i in 0..len {
                let t = i as f64;
                let bend = 1.0 + 0.6 * (-t / (0.008 * SRF)).exp();
                p1 += f1 * bend / SRF;
                p2 += f2 * bend / SRF;
                wrap(&mut p1);
                wrap(&mut p2);
                let skin = ((TAU * p1).sin() + 0.55 * (TAU * p2).sin()) * (-t / skin_tau).exp();
                let n = rng.bipolar();
                let (_, _, hi) = hp.tick(n, hp_hz, 0.9);
                let (_, band, _) = bp.tick(hi, hp_hz * 1.6, 1.3);
                let wires = (hi * 0.6 + band * 0.7)
                    * (1.0 - (-t / (0.0008 * SRF)).exp())
                    * (-t / tail).exp()
                    * (0.3 + 0.9 * noise_amt);
                out[i] = ((skin * (0.45 + 0.5 * body) + wires) * 1.4).tanh() * 0.88 * acc;
            }
            add_mono(bus, start, 0.43, -0.06, &out);
        }
        2 => {
            // Rim / clave : impulsion très résonante et courte.
            let tau = (0.006 + 0.05 * decay) * SRF;
            let len = ((tau * 6.0).min(0.6 * SRF)) as usize;
            let ring_hz = 1500.0 + 2200.0 * tone;
            let wood_hz = 380.0 + 520.0 * body;
            let mut res = Svf::default();
            let mut wp = 0.0_f64;
            let mut out = vec![0.0_f64; len];
            for i in 0..len {
                let t = i as f64;
                let exc = if i < 24 { rng.bipolar() * (1.0 - t / 24.0) } else { 0.0 };
                let (_, ring, _) = res.tick(exc * 6.0, ring_hz, 0.07);
                wp += wood_hz / SRF;
                wrap(&mut wp);
                let wood = (TAU * wp).sin() * (-t / (tau * 0.8)).exp();
                let hiss = rng.bipolar() * 0.25 * noise_amt * (-t / (0.004 * SRF)).exp();
                out[i] = ((ring * 0.9 * (-t / tau).exp() + wood * 0.55 + hiss) * 1.3).tanh() * 0.9 * acc;
            }
            add_mono(bus, start, 1.12, -0.1, &out);
        }
        3 => {
            // Tom : membrane accordée qui retombe.
            let tau = (0.10 + 0.45 * decay) * SRF;
            let len = ((tau * 5.0).min(2.0 * SRF)) as usize;
            let f0 = 70.0 + 210.0 * tone;
            let mut ph = 0.0_f64;
            let mut ph2 = 0.0_f64;
            let mut lp = Svf::default();
            let mut out = vec![0.0_f64; len];
            for i in 0..len {
                let t = i as f64;
                let bend = 1.0 + 0.7 * (-t / (0.045 * SRF)).exp();
                ph += f0 * bend / SRF;
                ph2 += f0 * 1.5 * bend / SRF;
                wrap(&mut ph);
                wrap(&mut ph2);
                let env = (1.0 - (-t / (0.0012 * SRF)).exp()) * (-t / tau).exp();
                let n = rng.bipolar();
                let (lo, _, _) = lp.tick(n, 2600.0, 1.0);
                let stick = lo * noise_amt * 0.6 * (-t / (0.006 * SRF)).exp();
                let skin = (TAU * ph).sin() + body * 0.45 * (TAU * ph2).sin();
                out[i] = ((skin * env + stick) * 1.25).tanh() * 0.9 * acc;
            }
            add_mono(bus, start, 0.34, 0.1, &out);
        }
        _ => {
            let tail_tau = (0.028 + 0.19 * decay) * SRF * acc.sqrt();
            let burst_tau = 0.0035 * SRF;
            let len = ((tail_tau * 4.8 + 0.036 * SRF).min(1.6 * SRF)) as usize;
            let tone_hz = 650.0 + 2400.0 * tone;
            let body_hz = 165.0 + 55.0 * body;
            let body_tau = (0.028 + 0.055 * body) * SRF;
            let mut bp = Svf::default();
            let mut hp = Svf::default();
            let mut out = vec![0.0_f64; len];
            for i in 0..len {
                let t = i as f64;
                let mut pre = 0.0_f64;
                for &b in &[0.0_f64, 0.011, 0.021] {
                    let bt = b * SRF;
                    if t >= bt {
                        pre += (-(t - bt) / burst_tau).exp();
                    }
                }
                let env = if t < 0.033 * SRF {
                    pre * 0.28
                } else {
                    (-(t - 0.033 * SRF) / tail_tau).exp()
                };
                let n = rng.bipolar();
                let (_, band, _) = bp.tick(n, tone_hz, 1.1);
                let (_, _, hi) = hp.tick(band, tone_hz * 1.25, 0.9);
                let body_env = (-t / body_tau).exp();
                let bend = 1.0 + 0.5 * body * (-t / (0.012 * SRF)).exp();
                let body_sig = (TAU * body_hz * t / SRF * bend).sin() * body_env;
                let click_sig = if t < 0.003 * SRF {
                    n * (1.0 - t / (0.003 * SRF))
                } else {
                    0.0
                };
                let raw = (band * 0.9 + hi * 0.35) * (0.35 + 0.65 * noise_amt) * env * 1.35
                    + body_sig * body * 0.95
                    + click_sig * 0.22;
                out[i] = (raw * 1.5).tanh() * 0.85 * acc;
            }
            add_mono(bus, start, 0.86, -0.06, &out);
        }
    }
}

/// Hat : 0 = métal (6 carrés), 1 = bruit filtré, 2 = ride, 3 = shaker.
fn render_hat(bus: &mut Bus, start: usize, step: &Step, p: &BTreeMap<String, f64>, seed: u64) {
    let pv = |k: &str, d: f64| p.get(k).copied().unwrap_or(d);
    let model = pmodel(p, 4);
    let tune = pv("tune", 0.5);
    let decay = pv("decay", 0.35);
    let tone = pv("tone", 0.6);
    let metal = pv("metal", 0.65);
    let acc = if step.accent { 1.22 } else { 1.0 };
    let mut rng = Rng::new(seed ^ 0x33);

    let tau_s = match model {
        2 => {
            if step.open {
                0.6 + 1.2 * decay
            } else {
                0.25 + 0.7 * decay
            }
        }
        3 => 0.03 + 0.12 * decay,
        _ => {
            if step.open {
                0.085 + 0.26 * decay
            } else {
                0.014 + 0.055 * decay
            }
        }
    };
    let tau = tau_s * SRF;
    let len = ((tau * 4.6).min(3.2 * SRF).max(0.02 * SRF)) as usize;
    let base = 360.0 * (tune * 0.95).exp2();
    let ratios = [2.0_f64, 3.0, 4.16, 5.43, 6.79, 8.21];
    let ride_ratios = [1.0_f64, 1.483, 1.932, 2.546, 2.630, 3.897];
    let mut phases = [0.0_f64; 6];
    for (k, ph) in phases.iter_mut().enumerate() {
        *ph = (k as f64 * 0.173) % 1.0;
    }
    let mut bp = Svf::default();
    let mut hp = Svf::default();
    let mut out = vec![0.0_f64; len];

    match model {
        1 => {
            let hp_hz = 5200.0 + 3600.0 * tone;
            let ring_hz = base * 8.0;
            let mut rp = 0.0_f64;
            for i in 0..len {
                let t = i as f64;
                let n = rng.bipolar();
                rp += ring_hz / SRF;
                wrap(&mut rp);
                let ring = if rp < 0.5 { 1.0 } else { -1.0 };
                let src = n * (1.0 - 0.5 * metal) + n * ring * 0.5 * metal;
                let (_, _, hi) = hp.tick(src, hp_hz, 0.8);
                let (_, band, _) = bp.tick(hi, 10_500.0 - 2000.0 * (1.0 - tone), 0.7);
                let env = (1.0 - (-t / (0.0003 * SRF)).exp()) * (-t / tau).exp();
                out[i] = (hi * 0.7 + band * 0.6) * env * 1.6 * acc;
            }
            add_mono(bus, start, 0.35, 0.16, &out);
        }
        2 => {
            let ride_base = 420.0 + 380.0 * tune;
            let hp_hz = 3200.0 + 3000.0 * tone;
            for i in 0..len {
                let t = i as f64;
                let mut sq = 0.0_f64;
                for k in 0..6 {
                    let dt = ride_base * ride_ratios[k] * 2.0 / SRF;
                    phases[k] += dt;
                    wrap(&mut phases[k]);
                    sq += if phases[k] < 0.5 { 1.0 } else { -1.0 };
                }
                sq /= 6.0;
                let n = rng.bipolar();
                let src = sq * (0.6 + 0.6 * metal) + n * 0.35;
                let (_, _, hi) = hp.tick(src, hp_hz, 0.9);
                let (_, band, _) = bp.tick(hi, 6500.0 + 2500.0 * tone, 1.4);
                let ping = (TAU * ride_base * 2.9 * t / SRF).sin() * (-t / (0.25 * SRF)).exp() * 0.25;
                let env = (1.0 - (-t / (0.0006 * SRF)).exp()) * (-t / tau).exp();
                out[i] = (band * 1.1 + hi * 0.35 + ping) * env * 1.5 * acc;
            }
            add_mono(bus, start, 0.18, 0.22, &out);
        }
        3 => {
            let centre = 4200.0 + 4200.0 * tone;
            let atk = (0.008 + 0.025 * (1.0 - tune)) * SRF;
            let mut grain = 1.0_f64;
            for i in 0..len {
                let t = i as f64;
                if i % 90 == 0 {
                    grain = 1.0 - metal * 0.85 * (rng.bipolar() * 0.5 + 0.5);
                }
                let n = rng.bipolar();
                let (_, band, _) = bp.tick(n, centre, 0.55);
                let (_, _, hi) = hp.tick(band, 2500.0, 0.9);
                let env = if t < atk { t / atk } else { (-(t - atk) / tau).exp() };
                out[i] = hi * env * grain * 2.0 * acc;
            }
            add_mono(bus, start, 0.22, -0.18, &out);
        }
        _ => {
            let hp_hz = 4800.0 + 2800.0 * tone;
            let bp_hz = 7600.0 + 2400.0 * tone;
            for ph in phases.iter_mut() {
                *ph = 0.0;
            }
            for i in 0..len {
                let t = i as f64;
                let mut sq = 0.0_f64;
                for k in 0..6 {
                    let dt = base * ratios[k] / SRF;
                    phases[k] += dt;
                    if phases[k] >= 1.0 {
                        phases[k] -= 1.0;
                    }
                    let ph = if phases[k] < 0.5 {
                        1.0 - poly_blep(phases[k], dt)
                    } else {
                        -1.0 + poly_blep(phases[k] - 0.5, dt)
                    };
                    sq += ph;
                }
                sq /= 6.0;
                let n = rng.bipolar();
                let src = sq * metal * 1.45 + n * (0.85 - 0.45 * metal);
                let (_, _, hi) = hp.tick(src, hp_hz, 0.85);
                let (_, band, _) = bp.tick(hi, bp_hz, 1.2);
                let env = (1.0 - (-t / (0.0004 * SRF)).exp()) * (-t / tau).exp();
                out[i] = band * env * 2.25 * acc;
            }
            add_mono(bus, start, 0.5, 0.16, &out);
        }
    }
}

// ---------------------------------------------------------------------------
// Voix monophoniques (basse et lead)
// ---------------------------------------------------------------------------

/// Réglages d'une voix mono.
/// model : 0 analog, 1 supersaw, 2 FM, 3 PWM, 4 wavefold, 5 reese, 6 pluck.
/// wave (analog) : 0 scie, 1 carré, 2 triangle, 3 sinus.
/// ftype : 0 passe-bas, 1 passe-bande, 2 passe-haut.
struct VoiceCfg {
    model: u8,
    wave: u8,
    color: f64,
    ftype: u8,
    cutoff: f64,
    res: f64,
    env: f64,
    decay: f64,
    lead: bool,
}

/// Gain d'égalisation de chaque modèle (mesuré en RMS sur une même phrase).
const VOICE_GAIN: [f64; 7] = [1.0, 1.5, 0.8, 1.05, 0.9, 1.18, 2.6];

#[inline]
fn saw_blep(p: f64, dt: f64) -> f64 {
    let p = p - p.floor();
    2.0 * p - 1.0 - poly_blep(p, dt)
}

#[allow(clippy::too_many_arguments)]
fn render_mono_voice(
    bus: &mut Bus,
    start: usize,
    f_from: f64,
    f_to: f64,
    gate_samples: f64,
    cfg: &VoiceCfg,
    accent: bool,
    slide: bool,
    gain: f64,
    pan: f64,
    mod_env: &[f64],
    bright: f64,
    seed: u64,
) {
    if start >= bus.l.len() {
        return;
    }
    let lead = cfg.lead;
    let model = cfg.model.min(6);
    let color = cfg.color;
    let base_cut = (if lead {
        140.0 * (cfg.cutoff * 4.9).exp2()
    } else {
        90.0 * (cfg.cutoff * 4.6).exp2()
    }) * bright
        * if model == 2 { 1.8 } else { 1.0 };
    let k = clampf(2.0 - 1.9 * cfg.res, 0.1, 2.0);
    let env_oct = (0.9 + 2.9 * cfg.env) * if accent { 1.45 } else { 1.0 };
    let amp_tau = (0.06 + 0.55 * cfg.decay) * SRF * if accent { 1.12 } else { 1.0 };
    let env_tau = (0.032 + 0.22 * cfg.decay) * SRF;
    let attack = 0.0025 * SRF;
    let release = (0.014 + 0.055 * cfg.decay) * SRF;
    let gate = gate_samples.max(0.01 * SRF);
    let max_len = bus.l.len() - start;
    let ks_tail = if model == 6 { (0.3 + 2.6 * cfg.decay) * SRF * 0.6 } else { 0.0 };
    let len = (((gate + release * 4.0).max(ks_tail).min(3.5 * SRF)) as usize).min(max_len);
    if len == 0 {
        return;
    }

    let mut rng = Rng::new(seed ^ 0x4004);
    let mut out = vec![0.0_f64; len];
    let mut phase = 0.0_f64;
    let mut sub_phase = 0.0_f64;
    let mut ph = [0.0_f64; 7];
    for v in ph.iter_mut() {
        *v = rng.bipolar() * 0.5 + 0.5;
    }
    let mut mod_phase = 0.0_f64;
    let mut svf = Svf::default();
    let glide_len = 0.055 * SRF;

    // Supersaw : 7 scies réparties sur ± spread demi-tons.
    let spread = 0.06 + 0.55 * color;
    let saw_off = [-1.0_f64, -0.64, -0.3, 0.0, 0.3, 0.64, 1.0];
    // FM : rapport modulateur / porteuse choisi par TIMBRE.
    let fm_ratios = [0.5_f64, 1.0, 1.5, 2.0, 3.0, 3.5, 4.0, 5.0, 7.0];
    let fm_ratio = fm_ratios[((color * 8.999) as usize).min(8)];
    // Reese : deux scies qui battent.
    let reese_det = 0.04 + 0.32 * color;

    // Pluck : corde de Karplus-Strong, accordée par délai fractionnaire.
    let mut ks_buf: Vec<f64> = Vec::new();
    let mut ks_w = 0usize;
    let mut ks_prev = 0.0_f64;
    let mut ks_g = 0.0_f64;
    let mut ks_s = 0.5_f64;
    let mut ks_d = 0.0_f64;
    if model == 6 {
        let period = SRF / f_to.max(20.0);
        ks_s = 0.5 - 0.36 * color;
        ks_d = (period - ks_s).max(2.0);
        let size = ks_d.ceil() as usize + 4;
        ks_buf = vec![0.0; size];
        let c = 0.12 + 0.8 * color;
        let mut lp = 0.0_f64;
        let mut peak = 1e-9_f64;
        for v in ks_buf.iter_mut() {
            lp += (rng.bipolar() - lp) * c;
            *v = lp;
            peak = peak.max(lp.abs());
        }
        for v in ks_buf.iter_mut() {
            *v /= peak;
        }
        let t60 = (0.3 + 2.6 * cfg.decay) * if lead { 1.0 } else { 0.8 };
        ks_g = 10f64.powf(-3.0 / (t60 * f_to.max(20.0)));
    }

    for i in 0..len {
        let t = i as f64;
        let amp = if model == 6 {
            if t < gate {
                1.0
            } else {
                (-(t - gate) / (release * 2.0)).exp()
            }
        } else if t < gate {
            (1.0 - (-t / attack).exp()) * (-t / amp_tau).exp()
        } else {
            let held = (1.0 - (-gate / attack).exp()) * (-gate / amp_tau).exp();
            held * (-(t - gate) / release).exp()
        };
        let fenv = if t < gate {
            (-t / env_tau).exp()
        } else {
            let held = (-gate / env_tau).exp();
            held * (-(t - gate) / release).exp()
        };
        let m = mod_env
            .get(start + i)
            .copied()
            .unwrap_or(0.0)
            .clamp(0.0, 1.0);
        let cut = base_cut * (env_oct * fenv).exp2() * (2.2 * m).exp2();
        let freq = if slide && model != 6 {
            let x = (t / glide_len).min(1.0);
            let s = 0.5 - 0.5 * (PI * x).cos();
            f_from * (f_to / f_from).powf(s)
        } else {
            f_to
        };
        let dt = freq / SRF;
        phase += dt;
        if phase >= 1.0 {
            phase -= 1.0;
        }

        let mut raw = match model {
            1 => {
                let mut s = 0.0_f64;
                for (j, off) in saw_off.iter().enumerate() {
                    let d = dt * (off * spread / 12.0).exp2();
                    ph[j] += d;
                    wrap(&mut ph[j]);
                    s += saw_blep(ph[j], d) * if j == 3 { 1.0 } else { 0.72 };
                }
                s / 3.4
            }
            2 => {
                mod_phase += dt * fm_ratio;
                wrap(&mut mod_phase);
                let index = (0.4 + 5.0 * cfg.env) * (0.22 + 0.78 * fenv) * if accent { 1.3 } else { 1.0 };
                (TAU * phase + index * (TAU * mod_phase).sin()).sin()
            }
            3 => {
                let lfo = (TAU * (0.45 + 0.9 * color) * t / SRF).sin();
                let w = 0.5 + (0.08 + 0.36 * color) * lfo;
                let a = saw_blep(phase, dt) - saw_blep(phase + 1.0 - w, dt);
                let d2 = dt * (0.11_f64 / 12.0).exp2();
                ph[0] += d2;
                wrap(&mut ph[0]);
                let w2 = 0.5 - (0.08 + 0.36 * color) * lfo;
                let b = saw_blep(ph[0], d2) - saw_blep(ph[0] + 1.0 - w2, d2);
                (a + b) * 0.36
            }
            4 => {
                let drive = 1.0 + 7.0 * color * (0.35 + 0.65 * fenv) * if accent { 1.2 } else { 1.0 };
                let x = (TAU * phase).sin() * drive;
                (1.5 * x).sin() * 0.95
            }
            5 => {
                let d1 = dt * (reese_det / 12.0).exp2();
                let d2 = dt * (-reese_det / 12.0).exp2();
                ph[0] += d1;
                ph[1] += d2;
                wrap(&mut ph[0]);
                wrap(&mut ph[1]);
                (saw_blep(ph[0], d1) + saw_blep(ph[1], d2)) * 0.55
            }
            6 => {
                let size = ks_buf.len();
                let rp = ks_w as f64 + size as f64 - ks_d;
                let i0 = rp.floor() as usize % size;
                let i1 = (i0 + 1) % size;
                let fr = rp - rp.floor();
                let y = ks_buf[i0] * (1.0 - fr) + ks_buf[i1] * fr;
                let next = ks_g * ((1.0 - ks_s) * y + ks_s * ks_prev);
                ks_prev = y;
                ks_buf[ks_w] = next;
                ks_w = (ks_w + 1) % size;
                y * 0.9
            }
            _ => match cfg.wave {
                3 => (TAU * phase).sin(),
                w => osc(w, phase, dt),
            },
        };
        if !lead && model != 2 && model != 6 {
            // Un sub sinus une octave en dessous donne du poids à la basse.
            sub_phase += 0.5 * dt;
            if sub_phase >= 1.0 {
                sub_phase -= 1.0;
            }
            raw = raw * 0.82 + (TAU * sub_phase).sin() * 0.38;
        }
        let (low, band, high) = svf.tick(raw, cut, k);
        let filtered = match cfg.ftype {
            1 => band * 1.7,
            2 => high,
            _ => low,
        };
        out[i] = filtered * amp * gain * VOICE_GAIN[model as usize] * (1.0 - 0.38 * m);
    }
    add_mono(bus, start, 1.0, pan, &out);
}

// ---------------------------------------------------------------------------
// Nappe (pad)
// ---------------------------------------------------------------------------

/// Nappe : 0 = strings (scies désaccordées), 1 = orgue (tirettes + vibrato),
/// 2 = verre (FM douce), 3 = voix (formants), 4 = drone (partiels qui dérivent).
const PAD_GAIN: [f64; 5] = [1.0, 0.87, 0.87, 0.47, 1.5];

fn render_pad(
    bus: &mut Bus,
    start: usize,
    step: &Step,
    part: &Part,
    gate_samples: f64,
    seed: u64,
    bright: f64,
) {
    if start >= bus.l.len() || step.chord.is_empty() {
        return;
    }
    let pv = |k: &str, d: f64| part.params.get(k).copied().unwrap_or(d);
    let model = pmodel(&part.params, 5);
    let color = pcolor(&part.params);
    let cutoff_norm = pv("cutoff", 0.45);
    let attack_norm = pv("attack", 0.45);
    let release_norm = pv("release", 0.5);
    let detune_norm = pv("detune", 0.5);

    let base_cut = 300.0 * (cutoff_norm * 3.5).exp2() * bright;
    let atk = (0.06 + 1.05 * attack_norm) * SRF;
    let release_s = 0.18 + 1.7 * release_norm;
    let rel_tau = release_s * SRF / 3.4;
    let gate = gate_samples.max(0.05 * SRF);
    let max_len = bus.l.len() - start;
    let len = ((gate + release_s * SRF * 1.15).min(6.0 * SRF) as usize).min(max_len);
    if len == 0 {
        return;
    }
    let det = ((3.0 + 16.0 * detune_norm) / 1200.0).exp2();
    let chord_len = step.chord.len() as f64;
    let base_gain = 0.30 / chord_len.sqrt() * PAD_GAIN[model as usize];
    let mut rng = Rng::new(seed ^ 0x5115);

    // Orgue : deux registres mélangés par TIMBRE.
    let organ_ratios = [0.5_f64, 1.0, 1.5, 2.0, 3.0, 4.0, 6.0];
    let flute = [0.35_f64, 1.0, 0.25, 0.55, 0.12, 0.22, 0.0];
    let full = [0.65_f64, 1.0, 0.55, 0.85, 0.6, 0.55, 0.4];
    // Voix : tableau de voyelles A E I O U (formants en Hz).
    let vowels = [
        [800.0_f64, 1150.0, 2900.0],
        [400.0, 1600.0, 2700.0],
        [350.0, 1700.0, 2700.0],
        [450.0, 800.0, 2830.0],
        [325.0, 700.0, 2530.0],
    ];
    let vpos = color * 3.999;
    let vi = vpos.floor() as usize;
    let vf = vpos - vi as f64;
    let formants: Vec<f64> = (0..3).map(|j| vowels[vi][j] * (1.0 - vf) + vowels[vi + 1][j] * vf).collect();
    // Verre : rapport FM choisi par TIMBRE.
    let glass_ratio = [1.0_f64, 2.0, 3.5, 5.0][((color * 3.999) as usize).min(3)];

    for (ci, iv) in step.chord.iter().enumerate() {
        let freq = midi_hz(part.root as f64 + *iv as f64);
        let mut ph_l = (ci as f64 * 0.137) % 1.0;
        let mut ph_r = (0.41 + ci as f64 * 0.219) % 1.0;
        let mut ph_c = (0.23 + ci as f64 * 0.31) % 1.0;
        let mut ph_m = 0.0_f64;
        let mut ph_m2 = 0.0_f64;
        let mut fl = Svf::default();
        let mut fr = Svf::default();
        let mut fmt_l = [Svf::default(), Svf::default(), Svf::default()];
        let mut fmt_r = [Svf::default(), Svf::default(), Svf::default()];
        let dtl = freq * det / SRF;
        let dtr = freq / det / SRF;
        let dtc = freq * 0.5 / SRF;
        let mut parts_ph = [0.0_f64; 8];
        let mut lfo_rate = [0.0_f64; 8];
        let mut lfo_ph = [0.0_f64; 8];
        for k in 0..8 {
            parts_ph[k] = rng.bipolar() * 0.5 + 0.5;
            lfo_rate[k] = (0.05 + 0.25 * (rng.bipolar() * 0.5 + 0.5)) / SRF;
            lfo_ph[k] = rng.bipolar() * 0.5 + 0.5;
        }
        let vib_rate = 5.6 / SRF;
        let vib_depth = 0.0012 + 0.004 * detune_norm;
        // Drone : incréments et niveaux des partiels calculés une fois par note.
        let mut drone_inc = [0.0_f64; 8];
        let mut drone_amp = [0.0_f64; 8];
        let drone_wl = &mut [0.0_f64; 8];
        let drone_wr = &mut [0.0_f64; 8];
        if model == 4 {
            let stretch = 0.004 * color;
            for k in 0..8 {
                let kf = (k + 1) as f64;
                drone_inc[k] = dtc * 2.0 * kf * (1.0 + stretch * kf.powf(1.3));
                drone_amp[k] = (-(kf - 1.0) * (1.15 - cutoff_norm) * 0.45).exp() / kf.sqrt();
            }
        }

        for i in 0..len {
            let t = i as f64;
            let env = if t < atk {
                let x = t / atk;
                x * x * (3.0 - 2.0 * x)
            } else if t < gate {
                1.0
            } else {
                (-(t - gate) / rel_tau).exp()
            };
            let g = base_gain * env;
            let (sl, sr) = match model {
                1 => {
                    let vib = 1.0 + vib_depth * fsin(vib_rate * t);
                    let mut s = 0.0_f64;
                    for (k, r) in organ_ratios.iter().enumerate() {
                        parts_ph[k] += dtc * 2.0 * r * vib;
                        wrap(&mut parts_ph[k]);
                        let a = flute[k] * (1.0 - color) + full[k] * color;
                        s += fsin(parts_ph[k]) * a;
                    }
                    s *= 0.34;
                    let trem = 0.22 * fsin(vib_rate * 0.92 * t);
                    let (lo, _, _) = fl.tick(s, base_cut * 3.0, 1.4);
                    (lo * (1.0 + trem), lo * (1.0 - trem))
                }
                2 => {
                    let idx = 0.6 + 2.4 * (-t / (0.9 * SRF)).exp() + 0.6 * cutoff_norm;
                    ph_m += dtl * glass_ratio;
                    ph_m2 += dtr * glass_ratio;
                    wrap(&mut ph_m);
                    wrap(&mut ph_m2);
                    ph_l += dtl;
                    ph_r += dtr;
                    wrap(&mut ph_l);
                    wrap(&mut ph_r);
                    let a = fsin(ph_l + idx * fsin(ph_m) / TAU);
                    let b = fsin(ph_r + idx * fsin(ph_m2) / TAU);
                    (a * 0.7, b * 0.7)
                }
                3 => {
                    ph_l += dtl * (1.0 + 0.003 * fsin(vib_rate * t));
                    ph_r += dtr * (1.0 + 0.003 * fsin(vib_rate * 1.07 * t + 0.3));
                    wrap(&mut ph_l);
                    wrap(&mut ph_r);
                    let a = osc(0, ph_l, dtl);
                    let b = osc(0, ph_r, dtr);
                    let gains = [1.0_f64, 0.62, 0.32];
                    let mut ol = 0.0_f64;
                    let mut or = 0.0_f64;
                    for j in 0..3 {
                        let (_, bl, _) = fmt_l[j].tick(a, formants[j], 0.14);
                        let (_, br, _) = fmt_r[j].tick(b, formants[j] * 1.01, 0.14);
                        ol += bl * gains[j];
                        or += br * gains[j];
                    }
                    let (lo, _, _) = fl.tick(ol, base_cut * 4.0, 1.6);
                    let (ro, _, _) = fr.tick(or, base_cut * 4.0, 1.6);
                    (lo * 0.9, ro * 0.9)
                }
                4 => {
                    // Les LFO lents sont mis à jour tous les 32 échantillons.
                    if i % 32 == 0 {
                        for k in 0..8 {
                            lfo_ph[k] += lfo_rate[k] * 32.0;
                            let wob = fsin(lfo_ph[k]);
                            drone_wl[k] = drone_amp[k] * (0.55 + 0.45 * wob);
                            drone_wr[k] = drone_amp[k] * (0.55 - 0.45 * wob);
                        }
                    }
                    let mut l = 0.0_f64;
                    let mut r = 0.0_f64;
                    for k in 0..8 {
                        parts_ph[k] += drone_inc[k];
                        wrap(&mut parts_ph[k]);
                        let s = fsin(parts_ph[k]);
                        l += s * drone_wl[k];
                        r += s * drone_wr[k];
                    }
                    (l * 0.42, r * 0.42)
                }
                _ => {
                    let cut = base_cut * (1.0 + 0.3 * env);
                    ph_l += dtl;
                    ph_r += dtr;
                    wrap(&mut ph_l);
                    wrap(&mut ph_r);
                    let sl = osc(0, ph_l, dtl);
                    let sr = osc(0, ph_r, dtr);
                    let (lo, _, _) = fl.tick(sl, cut, 1.75);
                    let (ro, _, _) = fr.tick(sr, cut, 1.75);
                    (lo * 0.78, ro * 0.78)
                }
            };
            ph_c += dtc;
            if ph_c >= 1.0 {
                ph_c -= 1.0;
            }
            let tri = if model == 0 { (1.0 - 4.0 * (ph_c - 0.5).abs()) * 0.14 } else { 0.0 };
            bus.l[start + i] += (sl + tri) * g;
            bus.r[start + i] += (sr + tri) * g;
        }
    }
}

// ---------------------------------------------------------------------------
// Effets de sortie
// ---------------------------------------------------------------------------

struct Comb {
    buf: Vec<f64>,
    idx: usize,
    store: f64,
}

impl Comb {
    fn new(len: usize) -> Self {
        Comb {
            buf: vec![0.0; len.max(1)],
            idx: 0,
            store: 0.0,
        }
    }

    #[inline]
    fn process(&mut self, input: f64, feedback: f64, damp: f64) -> f64 {
        let out = self.buf[self.idx];
        self.store = out * (1.0 - damp) + self.store * damp;
        self.buf[self.idx] = input + self.store * feedback;
        self.idx += 1;
        if self.idx >= self.buf.len() {
            self.idx = 0;
        }
        out
    }
}

struct Allpass {
    buf: Vec<f64>,
    idx: usize,
}

impl Allpass {
    fn new(len: usize) -> Self {
        Allpass {
            buf: vec![0.0; len.max(1)],
            idx: 0,
        }
    }

    #[inline]
    fn process(&mut self, input: f64) -> f64 {
        let out = self.buf[self.idx];
        self.buf[self.idx] = input + out * 0.5;
        self.idx += 1;
        if self.idx >= self.buf.len() {
            self.idx = 0;
        }
        out - input
    }
}

fn schroeder_reverb(send: &[f64], space: f64) -> (Vec<f64>, Vec<f64>) {
    let n = send.len();
    let scale = SRF / 44100.0;
    let mut cl: Vec<Comb> = [1116.0, 1188.0, 1277.0, 1356.0]
        .iter()
        .map(|&d| Comb::new((d * scale) as usize))
        .collect();
    let mut cr: Vec<Comb> = [1139.0, 1211.0, 1300.0, 1379.0]
        .iter()
        .map(|&d| Comb::new((d * scale) as usize))
        .collect();
    let mut al: Vec<Allpass> = [556.0, 441.0]
        .iter()
        .map(|&d| Allpass::new((d * scale) as usize))
        .collect();
    let mut ar: Vec<Allpass> = [579.0, 464.0]
        .iter()
        .map(|&d| Allpass::new((d * scale) as usize))
        .collect();

    let mut out_l = vec![0.0_f64; n];
    let mut out_r = vec![0.0_f64; n];
    let feedback = 0.82;
    let damp = 0.24;

    for i in 0..n {
        let x = send[i] * space;
        let mut acc_l = 0.0;
        for c in cl.iter_mut() {
            acc_l += c.process(x, feedback, damp);
        }
        let mut acc_r = 0.0;
        for c in cr.iter_mut() {
            acc_r += c.process(x, feedback, damp);
        }
        let mut yl = acc_l;
        for a in al.iter_mut() {
            yl = a.process(yl);
        }
        let mut yr = acc_r;
        for a in ar.iter_mut() {
            yr = a.process(yr);
        }
        out_l[i] = yl;
        out_r[i] = yr;
    }
    (out_l, out_r)
}

// ---------------------------------------------------------------------------
// Rendu complet
// ---------------------------------------------------------------------------

fn steps_for_bar<'a>(part: &'a Part, bar: usize) -> Option<&'a [Step]> {
    let clip = part.clips.get(bar).copied().unwrap_or(1);
    let steps: &[Step] = match clip {
        1 => &part.steps,
        2 => &part.steps_b,
        _ => return None,
    };
    if steps.len() < 16 {
        return None;
    }
    Some(&steps[..16])
}

fn add_env_shape(buf: &mut [f64], start: usize, attack: f64, hold: f64, tau: f64, gain: f64) {
    if start >= buf.len() || tau <= 0.0 || gain <= 0.0 {
        return;
    }
    let a = attack.max(0.0);
    let h = hold.max(0.0);
    let total = a + h + tau * 6.5;
    let end = (start as f64 + (total * SRF).ceil()).min(buf.len() as f64) as usize;
    for i in start..end {
        let t = (i - start) as f64 / SRF;
        let env = if a > 0.0 && t < a {
            t / a
        } else if t < a + h {
            1.0
        } else {
            (-(t - a - h) / tau).exp()
        };
        buf[i] += env * gain;
    }
}

fn build_envelopes(song: &Song, n: usize, step_samples: f64, step_sec: f64) -> Vec<Vec<f64>> {
    let mut envs: Vec<Vec<f64>> = (0..6).map(|_| vec![0.0_f64; n]).collect();
    for part in &song.parts {
        if !part.enabled || part.idx >= 6 {
            continue;
        }
        let idx = part.idx;
        let pv = |k: &str, d: f64| part.params.get(k).copied().unwrap_or(d);
        for bar in 0..song.bars {
            let Some(steps) = steps_for_bar(part, bar) else { continue };
            for s in 0..16 {
                let st = &steps[s];
                if !st.on {
                    continue;
                }
                let swung = idx != 0 && idx != 5;
                let start = event_start(s, bar, step_samples, song.swing, swung);
                let acc = if st.accent { 1.14 } else { 1.0 };
                match idx {
                    0 => add_env_shape(
                        &mut envs[0],
                        start,
                        0.001,
                        0.0,
                        0.13 + 0.24 * pv("decay", 0.45),
                        1.0,
                    ),
                    1 => add_env_shape(
                        &mut envs[1],
                        start,
                        0.002,
                        0.02,
                        0.06 + 0.12 * pv("decay", 0.35) * acc,
                        1.0,
                    ),
                    2 => {
                        let tau = if st.open {
                            0.07 + 0.13 * pv("decay", 0.35)
                        } else {
                            0.014 + 0.04 * pv("decay", 0.35)
                        };
                        add_env_shape(&mut envs[2], start, 0.0006, 0.0, tau, 0.95);
                    }
                    3 | 4 => {
                        let def_gate = if idx == 4 { 0.6 } else { 0.8 };
                        let gate = clampf(pv("gate", def_gate), 0.25, 16.0);
                        let hold = gate * step_sec * 0.8;
                        add_env_shape(&mut envs[idx], start, 0.003, hold, 0.045, acc);
                    }
                    5 => {
                        let gate = clampf(pv("gate", 7.6), 0.5, 16.0);
                        let hold = gate * step_sec * 0.75;
                        add_env_shape(&mut envs[5], start, 0.09, hold, 0.26, 1.0);
                    }
                    _ => {}
                }
            }
        }
        let peak = envs[idx].iter().fold(0.0_f64, |m, &v| m.max(v));
        if peak > 1e-9 {
            for v in envs[idx].iter_mut() {
                *v = (*v / peak).clamp(0.0, 1.0);
            }
        }
    }
    envs
}

fn build_mods(song: &Song, envs: &[Vec<f64>], n: usize) -> Vec<Vec<f64>> {
    let mut mods: Vec<Vec<f64>> = (0..6).map(|_| vec![0.0_f64; n]).collect();
    for &(from, to) in &song.cables {
        if from >= 6 || to >= 6 || from == to {
            continue;
        }
        let src = &envs[from];
        let dst = &mut mods[to];
        for i in 0..n {
            dst[i] = (dst[i] + src[i]).min(1.0);
        }
    }
    mods
}

fn part_mix(idx: usize) -> (f64, f64, f64) {
    match idx {
        0 => (0.88, 0.0, 0.012),
        1 => (0.54, 0.14, 0.22),
        2 => (0.40, 0.05, 0.08),
        3 => (0.72, 0.02, 0.0),
        4 => (0.52, 0.55, 0.38),
        5 => (0.62, 0.30, 0.55),
        _ => (0.0, 0.0, 0.0),
    }
}

/// Rend un morceau complet, ou une seule piste (stem) si `song.stem` est défini.
pub fn render_song(song: &Song) -> Vec<u8> {
    let step_sec = 60.0 / song.bpm / 4.0;
    let bar_sec = step_sec * 16.0;
    let body_sec = bar_sec * song.bars as f64;
    let total_sec = body_sec + TAIL_SEC;
    let n = (total_sec * SRF).round() as usize;
    let step_samples = step_sec * SRF;
    let target_stem = song.stem;

    let envs = build_envelopes(song, n, step_samples, step_sec);
    let mods = build_mods(song, &envs, n);
    drop(envs);
    let auto_factor = |bar: usize| -> f64 {
        let a = song.automation.get(bar).copied().unwrap_or(0.5);
        (2.4 * (a - 0.5)).exp2()
    };

    let mut buses: Vec<Option<Bus>> = (0..6).map(|_| None).collect();

    for part in &song.parts {
        if !part.enabled || part.idx >= 6 {
            continue;
        }
        let idx = part.idx;
        if let Some(t) = target_stem {
            if t != idx {
                continue;
            }
        }
        let pv = |k: &str, d: f64| part.params.get(k).copied().unwrap_or(d);
        let mut bus = Bus::new(n);

        match idx {
            0 => {
                for bar in 0..song.bars {
                    let Some(steps) = steps_for_bar(part, bar) else { continue };
                    for s in 0..16 {
                        let st = &steps[s];
                        if !st.on {
                            continue;
                        }
                        let start = event_start(s, bar, step_samples, song.swing, false);
                        let seed = song.seed
                            ^ ((bar * 16 + s) as u64).wrapping_mul(0x9E37_79B9)
                            ^ 0x1001;
                        render_kick(&mut bus, start, st, &part.params, seed);
                    }
                }
            }
            1 => {
                for bar in 0..song.bars {
                    let Some(steps) = steps_for_bar(part, bar) else { continue };
                    for s in 0..16 {
                        let st = &steps[s];
                        if !st.on {
                            continue;
                        }
                        let start = event_start(s, bar, step_samples, song.swing, true);
                        let seed = song.seed
                            ^ ((bar * 16 + s) as u64).wrapping_mul(0x9E37_79B9)
                            ^ 0x2002;
                        render_clap(&mut bus, start, st, &part.params, seed);
                    }
                }
            }
            2 => {
                for bar in 0..song.bars {
                    let Some(steps) = steps_for_bar(part, bar) else { continue };
                    for s in 0..16 {
                        let st = &steps[s];
                        if !st.on {
                            continue;
                        }
                        let start = event_start(s, bar, step_samples, song.swing, true);
                        let seed = song.seed
                            ^ ((bar * 16 + s) as u64).wrapping_mul(0x9E37_79B9)
                            ^ 0x3003;
                        render_hat(&mut bus, start, st, &part.params, seed);
                    }
                }
            }
            3 | 4 => {
                let is_lead = idx == 4;
                let gate_steps = clampf(pv("gate", if is_lead { 0.6 } else { 0.8 }), 0.25, 16.0);
                let gate_samples = gate_steps * step_samples;
                let cfg = VoiceCfg {
                    model: pmodel(&part.params, 7),
                    wave: (pv("wave", 0.0).round() as i64).rem_euclid(4) as u8,
                    color: pcolor(&part.params),
                    ftype: (pv("ftype", 0.0).round() as i64).rem_euclid(3) as u8,
                    cutoff: clampf(pv("cutoff", 0.45), 0.0, 1.0),
                    res: clampf(pv("res", 0.5), 0.0, 1.0),
                    env: clampf(pv("env", 0.5), 0.0, 1.0),
                    decay: clampf(pv("decay", 0.4), 0.0, 1.0),
                    lead: is_lead,
                };
                let mut last_freq: Option<f64> = None;
                let mod_env = &mods[idx];

                for bar in 0..song.bars {
                    let Some(steps) = steps_for_bar(part, bar) else {
                        last_freq = None;
                        continue;
                    };
                    let bright = auto_factor(bar);
                    for s in 0..16 {
                        let st = &steps[s];
                        if !st.on {
                            continue;
                        }
                        let freq_to = midi_hz((part.root + st.note) as f64).clamp(18.0, 5000.0);
                        let from = last_freq.unwrap_or(freq_to);
                        let slide = st.slide && last_freq.is_some();
                        let start = event_start(s, bar, step_samples, song.swing, true);
                        let gain = if is_lead {
                            0.72 + if st.accent { 0.16 } else { 0.0 }
                        } else {
                            0.92 + if st.accent { 0.18 } else { 0.0 }
                        };
                        let seed = song.seed
                            ^ ((bar * 16 + s) as u64).wrapping_mul(0x9E37_79B9)
                            ^ if is_lead { 0x4404 } else { 0x3303 };
                        render_mono_voice(
                            &mut bus,
                            start,
                            from,
                            freq_to,
                            gate_samples,
                            &cfg,
                            st.accent,
                            slide,
                            gain,
                            if is_lead { 0.12 } else { 0.0 },
                            mod_env,
                            bright,
                            seed,
                        );
                        last_freq = Some(freq_to);
                    }
                }
            }
            5 => {
                let gate_steps = clampf(pv("gate", 7.6), 0.5, 16.0);
                let gate_samples = gate_steps * step_samples;
                for bar in 0..song.bars {
                    let Some(steps) = steps_for_bar(part, bar) else { continue };
                    let bright = auto_factor(bar);
                    for s in 0..16 {
                        let st = &steps[s];
                        if !st.on || st.chord.is_empty() {
                            continue;
                        }
                        let start = event_start(s, bar, step_samples, song.swing, false);
                        let seed = song.seed
                            ^ ((bar * 16 + s) as u64).wrapping_mul(0x9E37_79B9)
                            ^ 0x5005;
                        render_pad(&mut bus, start, st, part, gate_samples, seed, bright);
                    }
                }
            }
            _ => {}
        }

        // Câbles : les parties rythmiques et la nappe sont hachées ou pompées
        // par l'enveloppe du module source. BASS et LEAD modulent leur filtre
        // directement dans la voix.
        let depth = match idx {
            0 => 0.72,
            1 => 0.80,
            2 => 0.82,
            5 => 0.86,
            _ => 0.0,
        };
        if depth > 0.0 && !song.cables.is_empty() {
            let env = &mods[idx];
            for i in 0..n {
                let g = (1.0 - depth * env[i]).max(0.0);
                bus.l[i] *= g;
                bus.r[i] *= g;
            }
        }
        // Fondus de liaison : la mesure marquée fond à l'entrée et la
        // précédente s'éteint juste avant la barre.
        if !song.fades.is_empty() {
            let bar_samples = (bar_sec * SRF).round() as usize;
            let fin = ((0.32 * SRF) as usize).max(1);
            let fout = ((0.16 * SRF) as usize).max(1);
            for bar in 0..song.bars {
                if song.fades.get(bar).copied().unwrap_or(0) == 0 {
                    continue;
                }
                let start = bar.saturating_mul(bar_samples);
                if start < n {
                    let len = fin.min(n - start);
                    for k in 0..len {
                        let t = k as f64 / len as f64;
                        let g = t * t * (3.0 - 2.0 * t);
                        bus.l[start + k] *= g;
                        bus.r[start + k] *= g;
                    }
                }
                if bar > 0 {
                    let end = start.min(n);
                    let len = fout.min(end);
                    for k in 0..len {
                        let t = k as f64 / len as f64;
                        let g = 1.0 - t * t * (3.0 - 2.0 * t);
                        let at = end - len + k;
                        bus.l[at] *= g;
                        bus.r[at] *= g;
                    }
                }
            }
        }
        buses[idx] = Some(bus);
    }

    // Mixage : chaque partie a un niveau et des départs delay / réverb.
    let mut dry_l = vec![0.0_f64; n];
    let mut dry_r = vec![0.0_f64; n];
    let mut send_delay = vec![0.0_f64; n];
    let mut send_verb = vec![0.0_f64; n];

    let mut gains = [1.0_f64; 6];
    let mut pans = [0.0_f64; 6];
    for part in &song.parts {
        if part.idx < 6 {
            gains[part.idx] = part.gain;
            pans[part.idx] = part.pan;
        }
    }

    for idx in 0..6 {
        let Some(bus) = &buses[idx] else { continue };
        let (vol, dsend, vsend) = part_mix(idx);
        let gv = vol * gains[idx];
        if gv <= 0.0 {
            continue;
        }
        let pan = pans[idx];
        let bal_l = if pan > 0.0 { 1.0 - pan } else { 1.0 };
        let bal_r = if pan < 0.0 { 1.0 + pan } else { 1.0 };
        for i in 0..n {
            let l = bus.l[i] * bal_l;
            let r = bus.r[i] * bal_r;
            dry_l[i] += l * gv;
            dry_r[i] += r * gv;
            let mono = (l + r) * 0.5 * gv;
            send_delay[i] += mono * dsend;
            send_verb[i] += mono * vsend;
        }
    }
    drop(buses);

    // Delay ping-pong (croche pointée).
    let mut echo_l = vec![0.0_f64; n];
    let mut echo_r = vec![0.0_f64; n];
    if song.fx.delay > 0.0005 {
        let d = ((3.0 * step_sec * SRF).round() as usize).clamp(1, (n / 3).max(1));
        let fb = 0.42;
        let damp = 0.32;
        let mut lp = 0.0_f64;
        for i in 0..n {
            let input = send_delay[i] * song.fx.delay;
            let from_r = if i >= d { echo_r[i - d] } else { 0.0 };
            let x = input + fb * from_r;
            lp = x * (1.0 - damp) + lp * damp;
            echo_l[i] = lp;
            if i >= d {
                echo_r[i] = 0.86 * echo_l[i - d];
            }
        }
    }

    // Réverbération stéréo.
    let (verb_l, verb_r) = if song.fx.space > 0.0005 {
        schroeder_reverb(&send_verb, song.fx.space)
    } else {
        (vec![0.0_f64; n], vec![0.0_f64; n])
    };

    // Master : saturation douce. Le mix est normalisé à 0,9 ; un stem garde
    // ses niveaux relatifs et n'est limité que s'il dépasse 0,98.
    let drive = clampf(song.fx.drive, 0.0, 1.0);
    let dg = 1.0 + 1.6 * drive;
    let dgn = dg.tanh();
    let mut out_l = vec![0.0_f64; n];
    let mut out_r = vec![0.0_f64; n];
    let mut peak = 0.0_f64;
    // CRUSH : réduction de bits et d'échantillonnage après la saturation.
    let crush = clampf(song.fx.crush, 0.0, 1.0);
    let hold = 1 + (crush * crush * 15.0) as usize;
    let q = (2.0_f64).powf(15.0 - 11.0 * crush);
    let (mut hl, mut hr) = (0.0_f64, 0.0_f64);
    for i in 0..n {
        let xl = dry_l[i] + 0.9 * echo_l[i] + 0.24 * verb_l[i];
        let xr = dry_r[i] + 0.9 * echo_r[i] + 0.24 * verb_r[i];
        let mut yl = (xl * dg).tanh() / dgn;
        let mut yr = (xr * dg).tanh() / dgn;
        if crush > 0.01 {
            if i % hold == 0 {
                hl = (yl * q).round() / q;
                hr = (yr * q).round() / q;
            }
            yl = hl * 0.65 + yl * 0.35 * (1.0 - crush);
            yr = hr * 0.65 + yr * 0.35 * (1.0 - crush);
        }
        out_l[i] = yl;
        out_r[i] = yr;
        peak = peak.max(yl.abs()).max(yr.abs());
    }

    let master = clampf(song.fx.master, 0.0, 1.0);
    let norm = if target_stem.is_some() {
        let mut s = if peak > 0.98 { 0.98 / peak } else { 1.0 };
        s *= master;
        if peak * s > 0.98 {
            s = 0.98 / peak;
        }
        s
    } else if peak > 1e-7 {
        0.9 * master / peak
    } else {
        0.0
    };

    // Fondu d'entrée et de sortie.
    let fade_in = 0.0015 * SRF;
    let fade_out = (0.28 * SRF).min(n as f64 * 0.25).max(1.0);
    for i in 0..n {
        let mut g = norm;
        let fi = i as f64;
        if fi < fade_in {
            g *= fi / fade_in;
        }
        let rem = (n - 1 - i) as f64;
        if rem < fade_out {
            g *= (rem / fade_out).powf(1.5);
        }
        out_l[i] *= g;
        out_r[i] *= g;
    }

    encode_wav_24(&out_l, &out_r)
}

pub fn encode_wav_24(l: &[f64], r: &[f64]) -> Vec<u8> {
    let frames = l.len().min(r.len());
    let data_len = frames * 6;
    let mut wav = Vec::with_capacity(44 + data_len);
    wav.extend_from_slice(b"RIFF");
    wav.extend_from_slice(&((36 + data_len) as u32).to_le_bytes());
    wav.extend_from_slice(b"WAVE");
    wav.extend_from_slice(b"fmt ");
    wav.extend_from_slice(&16u32.to_le_bytes());
    wav.extend_from_slice(&1u16.to_le_bytes()); // PCM
    wav.extend_from_slice(&2u16.to_le_bytes()); // stéréo
    wav.extend_from_slice(&SR.to_le_bytes());
    wav.extend_from_slice(&(SR * 6).to_le_bytes()); // octets par seconde
    wav.extend_from_slice(&6u16.to_le_bytes()); // alignement par bloc
    wav.extend_from_slice(&24u16.to_le_bytes());

    wav.extend_from_slice(b"data");
    wav.extend_from_slice(&(data_len as u32).to_le_bytes());

    let mut write_sample = |x: f64| {
        let v = (clampf(x, -1.0, 1.0) * 8_388_607.0).round() as i32;
        let u = v as u32;
        wav.push((u & 0xFF) as u8);
        wav.push(((u >> 8) & 0xFF) as u8);
        wav.push(((u >> 16) & 0xFF) as u8);
    };
    for i in 0..frames {
        write_sample(l[i]);
        write_sample(r[i]);
    }
    wav
}
