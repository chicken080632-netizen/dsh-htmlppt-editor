import { expect, test } from '@playwright/test';

/**
 * The room: this fork opens in the panelled editor, because the editor is opened from DSH
 * and a bare quiet room has no visible button back to the panels. `?panels=off` asks for the
 * quiet room, `?panels=on` for the panels, and escape always leaves the quiet room.
 */

async function load(page: import('@playwright/test').Page, query: string): Promise<void> {
  await page.addInitScript(() => {
    try {
      localStorage.setItem('lectern:autosave', 'off');
      localStorage.setItem('lectern:tips', 'off');
    } catch { /* ignore */ }
  });
  await page.goto(`/?ws=local&deck=index.html&test=1${query}`);
  await expect(page.locator('.lec-welcome')).toBeHidden();
  await page.waitForFunction(() => (window as unknown as { lectern: { editor: { ready: boolean } } }).lectern.editor.ready);
}

test.describe('the room', () => {
  test('opens with the panels, and ?panels=off asks for the quiet room', async ({ page }) => {
    await load(page, '');
    await expect(page.locator('#app.lec-quiet')).toHaveCount(0);
    await expect(page.locator('.lec-toolbar')).toBeVisible();
    await expect(page.locator('.lec-slide-card').first()).toBeVisible();

    await load(page, '&panels=off');
    await expect(page.locator('#app.lec-quiet')).toHaveCount(1);
    await expect(page.locator('.lec-toolbar')).toBeHidden();

    await load(page, '&panels=on');
    await expect(page.locator('#app.lec-quiet')).toHaveCount(0);
    await expect(page.locator('.lec-toolbar')).toBeVisible();
  });

  test('escape leaves the quiet room', async ({ page }) => {
    await load(page, '&panels=off');
    await expect(page.locator('#app.lec-quiet')).toHaveCount(1);
    await page.keyboard.press('Escape');
    await expect(page.locator('#app.lec-quiet')).toHaveCount(0);
    await expect(page.locator('.lec-toolbar')).toBeVisible();
  });
});
