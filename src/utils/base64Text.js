/**
 * UTF-8-aware Base64 conversion for text.
 *
 * btoa()/atob() work on Latin-1 "binary strings": btoa throws for any
 * character above U+00FF (e.g. "中", emoji), and both encode accented
 * characters as Latin-1 rather than UTF-8, so "é" became "6Q==" instead of
 * the "w6k=" that `base64` and other tools produce.
 */

/**
 * Encodes text as UTF-8, then Base64.
 * @param {string} text
 * @returns {string} Base64 string
 */
export function encodeTextToBase64(text) {
  const bytes = new TextEncoder().encode(text);
  let binary = '';
  // Chunked to stay below the argument limit of String.fromCharCode
  for (let i = 0; i < bytes.length; i += 0x8000) {
    binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  }
  return btoa(binary);
}

/**
 * Decodes Base64 and interprets the bytes as UTF-8 text. Bytes that are
 * not valid UTF-8 (binary data) fall back to one character per byte
 * (Latin-1), matching the previous atob() behaviour.
 * @param {string} base64
 * @returns {string} Decoded text
 * @throws {DOMException} when the input is not valid Base64
 */
export function decodeBase64ToText(base64) {
  const binary = atob(base64);
  const bytes = Uint8Array.from(binary, (char) => char.charCodeAt(0));
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch {
    return binary;
  }
}
