import { test, expect } from '@playwright/test';
import {
  encryptedTextInput,
  fillPassword,
  openTool,
  outputText,
  plainTextInput,
} from './cryptoPage.js';

// AES Crypt files start with "AES\x02" -> Base64 "QUVTAg"
const AES_BASE64 = /^QUVTAg[A-Za-z0-9+/]*=*$/;

/** Encrypts text with the default algorithm (AES) and returns the Base64 output. */
async function encryptText(page, plain, password) {
  await openTool(page, 'encrypt');
  await fillPassword(page, password);
  await plainTextInput(page).fill(plain);
  await expect(outputText(page)).toHaveValue(AES_BASE64, { timeout: 10000 });
  return outputText(page).inputValue();
}

/**
 * Pastes ciphertext into the Decrypt page. The password goes in first:
 * only ciphertext edits trigger (debounced) decryption.
 */
async function decryptText(page, ciphertext, password) {
  await openTool(page, 'decrypt');
  await fillPassword(page, password);
  await encryptedTextInput(page).fill(ciphertext);
}

test.describe('AES Text Encryption/Decryption', () => {
  test('encrypts plain text to Base64 AES Crypt output', async ({ page }) => {
    const encrypted = await encryptText(page, 'Secret message', 'MySecurePassword123!');
    expect(Buffer.from(encrypted, 'base64').subarray(0, 4).toString('latin1')).toBe('AES\x02');
  });

  test('decrypts Base64 encrypted text with the correct password', async ({ page }) => {
    const encrypted = await encryptText(page, 'Decrypt me!', 'TestPassword456!');
    await decryptText(page, encrypted, 'TestPassword456!');
    await expect(outputText(page)).toHaveValue('Decrypt me!', { timeout: 10000 });
  });

  test('shows an incorrect-password error with the wrong password', async ({ page }) => {
    const encrypted = await encryptText(page, 'Secret data', 'CorrectPassword123');
    await decryptText(page, encrypted, 'WrongPassword');

    await expect(page.getByText('Decryption Failed', { exact: true })).toBeVisible({ timeout: 10000 });
    await expect(page.getByRole('status').filter({ hasText: /incorrect password/i })).toBeVisible();
    await expect(outputText(page)).toHaveValue('');
  });

  test('does not encrypt until a password is entered', async ({ page }) => {
    await openTool(page, 'encrypt');
    await plainTextInput(page).fill('Test message');

    // Negative check: give the 800 ms debounce and the worker time to (not) run
    await page.waitForTimeout(2000); // e2e-guard-allow: negative assertion needs the debounce window to pass
    await expect(outputText(page)).toHaveValue('');

    // Positive control: the same input encrypts once the password is set
    await fillPassword(page, 'NowWithPassword123!');
    await expect(outputText(page)).toHaveValue(AES_BASE64, { timeout: 10000 });
  });

  test('handles long passwords', async ({ page }) => {
    const longPassword = 'a'.repeat(200);
    const encrypted = await encryptText(page, 'Message', longPassword);
    await decryptText(page, encrypted, longPassword);
    await expect(outputText(page)).toHaveValue('Message', { timeout: 10000 });
  });

  test('round-trips special characters and Unicode exactly', async ({ page }) => {
    const plain = '!@#$%^&*() \n\t 中文 العربية 🔒';
    const encrypted = await encryptText(page, plain, 'Password123!');
    await decryptText(page, encrypted, 'Password123!');
    await expect(outputText(page)).toHaveValue(plain, { timeout: 10000 });
  });

  test('Clear text empties the input and output but keeps the password', async ({ page }) => {
    await encryptText(page, 'Test data', 'Password123!');

    await page.getByRole('button', { name: 'Clear text' }).click();

    await expect(plainTextInput(page)).toHaveValue('');
    await expect(outputText(page)).toHaveValue('');
    await expect(page.locator('input[type="password"]').first()).toHaveValue('Password123!');
  });
});
