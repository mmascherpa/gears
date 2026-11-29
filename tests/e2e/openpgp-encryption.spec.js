import { test, expect } from '@playwright/test';
import path from 'path';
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
const GPG_FIXTURE = path.join(fixturesDir, 'test-encrypted.gpg');
// Fixture created with: gpg --rfc4880 --cipher-algo AES256 --passphrase TestPassword123! -c
const GPG_FIXTURE_PASSWORD = 'TestPassword123!';

/** OpenPGP packet tag of the first packet (old or new header format). */
function firstPacketTag(bytes) {
  const ctb = bytes[0];
  expect(ctb & 0x80).toBe(0x80); // every OpenPGP packet header has the high bit set
  return ctb & 0x40 ? ctb & 0x3f : (ctb >> 2) & 0x0f;
}

/** Tag 3 = Symmetric-Key Encrypted Session Key: a password-encrypted message. */
const SKESK_TAG = 3;

test.describe('OpenPGP Encryption Algorithm', () => {
  test.describe('OpenPGP Text Encryption', () => {
    test('encrypts text to a Base64 password-encrypted OpenPGP message', async ({ page }) => {
      await openTool(page, 'encrypt');
      await selectAlgorithm(page, 'openpgp');
      await fillPassword(page, 'PgpPassword123!');
      await plainTextInput(page).fill('Secret message for OpenPGP encryption');

      await expect(outputText(page)).toHaveValue(/^[A-Za-z0-9+/]+=*$/, { timeout: 15000 });
      const bytes = Buffer.from(await outputText(page).inputValue(), 'base64');
      expect(firstPacketTag(bytes)).toBe(SKESK_TAG);
    });

    test('text encrypted with OpenPGP decrypts back on the Decrypt page', async ({ page }) => {
      const plain = 'Round trip through OpenPGP ✓';
      const password = 'PgpRoundTrip123!';

      await openTool(page, 'encrypt');
      await selectAlgorithm(page, 'openpgp');
      await fillPassword(page, password);
      await plainTextInput(page).fill(plain);
      await expect(outputText(page)).not.toHaveValue('', { timeout: 15000 });
      const ciphertext = await outputText(page).inputValue();

      await openTool(page, 'decrypt');
      await selectAlgorithm(page, 'openpgp');
      // Password first: only ciphertext edits trigger decryption
      await fillPassword(page, password);
      await encryptedTextInput(page).fill(ciphertext);

      await expect(outputText(page)).toHaveValue(plain, { timeout: 15000 });
    });

    test('switching from AES to OpenPGP changes the output format', async ({ page }) => {
      await openTool(page, 'encrypt');
      await selectAlgorithm(page, 'jsAesCrypt');
      await fillPassword(page, 'TestPassword123!');
      await plainTextInput(page).fill('Test algorithm switching');
      // AES Crypt files start with "AES\x02" -> Base64 "QUVTAg"
      await expect(outputText(page)).toHaveValue(/^QUVTAg/, { timeout: 10000 });

      // Algorithm changes don't re-encrypt existing input; edit the text to re-trigger
      await selectAlgorithm(page, 'openpgp');
      await plainTextInput(page).fill('Test algorithm switching!');
      await expect(outputText(page)).not.toHaveValue(/^QUVTAg/, { timeout: 15000 });
      await expect(outputText(page)).not.toHaveValue('');
      const bytes = Buffer.from(await outputText(page).inputValue(), 'base64');
      expect(firstPacketTag(bytes)).toBe(SKESK_TAG);
    });
  });

  test.describe('OpenPGP File Encryption', () => {
    test('encrypts a file to a downloadable .gpg file', async ({ page }) => {
      await openTool(page, 'encrypt');
      await selectAlgorithm(page, 'openpgp');
      await page.locator('input[type="file"]').setInputFiles(path.join(fixturesDir, 'test.txt'));
      await fillPassword(page, 'PgpFilePassword123!');

      const download = await clickAndDownload(page, 'Encrypt');

      expect(download.suggestedFilename()).toBe('test.txt.gpg');
      expect(firstPacketTag(await downloadBytes(download))).toBe(SKESK_TAG);
    });

    test('lists OpenPGP (GnuPG) among the encryption algorithms', async ({ page }) => {
      await openTool(page, 'encrypt');
      await expect(algorithmRadio(page, 'openpgp')).toBeAttached();
      await expect(page.getByText('OpenPGP (GnuPG)').first()).toBeVisible();
    });

    test('shows the gpg CLI hint only when OpenPGP is selected', async ({ page }) => {
      await openTool(page, 'encrypt');
      const hint = page.getByText('OpenPGP encrypted files (.gpg) can be decrypted with the');

      await selectAlgorithm(page, 'jsAesCrypt');
      await expect(hint).toBeHidden();

      await selectAlgorithm(page, 'openpgp');
      await expect(hint).toBeVisible();
      await expect(hint).toContainText('gpg -d file.gpg');
    });
  });

  test.describe('OpenPGP File Decryption', () => {
    test('lists OpenPGP (GnuPG) among the decryption algorithms', async ({ page }) => {
      await openTool(page, 'decrypt');
      await expect(algorithmRadio(page, 'openpgp')).toBeAttached();
      await expect(page.getByText('OpenPGP (GnuPG)').first()).toBeVisible();
    });

    test('auto-selects OpenPGP when a .gpg file is chosen', async ({ page }) => {
      await openTool(page, 'decrypt');
      await selectAlgorithm(page, 'age');

      await page.locator('input[type="file"]').setInputFiles(GPG_FIXTURE);

      await expect(algorithmRadio(page, 'openpgp')).toBeChecked();
    });

    test('decrypts a gpg-created .gpg file and strips the extension', async ({ page }) => {
      await openTool(page, 'decrypt');
      await page.locator('input[type="file"]').setInputFiles(GPG_FIXTURE);
      await fillPassword(page, GPG_FIXTURE_PASSWORD);

      const download = await clickAndDownload(page, 'Decrypt');

      expect(download.suggestedFilename()).toBe('test-encrypted');
      expect((await downloadBytes(download)).length).toBeGreaterThan(0);
    });

    test('shows a wrong-password-or-corrupted error for a wrong password', async ({ page }) => {
      await openTool(page, 'decrypt');
      await page.locator('input[type="file"]').setInputFiles(GPG_FIXTURE);
      await fillPassword(page, 'WrongPassword999!');
      await actionButton(page, 'Decrypt').click();

      await expect(page.getByText('Decryption Failed', { exact: true })).toBeVisible({ timeout: 15000 });
      // CFB+MDC files cannot distinguish a wrong password from tampering
      await expect(page.getByRole('status').filter({ hasText: /wrong password/i })).toBeVisible();
    });

    test('keeps Decrypt disabled until a password is entered', async ({ page }) => {
      await openTool(page, 'decrypt');
      await page.locator('input[type="file"]').setInputFiles(GPG_FIXTURE);

      await expect(actionButton(page, 'Decrypt')).toBeDisabled();
      await fillPassword(page, GPG_FIXTURE_PASSWORD);
      await expect(actionButton(page, 'Decrypt')).toBeEnabled();
    });
  });

  test.describe('OpenPGP Error Handling', () => {
    test('shows an invalid-format error for a non-PGP file', async ({ page }) => {
      await openTool(page, 'decrypt');
      // .txt is not auto-detected, so the explicit selection sticks
      await page.locator('input[type="file"]').setInputFiles(path.join(fixturesDir, 'test.txt'));
      await selectAlgorithm(page, 'openpgp');
      await fillPassword(page, 'SomePassword123!');
      await actionButton(page, 'Decrypt').click();

      await expect(page.getByText('Decryption Failed', { exact: true })).toBeVisible({ timeout: 15000 });
      await expect(page.getByRole('status').filter({ hasText: /not a valid OpenPGP/i })).toBeVisible();
    });
  });

  test.describe('OpenPGP Library Loading', () => {
    test('runs OpenPGP encryption without console or page errors', async ({ page }) => {
      const errors = [];
      page.on('console', (msg) => { if (msg.type() === 'error') errors.push(msg.text()); });
      page.on('pageerror', (error) => errors.push(error.message));

      await openTool(page, 'encrypt');
      await selectAlgorithm(page, 'openpgp');
      await fillPassword(page, 'LibraryCheck123!');
      await plainTextInput(page).fill('library smoke test');

      await expect(outputText(page)).not.toHaveValue('', { timeout: 15000 });
      expect(errors).toEqual([]);
    });
  });
});
