import { test, expect } from '@playwright/test';

const qrImage = (page) => page.getByRole('img', { name: 'Generated QR Code' });

/** Open a Vuetify v-select by its label and pick an option by its title. */
async function choose(page, selectLabel, optionTitle) {
  await page.locator('.v-select').filter({ hasText: selectLabel }).click();
  await page.getByRole('option', { name: optionTitle }).click();
}

test.describe('QR Code Generator', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/#/qr-code-generator');
    await page.waitForLoadState('networkidle');
  });

  test.describe('Plain Text QR Code', () => {
    test('should generate QR code from plain text', async ({ page }) => {
      await page.getByLabel('Text or URL').fill('Hello World');

      await expect(qrImage(page)).toBeVisible();
      await expect(qrImage(page)).toHaveAttribute('src', /^data:image\/png;base64,/);
    });

    test('should update QR code when text changes', async ({ page }) => {
      const textInput = page.getByLabel('Text or URL');

      await textInput.fill('First text');
      await expect(qrImage(page)).toBeVisible();
      const firstSrc = await qrImage(page).getAttribute('src');

      await textInput.fill('Second text');
      await expect(qrImage(page)).not.toHaveAttribute('src', firstSrc);
    });

    test('should handle URL text', async ({ page }) => {
      await page.getByLabel('Text or URL').fill('https://example.com/path?query=value');

      await expect(qrImage(page)).toBeVisible();
    });
  });

  test.describe('WiFi QR Code', () => {
    test('should generate WiFi QR code with WPA security', async ({ page }) => {
      await choose(page, 'QR Code Type', 'WiFi Network');

      await page.getByLabel('Network Name (SSID)').fill('TestNetwork');
      await page.getByLabel('Password', { exact: true }).fill('password123');

      await expect(qrImage(page)).toBeVisible();
    });

    test('should allow selecting security type', async ({ page }) => {
      await choose(page, 'QR Code Type', 'WiFi Network');

      await page.locator('.v-select').filter({ hasText: 'Security Type' }).click();
      await expect(page.getByRole('option', { name: 'WPA/WPA2' })).toBeVisible();
      await expect(page.getByRole('option', { name: 'WEP' })).toBeVisible();
      await expect(page.getByRole('option', { name: 'No Password' })).toBeVisible();
    });
  });

  test.describe('vCard QR Code', () => {
    test('should generate vCard QR code with contact info', async ({ page }) => {
      await choose(page, 'QR Code Type', 'Contact (vCard)');

      await page.getByLabel('Full Name').fill('John Doe');
      await page.getByLabel('Phone Number').fill('+1 555 0100');

      await expect(qrImage(page)).toBeVisible();
    });
  });

  test.describe('Email QR Code', () => {
    test('should generate email QR code', async ({ page }) => {
      await choose(page, 'QR Code Type', 'Email');

      await page.getByLabel('Recipient Email').fill('test@example.com');

      await expect(qrImage(page)).toBeVisible();
    });
  });

  test.describe('QR Code Actions', () => {
    test('should download QR code as PNG', async ({ page }) => {
      await page.getByLabel('Text or URL').fill('Download test');
      await expect(qrImage(page)).toBeVisible();

      const downloadPromise = page.waitForEvent('download');
      await page.getByRole('button', { name: 'Download PNG' }).click();
      const download = await downloadPromise;

      expect(download.suggestedFilename()).toBe('qrcode-text.png');
    });

    test('should copy QR code to clipboard', async ({ page, context }) => {
      await context.grantPermissions(['clipboard-read', 'clipboard-write']);

      await page.getByLabel('Text or URL').fill('Copy test');
      await expect(qrImage(page)).toBeVisible();

      await page.getByRole('button', { name: 'Copy Image' }).click();

      await expect(page.getByText('QR code copied to clipboard')).toBeVisible();
    });
  });

  test.describe('Error Handling', () => {
    test('should show an error and no actions when input is cleared', async ({ page }) => {
      const textInput = page.getByLabel('Text or URL');
      await textInput.fill('Temporary');
      await expect(qrImage(page)).toBeVisible();

      await textInput.clear();

      await expect(qrImage(page)).toHaveCount(0);
      // formatPlainText() rejects empty input; the output card shows its message
      await expect(page.getByText('Text cannot be empty')).toBeVisible();
      await expect(page.getByRole('button', { name: 'Download PNG' })).toHaveCount(0);
    });
  });

  test.describe('QR Code Options', () => {
    test('should allow changing QR code size', async ({ page }) => {
      await page.getByLabel('Text or URL').fill('Size test');
      await expect(qrImage(page)).toBeVisible();

      await choose(page, 'Size', '512px (Large)');

      await expect
        .poll(() => qrImage(page).evaluate(img => img.complete ? img.naturalWidth : 0))
        .toBe(512);
    });

    test('should allow changing error correction level', async ({ page }) => {
      await page.getByLabel('Text or URL').fill('Error correction test');
      await expect(qrImage(page)).toBeVisible();
      const before = await qrImage(page).getAttribute('src');

      await page.locator('.v-select').filter({ hasText: 'Error Correction' }).click();
      await expect(page.getByRole('option')).toHaveCount(4);
      await page.getByRole('option', { name: 'High (30%)' }).click();

      await expect(qrImage(page)).not.toHaveAttribute('src', before);
    });
  });
});
