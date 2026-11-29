import { test, expect } from '@playwright/test';
import { createHash } from 'node:crypto';
import { mkdtempSync, rmSync, truncateSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { downloadBytes } from './cryptoPage.js';

/** Known answers for "abc" (FIPS 180 / RFC 1321 test vectors). */
const ABC = {
  md5: '900150983cd24fb0d6963f7d28e17f72',
  sha1: 'a9993e364706816aba3e25717850c26c9cd0d89d',
  sha256: 'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad',
  sha512: 'ddaf35a193617abacc417349ae20413112e6fa4e89a97ea20a9eeee64b55d39a2192992a274fc1a836ba3c23a3feebbd454d4423643ce80e2a9ac94fa54ca49f',
};

const digest = (algorithm, bytes) => createHash(algorithm).update(bytes).digest('hex');

/** Several chunks' worth of non-repeating bytes, so chunked hashing is exercised. */
const BIG = Buffer.from(Array.from({ length: 9 * 1024 * 1024 + 123 }, (_, i) => (i * 131 + 17) % 251));

function memoryFile(name, content) {
  return { name, mimeType: 'application/octet-stream', buffer: Buffer.from(content) };
}

const fileInput = (page) => page.locator('.file-upload input[type="file"]');
const textInput = (page) => page.getByTestId('text-input').locator('textarea');
const expectedInput = (page) => page.getByTestId('expected-input').locator('textarea');
const verifyResult = (page) => page.getByTestId('verify-result');
const algorithmChip = (page, id) => page.getByTestId(`algorithm-${id}`);
const textRow = (page, id) => page.getByTestId(`text-hashes-${id}`);
const fileResult = (page, name) => page.getByTestId('file-result').filter({ hasText: name });
const fileRow = (page, name, id) => fileResult(page, name).getByTestId(`file-hashes-${id}`);

test.describe('File Hash', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/#/file-hash');
    await expect(page.getByRole('heading', { name: 'File Hash', level: 1 })).toBeVisible();
  });

  test('is reachable from the navigation drawer', async ({ page }) => {
    await page.goto('/#/');
    await page.getByRole('button', { name: 'Toggle navigation menu' }).click();
    await page.locator('.nav-drawer').getByText('File Hash', { exact: true }).click();

    await expect(page).toHaveURL(/#\/file-hash$/);
    await expect(page).toHaveTitle('File Hash | Slurm Tools');
  });

  test('is reachable from the home page tool grid', async ({ page }) => {
    await page.goto('/#/');
    await page.locator('main a[href="#/file-hash"]').click();
    await expect(page.getByRole('heading', { name: 'File Hash', level: 1 })).toBeVisible();
  });

  test('selects only SHA-256 by default', async ({ page }) => {
    await expect(algorithmChip(page, 'sha256')).toHaveClass(/v-chip--selected/);
    for (const id of ['md5', 'sha1', 'sha512']) {
      await expect(algorithmChip(page, id)).not.toHaveClass(/v-chip--selected/);
    }
  });

  test('hashes text as UTF-8 with every selected algorithm', async ({ page }) => {
    for (const id of ['md5', 'sha1', 'sha512']) {
      await algorithmChip(page, id).click();
    }
    await textInput(page).fill('abc');

    for (const [id, hex] of Object.entries(ABC)) {
      await expect(textRow(page, id).getByTestId('hash-value')).toHaveText(hex);
    }
  });

  test('hashes non-ASCII text as UTF-8', async ({ page }) => {
    const text = 'Grüße, 世界 🔐';
    await textInput(page).fill(text);
    await expect(textRow(page, 'sha256').getByTestId('hash-value'))
      .toHaveText(digest('sha256', Buffer.from(text, 'utf-8')));
  });

  test('remembers the selected algorithms across reloads', async ({ page }) => {
    await algorithmChip(page, 'md5').click();
    await expect(algorithmChip(page, 'md5')).toHaveClass(/v-chip--selected/);
    await page.reload();
    await expect(algorithmChip(page, 'md5')).toHaveClass(/v-chip--selected/);
    await expect(algorithmChip(page, 'sha256')).toHaveClass(/v-chip--selected/);
  });

  test('keeps at least one algorithm selected', async ({ page }) => {
    await algorithmChip(page, 'sha256').click();
    await expect(algorithmChip(page, 'sha256')).toHaveClass(/v-chip--selected/);
  });

  test('hashes several files and matches Node crypto', async ({ page }) => {
    await algorithmChip(page, 'md5').click();
    await fileInput(page).setInputFiles([memoryFile('big.bin', BIG), memoryFile('empty.txt', '')]);

    await expect(fileRow(page, 'big.bin', 'sha256').getByTestId('hash-value')).toHaveText(digest('sha256', BIG));
    await expect(fileRow(page, 'big.bin', 'md5').getByTestId('hash-value')).toHaveText(digest('md5', BIG));
    await expect(fileRow(page, 'empty.txt', 'sha256').getByTestId('hash-value')).toHaveText(digest('sha256', Buffer.alloc(0)));
    await expect(page.getByTestId('hash-progress')).toBeHidden();
  });

  test('flags files with identical content', async ({ page }) => {
    await fileInput(page).setInputFiles([
      memoryFile('original.txt', 'same bytes'),
      memoryFile('copy.txt', 'same bytes'),
      memoryFile('other.txt', 'different'),
    ]);

    const identical = page.getByTestId('identical-files');
    await expect(identical).toHaveCount(1);
    await expect(identical).toContainText('original.txt, copy.txt');
    await expect(identical).not.toContainText('other.txt');
  });

  test('rehashes files when an algorithm is added', async ({ page }) => {
    await fileInput(page).setInputFiles(memoryFile('data.bin', BIG));
    await expect(fileRow(page, 'data.bin', 'sha256').getByTestId('hash-value')).toHaveText(digest('sha256', BIG));

    await algorithmChip(page, 'sha512').click();
    await expect(fileRow(page, 'data.bin', 'sha512').getByTestId('hash-value')).toHaveText(digest('sha512', BIG));
  });

  test('rejects a file over the size limit and hashes the rest', async ({ page }) => {
    const dir = mkdtempSync(path.join(tmpdir(), 'file-hash-'));
    try {
      const tooBig = path.join(dir, 'too-big.iso');
      writeFileSync(tooBig, '');
      truncateSync(tooBig, 200 * 1024 * 1024 + 1); // sparse: no disk space used
      const small = path.join(dir, 'small.txt');
      writeFileSync(small, 'abc');

      await fileInput(page).setInputFiles([tooBig, small]);

      await expect(page.getByText(/too-big\.iso .* was not added: the maximum file size is 200 MB/)).toBeVisible();
      await expect(fileResult(page, 'too-big.iso')).toHaveCount(0);
      await expect(fileRow(page, 'small.txt', 'sha256').getByTestId('hash-value')).toHaveText(ABC.sha256);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  test('verifies a pasted hash: match', async ({ page }) => {
    await fileInput(page).setInputFiles(memoryFile('download.iso', 'abc'));
    await expectedInput(page).fill(ABC.sha256.toUpperCase());

    await expect(verifyResult(page)).toContainText('Match: SHA-256 of download.iso');
    await expect(fileRow(page, 'download.iso', 'sha256')).toHaveClass(/hash-row--match/);
  });

  test('verifies a pasted hash: mismatch', async ({ page }) => {
    await fileInput(page).setInputFiles(memoryFile('download.iso', 'abd'));
    await expectedInput(page).fill(ABC.sha256);

    await expect(verifyResult(page)).toContainText('No match: the SHA-256 of download.iso is different');
    await expect(fileRow(page, 'download.iso', 'sha256')).toHaveClass(/hash-row--mismatch/);
  });

  test('turns on the algorithm an expected hash needs', async ({ page }) => {
    await textInput(page).fill('abc');
    await expectedInput(page).fill(ABC.sha512);

    await expect(algorithmChip(page, 'sha512')).toHaveClass(/v-chip--selected/);
    await expect(verifyResult(page)).toContainText('Match: SHA-512 of the text');
  });

  test('explains a hash of unsupported length', async ({ page }) => {
    await expectedInput(page).fill('abcdef0123');
    await expect(verifyResult(page)).toContainText('Not a supported hash (10 hexadecimal characters)');
  });

  test('checks files against an opened checksum list', async ({ page }) => {
    const good = Buffer.from('good file');
    const list = [
      '# published checksums',
      `${digest('sha256', good)}  release/good.bin`,
      `SHA256 (bad.bin) = ${digest('sha256', Buffer.from('original'))}`,
      `${digest('sha256', Buffer.from('x'))} *not-selected.bin`,
    ].join('\n');

    await fileInput(page).setInputFiles([memoryFile('good.bin', good), memoryFile('bad.bin', 'tampered')]);
    await page.getByTestId('checksum-file-input').setInputFiles(memoryFile('SHA256SUMS', list));

    const result = verifyResult(page);
    await expect(result).toContainText('Checksum list: 1 match, 1 do not match, 1 listed files not selected');
    await expect(result).toContainText('✓ release/good.bin (SHA-256)');
    await expect(result).toContainText('✗ bad.bin (SHA-256)');
  });

  test('downloads a checksum list in sha256sum format', async ({ page }) => {
    await fileInput(page).setInputFiles([memoryFile('a.txt', 'abc'), memoryFile('b.bin', BIG)]);
    await expect(fileRow(page, 'b.bin', 'sha256').getByTestId('hash-value')).toHaveText(digest('sha256', BIG));

    await page.getByTestId('download-checksums').click();
    const downloadPromise = page.waitForEvent('download');
    await page.getByTestId('download-sha256').click();
    const download = await downloadPromise;

    expect(download.suggestedFilename()).toBe('SHA256SUMS');
    expect((await downloadBytes(download)).toString('utf-8'))
      .toBe(`${ABC.sha256}  a.txt\n${digest('sha256', BIG)}  b.bin\n`);
  });

  test('clears file results when the selection is cleared', async ({ page }) => {
    await fileInput(page).setInputFiles(memoryFile('a.txt', 'abc'));
    await expect(fileResult(page, 'a.txt')).toHaveCount(1);

    await fileInput(page).setInputFiles([]);
    await expect(page.getByTestId('file-result')).toHaveCount(0);
  });
});
