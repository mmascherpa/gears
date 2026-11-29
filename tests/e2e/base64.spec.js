import { test, expect } from '@playwright/test';

const input = (page) => page.locator('textarea').first();
const output = (page) => page.getByTestId('output-text').last().locator('textarea');

async function openPage(page, route, heading) {
  await page.goto('about:blank');
  await page.goto(`/#/${route}`);
  await expect(page.getByRole('heading', { name: heading, level: 1 })).toBeVisible();
}

test.describe('Base64 Encoding and Decoding', () => {
  test('encodes plain text to Base64', async ({ page }) => {
    await openPage(page, 'base64-encode', 'Base64 Encoder');
    await input(page).fill('Hello, World!');
    await expect(output(page)).toHaveValue('SGVsbG8sIFdvcmxkIQ==');
  });

  test('decodes Base64 to plain text', async ({ page }) => {
    await openPage(page, 'base64-decode', 'Base64 Decoder');
    await input(page).fill('SGVsbG8sIFdvcmxkIQ==');
    await expect(output(page)).toHaveValue('Hello, World!');
  });

  test('copies the encoded text to the clipboard', async ({ page, context }) => {
    await context.grantPermissions(['clipboard-read', 'clipboard-write']);
    await openPage(page, 'base64-encode', 'Base64 Encoder');
    await input(page).fill('Test data');
    await expect(output(page)).toHaveValue('VGVzdCBkYXRh');

    await page.getByRole('button', { name: 'Copy to clipboard' }).click();

    await expect(page.getByRole('status').filter({ hasText: /copied/i })).toBeVisible();
    expect(await page.evaluate(() => navigator.clipboard.readText())).toBe('VGVzdCBkYXRh');
  });

  test('copies the decoded text to the clipboard', async ({ page, context }) => {
    await context.grantPermissions(['clipboard-read', 'clipboard-write']);
    await openPage(page, 'base64-decode', 'Base64 Decoder');
    await input(page).fill('SGVsbG8sIFdvcmxkIQ==');
    await expect(output(page)).toHaveValue('Hello, World!');

    await page.getByRole('button', { name: 'Copy to clipboard' }).click();

    await expect(page.getByRole('status').filter({ hasText: /copied/i })).toBeVisible();
    expect(await page.evaluate(() => navigator.clipboard.readText())).toBe('Hello, World!');
  });

  test('starts with an empty output', async ({ page }) => {
    await openPage(page, 'base64-encode', 'Base64 Encoder');
    await expect(input(page)).toHaveValue('');
    await expect(output(page)).toHaveValue('');
  });

  test('round-trips encode and decode', async ({ page }) => {
    const text = 'The quick brown fox jumps over the lazy dog';

    await openPage(page, 'base64-encode', 'Base64 Encoder');
    await input(page).fill(text);
    await expect(output(page)).toHaveValue('VGhlIHF1aWNrIGJyb3duIGZveCBqdW1wcyBvdmVyIHRoZSBsYXp5IGRvZw==');
    const encoded = await output(page).inputValue();

    await openPage(page, 'base64-decode', 'Base64 Decoder');
    await input(page).fill(encoded);
    await expect(output(page)).toHaveValue(text);
  });

  test('encodes special characters and Unicode as UTF-8', async ({ page }) => {
    const special = '!@#$%^&*()_+-=[]{}|;\':",./<>? é 中';
    await openPage(page, 'base64-encode', 'Base64 Encoder');
    await input(page).fill(special);
    await expect(output(page)).toHaveValue(Buffer.from(special, 'utf-8').toString('base64'));
  });

  test('decodes UTF-8 Base64 produced by other tools', async ({ page }) => {
    // `printf 'é 中' | base64` -> w6kg5Lit
    await openPage(page, 'base64-decode', 'Base64 Decoder');
    await input(page).fill('w6kg5Lit');
    await expect(output(page)).toHaveValue('é 中');
  });
});
