import { expect, test } from '@playwright/test';
import { centerOf, currentSlide, goToSlide, mod, openDeck, readDeck, selectionInfo, serialized, writeDeck } from './helpers';

const BAR = '.lec-formatbar';

/**
 * A slide change lands through reveal a moment after goToSlide returns, and a late slide event
 * clears the selection — which would swallow a click made in between. Wait for it to settle first.
 */
async function showSlide(page: import('@playwright/test').Page, top: number): Promise<void> {
  await goToSlide(page, top);
  await expect.poll(() => currentSlide(page)).toEqual({ top, sub: null });
  await page.waitForFunction((t) => {
    const doc = (window as unknown as { lectern: { editor: { stage: { doc: Document } } } }).lectern.editor.stage.doc;
    const sections = doc.querySelectorAll('.slides > section');
    return sections[t]?.classList.contains('present') === true;
  }, top);
  await page.evaluate(() => new Promise<void>((r) => requestAnimationFrame(() => requestAnimationFrame(() => r()))));
}

/** Selects the object under a point and waits for the editor to agree that it is selected. */
async function clickObject(page: import('@playwright/test').Page, at: { x: number; y: number }): Promise<void> {
  await page.mouse.click(at.x, at.y);
  await expect.poll(async () => (await selectionInfo(page)).length).toBe(1);
}

// The suite shares one demo deck on disk: put back whatever a test saved.
let original = '';
test.beforeEach(() => { original = readDeck(); });
test.afterEach(() => { writeDeck(original); });

test.describe('the format dock', () => {
  test('docks at the top centre of the canvas while the text tool is open', async ({ page }) => {
    const frame = await openDeck(page, { room: 'quiet' });
    await expect(page.locator('.lec-toolbar')).toBeHidden(); // the quiet room, where the dock belongs
    await showSlide(page, 1);
    const bar = page.locator(BAR);
    await expect(bar).toBeHidden();

    const h2 = await centerOf(page, 'section.present h2');
    await page.mouse.dblclick(h2.x, h2.y);
    await expect(frame.locator('section.present h2[contenteditable="true"]')).toBeVisible();
    await expect(bar).toBeVisible();
    await expect(bar).toHaveAttribute('data-mode', 'text');

    // One home, every time: centred on the canvas, at the canvas's top edge — not trailing the words —
    // clear of the compass row it would otherwise cover.
    const wrap = (await page.locator('.lec-stage-wrap').boundingBox())!;
    const compass = (await page.locator('.lec-compass').boundingBox())!;
    const box = (await bar.boundingBox())!;
    expect(Math.abs(box.x + box.width / 2 - (wrap.x + wrap.width / 2))).toBeLessThan(8);
    expect(box.y).toBeGreaterThanOrEqual(wrap.y);
    expect(box.y + 1).toBeGreaterThanOrEqual(compass.y + compass.height);

    // Escape commits the words but leaves the heading selected, so the dock keeps its place and
    // swaps to the object row; it is selection, not editing, that decides whether it is on screen.
    await page.keyboard.press('Escape');
    await expect(bar).toHaveAttribute('data-mode', 'object');
    await page.evaluate(() => (window as unknown as { lectern: { editor: { clearSelection: () => void } } }).lectern.editor.clearSelection());
    await expect(bar).toBeHidden();
  });

  test('switches to object controls when an object is selected, and leaves with it', async ({ page }) => {
    const frame = await openDeck(page, { room: 'quiet' });
    await showSlide(page, 1);
    const bar = page.locator(BAR);
    const h2 = await centerOf(page, 'section.present h2');
    await clickObject(page, h2); // selects the heading object

    await expect(bar).toBeVisible();
    await expect(bar).toHaveAttribute('data-mode', 'object');
    await expect(bar.locator('.lec-fb-tag')).toHaveText('Heading');
    await expect(bar.locator('[aria-label="Radius"]')).toBeVisible();
    await expect(bar.locator('[aria-label="Fill"]')).toBeVisible();

    // What is selected is still reachable: a click on it enters text editing.
    await page.keyboard.press('Enter');
    await expect(frame.locator('section.present h2[contenteditable="true"]')).toBeVisible();
    await page.keyboard.press('Escape');

    // Nothing selected, nothing to format.
    await page.evaluate(() => (window as unknown as { lectern: { editor: { clearSelection: () => void } } }).lectern.editor.clearSelection());
    await expect(bar).toBeHidden();
  });

  test('radius and fill on a selected object reach the source and the file', async ({ page }) => {
    const frame = await openDeck(page, { room: 'quiet' });
    await showSlide(page, 3);
    const bar = page.locator(BAR);
    // Slide 4 is the one with a hand-placed shape: a 300×180 box with a 12px radius.
    const shape = await centerOf(page, 'section.present div[style*="border-radius"]');
    await clickObject(page, shape);
    await expect(bar).toHaveAttribute('data-mode', 'object');
    await expect(bar.locator('.lec-fb-tag')).toHaveText('Box');

    const radius = bar.locator('[aria-label="Radius"]');
    await radius.fill('24');
    await radius.press('Enter');
    await bar.locator('[aria-label="Fill"]').fill('#ff0000');

    // The shape's own line carries both, and the rest of the deck keeps its bytes.
    await expect.poll(async () => serialized(page)).toMatch(/border-radius:\s*24px/);
    const out = await serialized(page);
    const line = out.split('\n').find((l) => l.includes('width:300px'))!;
    expect(line).toMatch(/border-radius:\s*24px/);
    expect(line).toMatch(/background(-color)?:\s*#ff0000/);

    await page.keyboard.press(`${mod}+s`);
    await expect.poll(() => readDeck()).toMatch(/border-radius:\s*24px/);
    expect(readDeck()).toContain('<b>Calum Murray</b> &middot; CEA Paris-Saclay');
    // Still the same slide, still selected: the dock stays put while the change lands.
    await expect(frame.locator('section.present')).toHaveCount(1);
    await expect(bar).toBeVisible();
  });

  test('a real button gets the button controls', async ({ page }) => {
    // The demo deck has no button of its own; add one so the chip has something to name.
    writeDeck(original.replace('<h2>Three things to remember.</h2>',
      '<button class="cta" type="button">Go</button>\n        <h2>Three things to remember.</h2>'));
    await openDeck(page, { room: 'quiet' });
    await showSlide(page, 1);
    const bar = page.locator(BAR);
    const button = await centerOf(page, 'section.present button.cta');
    await clickObject(page, button);
    await expect(bar).toHaveAttribute('data-mode', 'object');
    await expect(bar.locator('.lec-fb-tag')).toHaveText('Button');

    await bar.locator('[aria-label="Radius"]').fill('8');
    await bar.locator('[aria-label="Radius"]').press('Enter');
    await bar.locator('[aria-label="Fill"]').fill('#1f6feb');
    await page.keyboard.press(`${mod}+s`);
    await expect.poll(() => readDeck()).toMatch(/<button class="cta" type="button" style="[^"]*border-radius:\s*8px/);
  });

  test('font size and italic on a run of words reach the source', async ({ page }) => {
    const frame = await openDeck(page, { room: 'quiet' });
    await showSlide(page, 1);
    const h2 = await centerOf(page, 'section.present h2');
    await page.mouse.dblclick(h2.x, h2.y);
    await expect(frame.locator('section.present h2[contenteditable="true"]')).toBeVisible();
    await page.keyboard.press('Home');
    await page.keyboard.press('Shift+End');

    const size = page.locator(`${BAR} [aria-label="Font size"]`);
    await size.fill('48');
    await size.press('Enter');
    await page.locator(`${BAR} [aria-label="Italic (⌘I)"]`).click();
    await expect(page.locator(`${BAR} [aria-label="Italic (⌘I)"]`)).toHaveAttribute('aria-pressed', 'true');
    await page.keyboard.press('Escape');
    // A click on the bar leaves the focus there; the first Escape closes the number field, the
    // next one closes the text tool (and commits the span into the source).
    await expect.poll(() => page.evaluate(() => Boolean((window as unknown as { lectern: { editor: { textSession: unknown } } }).lectern.editor.textSession))).toBe(false);
    const out = await serialized(page);
    const span = /<span style="([^"]*)">Three things to remember\.<\/span>/.exec(out);
    expect(span, out).toBeTruthy();
    expect(span![1]).toMatch(/font-size:\s*48px/);
    expect(span![1]).toMatch(/font-style:\s*italic/);
  });

  test('in text editing, only the selected words are wrapped in a span', async ({ page }) => {
    const frame = await openDeck(page, { room: 'quiet' });
    await showSlide(page, 1);
    const h2 = await centerOf(page, 'section.present h2');
    await page.mouse.click(h2.x, h2.y);
    await page.keyboard.press('Enter');
    await expect(frame.locator('section.present h2[contenteditable="true"]')).toBeVisible();

    await page.keyboard.press('Home');
    for (let i = 0; i < 5; i++) await page.keyboard.press('Shift+ArrowRight');
    await page.locator(`${BAR} [aria-label="Italic (⌘I)"]`).click();

    // The run of words is wrapped while the text is still open…
    const styled = frame.locator('section.present h2 span[style*="font-style"]');
    await expect(styled).toHaveText('Three');
    await page.keyboard.press('Escape');

    // …and the commit writes exactly that span into the source.
    const out = await serialized(page);
    const span = /<span style="[^"]*font-style:\s*italic[^"]*">([^<]*)<\/span>/.exec(out);
    expect(span, out).toBeTruthy();
    expect(span![1]).toBe('Three');
    // Only the run changed: the heading itself keeps no inline style.
    const heading = out.split('\n').find((l) => l.includes('remember'))!;
    expect(heading).not.toContain('<h2 style=');
  });

  test('⌘S writes the change into the deck file', async ({ page }) => {
    const frame = await openDeck(page, { room: 'quiet' });
    await showSlide(page, 1);
    const h2 = await centerOf(page, 'section.present h2');
    await page.mouse.click(h2.x, h2.y);
    await page.keyboard.press('Enter');
    await expect(frame.locator('section.present h2[contenteditable="true"]')).toBeVisible();
    await page.keyboard.press('Home');
    for (let i = 0; i < 4; i++) await page.keyboard.press('Shift+ArrowRight');
    await page.locator(`${BAR} [aria-label="Underline (⌘U)"]`).click();
    await page.keyboard.press(`${mod}+s`);

    await expect.poll(() => readDeck()).toMatch(/<span style="[^"]*text-decoration:[^"]*underline/);
    const onDisk = readDeck();
    const heading = onDisk.split('\n').find((l) => l.includes('remember'))!;
    expect(heading).toContain('<span style=');
    expect(heading).toContain('things to remember.</h2>');
    // The rest of the deck is untouched.
    expect(onDisk).toContain('<b>Calum Murray</b> &middot; CEA Paris-Saclay');
  });

  test('stays out of the panelled room, where the inspector already has everything', async ({ page }) => {
    const frame = await openDeck(page); // panels on — the default room
    await expect(page.locator('.lec-toolbar')).toBeVisible();
    await showSlide(page, 1);
    const bar = page.locator(BAR);

    const h2 = await centerOf(page, 'section.present h2');
    await page.mouse.dblclick(h2.x, h2.y);
    await expect(frame.locator('section.present h2[contenteditable="true"]')).toBeVisible();
    await expect(bar).toBeHidden();

    await page.keyboard.press('Escape');
    await expect.poll(async () => (await selectionInfo(page)).length).toBe(1);
    await expect(bar).toBeHidden();

    // Into the quiet room it comes, out again it goes.
    await page.evaluate(() => (window as unknown as { lectern: { setQuiet: (on: boolean) => void } }).lectern.setQuiet(true));
    await expect(bar).toBeVisible();
    await page.evaluate(() => (window as unknown as { lectern: { setQuiet: (on: boolean) => void } }).lectern.setQuiet(false));
    await expect(bar).toBeHidden();
  });
});
