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

/** What the editor adds while it points at one element. */
export const REPLAY_CLASS = 'lec-replaying';

/** How long the spotlight fallback runs, in ms. */
const REPLAY_MS = 700;

/**
 * Points at one element for a moment, for the decks that animate with a script we
 * cannot restart (no keyframes of their own): a short outline says "this one".
 *
 * The real replay lives in `Stage.replay()`; this is only the fallback.
 */
export function spotlight(el: Element, win: Window | null | undefined): void {
  const view = win ?? el.ownerDocument?.defaultView ?? null;
  el.classList.remove(REPLAY_CLASS);
  void (el as HTMLElement).offsetWidth; // restart the keyframes
  el.classList.add(REPLAY_CLASS);
  view?.setTimeout(() => el.classList.remove(REPLAY_CLASS), REPLAY_MS);
}

/** One animation a deck's own script started, kept so it can be played again. */
export interface CapturedAnimation {
  el: Element;
  keyframes: Keyframe[];
  timing: KeyframeAnimationOptions;
}

/** A deck can animate for a script we cannot restart, so remember what it did. */
type AnimationEffectLike = { target?: Element | null; getKeyframes?: () => Keyframe[]; getTiming?: () => EffectTiming };

function animationTiming(effect: AnimationEffectLike | null | undefined): KeyframeAnimationOptions {
  const raw = effect?.getTiming?.() ?? {};
  const duration = Number(raw.duration);
  if (!Number.isFinite(duration)) return {};
  const out: KeyframeAnimationOptions = { duration };
  if (raw.delay !== undefined) out.delay = Number(raw.delay) || 0;
  if (raw.endDelay !== undefined) out.endDelay = Number(raw.endDelay) || 0;
  if (raw.easing) out.easing = String(raw.easing);
  if (raw.iterations !== undefined) out.iterations = Number(raw.iterations) || 1;
  if (raw.direction) out.direction = raw.direction;
  if (raw.fill) out.fill = raw.fill;
  return out;
}

/**
 * Reads the animations that are on screen right now — those are the ones a deck
 * script started, since the editor never animates anything itself. Capture before
 * the stage stills them; afterwards the record is what lets one row play on its own.
 */
export function captureAnimations(section: Element | null | undefined): Map<Element, CapturedAnimation[]> {
  const out = new Map<Element, CapturedAnimation[]>();
  if (!section) return out;
  const doc = section.ownerDocument as Document & { getAnimations?: () => Animation[] };
  let all: Animation[] = [];
  try {
    all = doc.getAnimations?.() ?? [];
  } catch {
    return out;
  }
  for (const animation of all) {
    const effect = animation.effect as AnimationEffectLike | null;
    const target = effect?.target;
    if (!target || target === section || !section.contains(target)) continue;
    const timing = animationTiming(effect);
    if (timing.iterations === Infinity) continue;
    if (timing.duration === undefined) continue; // endless, not an entrance
    let keyframes: Keyframe[] = [];
    try {
      keyframes = effect?.getKeyframes?.() ?? [];
    } catch {
      keyframes = [];
    }
    if (keyframes.length < 2) continue;
    const list = out.get(target) ?? [];
    list.push({ el: target, keyframes: keyframes.map((frame) => ({ ...frame })), timing });
    out.set(target, list);
  }
  return out;
}

/** Plays one element's captured animations and nothing else. */
export function playCaptured(list: readonly CapturedAnimation[]): Animation[] {
  const played: Animation[] = [];
  const firstDelay = Math.max(0, Math.min(...list.map(({ timing }) => timing.delay ?? 0)));
  for (const entry of list) {
    try {
      played.push(entry.el.animate(entry.keyframes, {
        ...entry.timing,
        delay: (entry.timing.delay ?? 0) - firstDelay,
      }));
    } catch {
      /* a keyframe the browser will not replay — skip it */
    }
  }
  return played;
}


