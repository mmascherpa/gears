import { test, expect } from '@playwright/test';

const generatedPassword = (page) => page.getByLabel('Password', { exact: true });
const lengthChip = (page) => page.locator('.v-chip', { hasText: /^\d+ chars$/ }).first();

test.describe('Password Generator', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/#/password-generator');
    await expect(page.getByRole('heading', { name: 'Password Generator', level: 1 })).toBeVisible();
  });

  test('generates a password of the selected length on page load', async ({ page }) => {
    await expect(generatedPassword(page)).not.toHaveValue('');
    const length = Number((await lengthChip(page).textContent()).match(/\d+/)[0]);
    await expect(generatedPassword(page)).toHaveValue(new RegExp(`^.{${length}}$`));
  });

  test('regenerates a different password', async ({ page }) => {
    const first = await generatedPassword(page).inputValue();
    await page.getByRole('button', { name: 'Regenerate password' }).click();
    await expect(generatedPassword(page)).not.toHaveValue(first);
  });

  test('changes the password length with the slider', async ({ page }) => {
    // Keyboard-operate the first slider (length, 8-64): End jumps to the max
    await page.getByRole('slider').first().focus();
    await page.keyboard.press('End');

    await expect(lengthChip(page)).toHaveText('64 chars');
    await expect(generatedPassword(page)).toHaveValue(/^.{64}$/);

    await page.keyboard.press('Home');
    await expect(lengthChip(page)).toHaveText('8 chars');
    await expect(generatedPassword(page)).toHaveValue(/^.{8}$/);
  });

  test('restricts the character set to the enabled types', async ({ page }) => {
    for (const label of ['Uppercase (A-Z)', 'Numbers (0-9)', 'Special (!@#$%)']) {
      const checkbox = page.getByLabel(label);
      await checkbox.uncheck();
      await expect(checkbox).not.toBeChecked();
    }
    await expect(page.getByLabel('Lowercase (a-z)')).toBeChecked();

    await expect(generatedPassword(page)).toHaveValue(/^[a-z]+$/);
  });

  test('copies the password to the clipboard', async ({ page, context }) => {
    await context.grantPermissions(['clipboard-read', 'clipboard-write']);
    const password = await generatedPassword(page).inputValue();

    await page.getByRole('button', { name: 'Copy to clipboard' }).click();

    await expect(page.getByRole('status').filter({ hasText: /copied/i })).toBeVisible();
    expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(password);
  });

  test('shows the strength indicator with an entropy estimate', async ({ page }) => {
    const indicator = page.getByTestId('strength-indicator');
    await expect(indicator).toBeVisible();
    await expect(indicator).toContainText(/~\d+(\.\d+)? bits of entropy/);
  });

  test('shows the requirements checklist for random passwords', async ({ page }) => {
    await expect(page.getByTestId('requirements')).toBeVisible();
    await expect(page.getByTestId('requirements')).toContainText('Password Requirements:');
  });
});

// Theme is applied by Vuetify as a v-theme--<name> class on .v-application and
// persisted under this localStorage key (see src/Slurm.vue)
const THEME_KEY = 'slurm-theme-preference';
const themeButton = (page, name) =>
  page.getByRole('button', { name: `Switch to ${name}` });
const appRoot = (page) => page.locator('.v-application').first();

test.describe('Theme Switching', () => {
  test('should load with default theme', async ({ page }) => {
    await page.emulateMedia({ colorScheme: 'light' });
    await page.goto('/#/');
    await page.waitForLoadState('networkidle');

    await expect(appRoot(page)).toHaveClass(/v-theme--default/);
  });

  test('should follow the system dark preference on first visit', async ({ page }) => {
    await page.emulateMedia({ colorScheme: 'dark' });
    await page.goto('/#/');
    await page.waitForLoadState('networkidle');

    await expect(appRoot(page)).toHaveClass(/v-theme--dark/);
  });

  test('should persist theme selection in localStorage', async ({ page }) => {
    await page.goto('/#/');
    await page.waitForLoadState('networkidle');

    await themeButton(page, 'dark theme').click();

    await expect(appRoot(page)).toHaveClass(/v-theme--dark/);
    expect(await page.evaluate(key => localStorage.getItem(key), THEME_KEY)).toBe('dark');

    await page.reload();
    await page.waitForLoadState('networkidle');

    await expect(appRoot(page)).toHaveClass(/v-theme--dark/);
  });

  test('should switch between multiple themes', async ({ page }) => {
    await page.goto('/#/');
    await page.waitForLoadState('networkidle');

    const themes = [
      { button: 'dark theme', className: 'dark' },
      { button: 'Slurm retro theme', className: 'crazy' },
      { button: 'default light theme', className: 'default' }
    ];

    for (const { button, className } of themes) {
      await themeButton(page, button).click();
      await expect(appRoot(page)).toHaveClass(new RegExp(`v-theme--${className}`));
    }
  });

  test('should update colors when theme changes', async ({ page }) => {
    await page.emulateMedia({ colorScheme: 'light' });
    await page.goto('/#/');
    await page.waitForLoadState('networkidle');

    const background = () => appRoot(page).evaluate(el => getComputedStyle(el).backgroundColor);
    const initial = await background();

    await themeButton(page, 'dark theme').click();

    await expect.poll(background).not.toBe(initial);
  });

  test('should apply theme to all page elements', async ({ page }) => {
    await page.goto('/#/encrypt');
    await page.waitForLoadState('networkidle');

    await themeButton(page, 'dark theme').click();
    await expect(appRoot(page)).toHaveClass(/v-theme--dark/);

    await page.goto('/#/base64-encode');
    await page.waitForLoadState('networkidle');

    await expect(appRoot(page)).toHaveClass(/v-theme--dark/);
  });
});

// "Remember password for this session" on the Encrypt/Decrypt pages. By design
// (usePasswordSession.js) the password lives only in an in-memory Map: it
// survives in-app navigation but never touches sessionStorage/localStorage and
// is gone after a reload or tab close.
test.describe('Password Session Manager', () => {
  const password = 'SessionPassword123!';
  // getByLabel would also match each field's show/hide eye icon
  const passwordField = (page) => page.getByRole('textbox', { name: /^Password/ });
  const confirmField = (page) => page.getByRole('textbox', { name: /^Confirm Password/ });

  async function rememberEncryptPassword(page) {
    await page.goto('/#/encrypt');
    await page.waitForLoadState('networkidle');

    await passwordField(page).fill(password);
    await confirmField(page).fill(password);
    await page.getByLabel('Remember password for this session').check();

    await expect(page.getByText('Password remembered for session')).toBeVisible();
  }

  // Same-document hash navigation, like clicking a nav link; page.goto would
  // also stay in-document for a hash change, but this makes the intent explicit
  const navigateInApp = (page, hash) =>
    page.evaluate(h => { window.location.hash = h; }, hash);

  test('should restore password on in-app navigation', async ({ page }) => {
    await rememberEncryptPassword(page);

    await navigateInApp(page, '#/base64-encode');
    await expect(passwordField(page)).toHaveCount(0);

    await navigateInApp(page, '#/encrypt');

    await expect(passwordField(page)).toHaveValue(password);
    await expect(page.getByText('Password remembered for session')).toBeVisible();
  });

  test('should never write the password to browser storage', async ({ page }) => {
    await rememberEncryptPassword(page);

    const storageDump = await page.evaluate(() => {
      const dump = {};
      for (const store of [sessionStorage, localStorage]) {
        for (let i = 0; i < store.length; i++) {
          const key = store.key(i);
          dump[key] = store.getItem(key);
        }
      }
      return JSON.stringify(dump);
    });

    expect(storageDump).not.toContain(password);
  });

  test('should clear password when the page is reloaded', async ({ page }) => {
    await rememberEncryptPassword(page);

    await page.reload();
    await page.waitForLoadState('networkidle');

    await expect(passwordField(page)).toHaveValue('');
    await expect(page.getByText('Password remembered for session')).toHaveCount(0);
  });

  test('should forget password when remember is unchecked', async ({ page }) => {
    await rememberEncryptPassword(page);

    await page.getByLabel('Remember password for this session').uncheck();
    await expect(page.getByText('Password remembered for session')).toHaveCount(0);

    // Wait for the Encrypt view to unmount; navigating back before the route
    // transition finishes keeps the same instance and its typed field value
    await navigateInApp(page, '#/base64-encode');
    await expect(passwordField(page)).toHaveCount(0);
    await navigateInApp(page, '#/encrypt');

    await expect(passwordField(page)).toHaveValue('');
  });
});
