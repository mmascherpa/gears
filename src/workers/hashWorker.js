/**
 * Web Worker for file hashing
 * Hashes files on a background thread so large files do not block the UI.
 *
 * Message Protocol (same array format as cryptoWorker.js):
 * - Incoming: ["HASH", files, algorithms]
 *   - files: File/Blob objects to hash, in order
 *   - algorithms: algorithm ids (e.g. ['sha256', 'md5'])
 *
 * - Outgoing:
 *   - ["PROGRESS", fileIndex, bytesHashed, totalBytes] after each chunk
 *   - ["HASH", fileIndex, hashes] when a file is done (hashes: { id: hex })
 *   - ["ERROR", errorMessage, "HASH", fileIndex] when a file cannot be read
 *   - ["DONE"] after the last file
 *
 * Cancelling is done by terminating the worker.
 */
import { hashBlob } from '../utils/hashing.js';

self.onmessage = async (event) => {
  const [action, files, algorithms] = event.data;

  if (action !== 'HASH') {
    self.postMessage(['ERROR', `Unknown action: ${action}`, action, -1]);
    return;
  }

  for (let index = 0; index < files.length; index++) {
    try {
      const hashes = await hashBlob(files[index], algorithms, {
        onProgress: (loaded, total) => self.postMessage(['PROGRESS', index, loaded, total]),
      });
      self.postMessage(['HASH', index, hashes]);
    } catch (error) {
      const message = typeof error === 'string' ? error : (error?.message || 'Unknown error');
      self.postMessage(['ERROR', message, 'HASH', index]);
    }
  }

  self.postMessage(['DONE']);
};
