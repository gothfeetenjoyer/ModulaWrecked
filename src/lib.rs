//! MODULAWRECKED — bibliothèque du moteur.
//!
//! Le même code de synthèse sert au serveur local (binaire `modulawrecked`)
//! et à la version web hébergée sur GitHub Pages (WebAssembly).

pub mod json;
pub mod synth;

#[cfg(target_arch = "wasm32")]
mod wasm_api {
    use super::{json, synth};
    use std::cell::RefCell;

    thread_local! {
        static RESULT: RefCell<Vec<u8>> = RefCell::new(Vec::new());
        static ERROR: RefCell<Vec<u8>> = RefCell::new(Vec::new());
    }

    /// Réserve un tampon d'entrée de `len` octets dans la mémoire WebAssembly.
    #[no_mangle]
    pub extern "C" fn mw_alloc(len: usize) -> *mut u8 {
        let cap = len.max(1);
        let mut buf = Vec::<u8>::with_capacity(cap);
        let ptr = buf.as_mut_ptr();
        std::mem::forget(buf);
        ptr
    }

    /// Libère un tampon réservé par `mw_alloc`.
    #[no_mangle]
    pub extern "C" fn mw_dealloc(ptr: *mut u8, len: usize) {
        if ptr.is_null() {
            return;
        }
        let cap = len.max(1);
        unsafe {
            let _ = Vec::<u8>::from_raw_parts(ptr, 0, cap);
        }
    }

    /// Rend un rack JSON en WAV. Retourne la longueur du WAV (0 en cas d'erreur).
    #[no_mangle]
    pub extern "C" fn mw_render(ptr: *const u8, len: usize) -> usize {
        let outcome = (|| -> Result<Vec<u8>, String> {
            if ptr.is_null() && len > 0 {
                return Err("tampon invalide.".to_string());
            }
            let bytes = if len == 0 {
                &[][..]
            } else {
                unsafe { std::slice::from_raw_parts(ptr, len) }
            };
            let text = std::str::from_utf8(bytes).map_err(|_| "Corps UTF-8 invalide.".to_string())?;
            let value = json::parse(text)?;
            let song = synth::parse_song(&value)?;
            Ok(synth::render_song(&song))
        })();
        match outcome {
            Ok(wav) => {
                let len = wav.len();
                RESULT.with(|r| *r.borrow_mut() = wav);
                ERROR.with(|e| e.borrow_mut().clear());
                len
            }
            Err(msg) => {
                let bytes = msg.into_bytes();
                ERROR.with(|e| *e.borrow_mut() = bytes);
                RESULT.with(|r| r.borrow_mut().clear());
                0
            }
        }
    }

    #[no_mangle]
    pub extern "C" fn mw_result_ptr() -> *const u8 {
        RESULT.with(|r| r.borrow().as_ptr())
    }

    #[no_mangle]
    pub extern "C" fn mw_result_len() -> usize {
        RESULT.with(|r| r.borrow().len())
    }

    #[no_mangle]
    pub extern "C" fn mw_error_ptr() -> *const u8 {
        ERROR.with(|e| e.borrow().as_ptr())
    }

    #[no_mangle]
    pub extern "C" fn mw_error_len() -> usize {
        ERROR.with(|e| e.borrow().len())
    }
}
