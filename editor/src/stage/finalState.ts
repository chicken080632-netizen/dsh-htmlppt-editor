/**
 * Putting a slide into its *finished* state.
 *
 * Decks animate their content in: a heading starts at `opacity: 0`, a rule at
 * `scaleX(0)`, a card slides in from the side. A static deck looks the same
 * before and after; an animated one looks empty until its own script plays the
 * slide — and an editor that never plays it shows an empty slide with editable
 * but invisible text.
 *
 * So rather than learn each deck's animation vocabulary (`[data-anim]`,
 * `.fragment`, `.animate-in`, …, there is a new one every week), we ask the
 * browser what is invisible *right now* and pin exactly those elements to their
 * finished appearance. Only elements that are currently see-through or visibly
 * displaced are touched, so a transform a deck uses for *layout* (a dot pushed
 * along a rail, a label rotated into place) is left alone.
 *
 * The pin is a class, never an inline style: the live DOM is what the editor
 * sometimes re-serialises into the file being edited, and an inline
 * `opacity: 1; transform: none` written into a deck both kills its entrance
 * animation and leaves the file looking edited. `lec-final` is a runtime class
 * (`RUNTIME_CLASSES`), so it is stripped from anything copied back out.
 *
 * This runs in edit mode only: presenting opens the deck file itself, not this
 * instrumented copy.
 */

/** Runtime-only class that pins an element to its finished appearance. */
export const FINAL_CLASS = 'lec-final';

/** The rule that does the pinning; injected wherever `FINAL_CLASS` is applied. */
export const FINAL_CSS = `.lec-final { opacity: 1 !important; transform: none !important; visibility: visible !important; }`;

/**
 * The other half of a step preview: an element that has not entered yet.
 *
 * Showing "the slide after step N" means the elements after N must look like they did
 * before the deck played them — and the deck cannot be asked for that, because asking
 * it to play step 1 plays the whole cascade. This pins those elements out of sight
 * instead, which is deck-independent and instant.
 */
export const NOTYET_CLASS = 'lec-notyet';

export const NOTYET_CSS = `.lec-notyet { opacity: 0 !important; visibility: hidden !important; transform: none !important; }`;

/** Takes every element of a slide out of the "not yet" state. */
export function clearNotYet(section: Element | null | undefined): void {
  if (!section) return;
  for (const el of section.querySelectorAll(`.${NOTYET_CLASS}`)) el.classList.remove(NOTYET_CLASS);
}

export function revealFinalState(win: Window, section: Element): void {
  if (!section.isConnected) return;
  const box = section.getBoundingClientRect();
  const els: Element[] = [section, ...Array.from(section.querySelectorAll('*'))];
  for (const el of els) {
    const cs = win.getComputedStyle(el);
    // Deliberately removed content (speaker notes, a hidden answer) stays out.
    if (cs.display === 'none') continue;
    const opacity = Number.parseFloat(cs.opacity);
    const hidden = cs.visibility === 'hidden' || cs.visibility === 'collapse';
    const transformed = !!cs.transform && cs.transform !== 'none';
    let displaced = false;
    if (transformed) {
      const r = el.getBoundingClientRect();
      const collapsed = r.width * r.height === 0;
      const outside = r.right <= box.left + 1 || r.left >= box.right - 1
        || r.bottom <= box.top + 1 || r.top >= box.bottom - 1;
      displaced = collapsed || outside;
    }
    // An element the deck has marked as animated is only ever partially visible
    // because its animation has not run: a pipeline stage sits at `opacity: .15`
    // until its turn, not at zero. Half-revealed is as unreadable as invisible,
    // so a marked element is pinned for any opacity below its finished one; an
    // unmarked one still has to be fully transparent to count (a kicker that is
    // meant to be 60% grey must stay 60% grey).
    const marked = el.matches('[data-anim], [data-animate], .fragment, [data-fragment-index]');
    const invisible = opacity === 0 || !(opacity > 0) || (marked && opacity < 0.99);
    if (!invisible && !hidden && !displaced) continue;
    el.classList.add(FINAL_CLASS);
  }
}

/** Drops the pin again (a deck that restarts its own animation needs the start state back). */
export function clearFinalState(section: Element): void {
  section.classList.remove(FINAL_CLASS);
  for (const el of Array.from(section.querySelectorAll(`.${FINAL_CLASS}`))) el.classList.remove(FINAL_CLASS);
}
