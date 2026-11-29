/**
 * Interop with the real CLI tools, in both directions, through the real UI,
 * workers and download path:
 *
 *   app encrypts  → real tool decrypts → bytes must match
 *   real tool encrypts → app decrypts  → bytes must match
 *
 * Tools: age (age -p), gpg (gpg -c / gpg -d), pyAesCrypt (AES Crypt format v2),
 * and the coreutils checksum tools (md5sum/sha1sum/sha256sum/sha512sum) for File Hash.
 * Locally, a missing tool skips its tests; in CI (process.env.CI) a missing
 * tool fails the run, so CI cannot go green without the real tools.
 */
import { test, expect } from '@playwright/test';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { age, coreutils, gpg, pyAesCrypt, skipReasonFor, toolVersion } from '../helpers/cliTools.js';
import {
  ALGORITHM_EXTENSIONS,
  clickAndDownload,
  downloadBytes,
  fillPassword,
  openTool,
  selectAlgorithm,
} from './cryptoPage.js';

const PASSPHRASE = 'Interop-Passphrase-42!';

/**
 * 100 KiB of non-text bytes: large enough to span several age chunks, and
 * binary so the Decrypt page auto-downloads instead of previewing.
 */
const PAYLOAD = Buffer.from(Array.from({ length: 100 * 1024 }, (_, i) => (i * 131 + 17) % 256));

const TOOLS = [
  { tool: 'age', algorithm: 'age', cli: age },
  { tool: 'gpg', algorithm: 'openpgp', cli: gpg },
  { tool: 'pyAesCrypt', algorithm: 'jsAesCrypt', cli: pyAesCrypt },
];

for (const { tool, algorithm, cli } of TOOLS) {
  test.describe(`${tool} ⇄ app (${algorithm})`, () => {
    const skipReason = skipReasonFor(tool);
    test.skip(skipReason !== null, skipReason ?? '');

    let workDir;
    test.beforeAll(() => {
      console.log(`[interop] ${tool}: ${toolVersion(tool)}`);
    });
    test.beforeEach(() => {
      workDir = mkdtempSync(path.join(tmpdir(), `interop-${tool}-`));
    });
    test.afterEach(() => {
      rmSync(workDir, { recursive: true, force: true });
    });

    test(`file encrypted in the app decrypts with ${tool}`, async ({ page }) => {
      await openTool(page, 'encrypt');
      await selectAlgorithm(page, algorithm);
      await page.locator('input[type="file"]').setInputFiles({
        name: 'payload.bin',
        mimeType: 'application/octet-stream',
        buffer: PAYLOAD,
      });
      await fillPassword(page, PASSPHRASE);

      const download = await clickAndDownload(page, 'Encrypt');
      expect(download.suggestedFilename()).toBe(`payload.bin${ALGORITHM_EXTENSIONS[algorithm]}`);

      const encrypted = path.join(workDir, download.suggestedFilename());
      writeFileSync(encrypted, await downloadBytes(download));
      const decrypted = path.join(workDir, 'decrypted.bin');
      cli.decrypt(encrypted, decrypted, PASSPHRASE);

      expect(readFileSync(decrypted).equals(PAYLOAD)).toBe(true);
    });

    test(`file encrypted with ${tool} decrypts in the app`, async ({ page }) => {
      const plain = path.join(workDir, 'payload.bin');
      const encrypted = path.join(workDir, `payload.bin${ALGORITHM_EXTENSIONS[algorithm]}`);
      writeFileSync(plain, PAYLOAD);
      cli.encrypt(plain, encrypted, PASSPHRASE);

      await openTool(page, 'decrypt');
      await page.locator('input[type="file"]').setInputFiles(encrypted);
      // The extension alone must select the right algorithm
      await expect(page.locator(`input[type="radio"][value="${algorithm}"]`)).toBeChecked();
      await fillPassword(page, PASSPHRASE);

      const download = await clickAndDownload(page, 'Decrypt');
      expect(download.suggestedFilename()).toBe('payload.bin');
      expect((await downloadBytes(download)).equals(PAYLOAD)).toBe(true);
    });
  });
}

test.describe('GnuPG OCB mode → app', () => {
  // Committed fixture made with `gpg --force-ocb -c` (see tests/unit/crypto/fixtures/README.md);
  // needs no tools, and checks the browser build reads OCB like the unit test does
  test('decrypts a GnuPG OCB-mode file and previews its text', async ({ page }) => {
    await openTool(page, 'decrypt');
    await page.locator('input[type="file"]').setInputFiles({
      name: 'ocb.txt.gpg',
      mimeType: 'application/octet-stream',
      buffer: readFileSync('tests/unit/crypto/fixtures/gpg-ocb.txt.gpg'),
    });
    await expect(page.locator('input[type="radio"][value="openpgp"]')).toBeChecked();
    await fillPassword(page, 'test1234');
    await page.getByRole('button', { name: 'Decrypt', exact: true }).click();

    await expect(page.getByTestId('file-preview').locator('textarea')).toHaveValue('gpg default-mode fixture\n');
  });
});

/**
 * File Hash ⇄ coreutils: a checksum list downloaded from the app passes
 * `<tool> --check --strict`, and the tool's own output (GNU and BSD --tag)
 * verifies in the app. File names include a space to exercise list parsing.
 */
const CHECKSUM_TOOLS = [
  { command: 'md5sum', algorithm: 'md5', sumsFile: 'MD5SUMS' },
  { command: 'sha1sum', algorithm: 'sha1', sumsFile: 'SHA1SUMS' },
  { command: 'sha256sum', algorithm: 'sha256', sumsFile: 'SHA256SUMS' },
  { command: 'sha512sum', algorithm: 'sha512', sumsFile: 'SHA512SUMS' },
];
const HASH_FILES = { 'payload.bin': PAYLOAD, 'notes v2.txt': Buffer.from('release notes\n') };

test.describe('coreutils ⇄ app (File Hash)', () => {
  const skipReason = skipReasonFor('coreutils');
  test.skip(skipReason !== null, skipReason ?? '');

  let workDir;
  test.beforeAll(() => {
    console.log(`[interop] coreutils: ${toolVersion('coreutils')}`);
  });
  test.beforeEach(async ({ page }) => {
    workDir = mkdtempSync(path.join(tmpdir(), 'interop-coreutils-'));
    for (const [name, bytes] of Object.entries(HASH_FILES)) {
      writeFileSync(path.join(workDir, name), bytes);
    }
    await page.goto('/#/file-hash');
    await expect(page.getByRole('heading', { name: 'File Hash', level: 1 })).toBeVisible();
  });
  test.afterEach(() => {
    rmSync(workDir, { recursive: true, force: true });
  });

  const selectFiles = (page) => page.locator('.file-upload input[type="file"]')
    .setInputFiles(Object.keys(HASH_FILES).map((name) => path.join(workDir, name)));

  for (const { command, algorithm, sumsFile } of CHECKSUM_TOOLS) {
    test(`${sumsFile} downloaded from the app passes ${command} --check`, async ({ page }) => {
      if (algorithm !== 'sha256') {
        await page.getByTestId(`algorithm-${algorithm}`).click();
      }
      await selectFiles(page);
      await expect(page.getByTestId(`file-hashes-${algorithm}`).getByTestId('hash-value'))
        .toHaveCount(Object.keys(HASH_FILES).length);

      await page.getByTestId('download-checksums').click();
      const downloadPromise = page.waitForEvent('download');
      await page.getByTestId(`download-${algorithm}`).click();
      const download = await downloadPromise;
      expect(download.suggestedFilename()).toBe(sumsFile);
      writeFileSync(path.join(workDir, sumsFile), await downloadBytes(download));

      // check() throws unless the tool exits 0. Newer coreutils quote names with
      // spaces in the report ('notes v2.txt': OK), so accept quoted or bare names.
      const output = coreutils.check(command, sumsFile, workDir);
      for (const name of Object.keys(HASH_FILES)) {
        const escaped = name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        expect(output).toMatch(new RegExp(`^(['"]?)${escaped}\\1: OK$`, 'm'));
      }
    });

    for (const tag of [false, true]) {
      test(`${command}${tag ? ' --tag' : ''} output verifies in the app`, async ({ page }) => {
        writeFileSync(path.join(workDir, sumsFile), coreutils.sum(command, Object.keys(HASH_FILES), workDir, { tag }));

        await selectFiles(page);
        await page.getByTestId('checksum-file-input').setInputFiles(path.join(workDir, sumsFile));

        await expect(page.getByTestId('verify-result')).toContainText('Checksum list: 2 match');
        await expect(page.getByTestId('verify-result')).not.toContainText('do not match');
      });
    }
  }
});
