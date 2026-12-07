import { expect, test, type Page } from '@playwright/test';
import { writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { goToSlide, openDeck } from './helpers';

/** The deck the CLI serves in the e2e run (see test/e2e/prepare.js). */
const DEMO = join(dirname(fileURLToPath(import.meta.url)), '..', '.tmp', 'demo');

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

  test('a row replays that object alone, the rest of the slide holds still', async ({ page }) => {
    await openDeck(page);
    // A slide of three plain animated boxes, added in memory: "one box moved" and
    // "the whole cascade played" can only be told apart with more than one row.
    const slide = await page.evaluate(() =>
      (window as unknown as { lectern: { editor: { addSlide: (html: string) => number } } }).lectern.editor.addSlide(
        '<section><h1>A slide of three rows</h1>' +
          '<div data-anim style="opacity:0">one</div>' +
          '<div data-anim style="opacity:0">two</div>' +
          '<div data-anim style="opacity:0">three</div></section>',
      ),
    );
    await goToSlide(page, slide);
    await page.locator('.lec-btn[data-action="anim"]').click();

    const chips = page.locator('.lec-anim-chip');
    await expect(chips).toHaveCount(3);

    /** Opacity of the slide's animated elements, in row order. */
    const opacities = async () =>
      page.evaluate(() => {
        const lectern = (window as unknown as { lectern: Lectern }).lectern;
        const station = document.querySelector('.lec-stage-frame') as HTMLIFrameElement | null;
        const section = lectern.editor.stage.liveTopSections()[lectern.editor.current.top];
        if (!station?.contentDocument || !section) return [] as number[];
        return Array.from(section.querySelectorAll('[data-anim]')).map((el) =>
          Number(el.ownerDocument.defaultView?.getComputedStyle(el).opacity ?? 0),
        );
      });

    // The room holds the slide finished, so all three boxes are on screen.
    await expect.poll(async () => (await opacities()).every((value) => value > 0.95)).toBe(true);

    await chips.nth(1).click();
    const seen: number[][] = [];
    for (let i = 0; i < 8; i += 1) {
      seen.push(await opacities());
      await page.waitForTimeout(70);
    }
    // The clicked box leaves and comes back ...
    expect(seen.some((sample) => sample[1] < 0.9)).toBe(true);
    // ... and nothing else on the slide moves.
    expect(seen.every((sample) => sample[0] > 0.95 && sample[2] > 0.95)).toBe(true);
  });

  test('replays delayed native opacity and scripted horizontal motion for just the selected row', async ({ page }) => {
    const frame = await openDeck(page);
    const top = await page.evaluate(() => {
      const { editor } = (window as unknown as {
        lectern: { editor: { addSlide: (html: string) => number } };
      }).lectern;
      return editor.addSlide(
        '<section><div data-anim="left">left</div><div data-anim="right">right</div></section>',
      );
    });
    await goToSlide(page, top);
    const targets = frame.locator('section.present [data-anim]');
    await expect(targets).toHaveCount(2);
    await targets.first().evaluate((left) => {
      const win = left.ownerDocument.defaultView as Window & { __playSlide?: () => void };
      const right = left.nextElementSibling!;
      win.__playSlide = () => {
        win.requestAnimationFrame((start) => {
          for (const target of [left, right]) {
            target.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 450, fill: 'forwards' });
          }
          const draw = (now: number) => {
            const distance = Math.max(0, 60 * (1 - (now - start) / 450));
            (left as HTMLElement).style.transform = `translateX(${-distance}px)`;
            (right as HTMLElement).style.transform = `translateX(${distance}px)`;
            if (distance > 0) win.requestAnimationFrame(draw);
          };
          draw(start);
        });
      };
    });
    await page.locator('.lec-btn[data-action="anim"]').click();
    await page.locator('.lec-anim-chip').first().click();
    await expect.poll(() => targets.evaluateAll(([left, right]) => {
      const win = left.ownerDocument.defaultView!;
      const leftStyle = win.getComputedStyle(left);
      const rightStyle = win.getComputedStyle(right);
      const leftMatrix = new DOMMatrix(leftStyle.transform);
      const rightMatrix = new DOMMatrix(rightStyle.transform);
      return leftMatrix.m41 < -10 && leftMatrix.m42 === 0
        && Number(leftStyle.opacity) < 0.99
        && rightMatrix.isIdentity && Number(rightStyle.opacity) > 0.99;
    }), { intervals: [30, 50, 50] }).toBe(true);
  });

});
