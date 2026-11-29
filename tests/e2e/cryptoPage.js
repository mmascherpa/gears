/**
 * Page helpers for the Encrypt (/#/encrypt) and Decrypt (/#/decrypt) tools.
 * All helpers assert their own preconditions, so a UI change fails loudly
 * instead of letting a test continue in the wrong state.
 */
import { expect } from '@playwright/test';

export const ALGORITHM_EXTENSIONS = {
  jsAesCrypt: '.aes',
  webCrypto: '.enc',
  age: '.age',
  openpgp: '.gpg',
};

const HEADINGS = { encrypt: 'Encryption', decrypt: 'Decryption' };

/**
 * Opens a crypto tool page and waits until THAT page is rendered.
 *
 * Two traps this avoids (both caused the old "timing issues" skips):
 * - A hash-only page.goto() (/#/encrypt -> /#/decrypt) is cancelled while a
 *   Vuetify overlay such as the success snackbar is open: Vuetify's
 *   close-on-back treats it as Back and restores the old route. Menu links
 *   and the browser Back button are unaffected. Loading about:blank first
 *   makes every openTool() a full, fresh page load.
 * - Lazy-loaded views render asynchronously; the heading check guarantees
 *   the test does not type into the previous page's fields.
 */
export async function openTool(page, tool) {
  if (page.url() !== 'about:blank') await page.goto('about:blank');
  await page.goto(`/#/${tool}`);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(HEADINGS[tool]);
  await expect(algorithmRadio(page, 'jsAesCrypt')).toBeAttached();
}

export function algorithmRadio(page, algorithm) {
  return page.locator(`input[type="radio"][value="${algorithm}"]`);
}

/**
 * Selects an algorithm the way a user does: a real click on the visible
 * radio control. (Forcing a check on Vuetify's visually hidden <input>
 * skips actionability checks and was flaky.)
 */
export async function selectAlgorithm(page, algorithm) {
  const radio = algorithmRadio(page, algorithm);
  if (await radio.evaluate((el) => el.checked)) return;
  await page.locator('.v-radio').filter({ has: radio }).click();
  await expect(radio).toBeChecked();
}

/** Fills the password, plus the confirmation field when the page has one. */
export async function fillPassword(page, password) {
  const fields = page.locator('input[type="password"]');
  await expect(fields.first()).toBeVisible();
  const count = await fields.count();
  await fields.first().fill(password);
  if (count > 1) await fields.nth(1).fill(password);
}

/** The Encrypt/Decrypt submit button (exact name avoids "Learn more" toggles). */
export function actionButton(page, name) {
  return page.getByRole('button', { name, exact: true });
}

/** Clicks the action button and returns the resulting download. */
export async function clickAndDownload(page, name) {
  const button = actionButton(page, name);
  await expect(button).toBeEnabled();
  const downloadPromise = page.waitForEvent('download', { timeout: 30000 });
  await button.click();
  return downloadPromise;
}

/** Reads a Playwright download fully into a Buffer. */
export async function downloadBytes(download) {
  const stream = await download.createReadStream();
  const chunks = [];
  for await (const chunk of stream) chunks.push(chunk);
  return Buffer.concat(chunks);
}

/** The plain-text input on the Encrypt page and its Base64 output. */
export function plainTextInput(page) {
  return page.getByTestId('plain-text-input').locator('textarea');
}

export function outputText(page) {
  return page.getByTestId('output-text').locator('textarea');
}

export function encryptedTextInput(page) {
  return page.getByTestId('encrypted-text-input').locator('textarea');
}
