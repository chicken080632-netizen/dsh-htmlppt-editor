/**
 * What animates on a slide.
 *
 * A deck can say "this moves" in three different ways, and the person editing it
 * has no way to see any of them from the canvas: an entrance attribute the deck's
 * own script reads (`data-anim`), a reveal.js fragment, or a CSS animation the
 * stylesheet starts. This module reads the *live* slide (that is where computed
 * styles exist) and answers in document order, which is the order they play in.
 */

export type AnimationKind = 'anim' | 'fragment' | 'css';

export interface SlideAnimation {
  /** The live element, so the caller can select it on the canvas. */
  el: Element;
  kind: AnimationKind;
  /** The name the deck uses: `fade-up`, `fragment`, `zoom-in`. */
  effect: string;
  /** Tag and first words of the element, for the chip's tooltip and label. */
  detail: string;
}

/** Animations that exist only in the editor's own styling, never in a deck. */
const OWN_ANIMATIONS = new Set(['lec-final']);

/**
 * reveal.js names a fragment's entrance in its classes (`fragment fade-left`,
 * `fragment highlight-blue`), not in an attribute.
 */
const FRAGMENT_EFFECT = /^(fade|slide|zoom|strike|highlight|grow|shrink|roll|blur|custom)(-|$)/;

function fragmentEffect(el: Element): string | null {
  const named = (el.getAttribute('data-fragment') ?? '').trim();
  if (named) return named;
  const classes = Array.from(el.classList).filter((c) => FRAGMENT_EFFECT.test(c));
  return classes.length ? classes.join(' ') : null;
}

/**
 * Fragments inside one slide play in `data-fragment-index` order when the deck
 * sets it, and in document order otherwise.
 */
function fragmentRank(el: Element): number {
  const raw = el.getAttribute('data-fragment-index');
  if (raw === null || raw.trim() === '') return Number.POSITIVE_INFINITY;
  const n = Number.parseInt(raw, 10);
  return Number.isFinite(n) ? n : Number.POSITIVE_INFINITY;
}

function summarise(el: Element): string {
  const text = (el.textContent ?? '').replace(/\s+/g, ' ').trim();
  const tag = el.tagName.toLowerCase();
  return text ? `${tag} · ${text.slice(0, 42)}${text.length > 42 ? '…' : ''}` : `<${tag}>`;
}

/**
 * Reads one slide's animations. `win` is the window the slide is rendered in —
 * computed styles do not cross the iframe boundary.
 *
 * `animationName` overrides where the name comes from: while the editor holds a
 * deck's animations still, computed styles report `none`, so the stage hands in
 * a lookup that still knows what the stylesheet asked for.
 */
export function collectAnimations(
  section: Element | null | undefined,
  win: Window | null | undefined,
  animationName?: (el: Element) => string,
): SlideAnimation[] {
  if (!section) return [];
  const out: SlideAnimation[] = [];
  const seen = new Set<Element>();

  for (const el of Array.from(section.querySelectorAll('[data-anim]'))) {
    if (seen.has(el)) continue;
    seen.add(el);
    const named = (el.getAttribute('data-anim') ?? '').trim();
    out.push({ el, kind: 'anim', effect: named || 'entrance', detail: summarise(el) });
  }

  const fragments = Array.from(section.querySelectorAll('.fragment'))
    .map((el) => ({ el, rank: fragmentRank(el) }))
    .sort((a, b) => (a.rank === b.rank ? 0 : a.rank < b.rank ? -1 : 1));
  for (const { el } of fragments) {
    if (seen.has(el)) continue;
    seen.add(el);
    const named = fragmentEffect(el);
    out.push({ el, kind: 'fragment', effect: named ? `fragment · ${named}` : 'fragment', detail: summarise(el) });
  }

  // Anything else the stylesheet starts on its own — a `@keyframes` entrance on a
  // class, which is what hand-written decks usually use.
  const view = win ?? section.ownerDocument?.defaultView ?? null;
  if (view) {
    for (const el of Array.from(section.querySelectorAll('*'))) {
      if (seen.has(el)) continue;
      let name = '';
      try {
        name = animationName ? animationName(el) : view.getComputedStyle(el as HTMLElement).animationName ?? '';
      } catch {
        name = '';
      }
      if (!name || name === 'none') continue;
      const first = name.split(',')[0].trim();
      if (!first || first === 'none' || OWN_ANIMATIONS.has(first)) continue;
      seen.add(el);
      out.push({ el, kind: 'css', effect: first, detail: summarise(el) });
    }
  }

  return out;
}

/** What the editor adds while it replays one element's entrance. */
export const REPLAY_CLASS = 'lec-replaying';

/** How long the spotlight fallback runs, in ms. */
const REPLAY_MS = 700;

/**
 * Plays one element's animation again, once, so a chip can *show* what it means
 * before the inspector takes over.
 *
 * The deck's animation may already have finished (that is the normal state on a
 * canvas), so it is cancelled and started again. Elements we had pinned to their
 * final state get that pin lifted first, otherwise `!important` would hide the
 * replay; it goes back afterwards.
 */
export function replayAnimation(el: Element, win: Window | null | undefined): boolean {
  const view = win ?? el.ownerDocument?.defaultView ?? null;
  const pinned = el.classList.contains('lec-final');
  if (pinned) el.classList.remove('lec-final');

  type Animatable = Element & { getAnimations?: (options?: { subtree?: boolean }) => Animation[] };
  const animations = (el as Animatable).getAnimations?.({ subtree: false }) ?? [];
  let played = false;
  for (const animation of animations) {
    try {
      animation.cancel();
      animation.play();
      played = true;
    } catch {
      // A cancelled animation from a stylesheet that has since changed: ignore.
    }
  }

  if (!played) {
    // No animation to replay (a deck that slides its content with JS, say): a
    // short outline shows which element the chip points at.
    el.classList.remove(REPLAY_CLASS);
    void (el as HTMLElement).offsetWidth; // restart the keyframes
    el.classList.add(REPLAY_CLASS);
    view?.setTimeout(() => el.classList.remove(REPLAY_CLASS), REPLAY_MS);
  }

  if (pinned) view?.setTimeout(() => el.classList.add('lec-final'), REPLAY_MS);
  return played;
}

