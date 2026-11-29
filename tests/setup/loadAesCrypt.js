/**
 * Loads the vendored jsAesCrypt stack from public/ (classic worker scripts,
 * normally pulled in with importScripts) into an isolated VM context, so unit
 * tests exercise the exact files the app ships instead of a mock.
 */
import { readFileSync } from 'node:fs'
import vm from 'node:vm'

const SCRIPTS = [
  'public/libs/crypto-js-core.min.js',
  'public/libs/crypto-js-enc-utf16.min.js',
  'public/libs/enc-uint8array.min.js',
  'public/libs/aes_crypt.min.js',
  'public/providers/JsAesCryptWorkerProvider.js',
]

export function loadJsAesCryptProvider() {
  const context = vm.createContext({
    crypto: globalThis.crypto,
    TextEncoder,
    TextDecoder,
    Blob,
    File,
    FileReader: globalThis.FileReader,
    Uint8Array,
    ArrayBuffer,
    console,
  })
  for (const path of SCRIPTS) {
    vm.runInContext(readFileSync(path, 'utf8'), context, { filename: path })
  }
  return vm.runInContext('new JsAesCryptWorkerProvider(aesCrypt)', context)
}
