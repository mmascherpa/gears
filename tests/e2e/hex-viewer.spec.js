import { test, expect } from '@playwright/test';

/** Builds an in-memory file for setInputFiles (nothing is written to disk). */
function memoryFile(name, content) {
  const buffer = typeof content === 'string' ? Buffer.from(content, 'utf-8') : Buffer.from(content);
  return { name, mimeType: 'application/octet-stream', buffer };
}

/** Bytes 0..n-1 cycling through 0x00-0xFF. */
function sequentialBytes(n) {
  return Array.from({ length: n }, (_, i) => i % 256);
}

async function loadFile(page, name, content) {
  await page.locator('input[type="file"]').setInputFiles(memoryFile(name, content));
  await expect(page.locator('.hex-scroll-container')).toBeVisible();
}

// Each byte renders as its own .hex-byte span (spacing is CSS), so read the
// bytes individually. Padding cells at the end of a short row are blank.
async function firstRowBytes(page) {
  const bytes = await page.locator('.hex-row').first().locator('.hex-byte').allTextContents();
  return bytes.map((b) => b.trim()).filter(Boolean);
}

function hexByte(page, index) {
  return page.locator('.hex-byte').nth(index);
}

function rowWithOffset(page, offset) {
  return page.locator('.hex-offset', { hasText: new RegExp(`^${offset}$`) });
}

function escapeRegExp(text) {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/** The value next to an interpretation label in the Data Interpretation panel. */
function interpretation(page, label) {
  return page.locator('.interpretation-section')
    .filter({ has: page.locator('.interpretation-label', { hasText: new RegExp(`^${escapeRegExp(label)}$`) }) })
    .locator('.interpretation-value');
}

const offsetToggle = (page) => page.locator('.v-btn-toggle').filter({ has: page.getByRole('button', { name: 'Dec' }) });

test.describe('Hex Viewer', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/#/hex-viewer');
    await expect(page.getByRole('heading', { name: 'Hex Viewer', level: 1 })).toBeVisible();
  });

  test('displays page header and controls', async ({ page }) => {
    await expect(page.getByText('View and analyze binary files with hex dump display')).toBeVisible();
    await expect(page.getByText('View Hex File')).toBeVisible();
    await expect(page.locator('input[type="file"]')).toBeAttached();
  });

  test('loads and displays a simple text file', async ({ page }) => {
    await loadFile(page, 'simple.txt', 'Hello World!');

    // H=48, e=65, l=6C, l=6C, o=6F ...
    await expect.poll(() => firstRowBytes(page)).toEqual(
      ['48', '65', '6C', '6C', '6F', '20', '57', '6F', '72', '6C', '64', '21']
    );
    await expect(page.locator('.hex-ascii').first()).toHaveText('Hello World!');
  });

  test('shows how many rows are in view', async ({ page }) => {
    await loadFile(page, 'info.txt', 'Test');
    await expect(page.getByText(/Viewing 1 of 1 rows/)).toBeVisible();
  });

  test('toggles between hex and decimal offset display', async ({ page }) => {
    await loadFile(page, 'offset.txt', 'A'.repeat(32));

    await expect(page.locator('.hex-offset').nth(1)).toHaveText('00000010');

    await offsetToggle(page).getByRole('button', { name: 'Dec' }).click();
    await expect(page.locator('.hex-offset').nth(1)).toHaveText('0000000016');

    await offsetToggle(page).getByRole('button', { name: 'Hex' }).click();
    await expect(page.locator('.hex-offset').nth(1)).toHaveText('00000010');
  });

  test('jumps to a hex offset far down a large file', async ({ page }) => {
    await loadFile(page, 'jump.bin', sequentialBytes(64 * 1024));
    // Virtual scrolling: the target row is not rendered before the jump
    await expect(rowWithOffset(page, '00008000')).toHaveCount(0);

    const jumpInput = page.locator('input[placeholder*="Jump to hex offset"]');
    await jumpInput.fill('8000');
    await jumpInput.press('Enter');

    await expect(page.getByRole('status').filter({ hasText: 'Jumped to offset 0x8000' })).toBeVisible();
    await expect(rowWithOffset(page, '00008000')).toBeVisible();
  });

  test('jumps to a decimal offset', async ({ page }) => {
    await loadFile(page, 'jump-dec.bin', sequentialBytes(64 * 1024));
    await offsetToggle(page).getByRole('button', { name: 'Dec' }).click();

    const jumpInput = page.locator('input[placeholder*="Jump to decimal offset"]');
    await jumpInput.fill('40000');
    await jumpInput.press('Enter');

    await expect(rowWithOffset(page, '0000040000')).toBeVisible();
  });

  test('rejects an offset beyond the end of the file', async ({ page }) => {
    await loadFile(page, 'short.bin', sequentialBytes(16));

    const jumpInput = page.locator('input[placeholder*="Jump to hex offset"]');
    await jumpInput.fill('FFFF');
    await jumpInput.press('Enter');

    await expect(page.getByRole('status').filter({ hasText: 'Invalid offset' })).toBeVisible();
  });

  test('searches for a hex pattern and highlights the match', async ({ page }) => {
    // JPEG header FF D8 FF E0, then padding
    await loadFile(page, 'search-hex.bin', [0xFF, 0xD8, 0xFF, 0xE0, 0x00, 0x10, ...Array(10).fill(0x41)]);

    const hexSearchInput = page.locator('input[placeholder*="Search hex"]');
    await hexSearchInput.fill('FF D8 FF');
    await hexSearchInput.press('Enter');

    await expect(page.getByText('1 of 1 matches')).toBeVisible();
    for (const i of [0, 1, 2]) await expect(hexByte(page, i)).toHaveClass(/byte-current-match/);
    await expect(hexByte(page, 3)).not.toHaveClass(/byte-current-match/);
  });

  test('searches for ASCII text and counts every match', async ({ page }) => {
    await loadFile(page, 'search-text.txt', 'Hello World! Hello again!');

    const textSearchInput = page.locator('input[placeholder*="Search ASCII"]');
    await textSearchInput.fill('Hello');
    await textSearchInput.press('Enter');

    await expect(page.getByText('1 of 2 matches')).toBeVisible();
  });

  test('reports when nothing matches', async ({ page }) => {
    await loadFile(page, 'search-none.txt', 'abc');

    const textSearchInput = page.locator('input[placeholder*="Search ASCII"]');
    await textSearchInput.fill('xyz');
    await textSearchInput.press('Enter');

    await expect(page.getByRole('status').filter({ hasText: 'No matches found' })).toBeVisible();
    await expect(page.getByText(/of \d+ matches/)).toHaveCount(0);
  });

  test('navigates between search matches with Next and Previous', async ({ page }) => {
    await loadFile(page, 'search-nav.txt', 'AAA BBB AAA CCC AAA');

    const textSearchInput = page.locator('input[placeholder*="Search ASCII"]');
    await textSearchInput.fill('AAA');
    await textSearchInput.press('Enter');
    await expect(page.getByText('1 of 3 matches')).toBeVisible();
    await expect(hexByte(page, 0)).toHaveClass(/byte-current-match/);

    await page.getByRole('button', { name: 'Next' }).click();
    await expect(page.getByText('2 of 3 matches')).toBeVisible();
    // Second "AAA" starts at offset 8
    await expect(hexByte(page, 8)).toHaveClass(/byte-current-match/);
    await expect(hexByte(page, 0)).not.toHaveClass(/byte-current-match/);

    await page.getByRole('button', { name: 'Previous' }).click();
    await expect(page.getByText('1 of 3 matches')).toBeVisible();
  });

  test('clears search results', async ({ page }) => {
    await loadFile(page, 'search-clear.txt', 'Test Test');

    const textSearchInput = page.locator('input[placeholder*="Search ASCII"]');
    await textSearchInput.fill('Test');
    await textSearchInput.press('Enter');
    await expect(page.getByText('1 of 2 matches')).toBeVisible();

    await page.getByRole('button', { name: 'Clear', exact: true }).click();

    await expect(page.getByText(/of \d+ matches/)).toHaveCount(0);
    await expect(page.locator('.byte-current-match, .byte-search-match')).toHaveCount(0);
  });

  test('renders only the visible rows of a large file (virtual scrolling)', async ({ page }) => {
    // 10 KiB = 640 rows of 16 bytes
    await loadFile(page, 'large.bin', sequentialBytes(10240));

    await expect(page.getByText(/Viewing \d+ of 640 rows/)).toBeVisible();
    expect(await page.locator('.hex-row').count()).toBeLessThan(640);
    await expect(rowWithOffset(page, '000027F0')).toHaveCount(0);

    // Scroll to the end: the last row (offset 0x27F0) gets rendered
    await page.locator('.hex-scroll-container').evaluate((el) => { el.scrollTop = el.scrollHeight; });
    await expect(rowWithOffset(page, '000027F0')).toBeVisible();
  });

  test('clears the loaded file', async ({ page }) => {
    await loadFile(page, 'clear.txt', 'Test');

    await page.locator('.v-file-input').getByRole('button', { name: /clear/i }).click();

    await expect(page.locator('.hex-scroll-container')).toHaveCount(0);
  });

  test('loads a 1 MB file within the size limit', async ({ page }) => {
    await loadFile(page, 'size.bin', Buffer.alloc(1024 * 1024, 0x41));
    // 1 MiB / 16 bytes per row
    await expect(page.getByText(/Viewing \d+ of 65536 rows/)).toBeVisible();
  });

  test('displays correct hex and ASCII for printable characters', async ({ page }) => {
    await loadFile(page, 'printable.txt', 'ABC123');
    await expect.poll(() => firstRowBytes(page)).toEqual(['41', '42', '43', '31', '32', '33']);
    await expect(page.locator('.hex-ascii').first()).toHaveText('ABC123');
  });

  test('shows a placeholder for non-printable characters', async ({ page }) => {
    await loadFile(page, 'nonprint.bin', [0x00, 0x01, 0x09, 0x0A, 0x41]);
    await expect.poll(() => firstRowBytes(page)).toEqual(['00', '01', '09', '0A', '41']);
    await expect(page.locator('.hex-ascii').first()).toHaveText('....A');
  });

  test('shows the data interpretation of a single selected byte', async ({ page }) => {
    await loadFile(page, 'interpret-1.bin', [0xFF, 0x41]);
    await expect(page.getByText('Data Interpretation')).toHaveCount(0);

    await hexByte(page, 0).click();

    await expect(page.getByText('Data Interpretation')).toBeVisible();
    await expect(page.getByText('Selected: 1 bytes (0x0 - 0x0)')).toBeVisible();
    await expect(interpretation(page, 'Hex String')).toHaveText('FF');
    await expect(interpretation(page, 'Int8')).toHaveText('-1');
    await expect(interpretation(page, 'UInt8')).toHaveText('255');
    // Multi-byte fields only appear for longer selections
    await expect(interpretation(page, 'Int16 LE')).toHaveCount(0);
  });

  test('shows the data interpretation of a 4-byte range selection', async ({ page }) => {
    // 0x00000001 little-endian = 1, timestamp 1970-01-01 00:00:01 UTC
    await loadFile(page, 'interpret-4.bin', [0x01, 0x00, 0x00, 0x00, 0xAA]);

    await hexByte(page, 0).click();
    await hexByte(page, 3).click({ modifiers: ['Shift'] });

    await expect(page.getByText('Selected: 4 bytes (0x0 - 0x3)')).toBeVisible();
    await expect(interpretation(page, 'Hex String')).toHaveText('01 00 00 00');
    await expect(interpretation(page, 'Int16 LE')).toHaveText('1');
    await expect(interpretation(page, 'UInt32 LE')).toHaveText('1');
    await expect(interpretation(page, 'Int32 LE')).toHaveText('1');
    await expect(interpretation(page, 'Unix Timestamp (LE)')).toHaveText('1970-01-01 00:00:01 UTC');
  });

  test('interprets a multi-byte UTF-8 selection as text', async ({ page }) => {
    // "é" is C3 A9 in UTF-8, followed by "!"
    await loadFile(page, 'utf8.txt', 'é!');

    await hexByte(page, 0).click();
    await hexByte(page, 2).click({ modifiers: ['Shift'] });

    await expect(interpretation(page, 'Hex String')).toHaveText('C3 A9 21');
    await expect(interpretation(page, 'UTF-8 Text')).toHaveText('é!');
  });

  test('copies the selected bytes as hex to the clipboard', async ({ page, context }) => {
    await context.grantPermissions(['clipboard-read', 'clipboard-write']);
    await loadFile(page, 'copy.bin', [0xDE, 0xAD, 0xBE, 0xEF]);

    await hexByte(page, 0).click();
    await hexByte(page, 3).click({ modifiers: ['Shift'] });
    await page.getByRole('button', { name: 'Copy as Hex' }).click();

    await expect(page.getByRole('status').filter({ hasText: 'Hex data copied to clipboard' })).toBeVisible();
    expect(await page.evaluate(() => navigator.clipboard.readText())).toBe('DE AD BE EF');
  });

  test('exports the selected bytes as a file', async ({ page }) => {
    await loadFile(page, 'export.bin', [0x00, 0x11, 0x22, 0x33, 0x44]);

    await hexByte(page, 1).click();
    await hexByte(page, 3).click({ modifiers: ['Shift'] });
    const downloadPromise = page.waitForEvent('download');
    await page.getByRole('button', { name: 'Export Selection' }).click();
    const download = await downloadPromise;

    expect(download.suggestedFilename()).toBe('selection_0x1.bin');
    const chunks = [];
    for await (const chunk of await download.createReadStream()) chunks.push(chunk);
    expect([...Buffer.concat(chunks)]).toEqual([0x11, 0x22, 0x33]);
  });
});

test.describe('Hex Viewer navigation', () => {
  test('is reachable from the navigation drawer', async ({ page }) => {
    await page.goto('/#/');
    await page.getByRole('button', { name: 'Toggle navigation menu' }).click();

    await page.locator('.nav-drawer').getByText('Hex Viewer', { exact: true }).click();

    await expect(page).toHaveURL(/#\/hex-viewer$/);
    await expect(page.getByRole('heading', { name: 'Hex Viewer', level: 1 })).toBeVisible();
  });

  test('is reachable from the home page tool grid', async ({ page }) => {
    await page.goto('/#/');

    await page.locator('main a[href="#/hex-viewer"]').click();

    await expect(page).toHaveURL(/#\/hex-viewer$/);
    await expect(page.getByRole('heading', { name: 'Hex Viewer', level: 1 })).toBeVisible();
  });
});
