import { test, expect } from '@playwright/test';
import { readFileSync } from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import piexif from 'piexifjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

/** The plain fixture JPEG with an EXIF block (camera make/model) inserted. */
function jpegWithExif() {
  const jpeg = readFileSync(path.join(__dirname, 'fixtures/test-jpeg.jpg')).toString('binary');
  const exif = piexif.dump({
    '0th': {
      [piexif.ImageIFD.Make]: 'E2ECam',
      [piexif.ImageIFD.Model]: 'Model-42',
    },
  });
  return Buffer.from(piexif.insert(exif, jpeg), 'binary');
}

test.describe('Metadata Editor', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/#/metadata-editor');
    await expect(page.getByRole('heading', { name: 'Metadata Editor', level: 1 })).toBeVisible();
  });

  test('displays page header and upload section', async ({ page }) => {
    await expect(page.getByText('View, edit, and remove metadata from JPEG and PNG images')).toBeVisible();
    await expect(page.getByText('Edit image metadata')).toBeVisible();
    await expect(page.locator('input[type="file"]')).toHaveAttribute('accept', '.jpg,.jpeg,.png');
  });

  test('shows upload instructions', async ({ page }) => {
    await expect(page.getByText('Supported formats: JPEG, PNG')).toBeVisible();
  });

  test('shows metadata categories only after an image is loaded', async ({ page }) => {
    await expect(page.getByText('Categories', { exact: true })).toHaveCount(0);

    await page.locator('input[type="file"]').setInputFiles({
      name: 'camera.jpg',
      mimeType: 'image/jpeg',
      buffer: jpegWithExif(),
    });

    await expect(page.getByText('Categories', { exact: true })).toBeVisible({ timeout: 10000 });
    await expect(page.getByText('E2ECam').first()).toBeVisible();
    await expect(page.getByText('Model-42').first()).toBeVisible();
  });

  // Editing, removal and download flows are covered by the metadata unit tests
  // (see tests/METADATA-TESTS-README.md)
});
