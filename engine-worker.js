/* MODULAWRECKED — rendu du moteur Rust (WebAssembly) hors du fil principal.
   L'interface et la lecture audio restent fluides pendant un rendu. */
'use strict';

let wasm = null;
let loading = null;

function loadWasm(url) {
  if (wasm) return Promise.resolve(wasm);
  if (!loading) {
    loading = (async () => {
      const res = await fetch(url, { cache: 'force-cache' });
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
      wasm = instance.exports;
      return wasm;
    })().catch((err) => {
      loading = null;
      throw err;
    });
  }
  return loading;
}

self.onmessage = async (event) => {
  const data = event.data || {};
  const id = data.id;
  try {
    const ex = await loadWasm(data.wasmUrl);
    const bytes = new TextEncoder().encode(JSON.stringify(data.payload));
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
    self.postMessage({ id, ok: true, buffer: copy.buffer }, [copy.buffer]);
  } catch (err) {
    self.postMessage({ id, ok: false, error: err && err.message ? err.message : 'rendu impossible' });
  }
};
