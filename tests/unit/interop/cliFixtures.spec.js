/**
 * Interop: files produced by the real CLI tools must decrypt with the app's
 * real (unmocked) providers and libraries.
 *
 * The fixtures in tests/unit/crypto/fixtures/ were generated once with the
 * real tools; see the README there for the exact commands and versions.
 * These tests need no tools installed, so they run on every PR.
 *
 * The reverse direction (app output decrypted by the real tools) needs the
 * CLIs and lives in tests/e2e/cli-interop.spec.js.
 */
import { describe, it, expect, beforeAll } from 'vitest'
import { readFileSync } from 'node:fs'
import * as rage from '@kanru/rage-wasm'
import * as openpgp from 'openpgp'
import { AgeWorkerProvider } from '@/workers/providers/AgeWorkerProvider'
import { OpenPgpWorkerProvider } from '@/workers/providers/OpenPgpWorkerProvider'
import { loadJsAesCryptProvider } from '../../setup/loadAesCrypt.js'

const PASSPHRASE = 'test1234'
const fixture = (name) => new Uint8Array(readFileSync(`tests/unit/crypto/fixtures/${name}`))
const text = (bytes) => new TextDecoder().decode(bytes)

/** Same deterministic 200 KiB payload the multi-chunk age fixture was made from. */
function multichunkPayload() {
  const bytes = new Uint8Array(200 * 1024)
  for (let i = 0; i < bytes.length; i++) bytes[i] = (i * 31 + 7) % 256
  return bytes
}

/** Runs fn, expecting a rejection; returns the provider-normalized error. */
async function normalizedFailure(provider, fn) {
  let caught
  try {
    await fn()
  } catch (error) {
    caught = error
  }
  expect(caught, 'expected decryption to fail').toBeDefined()
  return provider.normalizeError(caught)
}

describe('age CLI → app (rage-wasm)', () => {
  const provider = new AgeWorkerProvider(rage)

  it('decrypts a small file made with `age -p`', async () => {
    const out = await provider.decrypt(fixture('age-cli-small.txt.age'), PASSPHRASE)
    expect(text(out)).toBe('age interop fixture: hello from age\n')
  })

  it('decrypts a multi-chunk (200 KiB, > 3 × 64 KiB) file made with `age -p`', async () => {
    const out = await provider.decrypt(fixture('age-cli-multichunk.bin.age'), PASSPHRASE)
    expect(out.length).toBe(200 * 1024)
    expect(Buffer.from(out).equals(Buffer.from(multichunkPayload()))).toBe(true)
  })

  it('reports a wrong passphrase as WRONG_PASSWORD', async () => {
    const error = await normalizedFailure(provider, () =>
      provider.decrypt(fixture('age-cli-small.txt.age'), 'wrong-passphrase'))
    expect(error.code).toBe('WRONG_PASSWORD')
  })
})

describe('gpg CLI → app (OpenPGP.js)', () => {
  const provider = new OpenPgpWorkerProvider(openpgp)

  it('decrypts a file made with `gpg --rfc4880 -c`', async () => {
    const out = await provider.decrypt(fixture('gpg-rfc4880.txt.gpg'), PASSPHRASE)
    expect(text(out)).toBe('gpg interop fixture: hello from gpg\n')
  })

  it('decrypts a file made with GnuPG OCB mode (`gpg --force-ocb -c`, the GnuPG 2.3+ upstream default)', async () => {
    const out = await provider.decrypt(fixture('gpg-ocb.txt.gpg'), PASSPHRASE)
    expect(text(out)).toBe('gpg default-mode fixture\n')
  })

  it('reports a wrong passphrase on an OCB file as WRONG_PASSWORD', async () => {
    const error = await normalizedFailure(provider, () =>
      provider.decrypt(fixture('gpg-ocb.txt.gpg'), 'wrong-passphrase'))
    expect(error.code).toBe('WRONG_PASSWORD')
  })

  it('reports a wrong passphrase on a CFB+MDC file as "wrong password or corrupted"', async () => {
    // Without a session key packet, OpenPGP cannot tell a wrong passphrase
    // from tampering: both surface as an MDC failure
    const error = await normalizedFailure(provider, () =>
      provider.decrypt(fixture('gpg-rfc4880.txt.gpg'), 'wrong-passphrase'))
    expect(error.code).toBe('CORRUPTED_DATA')
    expect(error.userMessage).toContain('wrong password')
  })
})

describe('AES Crypt (pyAesCrypt, format v2) → app (vendored jsAesCrypt)', () => {
  let provider

  beforeAll(() => {
    // Loads the exact scripts shipped in public/ (libs + provider)
    provider = loadJsAesCryptProvider()
  })

  it('decrypts a file made with pyAesCrypt', async () => {
    const out = await provider.decrypt(new Blob([fixture('pyaescrypt-v2.txt.aes')]), PASSPHRASE)
    expect(text(out)).toBe('aescrypt interop fixture: hello from pyAesCrypt\n')
  })

  it('reports a wrong passphrase as WRONG_PASSWORD', async () => {
    const error = await normalizedFailure(provider, () =>
      provider.decrypt(new Blob([fixture('pyaescrypt-v2.txt.aes')]), 'wrong-passphrase'))
    expect(error.code).toBe('WRONG_PASSWORD')
  })
})
