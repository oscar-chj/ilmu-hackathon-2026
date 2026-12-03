// Streamed speech arrives as raw PCM: mono, signed 16-bit little-endian, 48000 Hz (ILMU's own WAV output has this format, and
// tests/pcm.test.mjs compares the streamed byte count with a WAV of the same text). The stream has no header, so these two facts
// live here. A network chunk can end in the middle of a sample, so toFloat() hands the odd byte back to be put in front of the next chunk.
// Classic script (offscreen.html loads it); tests import it in Node. It sets globalThis.TT_PCM.
(() => {
  const RATE = 48000;

  // bytes: Uint8Array from the network. carry: the byte left over from the last chunk, or null.
  // Returns { samples: Float32Array in -1..1, rest: the byte left over, or null }.
  function toFloat(bytes, carry) {
    let b = bytes;
    if (carry?.length) { b = new Uint8Array(carry.length + bytes.length); b.set(carry); b.set(bytes, carry.length); }
    const n = b.length >> 1, samples = new Float32Array(n), dv = new DataView(b.buffer, b.byteOffset, n * 2);
    for (let i = 0; i < n; i++) samples[i] = dv.getInt16(i * 2, true) / 32768;
    return { samples, rest: b.length & 1 ? b.slice(b.length - 1) : null };
  }

  globalThis.TT_PCM = { RATE, toFloat, seconds: (byteCount) => byteCount / 2 / RATE };
})();
