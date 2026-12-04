import { expect, test, type Page } from '@playwright/test';
import { goToSlide, openDeck } from './helpers';

/** The deck itself, inside the editing frame. */
const FRAME = '.lec-stage-frame';

const PANEL = '.lec-anim-panel';

type Lectern = {
  editor: { selection: () => unknown[]; stage: { revealFinalStateOf: (top: number) => void; liveTopSections: () => Element[] } };
  animMode: boolean;
  setAnimMode: (on: boolean) => void;
};

const roomOff = (page: Page) => page.evaluate(() => (window as unknown as { lectern: Lectern }).lectern.setAnimMode(true));
const roomOn = (page: Page) => page.evaluate(() => (window as unknown as { lectern: Lectern }).lectern.setAnimMode(false));
const selectionLength = (page: Page) =>
  page.evaluate(() => (window as unknown as { lectern: Lectern }).lectern.editor.selection().length);

test.describe('the animation room', () => {
  test('holds the deck still while you edit, and lists nothing there', async ({ page }) => {
    await openDeck(page);
    await goToSlide(page, 1);
    // Editing is the fast room: the deck's own motion is switched off.
    const held = await page.frameLocator(FRAME).locator('html').evaluate((el) => el.classList.contains('lec-no-anim'));
    expect(held).toBe(true);
    await expect(page.locator(PANEL)).toBeHidden();
  });

  test('opens from the toolbar and shows the slide finished, not blank', async ({ page }) => {
    await openDeck(page);
    await goToSlide(page, 1);
    await page.locator('.lec-btn[data-action="anim"]').click();

    await expect(page.locator('#app')).toHaveClass(/lec-animmode/);
    await expect(page.locator(PANEL)).toBeVisible();
    // The room holds the deck too: what plays in there is the row you click, not
    // the deck's own timeline.
    const frame = page.frameLocator(FRAME).locator('html');
    expect(await frame.evaluate((el) => el.classList.contains('lec-no-anim'))).toBe(true);
    expect(await frame.evaluate((el) => el.classList.contains('lec-animroom'))).toBe(true);
    // And nothing is left invisible: an empty canvas is the bug this room had.
    const hidden = await page.frameLocator(FRAME).locator('section').nth(1).evaluate((el) =>
      Array.from(el.querySelectorAll<HTMLElement>('*')).filter((node) => {
        const style = getComputedStyle(node);
        if (style.display === 'none' || style.visibility === 'hidden') return false;
        return Number(style.opacity) < 0.05;
      }).length,
    );
    expect(hidden).toBe(0);
  });

  test('lists what animates on the slide, in play order', async ({ page }) => {
    await openDeck(page);
    await goToSlide(page, 1);
    await roomOff(page);

    const chips = page.locator(`${PANEL} .lec-anim-chip`);
    await expect(chips.first()).toBeVisible();
    const effects = await page.locator(`${PANEL} .lec-anim-effect`).allTextContents();
    expect(effects.length).toBeGreaterThan(0);
    // The demo's second slide reveals a fragment.
    expect(effects[0]).toContain('fragment');
    await expect(page.locator(`${PANEL} .lec-anim-step`).first()).toHaveText('1');
  });

  test('says so when nothing animates', async ({ page }) => {
    await openDeck(page);
    await goToSlide(page, 0);
    await roomOff(page);
    await expect(page.locator(`${PANEL} .lec-anim-none`)).toBeVisible();
    await expect(page.locator(`${PANEL} .lec-anim-chip`)).toHaveCount(0);
    await expect(page.locator(`${PANEL} .lec-anim-playall`)).toBeDisabled();
  });

  test('selects the element when you pick its row', async ({ page }) => {
    await openDeck(page);
    await goToSlide(page, 1);
    await roomOff(page);
    const chip = page.locator(`${PANEL} .lec-anim-chip`).first();
    await chip.click();
    await expect(chip).toHaveClass(/lec-active/);
    expect(await selectionLength(page)).toBe(1);
  });

  test('leaves with Escape, and puts the stills back', async ({ page }) => {
    await openDeck(page);
    await goToSlide(page, 1);
    await roomOff(page);
    await expect(page.locator(PANEL)).toBeVisible();

    await page.keyboard.press('Escape');
    await expect(page.locator('#app')).not.toHaveClass(/lec-animmode/);
    await expect(page.locator(PANEL)).toBeHidden();
    const held = await page.frameLocator(FRAME).locator('html').evaluate((el) => el.classList.contains('lec-no-anim'));
    expect(held).toBe(true);
  });

  test('leaves the canvas alone: nothing can be dragged or retyped in there', async ({ page }) => {
    await openDeck(page);
    await goToSlide(page, 1);
    await roomOff(page);
    await expect(page.locator(FRAME)).toHaveCSS('pointer-events', 'none');
    await roomOn(page);
    await expect(page.locator(FRAME)).not.toHaveCSS('pointer-events', 'none');
  });

  test('clears the pins of the slide you leave, so it cannot float over the next one', async ({ page }) => {
    await openDeck(page);
    const pinsPerSection = () => page.frameLocator(FRAME).locator('html').evaluate(() =>
      Array.from(document.querySelectorAll('section')).map((s) => s.querySelectorAll('.lec-final').length));

    // Stand in for a deck that animates its content in — the case where the
    // editor pins what the deck left invisible. On a deck that navigates itself
    // the pin of the slide you leave out-ranks the deck hiding it, and the old
    // slide floats over the new one until the pins are cleared.
    await page.evaluate(() => {
      const stage = (window as unknown as { lectern: { editor: { stage: { revealFinalStateOf: (top: number) => void; liveTopSections: () => Element[] } } } }).lectern.editor.stage;
      const sections = stage.liveTopSections();
      for (const el of Array.from(sections[1].querySelectorAll('h2, p, li'))) el.classList.add('lec-final');
      stage.revealFinalStateOf(2);
    });
    const pins = await pinsPerSection();
    // The slide you left keeps no pins: the pin out-ranks the deck hiding it, so
    // a leftover would put the old slide on top of the new one.
    expect(pins[1]).toBe(0);
  });
});
