/* MODULAWRECKED — accès au moteur Rust.
   En local (serveur Rust) : requête POST api/render.
   Sur GitHub Pages : même code Rust compilé en WebAssembly (engine.wasm). */
(() => {
  'use strict';

  const state = { mode: null, wasm: null, loading: null };

  async function detect() {
    if (state.mode) return state.mode;
    try {
      const res = await fetch('api/health', { cache: 'no-store' });
      if (res.ok) {
        const info = await res.json();
        if (info && info.ok && info.engine === 'modulawrecked-rust') {
          state.mode = 'api';
          return 'api';
        }
      }
    } catch (_) { /* pas de serveur local : on passe par WebAssembly */ }
    state.mode = 'wasm';
    return 'wasm';
  }

  async function loadWasm() {
    if (state.wasm) return state.wasm;
    if (!state.loading) {
      state.loading = (async () => {
        const res = await fetch('engine.wasm', { cache: 'force-cache' });
        if (!res.ok) throw new Error('moteur WebAssembly introuvable (' + res.status + ')');
        let instance;
        try {
          const mod = await WebAssembly.instantiateStreaming(res.clone(), {});
          instance = mod.instance;
        } catch (_) {
          const bytes = await res.arrayBuffer();
          const mod = await WebAssembly.instantiate(bytes, {});
          instance = mod.instance;
        }
        state.wasm = instance.exports;
        return state.wasm;
      })().catch((err) => {
        state.loading = null;
        throw err;
      });
    }
    return state.loading;
  }

  async function render(payload, { signal } = {}) {
    const mode = await detect();
    if (mode === 'api') {
      const res = await fetch('api/render', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
        signal,
      });
      if (!res.ok) {
        let msg = '';
        try { msg = await res.text(); } catch (_) { /* ignore */ }
        throw new Error(msg || ('HTTP ' + res.status));
      }
      return res.blob();
    }

    const ex = await loadWasm();
    if (signal && signal.aborted) throw new DOMException('aborted', 'AbortError');
    const bytes = new TextEncoder().encode(JSON.stringify(payload));
    const ptr = ex.mw_alloc(bytes.length) >>> 0;
    if (!ptr) throw new Error('mémoire WebAssembly insuffisante');
    new Uint8Array(ex.memory.buffer, ptr, bytes.length).set(bytes);
    const outLen = ex.mw_render(ptr, bytes.length) >>> 0;
    ex.mw_dealloc(ptr, bytes.length);
    if (!outLen) {
      const errPtr = ex.mw_error_ptr() >>> 0;
      const errLen = ex.mw_error_len() >>> 0;
      const msg = errLen
        ? new TextDecoder().decode(new Uint8Array(ex.memory.buffer, errPtr, errLen))
        : 'rendu impossible';
      throw new Error(msg);
    }
    const resPtr = ex.mw_result_ptr() >>> 0;
    const resLen = ex.mw_result_len() >>> 0;
    const copy = new Uint8Array(ex.memory.buffer, resPtr, resLen).slice();
    return new Blob([copy], { type: 'audio/wav' });
  }

  async function warm() {
    const mode = await detect();
    if (mode === 'wasm') {
      try { await loadWasm(); } catch (_) { /* l'erreur réelle remontera au rendu */ }
    }
    return mode;
  }

  window.ModulaEngine = {
    render,
    warm,
    mode: () => state.mode,
  };
})();
