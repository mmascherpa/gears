import { test, expect } from '@playwright/test';

const MASTER_PASSWORD = 'Correct-Horse-Battery-9';

/** Creates a fresh vault (each test gets a clean browser context). */
async function createVault(page) {
  await page.goto('/#/password-manager');
  await page.getByRole('button', { name: 'Create Vault' }).first().click();
  const dialog = page.getByRole('dialog');
  await dialog.getByLabel('Master Password', { exact: true }).fill(MASTER_PASSWORD);
  await dialog.getByLabel('Confirm Password', { exact: true }).fill(MASTER_PASSWORD);
  await dialog.getByRole('button', { name: 'Create Vault' }).click();
  await expect(page.getByRole('button', { name: 'Lock', exact: true })).toBeVisible();
}

async function addEntry(page, name) {
  await page.getByRole('button', { name: 'Add', exact: true }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByLabel('Name', { exact: true }).fill(name);
  await dialog.getByLabel('Password', { exact: true }).fill('entry-password-123');
  await dialog.getByRole('button', { name: 'Add Entry' }).click();
  await expect(dialog).toBeHidden();
}

async function exportJson(page) {
  const downloadPromise = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Export', exact: true }).click();
  await page.getByText('Export as JSON', { exact: true }).click();
  const download = await downloadPromise;
  expect(download.suggestedFilename()).toMatch(/\.json$/);
}

test.describe('Password Manager backup reminder', () => {
  test('a new empty vault shows no reminder and reports no backup', async ({ page }) => {
    await createVault(page);

    await expect(page.getByTestId('backup-status')).toHaveText('Last backup: never');
    await expect(page.getByTestId('backup-reminder')).toHaveCount(0);
  });

  test('reminds until exported, then again after the next change', async ({ page }) => {
    await createVault(page);
    await addEntry(page, 'First Site');

    const reminder = page.getByTestId('backup-reminder');
    await expect(reminder).toContainText('never been backed up');

    await exportJson(page);

    await expect(reminder).toBeHidden();
    await expect(page.getByTestId('backup-status')).not.toHaveText('Last backup: never');

    await addEntry(page, 'Second Site');
    await expect(reminder).toContainText('Entries changed since your last backup');
  });

  test('the reminder\'s encrypted backup button exports an .age file and clears it', async ({ page }) => {
    await createVault(page);
    await addEntry(page, 'First Site');

    const reminder = page.getByTestId('backup-reminder');
    await reminder.getByRole('button', { name: 'Export Encrypted Backup' }).click();
    const dialog = page.getByRole('dialog');
    await dialog.getByLabel('Export Password', { exact: true }).fill('backup-password-456');
    const downloadPromise = page.waitForEvent('download');
    await dialog.getByRole('button', { name: 'Export', exact: true }).click();
    const download = await downloadPromise;

    expect(download.suggestedFilename()).toMatch(/\.json\.age$/);
    await expect(reminder).toBeHidden();
  });

  test('the backup time survives lock and unlock', async ({ page }) => {
    await createVault(page);
    await addEntry(page, 'First Site');
    await exportJson(page);
    const status = await page.getByTestId('backup-status').textContent();

    await page.getByRole('button', { name: 'Lock', exact: true }).click();
    await page.getByRole('button', { name: 'Unlock Vault' }).click();
    const dialog = page.getByRole('dialog');
    await dialog.getByLabel('Master Password', { exact: true }).fill(MASTER_PASSWORD);
    await dialog.getByRole('button', { name: 'Unlock' }).click();

    await expect(page.getByTestId('backup-status')).toHaveText(status);
    await expect(page.getByTestId('backup-reminder')).toHaveCount(0);
  });

  test('"Later" hides the reminder until the vault is locked', async ({ page }) => {
    await createVault(page);
    await addEntry(page, 'First Site');

    const reminder = page.getByTestId('backup-reminder');
    await reminder.getByRole('button', { name: 'Later' }).click();
    await expect(reminder).toBeHidden();

    await page.getByRole('button', { name: 'Lock', exact: true }).click();
    await page.getByRole('button', { name: 'Unlock Vault' }).click();
    const dialog = page.getByRole('dialog');
    await dialog.getByLabel('Master Password', { exact: true }).fill(MASTER_PASSWORD);
    await dialog.getByRole('button', { name: 'Unlock' }).click();

    await expect(reminder).toBeVisible();
  });
});

test.describe('Password Manager persistent storage', () => {
  test('shows persistent storage when the browser grants it', async ({ page }) => {
    await page.addInitScript(() => {
      let granted = false;
      Object.defineProperty(navigator, 'storage', {
        configurable: true,
        value: {
          estimate: navigator.storage.estimate.bind(navigator.storage),
          persisted: async () => granted,
          persist: async () => { granted = true; return true; }
        }
      });
    });
    await createVault(page);

    await expect(page.getByTestId('storage-status')).toHaveText('Storage: persistent');
  });

  test('warns that the browser may clear the vault when it refuses', async ({ page }) => {
    await page.addInitScript(() => {
      Object.defineProperty(navigator, 'storage', {
        configurable: true,
        value: {
          estimate: navigator.storage.estimate.bind(navigator.storage),
          persisted: async () => false,
          persist: async () => false
        }
      });
    });
    await createVault(page);
    await addEntry(page, 'First Site');

    await expect(page.getByTestId('storage-status')).toHaveText('Storage: may be cleared by the browser');
    await expect(page.getByTestId('backup-reminder')).toContainText('the browser freeing up space');
  });
});
