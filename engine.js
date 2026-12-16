/* MODULAWRECKED — accès au moteur Rust.
   En local (serveur Rust) : requête POST api/render.
   Sur GitHub Pages : même code Rust compilé en WebAssembly (engine.wasm),
   exécuté dans un Web Worker pour ne jamais bloquer l'interface. */
(() => {
  'use strict';

  const state = { mode: null, wasm: null, loading: null, worker: null, workerFailed: false, nextId: 1, pending: new Map() };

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

  function ensureWorker() {
    if (state.worker) return state.worker;
    if (state.workerFailed || typeof Worker === 'undefined') return null;
    try {
      const worker = new Worker('engine-worker.js');
      worker.onmessage = (event) => {
        const data = event.data || {};
        const entry = state.pending.get(data.id);
        if (!entry) return;
        state.pending.delete(data.id);
        if (data.ok) entry.resolve(new Blob([data.buffer], { type: 'audio/wav' }));
        else entry.reject(new Error(data.error || 'rendu impossible'));
      };
      worker.onerror = (event) => {
        state.workerFailed = true;
        state.worker = null;
        for (const entry of state.pending.values()) entry.reject(new Error('worker de rendu indisponible'));
        state.pending.clear();
        if (event && event.preventDefault) event.preventDefault();
      };
      state.worker = worker;
      return worker;
    } catch (_) {
      state.workerFailed = true;
      return null;
    }
  }

  function renderInWorker(payload) {
    const worker = ensureWorker();
    if (!worker) return Promise.reject(new Error('worker indisponible'));
    const id = state.nextId++;
    const wasmUrl = new URL('engine.wasm', document.baseURI).href;
    return new Promise((resolve, reject) => {
      state.pending.set(id, { resolve, reject });
      worker.postMessage({ id, wasmUrl, payload });
    });
  }

  async function renderMainThread(payload) {
    const ex = await loadWasm();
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

    if (signal && signal.aborted) throw new DOMException('aborted', 'AbortError');
    if (!state.workerFailed) {
      try {
        return await renderInWorker(payload);
      } catch (err) {
        if (err && err.message === 'worker indisponible') { /* repli fil principal */ }
        else throw err;
      }
    }
    return renderMainThread(payload);
  }

  async function warm() {
    const mode = await detect();
    if (mode === 'wasm') {
      ensureWorker();
    }
    return mode;
  }

  window.ModulaEngine = {
    render,
    warm,
    mode: () => state.mode,
    workerActive: () => Boolean(state.worker),
  };
})();
