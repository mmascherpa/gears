import { test, expect } from '@playwright/test';
import path from 'path';
import { readFileSync, mkdtempSync, rmSync, writeFileSync } from 'fs';
import { tmpdir } from 'os';
import { fileURLToPath } from 'url';
import {
  actionButton,
  algorithmRadio,
  clickAndDownload,
  downloadBytes,
  fillPassword,
  openTool,
} from './cryptoPage.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const fixturesDir = path.join(__dirname, 'fixtures');
const TEXT_FILE = path.join(fixturesDir, 'test.txt');
const CSV_FILE = path.join(fixturesDir, 'test-data.csv');

function fileInput(page) {
  return page.locator('input[type="file"]');
}

/** The v-file-input wrapper: shows the selected file name and size hint. */
function fileField(page) {
  return page.locator('.v-file-input');
}

test.describe('AES File Encryption', () => {
  test('shows the selected file name and size', async ({ page }) => {
    await openTool(page, 'encrypt');
    await fileInput(page).setInputFiles(TEXT_FILE);

    await expect(fileField(page)).toContainText('test.txt');
    await expect(fileField(page)).toContainText('File size: 95 Bytes');
  });

  test('previews an uploaded CSV file before encryption', async ({ page }) => {
    await openTool(page, 'encrypt');
    await fileInput(page).setInputFiles(CSV_FILE);

    const preview = page.getByText('CSV Preview');
    await expect(preview).toBeVisible();
    await expect(page.getByRole('columnheader', { name: 'Name' })).toBeVisible();
    await expect(page.getByRole('cell', { name: 'John Doe' })).toBeVisible();
  });

  test('downloads an .aes file that decrypts back to the original', async ({ page }) => {
    const password = 'DownloadTest123!';
    await openTool(page, 'encrypt');
    await fileInput(page).setInputFiles(TEXT_FILE);
    await fillPassword(page, password);

    const download = await clickAndDownload(page, 'Encrypt');
    expect(download.suggestedFilename()).toBe('test.txt.aes');
    const encrypted = await downloadBytes(download);
    expect(encrypted.subarray(0, 4).toString('latin1')).toBe('AES\x02');

    await openTool(page, 'decrypt');
    await fileInput(page).setInputFiles({ name: 'test.txt.aes', mimeType: 'application/octet-stream', buffer: encrypted });
    await expect(algorithmRadio(page, 'jsAesCrypt')).toBeChecked();
    await fillPassword(page, password);
    await actionButton(page, 'Decrypt').click();

    await expect(page.getByTestId('file-preview').locator('textarea'))
      .toHaveValue(readFileSync(TEXT_FILE, 'utf8'), { timeout: 10000 });
  });

  test('marks a mismatched confirmation and keeps Encrypt disabled', async ({ page }) => {
    await openTool(page, 'encrypt');
    await fileInput(page).setInputFiles(TEXT_FILE);

    const fields = page.locator('input[type="password"]');
    await fields.first().fill('Password123!');
    await fields.nth(1).fill('DifferentPassword!');

    await expect(page.locator('.v-input--error').filter({ hasText: 'Confirm Password' })).toBeVisible();
    await expect(actionButton(page, 'Encrypt')).toBeDisabled();

    await fields.nth(1).fill('Password123!');
    await expect(actionButton(page, 'Encrypt')).toBeEnabled();
  });

  test('keeps Encrypt disabled without a password', async ({ page }) => {
    await openTool(page, 'encrypt');
    await fileInput(page).setInputFiles(TEXT_FILE);
    await expect(actionButton(page, 'Encrypt')).toBeDisabled();
  });

  test('warns about files above the 50 MB threshold', async ({ page }) => {
    const dir = mkdtempSync(path.join(tmpdir(), 'large-file-'));
    try {
      const largeFile = path.join(dir, 'large.bin');
      writeFileSync(largeFile, Buffer.alloc(51 * 1024 * 1024));

      await openTool(page, 'encrypt');
      await fileInput(page).setInputFiles(largeFile);

      await expect(page.locator('.v-alert').filter({ hasText: /large/i })).toBeVisible();
      await expect(fileField(page)).toContainText('File size: 51 MB');
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  test('clearing the file selection disables Encrypt again', async ({ page }) => {
    await openTool(page, 'encrypt');
    await fileInput(page).setInputFiles(TEXT_FILE);
    await fillPassword(page, 'Password123!');
    await expect(actionButton(page, 'Encrypt')).toBeEnabled();

    await fileField(page).getByRole('button', { name: /clear/i }).click();

    await expect(fileField(page)).not.toContainText('test.txt');
    await expect(actionButton(page, 'Encrypt')).toBeDisabled();
  });

  test('keeps punctuation and spaces in the downloaded file name', async ({ page }) => {
    const name = 'report (final) #1 & notes.txt';
    await openTool(page, 'encrypt');
    await fileInput(page).setInputFiles({ name, mimeType: 'text/plain', buffer: Buffer.from('special') });
    await fillPassword(page, 'SpecialChars123!');

    const download = await clickAndDownload(page, 'Encrypt');
    expect(download.suggestedFilename()).toBe(`${name}.aes`);
  });

  test('passes non-ASCII file names to the download unchanged', async ({ page }) => {
    // Headless Chromium reports any non-ASCII blob download as "download"
    // (even for a bare <a download>), so check what the app hands the browser
    const name = 'résumé 中文.txt';
    await openTool(page, 'encrypt');
    await page.evaluate(() => {
      window.__downloadNames = [];
      const click = HTMLAnchorElement.prototype.click;
      HTMLAnchorElement.prototype.click = function () {
        window.__downloadNames.push(this.download);
        return click.call(this);
      };
    });
    await fileInput(page).setInputFiles({ name, mimeType: 'text/plain', buffer: Buffer.from('unicode') });
    await fillPassword(page, 'Unicode123!');

    await clickAndDownload(page, 'Encrypt');
    expect(await page.evaluate(() => window.__downloadNames)).toEqual([`${name}.aes`]);
  });
});

test.describe('AES File Decryption', () => {
  test('shows an invalid-format error for a file that is not encrypted', async ({ page }) => {
    await openTool(page, 'decrypt');
    await fileInput(page).setInputFiles(TEXT_FILE);
    await selectAes(page);
    await fillPassword(page, 'SomePassword123!');
    await actionButton(page, 'Decrypt').click();

    await expect(page.getByText('Decryption Failed', { exact: true })).toBeVisible({ timeout: 10000 });
  });

  test('keeps Decrypt disabled without a password', async ({ page }) => {
    await openTool(page, 'decrypt');
    await fileInput(page).setInputFiles(TEXT_FILE);
    await expect(actionButton(page, 'Decrypt')).toBeDisabled();
  });

  test('accepts every supported encrypted file extension', async ({ page }) => {
    await openTool(page, 'decrypt');
    const accept = (await fileInput(page).getAttribute('accept')).split(',').map((s) => s.trim());
    expect(accept).toEqual(expect.arrayContaining(['.aes', '.enc', '.age', '.gpg', '.pgp', '.asc']));
  });

  test('auto-selects WebCrypto for .enc files', async ({ page }) => {
    await openTool(page, 'decrypt');
    await fileInput(page).setInputFiles({
      name: 'document.enc',
      mimeType: 'application/octet-stream',
      buffer: Buffer.from([1, 2, 3, 4]),
    });
    await expect(algorithmRadio(page, 'webCrypto')).toBeChecked();
  });
});

async function selectAes(page) {
  const radio = algorithmRadio(page, 'jsAesCrypt');
  await radio.check({ force: true });
  await expect(radio).toBeChecked();
}
