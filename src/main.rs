//! MODULAWRECKED — petit serveur local et moteur de rendu natif.
//!
//! Lancement :  cargo run --release
//! Variables :  MODULAWRECKED_PORT (3000 par défaut), MODULAWRECKED_HOST (127.0.0.1)
//!
//! Aucune dépendance externe. L'interface est intégrée au binaire.
//! La même interface + engine.wasm forment le site hébergé sur GitHub Pages.

use modulawrecked::{json, synth};

use std::io::{Read, Write};
use std::net::{TcpListener, TcpStream};
use std::thread;
use std::time::{Duration, Instant};

const INDEX_HTML: &[u8] = include_bytes!("../index.html");
const STYLE_CSS: &[u8] = include_bytes!("../style.css");
const APP_JS: &[u8] = include_bytes!("../app.js");
const ENGINE_JS: &[u8] = include_bytes!("../engine.js");
const GEN_JS: &[u8] = include_bytes!("../gen.js");
const DECOR_JS: &[u8] = include_bytes!("../decor.js");
const DEFS_JS: &[u8] = include_bytes!("../engine/defs.js");
const WORKLET_JS: &[u8] = include_bytes!("../engine/worklet.js");
const FONTS: &[(&str, &[u8])] = &[
    ("/fonts/ibm-plex-mono-latin-400-normal.woff2", include_bytes!("../fonts/ibm-plex-mono-latin-400-normal.woff2")),
    ("/fonts/ibm-plex-mono-latin-500-normal.woff2", include_bytes!("../fonts/ibm-plex-mono-latin-500-normal.woff2")),
    ("/fonts/ibm-plex-mono-latin-600-normal.woff2", include_bytes!("../fonts/ibm-plex-mono-latin-600-normal.woff2")),
    ("/fonts/inter-latin-400-normal.woff2", include_bytes!("../fonts/inter-latin-400-normal.woff2")),
    ("/fonts/inter-latin-500-normal.woff2", include_bytes!("../fonts/inter-latin-500-normal.woff2")),
    ("/fonts/inter-latin-600-normal.woff2", include_bytes!("../fonts/inter-latin-600-normal.woff2")),
    ("/fonts/inter-latin-700-normal.woff2", include_bytes!("../fonts/inter-latin-700-normal.woff2")),
    ("/fonts/silkscreen-latin-400-normal.woff2", include_bytes!("../fonts/silkscreen-latin-400-normal.woff2")),
    ("/fonts/silkscreen-latin-700-normal.woff2", include_bytes!("../fonts/silkscreen-latin-700-normal.woff2")),
    ("/fonts/tektur-latin-500-normal.woff2", include_bytes!("../fonts/tektur-latin-500-normal.woff2")),
    ("/fonts/tektur-latin-700-normal.woff2", include_bytes!("../fonts/tektur-latin-700-normal.woff2")),
    ("/fonts/tektur-latin-800-normal.woff2", include_bytes!("../fonts/tektur-latin-800-normal.woff2")),
    ("/fonts/unifrakturcook-latin-700-normal.woff2", include_bytes!("../fonts/unifrakturcook-latin-700-normal.woff2")),
];

const MAX_BODY: usize = 2_000_000;

struct Request {
    method: String,
    path: String,
    body: Vec<u8>,
}

fn main() {
    let host = std::env::var("MODULAWRECKED_HOST").unwrap_or_else(|_| "127.0.0.1".to_string());
    let port = std::env::var("MODULAWRECKED_PORT")
        .ok()
        .and_then(|p| p.parse::<u16>().ok())
        .unwrap_or(3000);
    let addr = format!("{}:{}", host, port);

    let listener = match TcpListener::bind(&addr) {
        Ok(l) => l,
        Err(err) => {
            eprintln!("Impossible de démarrer sur {addr} : {err}");
            eprintln!("Le port est peut-être déjà utilisé. Essayez MODULAWRECKED_PORT=3001.");
            std::process::exit(1);
        }
    };

    println!();
    println!("  MODULAWRECKED — studio de racks aléatoires");
    println!("  Moteur Rust prêt sur http://127.0.0.1:{port}");
    println!("  Laissez cette fenêtre ouverte, puis ouvrez l'adresse dans votre navigateur.");
    println!("  Ctrl+C pour arrêter.");
    println!();

    for stream in listener.incoming() {
        match stream {
            Ok(stream) => {
                thread::spawn(move || {
                    serve(stream);
                });
            }
            Err(err) => eprintln!("Connexion refusée : {err}"),
        }
    }
}

fn serve(mut stream: TcpStream) {
    let _ = stream.set_read_timeout(Some(Duration::from_secs(20)));
    let _ = stream.set_write_timeout(Some(Duration::from_secs(40)));

    let req = match read_request(&mut stream) {
        Ok(req) => req,
        Err(msg) => {
            // On ne peut pas toujours répondre si le client a coupé, mais on essaie.
            let _ = respond(&mut stream, 400, "Bad Request", "text/plain; charset=utf-8", msg.as_bytes());
            return;
        }
    };

    let path = req.path.as_str();

    if req.method == "GET" || req.method == "HEAD" {
        let asset: Option<(&[u8], &str)> = match path {
            "/" | "/index.html" => Some((INDEX_HTML, "text/html; charset=utf-8")),
            "/style.css" => Some((STYLE_CSS, "text/css; charset=utf-8")),
            "/app.js" => Some((APP_JS, "text/javascript; charset=utf-8")),
            "/engine.js" => Some((ENGINE_JS, "text/javascript; charset=utf-8")),
            "/gen.js" => Some((GEN_JS, "text/javascript; charset=utf-8")),
            "/decor.js" => Some((DECOR_JS, "text/javascript; charset=utf-8")),
            "/engine/defs.js" => Some((DEFS_JS, "text/javascript; charset=utf-8")),
            "/engine/worklet.js" => Some((WORKLET_JS, "text/javascript; charset=utf-8")),
            _ => FONTS.iter().find(|(p, _)| *p == path).map(|(_, b)| (*b, "font/woff2")),
        };

        if let Some((bytes, ctype)) = asset {
            if req.method == "HEAD" {
                let _ = respond(&mut stream, 200, "OK", ctype, &[]);
            } else {
                let _ = respond(&mut stream, 200, "OK", ctype, bytes);
            }
            return;
        }

        if path == "/api/health" {
            let body = br#"{"ok":true,"engine":"modulawrecked-rust","version":"5.1.0"}"#;
            let _ = respond(&mut stream, 200, "OK", "application/json; charset=utf-8", body);
            return;
        }

        if path == "/favicon.ico" {
            let _ = respond(&mut stream, 204, "No Content", "image/x-icon", &[]);
            return;
        }
    }

    if req.method == "POST" && path == "/api/render" {
        handle_render(&mut stream, &req.body);
        return;
    }

    if path == "/api/render" {
        let _ = respond(&mut stream, 405, "Method Not Allowed", "text/plain; charset=utf-8", b"Utilisez POST.");
        return;
    }

    let _ = respond(&mut stream, 404, "Not Found", "text/plain; charset=utf-8", b"Page introuvable.");
}

fn handle_render(stream: &mut TcpStream, body: &[u8]) {
    let started = Instant::now();
    let text = match std::str::from_utf8(body) {
        Ok(t) => t,
        Err(_) => {
            let _ = respond(stream, 400, "Bad Request", "text/plain; charset=utf-8", b"Corps UTF-8 invalide.");
            return;
        }
    };

    let value = match json::parse(text) {
        Ok(v) => v,
        Err(err) => {
            let msg = format!("JSON invalide : {err}");
            let _ = respond(stream, 400, "Bad Request", "text/plain; charset=utf-8", msg.as_bytes());
            return;
        }
    };

    let song = match synth::parse_song(&value) {
        Ok(s) => s,
        Err(err) => {
            let msg = format!("Rack invalide : {err}");
            let _ = respond(stream, 400, "Bad Request", "text/plain; charset=utf-8", msg.as_bytes());
            return;
        }
    };

    let wav = synth::render_song(&song);
    let ms = started.elapsed().as_millis();
    let frames = wav.len().saturating_sub(44) / 6;
    let secs = frames as f64 / synth::SR as f64;
    let active = song.parts.iter().filter(|p| p.enabled).count();
    let stem = song
        .stem
        .and_then(|i| synth::PART_IDS.get(i).copied())
        .map(|id| format!(" · stem {id}"))
        .unwrap_or_default();
    println!(
        "  rendu : {:.0} BPM · {:.1} s · {} partie(s){} · {:.0} Ko · {} ms",
        song.bpm,
        secs,
        active,
        stem,
        wav.len() as f64 / 1024.0,
        ms
    );

    if let Err(err) = respond(stream, 200, "OK", "audio/wav", &wav) {
        eprintln!("  envoi WAV interrompu : {err}");
    }
}

fn respond(stream: &mut TcpStream, status: u16, reason: &str, ctype: &str, body: &[u8]) -> std::io::Result<()> {
    let head = format!(
        "HTTP/1.1 {status} {reason}\r\n\
         Content-Type: {ctype}\r\n\
         Content-Length: {}\r\n\
         Cache-Control: no-store\r\n\
         X-Content-Type-Options: nosniff\r\n\
         X-Engine: modulawrecked-rust/5.1.0\r\n\
         Connection: close\r\n\
         \r\n",
        body.len()
    );
    stream.write_all(head.as_bytes())?;
    stream.write_all(body)?;
    stream.flush()
}

fn read_request(stream: &mut TcpStream) -> Result<Request, String> {
    let mut buf: Vec<u8> = Vec::with_capacity(8192);
    let mut tmp = [0u8; 8192];
    let mut header_end: Option<usize> = None;

    loop {
        let n = stream
            .read(&mut tmp)
            .map_err(|e| format!("lecture impossible : {e}"))?;
        if n == 0 {
            break;
        }
        buf.extend_from_slice(&tmp[..n]);
        if let Some(pos) = find_bytes(&buf, b"\r\n\r\n") {
            header_end = Some(pos);
            break;
        }
        if buf.len() > 65_536 {
            return Err("en-têtes trop volumineux".to_string());
        }
    }

    let header_end = header_end.ok_or_else(|| "requête HTTP incomplète".to_string())?;
    let head = String::from_utf8_lossy(&buf[..header_end]).to_string();
    let mut lines = head.split("\r\n");
    let first = lines.next().ok_or_else(|| "ligne de requête absente".to_string())?;
    let mut parts = first.split_whitespace();
    let method = parts
        .next()
        .ok_or_else(|| "méthode absente".to_string())?
        .to_string();
    let target = parts
        .next()
        .ok_or_else(|| "chemin absent".to_string())?
        .to_string();

    let path = target.split('?').next().unwrap_or("/").to_string();
    if !path.starts_with('/') {
        return Err("chemin invalide".to_string());
    }

    let mut content_length = 0usize;
    for line in lines {
        if let Some((name, value)) = line.split_once(':') {
            if name.trim().eq_ignore_ascii_case("content-length") {
                content_length = value
                    .trim()
                    .parse::<usize>()
                    .map_err(|_| "Content-Length invalide".to_string())?;
            }
        }
    }
    if content_length > MAX_BODY {
        return Err("corps de requête trop volumineux".to_string());
    }

    let mut body = buf[header_end + 4..].to_vec();
    while body.len() < content_length {
        let n = stream
            .read(&mut tmp)
            .map_err(|e| format!("lecture du corps impossible : {e}"))?;
        if n == 0 {
            break;
        }
        body.extend_from_slice(&tmp[..n]);
        if body.len() > MAX_BODY + 1 {
            return Err("corps de requête trop volumineux".to_string());
        }
    }
    body.truncate(content_length);

    Ok(Request { method, path, body })
}

fn find_bytes(haystack: &[u8], needle: &[u8]) -> Option<usize> {
    if needle.is_empty() || haystack.len() < needle.len() {
        return None;
    }
    haystack
        .windows(needle.len())
        .position(|window| window == needle)
}
