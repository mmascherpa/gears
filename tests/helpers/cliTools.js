/**
 * Wrappers around the real encryption CLIs (age, gpg, pyAesCrypt) used by the
 * interoperability tests. Each wrapper writes and reads files, so callers can
 * compare bytes exactly.
 *
 * Tool availability: missing tools make the interop tests skip locally but
 * FAIL in CI (process.env.CI), so CI can never pass without actually running
 * the real tools.
 */
import { execFileSync, spawnSync } from 'node:child_process'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const here = path.dirname(fileURLToPath(import.meta.url))
const AGE_WRAPPER = path.join(here, 'age_passphrase.py')

const PROBES = {
  age: ['age', ['--version']],
  gpg: ['gpg', ['--version']],
  pyAesCrypt: ['python3', ['-c', 'import importlib.metadata as m, pyAesCrypt; print("pyAesCrypt " + m.version("pyAesCrypt"))']],
  coreutils: ['sha256sum', ['--version']],
}

/**
 * Returns the tool's version line, or null when the tool is not installed.
 * @param {'age'|'gpg'|'pyAesCrypt'|'coreutils'} tool
 */
export function toolVersion(tool) {
  const [cmd, args] = PROBES[tool]
  const result = spawnSync(cmd, args, { encoding: 'utf8' })
  if (result.status !== 0) return null
  return result.stdout.split('\n')[0].trim()
}

/**
 * Decides whether interop tests for a tool can run.
 * @returns {string|null} reason to skip (local runs only), or null to run
 * @throws in CI when the tool is missing
 */
export function skipReasonFor(tool) {
  if (toolVersion(tool)) return null
  if (process.env.CI) {
    throw new Error(`${tool} is required in CI for interop tests but is not installed`)
  }
  return `${tool} not installed (required in CI)`
}

function run(cmd, args, options = {}) {
  try {
    return execFileSync(cmd, args, { stdio: ['ignore', 'pipe', 'pipe'], ...options })
  } catch (error) {
    const stderr = error.stderr?.toString() || ''
    throw new Error(`${cmd} ${args.join(' ')} failed (exit ${error.status}): ${stderr}`)
  }
}

export const age = {
  encrypt: (src, dst, passphrase) => run('python3', [AGE_WRAPPER, 'encrypt', src, dst, passphrase]),
  decrypt: (src, dst, passphrase) => run('python3', [AGE_WRAPPER, 'decrypt', src, dst, passphrase]),
}

/**
 * gpg runs with a throwaway GNUPGHOME so tests never touch the user's keyring.
 */
function withGpgHome(fn) {
  const home = mkdtempSync(path.join(tmpdir(), 'gpg-interop-'))
  try {
    return fn({ ...process.env, GNUPGHOME: home })
  } finally {
    rmSync(home, { recursive: true, force: true })
  }
}

const GPG_BATCH = ['--batch', '--yes', '--pinentry-mode', 'loopback']

export const gpg = {
  /** Plain `gpg -c` with the distro's defaults. */
  encrypt: (src, dst, passphrase) => withGpgHome((env) =>
    run('gpg', [...GPG_BATCH, '--passphrase', passphrase, '--cipher-algo', 'AES256', '-o', dst, '-c', src], { env })),
  decrypt: (src, dst, passphrase) => withGpgHome((env) =>
    run('gpg', [...GPG_BATCH, '--passphrase', passphrase, '-o', dst, '-d', src], { env })),
}

export const pyAesCrypt = {
  encrypt: (src, dst, passphrase) => run('python3', ['-c',
    'import sys, pyAesCrypt; pyAesCrypt.encryptFile(sys.argv[1], sys.argv[2], sys.argv[3])', src, dst, passphrase]),
  decrypt: (src, dst, passphrase) => run('python3', ['-c',
    'import sys, pyAesCrypt; pyAesCrypt.decryptFile(sys.argv[1], sys.argv[2], sys.argv[3])', src, dst, passphrase]),
}

/**
 * GNU coreutils checksum tools (md5sum, sha1sum, sha256sum, sha512sum).
 * Both functions run inside `dir`, so lists hold bare file names.
 */
export const coreutils = {
  /** Writes `<command> [--tag] files...` output; returns it as a string. */
  sum: (command, files, dir, { tag = false } = {}) =>
    run(command, [...(tag ? ['--tag'] : []), '--', ...files], { cwd: dir }).toString(),
  /** Runs `<command> --check --strict list`; throws unless every file is OK. */
  check: (command, listFile, dir) => run(command, ['--check', '--strict', listFile], { cwd: dir }).toString(),
}
