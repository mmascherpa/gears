import { test, expect } from '@playwright/test';
import path from 'path';
import { readFileSync } from 'fs';
import { fileURLToPath } from 'url';
import {
  actionButton,
  algorithmRadio,
  clickAndDownload,
  downloadBytes,
  encryptedTextInput,
  fillPassword,
  openTool,
  outputText,
  plainTextInput,
  selectAlgorithm,
} from './cryptoPage.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const fixturesDir = path.join(__dirname, 'fixtures');
const AGE_HEADER = 'age-encryption.org/v1\n-> scrypt ';
// Base64 always starts with "YWdlLWVuY3J5cHRpb24ub3JnL3Yx" for "age-encryption.org/v1"
const AGE_BASE64 = /^YWdlLWVuY3J5cHRpb24ub3JnL3Yx[A-Za-z0-9+/=]+$/;

test.describe('Age Encryption Algorithm', () => {
  test.describe('Age Text Encryption', () => {
    test('encrypts text to a Base64 age file with an scrypt recipient', async ({ page }) => {
      await openTool(page, 'encrypt');
      await selectAlgorithm(page, 'age');
      await fillPassword(page, 'AgePassword123!');
      await plainTextInput(page).fill('Secret message for Age encryption');

      // WASM scrypt can take a few seconds
      await expect(outputText(page)).toHaveValue(AGE_BASE64, { timeout: 15000 });
      const decoded = Buffer.from(await outputText(page).inputValue(), 'base64').toString('latin1');
      expect(decoded.startsWith(AGE_HEADER)).toBe(true);
    });

    test('text encrypted with Age decrypts back on the Decrypt page', async ({ page }) => {
      const plain = 'Round trip through age 🔐';
      const password = 'AgeRoundTrip123!';

      await openTool(page, 'encrypt');
      await selectAlgorithm(page, 'age');
      await fillPassword(page, password);
      await plainTextInput(page).fill(plain);
      await expect(outputText(page)).toHaveValue(AGE_BASE64, { timeout: 15000 });
      const ciphertext = await outputText(page).inputValue();

      await openTool(page, 'decrypt');
      await selectAlgorithm(page, 'age');
      // Password first: only ciphertext edits trigger decryption
      await fillPassword(page, password);
      await encryptedTextInput(page).fill(ciphertext);

      await expect(outputText(page)).toHaveValue(plain, { timeout: 15000 });
    });

    test('switching from AES to Age changes the output format', async ({ page }) => {
      await openTool(page, 'encrypt');
      await selectAlgorithm(page, 'jsAesCrypt');
      await fillPassword(page, 'TestPassword123!');
      await plainTextInput(page).fill('Test algorithm switching');

      // AES Crypt files start with "AES\x02" -> Base64 "QUVTAg"
      await expect(outputText(page)).toHaveValue(/^QUVTAg/, { timeout: 10000 });

      // Algorithm changes don't re-encrypt existing input; edit the text to re-trigger
      await selectAlgorithm(page, 'age');
      await plainTextInput(page).fill('Test algorithm switching!');
      await expect(outputText(page)).toHaveValue(AGE_BASE64, { timeout: 15000 });
    });
  });

  test.describe('Age File Encryption', () => {
    test('encrypts a file to a downloadable .age file', async ({ page }) => {
      await openTool(page, 'encrypt');
      await selectAlgorithm(page, 'age');
      await page.locator('input[type="file"]').setInputFiles(path.join(fixturesDir, 'test.txt'));
      await fillPassword(page, 'AgeFilePassword123!');

      const download = await clickAndDownload(page, 'Encrypt');

      expect(download.suggestedFilename()).toBe('test.txt.age');
      const bytes = await downloadBytes(download);
      expect(bytes.subarray(0, AGE_HEADER.length).toString('latin1')).toBe(AGE_HEADER);
    });

    test('shows the age CLI compatibility note only when Age is selected', async ({ page }) => {
      await openTool(page, 'encrypt');
      const note = page.getByText('Age encrypted files (.age) are compatible with the');

      await selectAlgorithm(page, 'jsAesCrypt');
      await expect(note).toBeHidden();

      await selectAlgorithm(page, 'age');
      await expect(note).toBeVisible();
      await expect(note.getByRole('link', { name: 'age CLI tool' })).toHaveAttribute('href', 'https://age-encryption.org');
    });
  });

  test.describe('Age File Decryption', () => {
    test('offers Age on the decrypt page and auto-selects it for .age files', async ({ page }) => {
      await openTool(page, 'decrypt');
      await selectAlgorithm(page, 'jsAesCrypt');

      await page.locator('input[type="file"]').setInputFiles({
        name: 'archive.age',
        mimeType: 'application/octet-stream',
        buffer: readFileSync('tests/unit/crypto/fixtures/age-cli-small.txt.age'),
      });

      await expect(algorithmRadio(page, 'age')).toBeChecked();
    });

    test('keeps Decrypt disabled until a password is entered', async ({ page }) => {
      await openTool(page, 'decrypt');
      await page.locator('input[type="file"]').setInputFiles({
        name: 'archive.age',
        mimeType: 'application/octet-stream',
        buffer: readFileSync('tests/unit/crypto/fixtures/age-cli-small.txt.age'),
      });

      await expect(actionButton(page, 'Decrypt')).toBeDisabled();
      await fillPassword(page, 'test1234');
      await expect(actionButton(page, 'Decrypt')).toBeEnabled();
    });
  });

  test.describe('Age Error Handling', () => {
    test('shows a decryption error for a non-age file', async ({ page }) => {
      await openTool(page, 'decrypt');
      await page.locator('input[type="file"]').setInputFiles(path.join(fixturesDir, 'test.txt'));
      await selectAlgorithm(page, 'age');
      await fillPassword(page, 'SomePassword123!');
      await actionButton(page, 'Decrypt').click();

      await expect(page.getByText('Decryption Failed', { exact: true })).toBeVisible({ timeout: 15000 });
    });

    test('shows an incorrect-password error for a real age file', async ({ page }) => {
      await openTool(page, 'decrypt');
      await page.locator('input[type="file"]').setInputFiles({
        name: 'archive.age',
        mimeType: 'application/octet-stream',
        buffer: readFileSync('tests/unit/crypto/fixtures/age-cli-small.txt.age'),
      });
      await fillPassword(page, 'not-the-password');
      await actionButton(page, 'Decrypt').click();

      await expect(page.getByText('Decryption Failed', { exact: true })).toBeVisible({ timeout: 15000 });
      await expect(page.getByRole('status').filter({ hasText: /incorrect password/i })).toBeVisible();
    });
  });

  test.describe('Age WASM Loading', () => {
    test('runs Age encryption without console or page errors', async ({ page }) => {
      const errors = [];
      page.on('console', (msg) => { if (msg.type() === 'error') errors.push(msg.text()); });
      page.on('pageerror', (error) => errors.push(error.message));

      await openTool(page, 'encrypt');
      await selectAlgorithm(page, 'age');
      await fillPassword(page, 'WasmCheck123!');
      await plainTextInput(page).fill('wasm smoke test');

      await expect(outputText(page)).toHaveValue(AGE_BASE64, { timeout: 15000 });
      expect(errors).toEqual([]);
    });
  });
});
