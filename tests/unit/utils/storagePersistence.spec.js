/**
 * Tests for storagePersistence utility (navigator.storage.persist wrapper)
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { getPersistenceState, requestPersistentStorage } from '@/utils/storagePersistence';

describe('storagePersistence', () => {
  let originalDescriptor;

  function setStorage(value) {
    Object.defineProperty(navigator, 'storage', { configurable: true, value });
  }

  beforeEach(() => {
    originalDescriptor = Object.getOwnPropertyDescriptor(navigator, 'storage');
  });

  afterEach(() => {
    if (originalDescriptor) {
      Object.defineProperty(navigator, 'storage', originalDescriptor);
    } else {
      delete navigator.storage;
    }
  });

  describe('getPersistenceState', () => {
    it('reports unsupported without navigator.storage', async () => {
      setStorage(undefined);
      expect(await getPersistenceState()).toBe('unsupported');
    });

    it('reports unsupported when persist/persisted are missing', async () => {
      setStorage({ estimate: vi.fn() });
      expect(await getPersistenceState()).toBe('unsupported');
    });

    it('reports persisted when granted', async () => {
      setStorage({ persisted: vi.fn().mockResolvedValue(true), persist: vi.fn() });
      expect(await getPersistenceState()).toBe('persisted');
    });

    it('reports not-persisted when not granted, without requesting', async () => {
      const persist = vi.fn();
      setStorage({ persisted: vi.fn().mockResolvedValue(false), persist });
      expect(await getPersistenceState()).toBe('not-persisted');
      expect(persist).not.toHaveBeenCalled();
    });

    it('reports unsupported when persisted() rejects', async () => {
      setStorage({ persisted: vi.fn().mockRejectedValue(new Error('denied')), persist: vi.fn() });
      expect(await getPersistenceState()).toBe('unsupported');
    });
  });

  describe('requestPersistentStorage', () => {
    it('reports unsupported without the Storage API', async () => {
      setStorage(undefined);
      expect(await requestPersistentStorage()).toBe('unsupported');
    });

    it('does not request again when already persisted', async () => {
      const persist = vi.fn();
      setStorage({ persisted: vi.fn().mockResolvedValue(true), persist });
      expect(await requestPersistentStorage()).toBe('persisted');
      expect(persist).not.toHaveBeenCalled();
    });

    it('requests and reports persisted when the browser grants it', async () => {
      const persist = vi.fn().mockResolvedValue(true);
      setStorage({ persisted: vi.fn().mockResolvedValue(false), persist });
      expect(await requestPersistentStorage()).toBe('persisted');
      expect(persist).toHaveBeenCalledTimes(1);
    });

    it('reports not-persisted when the browser denies it', async () => {
      setStorage({ persisted: vi.fn().mockResolvedValue(false), persist: vi.fn().mockResolvedValue(false) });
      expect(await requestPersistentStorage()).toBe('not-persisted');
    });

    it('reports not-persisted instead of throwing when persist() rejects', async () => {
      setStorage({
        persisted: vi.fn().mockResolvedValue(false),
        persist: vi.fn().mockRejectedValue(new Error('SecurityError'))
      });
      expect(await requestPersistentStorage()).toBe('not-persisted');
    });
  });
});
