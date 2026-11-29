/**
 * Hashing Utilities
 *
 * Checksum generation and verification for the File Hash tool. Files are read
 * in chunks and fed to incremental hashers, so memory stays at one chunk and
 * every selected algorithm is computed from a single read of the file.
 *
 * Hashers come from hash-wasm (WebAssembly, inlined in the bundle so it works
 * offline). WebCrypto's digest() is not used: it needs the whole input in
 * memory, cannot report progress and has no MD5.
 *
 * Checksum lists follow GNU coreutils (`sha256sum`) output, and BSD-style
 * tagged lines (`SHA256 (file) = hash`) are also read.
 */
import { createMD5, createSHA1, createSHA256, createSHA512 } from 'hash-wasm';

/**
 * Supported algorithms, in display order.
 * - hexLength: digest length in hex characters (used to detect the algorithm)
 * - sumsFile: conventional checksum-list file name
 * - tag: BSD-style tag (`SHA256 (file) = ...`)
 * - legacy: broken for collision resistance; only for matching published legacy checksums
 */
export const HASH_ALGORITHMS = Object.freeze([
  { id: 'md5', label: 'MD5', hexLength: 32, sumsFile: 'MD5SUMS', tag: 'MD5', legacy: true, create: createMD5 },
  { id: 'sha1', label: 'SHA-1', hexLength: 40, sumsFile: 'SHA1SUMS', tag: 'SHA1', legacy: true, create: createSHA1 },
  { id: 'sha256', label: 'SHA-256', hexLength: 64, sumsFile: 'SHA256SUMS', tag: 'SHA256', legacy: false, create: createSHA256 },
  { id: 'sha512', label: 'SHA-512', hexLength: 128, sumsFile: 'SHA512SUMS', tag: 'SHA512', legacy: false, create: createSHA512 },
]);

/** Bytes read per chunk when hashing a file */
export const DEFAULT_CHUNK_SIZE = 4 * 1024 * 1024;

/**
 * Looks up an algorithm by id
 * @param {string} id - Algorithm id (e.g. 'sha256')
 * @returns {Object|undefined} Algorithm definition
 */
export function getAlgorithm(id) {
  return HASH_ALGORITHMS.find((algorithm) => algorithm.id === id);
}

/**
 * Keeps known ids only, without duplicates, in display order
 * @param {string[]} ids - Algorithm ids
 * @returns {string[]} Ordered, known ids
 */
export function orderAlgorithmIds(ids) {
  const wanted = new Set(ids);
  return HASH_ALGORITHMS.filter((algorithm) => wanted.has(algorithm.id)).map((algorithm) => algorithm.id);
}

/**
 * Creates one initialised incremental hasher per algorithm
 * @param {string[]} ids - Algorithm ids
 * @returns {Promise<Array<{id: string, hasher: Object}>>}
 */
async function createHashers(ids) {
  const ordered = orderAlgorithmIds(ids);
  if (ordered.length === 0) {
    throw new Error('Select at least one hash algorithm');
  }
  return Promise.all(ordered.map(async (id) => {
    const hasher = await getAlgorithm(id).create();
    hasher.init();
    return { id, hasher };
  }));
}

/**
 * Finalises hashers into an { id: hex } map
 * @param {Array<{id: string, hasher: Object}>} hashers
 * @returns {Object<string, string>}
 */
function digestAll(hashers) {
  return Object.fromEntries(hashers.map(({ id, hasher }) => [id, hasher.digest('hex')]));
}

/**
 * Hashes a byte array with every given algorithm
 * @param {Uint8Array} bytes - Data to hash
 * @param {string[]} ids - Algorithm ids
 * @returns {Promise<Object<string, string>>} Lowercase hex digest per algorithm id
 */
export async function hashBytes(bytes, ids) {
  const hashers = await createHashers(ids);
  hashers.forEach(({ hasher }) => hasher.update(bytes));
  return digestAll(hashers);
}

/**
 * Hashes text encoded as UTF-8, with no trailing newline added
 * @param {string} text - Text to hash
 * @param {string[]} ids - Algorithm ids
 * @returns {Promise<Object<string, string>>} Lowercase hex digest per algorithm id
 */
export async function hashText(text, ids) {
  return hashBytes(new TextEncoder().encode(text), ids);
}

/**
 * Hashes a Blob/File chunk by chunk with every given algorithm
 * @param {Blob} blob - File or Blob to hash
 * @param {string[]} ids - Algorithm ids
 * @param {Object} [options]
 * @param {number} [options.chunkSize] - Bytes read per chunk
 * @param {Function} [options.onProgress] - Called with (bytesHashed, totalBytes) after each chunk
 * @returns {Promise<Object<string, string>>} Lowercase hex digest per algorithm id
 */
export async function hashBlob(blob, ids, { chunkSize = DEFAULT_CHUNK_SIZE, onProgress } = {}) {
  const hashers = await createHashers(ids);
  const total = blob.size;

  for (let offset = 0; offset < total; offset += chunkSize) {
    const chunk = new Uint8Array(await blob.slice(offset, offset + chunkSize).arrayBuffer());
    hashers.forEach(({ hasher }) => hasher.update(chunk));
    onProgress?.(Math.min(offset + chunkSize, total), total);
  }

  if (total === 0) {
    onProgress?.(0, 0);
  }
  return digestAll(hashers);
}

/**
 * Normalises a pasted hash: lowercase, with whitespace, colons and dashes removed
 * (so `AB:CD`, `ab cd` and `ABCD` compare equal)
 * @param {string} value - Hash as typed or pasted
 * @returns {string} Normalised hex, or '' if it is not hexadecimal
 */
export function normalizeHash(value) {
  if (typeof value !== 'string') return '';
  const compact = value.replace(/[\s:-]/g, '').toLowerCase();
  return /^[0-9a-f]+$/.test(compact) ? compact : '';
}

/**
 * Detects the algorithm of a hex digest from its length
 * @param {string} hex - Normalised hex digest
 * @returns {string|null} Algorithm id, or null if no supported algorithm has that length
 */
export function detectAlgorithm(hex) {
  return HASH_ALGORITHMS.find((algorithm) => algorithm.hexLength === hex?.length)?.id ?? null;
}

/**
 * Returns the last path component, so `./dir/file.iso` matches `file.iso`
 * @param {string} path
 * @returns {string}
 */
function baseName(path) {
  return path.split(/[\\/]/).pop();
}

/** Reverses GNU coreutils escaping of file names (`\\` and `\n`) */
function unescapeGnuName(name) {
  return name.replace(/\\(\\|n|r)/g, (_, c) => ({ '\\': '\\', n: '\n', r: '\r' })[c]);
}

const BSD_LINE = /^\\?(MD5|SHA-?1|SHA-?256|SHA-?512)\s*\((.*)\)\s*=\s*([0-9a-fA-F]+)$/i;
const GNU_LINE = /^(\\?)([0-9a-fA-F]+) [ *](.+)$/;

/**
 * Parses expected hashes: a bare hash, GNU lines (`hash  name`, `hash *name`),
 * BSD lines (`SHA256 (name) = hash`) or a whole SHA256SUMS-style file.
 * Blank lines and `#` comments are skipped.
 *
 * @param {string} text - Pasted text or checksum file contents
 * @returns {{entries: Array<{hash: string, algorithm: string|null, fileName: string|null}>, invalidLines: number}}
 */
export function parseChecksumList(text) {
  const entries = [];
  let invalidLines = 0;

  for (const rawLine of (text || '').split('\n')) {
    const line = rawLine.replace(/\r$/, '').trim();
    if (!line || line.startsWith('#')) continue;

    const bsd = line.match(BSD_LINE);
    if (bsd) {
      const hash = bsd[3].toLowerCase();
      const escaped = line.startsWith('\\');
      entries.push({ hash, algorithm: detectAlgorithm(hash), fileName: escaped ? unescapeGnuName(bsd[2]) : bsd[2] });
      continue;
    }

    const gnu = line.match(GNU_LINE);
    if (gnu && detectAlgorithm(gnu[2])) {
      const hash = gnu[2].toLowerCase();
      entries.push({ hash, algorithm: detectAlgorithm(hash), fileName: gnu[1] ? unescapeGnuName(gnu[3]) : gnu[3] });
      continue;
    }

    const bare = normalizeHash(line);
    if (bare) {
      entries.push({ hash: bare, algorithm: detectAlgorithm(bare), fileName: null });
    } else {
      invalidLines++;
    }
  }

  return { entries, invalidLines };
}

/**
 * Formats rows as a GNU coreutils checksum list that `sha256sum -c` (etc.) accepts.
 * Names containing a backslash or newline are escaped the way coreutils does it.
 *
 * @param {Array<{fileName: string, hash: string}>} rows
 * @returns {string} Checksum list, one line per row, newline-terminated
 */
export function formatChecksumList(rows) {
  return rows.map(({ fileName, hash }) => {
    if (/[\\\n\r]/.test(fileName)) {
      const escaped = fileName.replace(/\\/g, '\\\\').replace(/\n/g, '\\n').replace(/\r/g, '\\r');
      return `\\${hash}  ${escaped}\n`;
    }
    return `${hash}  ${fileName}\n`;
  }).join('');
}

/**
 * Checks expected hashes against computed results.
 *
 * An entry with a file name is checked against the result of that name (compared by
 * base name). An entry without one matches if any result has that hash.
 *
 * Statuses:
 * - match: a result with the expected hash was found
 * - mismatch: the hash was computed but differs
 * - pending: the algorithm has not been computed yet (or there is nothing to check)
 * - not-hashed: the entry names a file that has not been hashed
 * - unknown-algorithm: the hash length matches no supported algorithm
 *
 * @param {Array<{hash: string, algorithm: string|null, fileName: string|null}>} entries - From parseChecksumList
 * @param {Array<{name: string, hashes: Object<string, string>}>} results - Computed results (files and text)
 * @returns {Array<{entry: Object, status: string, matchedNames: string[], checkedNames: string[]}>}
 *   matchedNames: results whose hash equals the expected one;
 *   checkedNames: results that were compared (had the algorithm computed)
 */
export function verifyChecksums(entries, results) {
  return entries.map((entry) => {
    if (!entry.algorithm) {
      return { entry, status: 'unknown-algorithm', matchedNames: [], checkedNames: [] };
    }

    let candidates = results;
    if (entry.fileName !== null) {
      const wanted = baseName(entry.fileName);
      candidates = results.filter((result) => result.name === entry.fileName || baseName(result.name) === wanted);
      if (candidates.length === 0) {
        return { entry, status: 'not-hashed', matchedNames: [], checkedNames: [] };
      }
    }

    const computed = candidates.filter((result) => result.hashes?.[entry.algorithm]);
    if (computed.length === 0) {
      return { entry, status: 'pending', matchedNames: [], checkedNames: [] };
    }

    const matchedNames = computed
      .filter((result) => result.hashes[entry.algorithm] === entry.hash)
      .map((result) => result.name);
    return {
      entry,
      status: matchedNames.length > 0 ? 'match' : 'mismatch',
      matchedNames,
      checkedNames: computed.map((result) => result.name),
    };
  });
}

/**
 * Groups files that have identical content, judged by the strongest algorithm
 * all of them were hashed with
 *
 * @param {Array<{name: string, hashes: Object<string, string>}>} fileResults
 * @returns {string[][]} Groups of two or more file names with identical hashes
 */
export function findIdenticalFiles(fileResults) {
  const complete = fileResults.filter((result) => result.hashes && Object.keys(result.hashes).length > 0);
  if (complete.length < 2) return [];

  const common = [...HASH_ALGORITHMS].reverse()
    .find((algorithm) => complete.every((result) => result.hashes[algorithm.id]));
  if (!common) return [];

  const groups = new Map();
  for (const result of complete) {
    const key = result.hashes[common.id];
    groups.set(key, [...(groups.get(key) || []), result.name]);
  }
  return [...groups.values()].filter((names) => names.length > 1);
}
