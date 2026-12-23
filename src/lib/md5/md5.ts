/**
 * Pure TypeScript MD5 (RFC 1321). No dependencies and no platform APIs beyond
 * TextEncoder, Blob and setTimeout, so the same module runs in the browser and in Node.
 */

/** Default read size for {@link md5File}: 2 MiB. */
export const MD5_DEFAULT_CHUNK_SIZE = 2 * 1024 * 1024;

const BLOCK_BYTES = 64;
const YIELD_INTERVAL_MS = 8;

/** Per-round left rotation amounts (RFC 1321). */
const SHIFTS = new Uint8Array([
  7, 12, 17, 22, 7, 12, 17, 22, 7, 12, 17, 22, 7, 12, 17, 22, 5, 9, 14, 20, 5, 9, 14, 20, 5, 9,
  14, 20, 5, 9, 14, 20, 4, 11, 16, 23, 4, 11, 16, 23, 4, 11, 16, 23, 4, 11, 16, 23, 6, 10, 15,
  21, 6, 10, 15, 21, 6, 10, 15, 21, 6, 10, 15, 21,
]);

/** floor(abs(sin(i + 1)) * 2^32) for i = 0..63 (RFC 1321). */
const SINE = new Uint32Array([
  0xd76aa478, 0xe8c7b756, 0x242070db, 0xc1bdceee, 0xf57c0faf, 0x4787c62a, 0xa8304613, 0xfd469501,
  0x698098d8, 0x8b44f7af, 0xffff5bb1, 0x895cd7be, 0x6b901122, 0xfd987193, 0xa679438e, 0x49b40821,
  0xf61e2562, 0xc040b340, 0x265e5a51, 0xe9b6c7aa, 0xd62f105d, 0x02441453, 0xd8a1e681, 0xe7d3fbc8,
  0x21e1cde6, 0xc33707d6, 0xf4d50d87, 0x455a14ed, 0xa9e3e905, 0xfcefa3f8, 0x676f02d9, 0x8d2a4c8a,
  0xfffa3942, 0x8771f681, 0x6d9d6122, 0xfde5380c, 0xa4beea44, 0x4bdecfa9, 0xf6bb4b60, 0xbebfbc70,
  0x289b7ec6, 0xeaa127fa, 0xd4ef3085, 0x04881d05, 0xd9d4d039, 0xe6db99e5, 0x1fa27cf8, 0xc4ac5665,
  0xf4292244, 0x432aff97, 0xab9423a7, 0xfc93a039, 0x655b59c3, 0x8f0ccc92, 0xffeff47d, 0x85845dd1,
  0x6fa87e4f, 0xfe2ce6e0, 0xa3014314, 0x4e0811a1, 0xf7537e82, 0xbd3af235, 0x2ad7d2bb, 0xeb86d391,
]);

export interface Md5Hasher {
  /** Fold the next bytes into the hash. The buffer is read, never mutated or retained. */
  update(data: Uint8Array): void;
  /** Return the 32-character lowercase hex digest. Does not finalize or reset the hasher. */
  digestHex(): string;
}

export interface Md5FileOptions {
  /** Bytes read per chunk. Must be a positive integer. Defaults to 2 MiB. */
  chunkSize?: number;
  /** Called after each chunk has been hashed with the bytes hashed so far and the file size. */
  onProgress?: (bytes: number, total: number) => void;
  /** Aborting rejects the returned promise with an AbortError (or the signal's Error reason). */
  signal?: AbortSignal;
}

/**
 * Compute one 64-byte block into `state`. Reads the block as 16 little-endian words
 * and never writes to `block`. Intermediate 32-bit arithmetic may be signed; `>>> 0`
 * restores the unsigned residue when values are stored back into the state.
 */
function compress(state: Uint32Array, words: Int32Array, block: Uint8Array, offset: number): void {
  for (let index = 0; index < 16; index += 1) {
    const at = offset + index * 4;
    words[index] =
      block[at]! | (block[at + 1]! << 8) | (block[at + 2]! << 16) | (block[at + 3]! << 24);
  }

  let a = state[0]!;
  let b = state[1]!;
  let c = state[2]!;
  let d = state[3]!;

  for (let round = 0; round < 64; round += 1) {
    let mixed: number;
    let wordIndex: number;

    if (round < 16) {
      mixed = (b & c) | (~b & d);
      wordIndex = round;
    } else if (round < 32) {
      mixed = (d & b) | (~d & c);
      wordIndex = (5 * round + 1) & 15;
    } else if (round < 48) {
      mixed = b ^ c ^ d;
      wordIndex = (3 * round + 5) & 15;
    } else {
      mixed = c ^ (b | ~d);
      wordIndex = (7 * round) & 15;
    }

    const sum = (a + mixed + SINE[round]! + words[wordIndex]!) >>> 0;
    const shift = SHIFTS[round]!;
    const rotated = ((sum << shift) | (sum >>> (32 - shift))) >>> 0;
    const next = (b + rotated) >>> 0;

    a = d;
    d = c;
    c = b;
    b = next;
  }

  state[0] = (state[0]! + a) >>> 0;
  state[1] = (state[1]! + b) >>> 0;
  state[2] = (state[2]! + c) >>> 0;
  state[3] = (state[3]! + d) >>> 0;
}

function writeUint32LE(target: Uint8Array, offset: number, value: number): void {
  target[offset] = value & 0xff;
  target[offset + 1] = (value >>> 8) & 0xff;
  target[offset + 2] = (value >>> 16) & 0xff;
  target[offset + 3] = (value >>> 24) & 0xff;
}

/** Create an incremental MD5 hasher. */
export function createMd5(): Md5Hasher {
  const state = new Uint32Array([0x67452301, 0xefcdab89, 0x98badcfe, 0x10325476]);
  const words = new Int32Array(16);
  const tail = new Uint8Array(BLOCK_BYTES);
  let tailLength = 0;
  // Bit length of all data fed so far, split into two 32-bit words so it never loses precision.
  let lengthLow = 0;
  let lengthHigh = 0;

  function addLength(byteLength: number): void {
    const bitsLow = (byteLength << 3) >>> 0;
    const bitsHigh = Math.floor(byteLength / 0x20000000) >>> 0;
    const nextLow = (lengthLow + bitsLow) >>> 0;
    lengthHigh = (lengthHigh + bitsHigh + (nextLow < lengthLow ? 1 : 0)) >>> 0;
    lengthLow = nextLow;
  }

  function update(data: Uint8Array): void {
    const length = data.byteLength;
    if (length === 0) return;
    addLength(length);

    let offset = 0;

    if (tailLength > 0) {
      const take = Math.min(BLOCK_BYTES - tailLength, length);
      tail.set(data.subarray(0, take), tailLength);
      tailLength += take;
      offset += take;
      if (tailLength === BLOCK_BYTES) {
        compress(state, words, tail, 0);
        tailLength = 0;
      }
    }

    // Full blocks are compressed straight from the caller's view; they are never stored.
    while (length - offset >= BLOCK_BYTES) {
      compress(state, words, data, offset);
      offset += BLOCK_BYTES;
    }

    if (offset < length) {
      // Only the final partial block is copied, so later caller mutations cannot leak in.
      tail.set(data.subarray(offset), 0);
      tailLength = length - offset;
    }
  }

  function digestHex(): string {
    // Finalize on copies so digestHex is idempotent and the hasher can keep accumulating.
    const finalState = state.slice();
    const finalBlock = new Uint8Array(BLOCK_BYTES * 2);
    finalBlock.set(tail.subarray(0, tailLength), 0);
    finalBlock[tailLength] = 0x80;

    const paddedLength = tailLength < 56 ? BLOCK_BYTES : BLOCK_BYTES * 2;
    writeUint32LE(finalBlock, paddedLength - 8, lengthLow);
    writeUint32LE(finalBlock, paddedLength - 4, lengthHigh);

    for (let offset = 0; offset < paddedLength; offset += BLOCK_BYTES) {
      compress(finalState, words, finalBlock, offset);
    }

    let hex = '';
    for (let index = 0; index < 4; index += 1) {
      const word = finalState[index]!;
      for (let shift = 0; shift < 32; shift += 8) {
        hex += ((word >>> shift) & 0xff).toString(16).padStart(2, '0');
      }
    }
    return hex;
  }

  return { update, digestHex };
}

/** Hash UTF-8 text or raw bytes and return the 32-character lowercase hex digest. */
export function md5Hex(input: string | Uint8Array): string {
  const bytes = typeof input === 'string' ? new TextEncoder().encode(input) : input;
  const hasher = createMd5();
  hasher.update(bytes);
  return hasher.digestHex();
}

function abortError(signal: AbortSignal): Error {
  const reason: unknown = signal.reason;
  if (reason instanceof Error) return reason;
  if (typeof DOMException === 'function') {
    return new DOMException('The operation was aborted.', 'AbortError');
  }
  const error = new Error('The operation was aborted.');
  error.name = 'AbortError';
  return error;
}

function throwIfAborted(signal: AbortSignal | undefined): void {
  if (signal?.aborted) throw abortError(signal);
}

function yieldToEventLoop(): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, 0);
  });
}

/**
 * Hash a Blob/File in chunks so large files neither block the UI nor allocate one huge buffer.
 * `onProgress` is called after each chunk with (bytesHashed, total); an empty Blob reports (0, 0).
 * The promise rejects with an AbortError-like reason when `signal` aborts.
 */
export async function md5File(file: Blob, options: Md5FileOptions = {}): Promise<string> {
  const { chunkSize: requestedChunkSize, onProgress, signal } = options;
  let chunkSize = MD5_DEFAULT_CHUNK_SIZE;
  if (requestedChunkSize !== undefined) {
    if (!Number.isInteger(requestedChunkSize) || requestedChunkSize <= 0) {
      throw new RangeError('chunkSize must be a positive integer');
    }
    chunkSize = requestedChunkSize;
  }

  throwIfAborted(signal);

  const hasher = createMd5();
  const total = file.size;
  let offset = 0;
  let lastYield = Date.now();

  while (offset < total) {
    const end = Math.min(offset + chunkSize, total);
    const buffer = await file.slice(offset, end).arrayBuffer();
    throwIfAborted(signal);

    const bytes = new Uint8Array(buffer);
    if (bytes.byteLength === 0) {
      throw new Error('Unable to read file data.');
    }

    hasher.update(bytes);
    offset += bytes.byteLength;
    onProgress?.(offset, total);
    throwIfAborted(signal);

    // Hand the main thread back periodically so progress can paint and input stays responsive.
    if (offset < total && Date.now() - lastYield >= YIELD_INTERVAL_MS) {
      await yieldToEventLoop();
      throwIfAborted(signal);
      lastYield = Date.now();
    }
  }

  if (total === 0) onProgress?.(0, 0);
  throwIfAborted(signal);
  return hasher.digestHex();
}
