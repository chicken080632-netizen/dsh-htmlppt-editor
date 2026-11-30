import { expect, test } from '@playwright/test';
import { openDeck } from './helpers';

/**
 * The chrome has two rooms; every chip, tab and crumb has to come with the room.
 * These caught the tabs and the breadcrumb staying white on the paper room (hardcoded
 * for the dark one), which made the inspector's header look washed out in light mode.
 */

type RGB = { r: number; g: number; b: number };

const rgb = (value: string): RGB => {
  const m = value.match(/rgba?\(([^)]+)\)/);
  if (!m) throw new Error(`not a colour: ${value}`);
  const [r, g, b] = m[1].split(',').map((n) => Number(n.trim()));
  return { r, g, b };
};

/** 0 = black, 1 = white. */
const luminance = ({ r, g, b }: RGB): number => (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;

const colourOf = (page: import('@playwright/test').Page, selector: string) =>
  page.evaluate((sel) => getComputedStyle(document.querySelector(sel)!).color, selector);

const backgroundOf = (page: import('@playwright/test').Page, selector: string) =>
  page.evaluate((sel) => getComputedStyle(document.querySelector(sel)!).backgroundColor, selector);

async function selectSomething(page: import('@playwright/test').Page): Promise<void> {
  await page.evaluate(() => (window as unknown as { lectern: { editor: { selectAll: () => void } } }).lectern.editor.selectAll());
  await expect(page.locator('.lec-inspector')).toBeVisible();
}

test.describe('the two rooms', () => {
  test('the light room keeps ink on the tabs and the breadcrumb', async ({ page }) => {
    await openDeck(page);
    await selectSomething(page);

    // The tabs across the top of the inspector, and the crumb under it.
    await expect(page.locator('.lec-inspector .lec-tab.lec-active')).toBeVisible();
    expect(luminance(rgb(await colourOf(page, '.lec-inspector .lec-tab.lec-active')))).toBeLessThan(0.45);
    expect(luminance(rgb(await colourOf(page, '.lec-inspector .lec-crumb.lec-active')))).toBeLessThan(0.45);

    // A pressed toolbar button is a shade of the panel, not the dark room's slate.
    expect(luminance(rgb(await backgroundOf(page, '.lec-inspector')))).toBeGreaterThan(0.85);
    await page.evaluate(() => (window as unknown as { lectern: { setDark: (on: boolean) => void } }).lectern.setDark(true));
    await expect.poll(async () => luminance(rgb(await backgroundOf(page, '.lec-inspector')))).toBeLessThan(0.35);
    // …and in the dark room the same tab is light, because the panel under it is dark.
    expect(luminance(rgb(await colourOf(page, '.lec-inspector .lec-tab.lec-active')))).toBeGreaterThan(0.6);
  });

  test('the menu follows the room it opens in', async ({ page }) => {
    await openDeck(page);
    await page.locator('.lec-btn[data-action="menu"]').click();
    const menu = page.locator('.lec-menu');
    await expect(menu).toBeVisible();
    expect(luminance(rgb(await backgroundOf(page, '.lec-menu')))).toBeGreaterThan(0.8);
    await page.keyboard.press('Escape');
  });
});
