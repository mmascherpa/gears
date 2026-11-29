import { test, expect } from '@playwright/test';
import { readdirSync } from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import {
  encryptedTextInput,
  fillPassword,
  openTool,
  outputText,
  plainTextInput,
} from './cryptoPage.js';

/**
 * Offline PWA Tests
 * Verify service worker precaching and that the app really works without a
 * network: every offline check is a full page load served by the service
 * worker, and asserts the specific page rendered (Chrome's own offline error
 * page also "has text", so checking for any content proves nothing).
 */

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DIST_ASSETS = path.join(__dirname, '../../dist/assets');

const PAGES = [
  { path: '/#/', heading: /SlurmTools/ },
  { path: '/#/base64-encode', heading: 'Base64 Encoder' },
  { path: '/#/base64-decode', heading: 'Base64 Decoder' },
  { path: '/#/encrypt', heading: 'Encryption' },
  { path: '/#/decrypt', heading: 'Decryption' },
  { path: '/#/password-generator', heading: 'Password Generator' },
  { path: '/#/hex-viewer', heading: 'Hex Viewer' },
  { path: '/#/about', heading: 'About Slurm Tools' },
];

/** Waits until the service worker is active and controls the page. */
async function waitForServiceWorker(page) {
  await page.evaluate(() => navigator.serviceWorker.ready);
  if (!(await page.evaluate(() => Boolean(navigator.serviceWorker.controller)))) {
    await page.reload();
  }
  await expect.poll(() => page.evaluate(() => Boolean(navigator.serviceWorker.controller))).toBe(true);
}

/** Full page load (not a same-document hash change), so the SW must serve it. */
async function loadPage(page, url) {
  await page.goto('about:blank');
  await page.goto(url);
}

const heading = (page) => page.getByRole('heading', { level: 1 });

test.describe('Offline PWA Functionality', () => {
  test.afterEach(async ({ context }) => {
    await context.setOffline(false);
  });

  test('registers a service worker that controls the page', async ({ page }) => {
    await page.goto('/#/');
    await waitForServiceWorker(page);
    expect(await page.evaluate(() => navigator.serviceWorker.getRegistrations().then((r) => r.length))).toBe(1);
  });

  test('precaches every built asset, including both crypto workers', async ({ page }) => {
    await page.goto('/#/');
    await waitForServiceWorker(page);

    const assets = readdirSync(DIST_ASSETS).map((f) => `/assets/${f}`);
    expect(assets.some((a) => a.includes('cryptoWorker'))).toBe(true);

    const missing = await page.evaluate(async (urls) => {
      const results = await Promise.all(urls.map(async (u) => [u, Boolean(await caches.match(u))]));
      return results.filter(([, cached]) => !cached).map(([u]) => u);
    }, [...assets, '/worker.js', '/libs/aes_crypt.min.js', '/providers/JsAesCryptWorkerProvider.js', '/index.html']);

    expect(missing).toEqual([]);
  });

  test('keeps exactly one versioned cache', async ({ page }) => {
    await page.goto('/#/');
    await waitForServiceWorker(page);
    const names = await page.evaluate(() => caches.keys());
    expect(names.filter((n) => n.startsWith('slurm-cache'))).toHaveLength(1);
  });

  test('reloads the app from cache while offline', async ({ page, context }) => {
    await page.goto('/#/');
    await waitForServiceWorker(page);

    await context.setOffline(true);
    await page.reload();

    await expect(heading(page)).toHaveText(/SlurmTools/);
  });

  test('opens every tool page offline', async ({ page, context }) => {
    // Only the home page is visited online: every other route's lazy-loaded
    // chunk must come from the precache, not from an earlier visit
    await page.goto('/#/');
    await waitForServiceWorker(page);
    await context.setOffline(true);

    for (const { path: url, heading: expected } of PAGES) {
      await loadPage(page, url);
      await expect(heading(page), url).toHaveText(expected);
    }
  });

  test('navigates through the menu to an unvisited page offline', async ({ page, context }) => {
    await page.goto('/#/');
    await waitForServiceWorker(page);
    await context.setOffline(true);

    await page.getByRole('button', { name: 'Toggle navigation menu' }).click();
    await page.locator('.nav-drawer').getByText('Password Generator', { exact: true }).click();

    await expect(heading(page)).toHaveText('Password Generator');
  });

  test('encrypts text offline', async ({ page, context }) => {
    await page.goto('/#/');
    await waitForServiceWorker(page);
    await context.setOffline(true);

    await openTool(page, 'encrypt');
    await fillPassword(page, 'OfflinePassword123!');
    await plainTextInput(page).fill('Offline test');

    await expect(outputText(page)).toHaveValue(/^QUVTAg/, { timeout: 10000 });
  });

  test('decrypts text offline', async ({ page, context }) => {
    const plain = 'Decrypt me offline';
    const password = 'OfflineDecrypt123!';

    // Encrypt while online
    await openTool(page, 'encrypt');
    await waitForServiceWorker(page);
    await fillPassword(page, password);
    await plainTextInput(page).fill(plain);
    await expect(outputText(page)).toHaveValue(/^QUVTAg/, { timeout: 10000 });
    const encrypted = await outputText(page).inputValue();

    // Decrypt on a page loaded entirely from cache
    await context.setOffline(true);
    await openTool(page, 'decrypt');
    await fillPassword(page, password);
    await encryptedTextInput(page).fill(encrypted);

    await expect(outputText(page)).toHaveValue(plain, { timeout: 10000 });
  });

  test('serves a manifest with an app name', async ({ page }) => {
    await page.goto('/#/');
    const manifestUrl = await page.locator('link[rel="manifest"]').getAttribute('href');
    expect(manifestUrl).toBeTruthy();

    const response = await page.request.get(new URL(manifestUrl, page.url()).href);
    expect(response.ok()).toBe(true);
    const manifest = await response.json();
    expect(manifest.name || manifest.short_name).toBeTruthy();
  });

  test('keeps entered text across offline/online transitions', async ({ page, context }) => {
    await page.goto('/#/base64-encode');
    await expect(heading(page)).toHaveText('Base64 Encoder');

    const textInput = page.locator('textarea').first();
    await textInput.fill('State test');

    await context.setOffline(true);
    await expect(textInput).toHaveValue('State test');

    await context.setOffline(false);
    await expect(textInput).toHaveValue('State test');
  });
});
