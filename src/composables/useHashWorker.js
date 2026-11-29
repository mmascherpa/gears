/**
 * Composable for hashing files in a Web Worker
 *
 * Same shape as useCryptoWorker: callbacks for results and errors, an isLoading
 * flag, and the worker terminated on unmount. Adds progress reporting across
 * all files of a run, and cancel (which terminates the worker; a new one is
 * created on the next run).
 *
 * @param {Function} onSuccess - Called with (fileIndex, hashes) as each file finishes; hashes is { algorithmId: hex }
 * @param {Function} onError - Called with (message, fileIndex) when a file cannot be hashed
 * @param {Object} [options]
 * @param {Function} [options.onComplete] - Called once every file of a run is processed
 * @returns {Object} Worker state and operation methods
 * @returns {Ref<boolean>} isLoading - Whether a run is in progress
 * @returns {Ref<Object>} progress - { fileIndex, fileCount, bytesHashed, totalBytes }
 * @returns {ComputedRef<number>} progressPercent - Overall progress, 0-100
 * @returns {Function} hashFiles - Start hashing (files, algorithmIds); cancels any run in progress
 * @returns {Function} cancel - Stop the current run
 *
 * @example
 * const { isLoading, progressPercent, hashFiles, cancel } = useHashWorker(
 *   (index, hashes) => { results.value[index].hashes = hashes; },
 *   (message, index) => { results.value[index].error = message; }
 * );
 * hashFiles([file1, file2], ['sha256', 'md5']);
 */
import { computed, onBeforeUnmount, ref, toRaw } from 'vue';

const idleProgress = () => ({ fileIndex: 0, fileCount: 0, bytesHashed: 0, totalBytes: 0 });

export function useHashWorker(onSuccess, onError, options = {}) {
  const worker = ref(null);
  const isLoading = ref(false);
  const progress = ref(idleProgress());

  // Sizes of the files in the current run, to turn per-file progress into overall progress
  let fileSizes = [];

  const progressPercent = computed(() => {
    const { bytesHashed, totalBytes } = progress.value;
    return totalBytes > 0 ? Math.min(100, Math.round((bytesHashed / totalBytes) * 100)) : 0;
  });

  const bytesBefore = (fileIndex) => fileSizes.slice(0, fileIndex).reduce((sum, size) => sum + size, 0);

  /**
   * Handle a message from the worker
   * @param {MessageEvent} event
   */
  const handleWorkerResponse = (event) => {
    const [action, ...data] = event.data;

    if (action === 'PROGRESS') {
      const [fileIndex, loaded] = data;
      progress.value = { ...progress.value, fileIndex, bytesHashed: bytesBefore(fileIndex) + loaded };
    } else if (action === 'HASH') {
      const [fileIndex, hashes] = data;
      onSuccess?.(fileIndex, hashes);
    } else if (action === 'ERROR') {
      const [message, , fileIndex] = data;
      onError?.(message, fileIndex);
    } else if (action === 'DONE') {
      isLoading.value = false;
      progress.value = { ...progress.value, bytesHashed: progress.value.totalBytes };
      options.onComplete?.();
    }
  };

  const setupWorker = () => {
    if (!worker.value) {
      worker.value = new Worker(
        new URL('../workers/hashWorker.js', import.meta.url),
        { type: 'module' }
      );
      worker.value.onmessage = handleWorkerResponse;
    }
  };

  /**
   * Terminate the worker (called automatically on unmount)
   */
  const terminateWorker = () => {
    if (worker.value) {
      worker.value.terminate();
      worker.value = null;
    }
  };

  /**
   * Stop the current run. Results already delivered are kept by the caller.
   */
  const cancel = () => {
    terminateWorker();
    isLoading.value = false;
    progress.value = idleProgress();
    fileSizes = [];
  };

  /**
   * Hash files with the given algorithms. Any run in progress is cancelled first.
   * @param {Array<File|Blob>} files - Files to hash
   * @param {string[]} algorithms - Algorithm ids
   */
  const hashFiles = (files, algorithms) => {
    cancel();
    if (!files?.length || !algorithms?.length) {
      return;
    }

    fileSizes = files.map((file) => file.size);
    progress.value = {
      fileIndex: 0,
      fileCount: files.length,
      bytesHashed: 0,
      totalBytes: fileSizes.reduce((sum, size) => sum + size, 0),
    };
    isLoading.value = true;
    setupWorker();
    try {
      // Plain copies: Vue's reactive proxies cannot be structured-cloned
      worker.value.postMessage(['HASH', Array.from(files, (file) => toRaw(file)), Array.from(algorithms)]);
    } catch (error) {
      cancel();
      const message = typeof error === 'string' ? error : (error.message || 'Unknown error');
      files.forEach((_, index) => onError?.(message, index));
    }
  };

  onBeforeUnmount(() => {
    terminateWorker();
  });

  return {
    worker,
    isLoading,
    progress,
    progressPercent,
    hashFiles,
    cancel,
    terminateWorker,
  };
}
