/**
 * BLAKE3, for the file names Cloudflare Pages asks for. Node has no BLAKE3 of its own.
 * Written from the specification: https://github.com/BLAKE3-team/BLAKE3-specs
 */
const IV = Uint32Array.of(0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19);
// Which word of the block each step uses: every round shuffles the order of the one before.
const ORDER = [2, 6, 3, 10, 7, 0, 4, 13, 1, 11, 12, 5, 9, 14, 15, 8];
const SCHEDULE = [ORDER.map((_, i) => i)];
while (SCHEDULE.length < 7) SCHEDULE.push(ORDER.map((i) => SCHEDULE.at(-1)[i]));
const PLAN = Uint8Array.from(SCHEDULE.flat());
const [CHUNK_START, CHUNK_END, PARENT, ROOT] = [1, 2, 4, 8];
const [BLOCK, CHUNK] = [64, 1024];

const s = new Uint32Array(16);

function mix(a, b, c, d, x, y) {
  let t;
  s[a] = s[a] + s[b] + x;
  t = s[d] ^ s[a]; s[d] = (t >>> 16) | (t << 16);
  s[c] = s[c] + s[d];
  t = s[b] ^ s[c]; s[b] = (t >>> 12) | (t << 20);
  s[a] = s[a] + s[b] + y;
  t = s[d] ^ s[a]; s[d] = (t >>> 8) | (t << 24);
  s[c] = s[c] + s[d];
  t = s[b] ^ s[c]; s[b] = (t >>> 7) | (t << 25);
}

/** Returns the first eight words of the output, which is all a 256-bit hash needs. */
function compress(chaining, m, counter, length, flags) {
  s.set(chaining);
  s[8] = IV[0]; s[9] = IV[1]; s[10] = IV[2]; s[11] = IV[3];
  s[12] = counter;
  s[13] = counter / 2 ** 32;
  s[14] = length;
  s[15] = flags;
  for (let i = 0; i < 112; ) {
    mix(0, 4, 8, 12, m[PLAN[i++]], m[PLAN[i++]]);
    mix(1, 5, 9, 13, m[PLAN[i++]], m[PLAN[i++]]);
    mix(2, 6, 10, 14, m[PLAN[i++]], m[PLAN[i++]]);
    mix(3, 7, 11, 15, m[PLAN[i++]], m[PLAN[i++]]);
    mix(0, 5, 10, 15, m[PLAN[i++]], m[PLAN[i++]]);
    mix(1, 6, 11, 12, m[PLAN[i++]], m[PLAN[i++]]);
    mix(2, 7, 8, 13, m[PLAN[i++]], m[PLAN[i++]]);
    mix(3, 4, 9, 14, m[PLAN[i++]], m[PLAN[i++]]);
  }
  const out = new Uint32Array(8);
  for (let i = 0; i < 8; i++) out[i] = s[i] ^ s[i + 8];
  return out;
}

function readBlock(bytes, start, end) {
  const words = new Uint32Array(16);
  for (let i = start; i < end; i++) words[(i - start) >> 2] |= bytes[i] << (((i - start) & 3) * 8);
  return words;
}

function chunk(bytes, start, end, counter, root) {
  let chaining = IV;
  let flags = CHUNK_START;
  let at = start;
  for (; end - at > BLOCK; at += BLOCK) {
    chaining = compress(chaining, readBlock(bytes, at, at + BLOCK), counter, BLOCK, flags);
    flags = 0;
  }
  return compress(chaining, readBlock(bytes, at, end), counter, end - at, flags | CHUNK_END | root);
}

function tree(bytes, start, end, counter, root) {
  const length = end - start;
  if (length <= CHUNK) return chunk(bytes, start, end, counter, root);
  // The left side is the largest power of two chunks that leaves something for the right.
  let left = CHUNK;
  while (left * 2 < length) left *= 2;
  const words = new Uint32Array(16);
  words.set(tree(bytes, start, start + left, counter, 0));
  words.set(tree(bytes, start + left, end, counter + left / CHUNK, 0), 8);
  return compress(IV, words, 0, BLOCK, PARENT | root);
}

/** @param {Uint8Array} bytes */
export function blake3(bytes) {
  const out = Buffer.alloc(32);
  tree(bytes, 0, bytes.length, 0, ROOT).forEach((word, i) => out.writeUInt32LE(word, i * 4));
  return out.toString("hex");
}
