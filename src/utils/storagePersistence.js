/**
 * Storage Persistence - asks the browser not to evict this site's storage
 *
 * By default IndexedDB is "best-effort": the browser may delete it under
 * storage pressure without asking. For the password vault that means data
 * loss, so the vault requests persistent storage via the Storage API
 * (navigator.storage.persist()).
 *
 * The browser decides whether to grant it: Chromium grants or denies
 * silently based on site engagement / installation, Firefox asks the user,
 * Safari applies its own heuristics. A grant is not a backup; it only
 * removes automatic eviction. Clearing site data still deletes the vault.
 */

/** @typedef {'persisted' | 'not-persisted' | 'unsupported'} PersistenceState */

/**
 * @returns {StorageManager|null} navigator.storage when the Storage API is usable
 */
function getStorageManager() {
  if (typeof navigator === 'undefined' || !navigator.storage) return null;
  if (typeof navigator.storage.persisted !== 'function' || typeof navigator.storage.persist !== 'function') {
    return null;
  }
  return navigator.storage;
}

/**
 * Reports whether this origin's storage is currently persistent
 * @returns {Promise<PersistenceState>}
 */
export async function getPersistenceState() {
  const storage = getStorageManager();
  if (!storage) return 'unsupported';
  try {
    return (await storage.persisted()) ? 'persisted' : 'not-persisted';
  } catch {
    return 'unsupported';
  }
}

/**
 * Requests persistent storage unless it is already granted.
 * Never throws: a failed request leaves storage best-effort.
 * @returns {Promise<PersistenceState>} State after the request
 */
export async function requestPersistentStorage() {
  const storage = getStorageManager();
  if (!storage) return 'unsupported';
  try {
    if (await storage.persisted()) return 'persisted';
    return (await storage.persist()) ? 'persisted' : 'not-persisted';
  } catch {
    return 'not-persisted';
  }
}
