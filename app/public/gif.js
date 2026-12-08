// A small animated-GIF encoder (GIF89a, 256-colour global palette, LZW), no dependencies.
// Runs in the browser and in Node. Used to turn a cat's animation into a GIF you can post.

class Bytes {
  constructor(n = 1 << 20) { this.buf = new Uint8Array(n); this.n = 0; }
  grow(k) { if (this.n + k <= this.buf.length) return; let m = this.buf.length * 2; while (m < this.n + k) m *= 2; const b = new Uint8Array(m); b.set(this.buf.subarray(0, this.n)); this.buf = b; }
  byte(b) { this.grow(1); this.buf[this.n++] = b & 255; }
  word(v) { this.byte(v); this.byte(v >> 8); }
  str(s) { for (let i = 0; i < s.length; i++) this.byte(s.charCodeAt(i)); }
  bytes(a, len) { this.grow(len); this.buf.set(a.subarray(0, len), this.n); this.n += len; }
  out() { return this.buf.slice(0, this.n); }
}

/** LZW-compress one frame of palette indices into GIF image data sub-blocks. */
function lzw(w, indices, minCode = 8) {
  w.byte(minCode);
  const clear = 1 << minCode, eoi = clear + 1;
  let codeSize = minCode + 1, next = eoi + 1;
  let table = new Map();
  let cur = 0, bits = 0;
  const block = new Uint8Array(255); let bl = 0;
  const put = (b) => { block[bl++] = b; if (bl === 255) { w.byte(255); w.bytes(block, 255); bl = 0; } };
  const emit = (code) => { cur |= code << bits; bits += codeSize; while (bits >= 8) { put(cur & 255); cur >>>= 8; bits -= 8; } };
  emit(clear);
  let prefix = indices[0];
  for (let i = 1; i < indices.length; i++) {
    const k = indices[i], key = (prefix << 8) | k, hit = table.get(key);
    if (hit !== undefined) { prefix = hit; continue; }
    emit(prefix);
    if (next === 4096) { emit(clear); table = new Map(); codeSize = minCode + 1; next = eoi + 1; }
    else { if (next >= (1 << codeSize)) codeSize++; table.set(key, next++); }
    prefix = k;
  }
  emit(prefix);
  emit(eoi);
  if (bits > 0) put(cur & 255);
  if (bl) { w.byte(bl); w.bytes(block, bl); }
  w.byte(0);
}

/**
 * Encode frames into an animated GIF.
 * @param {number} width
 * @param {number} height
 * @param {number[][]} palette up to 256 [r,g,b]
 * @param {Uint8Array[]} frames one palette index per pixel, row by row
 * @param {number} delayCs frame delay in hundredths of a second
 * @returns {Uint8Array} the .gif file
 */
export function encodeGIF(width, height, palette, frames, delayCs = 8) {
  const w = new Bytes(Math.max(1 << 16, width * height * frames.length >> 2));
  w.str("GIF89a"); w.word(width); w.word(height);
  w.byte(0xf7); w.byte(0); w.byte(0);                                   // 256-colour global table
  for (let i = 0; i < 256; i++) { const c = palette[i] || [0, 0, 0]; w.byte(c[0]); w.byte(c[1]); w.byte(c[2]); }
  w.byte(0x21); w.byte(0xff); w.byte(11); w.str("NETSCAPE2.0"); w.byte(3); w.byte(1); w.word(0); w.byte(0); // loop forever
  for (const f of frames) {
    w.byte(0x21); w.byte(0xf9); w.byte(4); w.byte(0); w.word(delayCs); w.byte(0); w.byte(0);
    w.byte(0x2c); w.word(0); w.word(0); w.word(width); w.word(height); w.byte(0);
    lzw(w, f);
  }
  w.byte(0x3b);
  return w.out();
}

/** Map RGBA pixels to the nearest palette colour (cached per colour, so text edges stay cheap). */
export function quantize(rgba, palette, cache = new Map()) {
  const n = rgba.length >> 2, out = new Uint8Array(n);
  for (let i = 0; i < n; i++) {
    const r = rgba[i * 4], g = rgba[i * 4 + 1], b = rgba[i * 4 + 2], key = (r << 16) | (g << 8) | b;
    let idx = cache.get(key);
    if (idx === undefined) {
      let best = 1e9; idx = 0;
      for (let j = 0; j < palette.length; j++) { const p = palette[j], d = (p[0] - r) ** 2 * 3 + (p[1] - g) ** 2 * 4 + (p[2] - b) ** 2 * 2; if (d < best) { best = d; idx = j; } }
      cache.set(key, idx);
    }
    out[i] = idx;
  }
  return out;
}
