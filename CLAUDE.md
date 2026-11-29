# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project Overview

**Slurm Tools** - Privacy-focused Progressive Web Application for browser-based cryptography and utilities (Base64 encoding/decoding, QR code generation, AES/Age/OpenPGP file encryption/decryption, metadata editing, file hashing and checksum verification). 100% client-side with full offline functionality.

**Stack**: Vue 3, Vuetify, Vite
**Encryption**: Supports AES-256 (via jsAesCrypt/WebCrypto), Age encryption (via rage-wasm), and OpenPGP password-based encryption (via OpenPGP.js)

## Essential Commands

```bash
# Development
npm install                # Install dependencies
npm run dev                # Start dev server (port 5173)

# Production
npm run build              # Build to ./dist/ + auto-update service worker
npm run preview            # Preview production build

# Utilities
npm run generate-icons     # Generate PNG icons from SVG
```

## Critical Build Process

**Important**: Service worker cache is auto-updated on each build by `scripts/update-sw-cache.js`. This scans Vite-generated hashed filenames (e.g., `index-WGGwRhsH.js`) and updates `public/sw.js` cache list for offline functionality.

**Never manually edit** the `CACHE_NAME` or `urlsToCache` in `public/sw.js` - they're auto-generated.

## Architecture Quick Reference

### Core Patterns

**Component-Based**: Vue 3 SFCs, each tool is a standalone page component

**Worker-Based Parallelism**:
- **Classic Web Worker** (`public/worker.js`) - jsAesCrypt encryption/decryption (locally vendored libraries)
- **ES Module Web Worker** (`src/workers/cryptoWorker.js`) - WebCrypto/Age/OpenPGP encryption (Vite-bundled with rage-wasm and OpenPGP.js)
- **Service Worker** (`public/sw.js`) - Offline caching with cache-first strategy
- **Hash Worker** (`src/workers/hashWorker.js`) - File Hash tool; reads files in 4 MB chunks and feeds incremental hash-wasm hashers (`src/utils/hashing.js`), driven by `useHashWorker`. Adds a `["PROGRESS", fileIndex, loaded, total]` message that Encrypt/Decrypt can adopt for progress bars

**Note**: The application uses two different worker types because:
- jsAesCrypt requires classic worker with `importScripts()` for its non-module libraries
- Age encryption requires ES module worker for proper WASM bundling via Vite
- The correct worker is automatically selected based on the chosen algorithm

**Worker Communication Protocol**:
```javascript
// Component → Worker
worker.postMessage(["ENCRYPT", fileData, password, fileName, algorithm])
worker.postMessage(["DECRYPT", fileData, password, fileName, algorithm])

// Worker → Component
self.postMessage(["ENCRYPT", encryptedData, outputFileName])
self.postMessage(["ERROR", errorMessage, operationType])
```

**Provider Pattern** (Pluggable Encryption Backends):
- **jsAesCrypt** - AES-256-CBC (.aes files) compatible with AES Crypt format
- **WebCrypto** - Browser-native AES-256-GCM (.enc files)
- **Age** - Modern age encryption (.age files) compatible with age CLI tools
- **OpenPGP** - Password-based OpenPGP encryption (.gpg files) compatible with GnuPG (`gpg -c`/`gpg -d`); also decrypts .pgp and ASCII-armored .asc. Pins SEIPDv1 (no AEAD) for gpg compatibility; decrypts both CFB+MDC and GnuPG 2.3+ OCB-mode `gpg -c` files (verified against real gpg output)

Each provider implements: `encrypt()`, `decrypt()`, `getInfo()`, `normalizeError()`, `validatePassword()`

### Entry Points

1. **Main App**: `index.html` → `src/main.js` (router, Vuetify, Vue setup)
2. **Service Worker**: `public/sw.js` (offline caching, auto-updated on build)
3. **Web Workers**:
   - **Classic Worker**: `public/worker.js` (jsAesCrypt operations only)
   - **ES Module Worker**: `src/workers/cryptoWorker.js` (WebCrypto/Age/OpenPGP operations)
4. **Encryption Providers**:
   - **Classic Worker Provider** (in `public/providers/`):
     - `JsAesCryptWorkerProvider.js` - AES-256-CBC (.aes files)
   - **ES Module Worker Providers** (in `src/workers/providers/`):
     - `WebCryptoWorkerProvider.js` - Browser-native AES-256-GCM (.enc files)
     - `AgeWorkerProvider.js` - Modern age encryption (.age files)
     - `OpenPgpWorkerProvider.js` - OpenPGP password-based encryption (.gpg files, gpg-compatible)

### Key Constraints

- Must work entirely client-side (no backend)
- Must function offline after initial load
- Must handle large files without blocking UI (use Web Workers)
- Encryption libraries may throw strings (not Error objects) - handle both types
- WASM modules (like rage-wasm) load asynchronously - handle loading states

## Where to Find Detailed Information

- **[.claude/memory.md](.claude/memory.md)** - Code style, patterns, how to write code for this project
- **[.claude/structure.md](.claude/structure.md)** - File organization, what each component does, detailed architecture
- **[.claude/roadmap.md](.claude/roadmap.md)** - Feature planning, completed work, what's next


## Quick Patterns Reference

### Shared Utilities
```javascript
import { downloadFile } from '@/utils/fileDownload';
import { parseCSV } from '@/utils/csvParser';
import { calculatePasswordStrength } from '@/utils/passwordStrength';
import { generateQrCode } from '@/utils/qrCodeGenerator';
import { formatWiFi, formatVCard } from '@/utils/qrDataFormatters';
import { hashText, parseChecksumList, formatChecksumList } from '@/utils/hashing';
```

### Reusable UI pieces
- `CopyButton` - icon button + tooltip that copies a text value (emits `copied`/`error` for the snackbar). Use it for every copy-text button (all the app's are; QrCodeGenerator copies an image and does not). Props: `label`, `icon`, `size`, `variant`, `iconSize`, `disabled`; disabled while the text is empty; the v-btn is the root, so `class`, `flat`, `data-testid` and `v-show` work. `TextInputWithActions` uses it and emits `copied`/`copy-error`. Configurations matching the earlier hand-built buttons (including the v-toolbar case, where Vuetify defaults buttons to `variant="text"`) are pinned in `tests/unit/components/CopyButton.spec.js`
- `HashResultList` - algorithm label, monospace digest, match/mismatch mark, copy button per row
- `FileUpload` with `multiple` - v-model becomes an array; files over the size limit are left out and named in the error

### Error Handling
```javascript
try {
  // operation
} catch (error) {
  const errorMessage = typeof error === 'string' ? error : (error.message || 'Unknown error');
  this.errorMessage = 'User-friendly message'
  console.error('Technical details:', error)
}
```

### Password Strength
```vue
<v-text-field v-model="password" type="password" />
<PasswordStrengthIndicator :password="password" :show-requirements="true" />
```

## Current Development Status

Phases 1-5 complete. Phases 6-10 in progress (UX features, new tools, DevOps, UX polish, privacy tools).

- **Tests**: 1,497 unit tests (Vitest, all passing); 161 E2E tests (Playwright; all pass in CI, none skipped). E2E is blocking in CI: deploys wait for it
- **Coverage floor**: CI runs `npm run test:coverage`, which fails below the thresholds in `vitest.config.js` (measured over all of `src/`: ~38% lines, since views are mostly E2E-covered). Raise the thresholds as coverage improves; never lower them to make a change pass
- **Interop**: files from the real `age`, `gpg` and pyAesCrypt (AES Crypt v2) decrypt in-app (unit fixtures, every PR), and app output decrypts with those tools (`tests/e2e/cli-interop.spec.js`; CI installs the tools and fails if one is missing). File Hash checksum lists pass `md5sum`/`sha1sum`/`sha256sum`/`sha512sum --check`, and those tools' output (GNU and `--tag`) verifies in-app
- **E2E guard**: `npm run test:e2e:guard` (runs in CI) rejects tests that cannot fail: `if (isVisible)` branches, swallowed errors, fixed sleeps, unconditional skips. Use web-first assertions (`await expect(locator)...`)
- **Next**: dependency hygiene (Dependabot + `npm audit` in CI; File Hash added `hash-wasm`, pinned), clickjacking defence, then Drag & Drop upload

See [roadmap.md](.claude/roadmap.md) for detailed progress and next steps.

---

**Last Updated**: 2026-11-29 (copy buttons consolidated onto CopyButton; File Hash tool; coverage floor raised)
