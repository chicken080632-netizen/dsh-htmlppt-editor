/**
 * Stage — hosts the deck in an iframe and keeps that *live* DOM mirrored
 * with the *source* DOM held by DeckDocument.
 *
 * Three kinds of deck are driven:
 *  - `reveal`: the page runs reveal.js; we reconfigure it for editing and
 *    navigate through its API. The slide canvas is reveal's `.slides` box.
 *  - `plain`: any HTML page whose slides are `<section>`s in a container
 *    (a home-grown driver). We show the current section ourselves — through
 *    the deck's own "active" class when it has one, plus inline display —
 *    and treat the iframe viewport as a fixed-size canvas so `vw`/`vh`
 *    layouts render as they would on a projector.
 *  - `plain` + `external`: a page that navigates itself (a horizontal strip
 *    moved with `translateX`, a bespoke driver, a scroll deck). We do not hide
 *    or show sections at all — the deck owns that — we *drive* it the way its
 *    own visitor would (its API if it exposes one, otherwise its arrow keys)
 *    and watch which section lands in the viewport. See `detectExternalDriver`.
 *
 * Every edit is applied to the source element (truth) and to its live
 * counterpart (rendering). Live elements are located by index path from the
 * top-level section, which stays valid because both trees receive identical
 * structural edits; content that plugins rewrite in place (KaTeX, code
 * highlighting) lives *below* the elements a user selects.
 */

import { DeckDocument } from '../deck/DeckDocument';
import { cleanRuntimeArtifacts, isStack, patchInlineStyle, pathOf, resolvePath } from '../deck/html';
import { type CapturedAnimation, captureAnimations, collectAnimations, playCaptured } from './animations';
import {
  FINAL_CLASS,
  FINAL_CSS,
  NOTYET_CSS,
  clearFinalState,
  clearNotYet,
  revealFinalState,
} from './finalState';

export interface RevealApi {
  isReady(): boolean;
  configure(options: Record<string, unknown>): void;
  getConfig(): Record<string, unknown> & { width?: number | string; height?: number | string; katex?: Record<string, unknown>; math?: Record<string, unknown>; center?: boolean };
  slide(h: number, v?: number, f?: number): void;
  sync(): void;
  syncSlide(slide?: Element): void;
  layout(): void;
  getIndices(slide?: Element): { h: number; v: number; f?: number };
  getSlidesElement(): HTMLElement;
  getRevealElement(): HTMLElement;
  getViewportElement(): HTMLElement;
  getCurrentSlide(): HTMLElement;
  getScale(): number;
  on(type: string, fn: (e: unknown) => void): void;
  off(type: string, fn: (e: unknown) => void): void;
}

export interface SlideRef {
  /** Index of the top-level section. */
  top: number;
  /** Index within a vertical stack, or null for a plain slide. */
  sub: number | null;
}

export interface Rect { x: number; y: number; w: number; h: number }

export interface StageEvents {
  ready: void;
  slidechanged: SlideRef;
  resize: void;
}

type Listener<T> = (payload: T) => void;

const NAV_KEYS = new Set(['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', ' ', 'PageUp', 'PageDown', 'Home', 'End', 'Enter', 'Escape', 'f', 'F', 'o', 'O', 's', 'S', 'b', 'B', '.']);

/** Presenter-only shortcuts a deck may bind; the editor keeps these for itself. */
const DECK_SHORTCUTS = new Set(['a', 'A', 'r', 'R', 'p', 'P', 'f', 'F', 'b', 'B', 'w', 'W', 'l', 'L', 'c', 'C', 'x', 'X', 'Escape', '?', '/']);

const wait = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));

/** Added for one frame to make a stylesheet animation start again. */
const ANIM_RESTART_CLASS = 'lec-anim-restart';

/** Area of a rect that falls inside a `vw × vh` viewport. */
function viewportArea(r: DOMRect, vw: number, vh: number): number {
  const w = Math.min(r.right, vw) - Math.max(r.left, 0);
  const h = Math.min(r.bottom, vh) - Math.max(r.top, 0);
  return w > 0 && h > 0 ? w * h : 0;
}

export class Stage {
  readonly iframe: HTMLIFrameElement;
  readonly container: HTMLElement;
  win!: Window;
  doc!: Document;
  /** Present for reveal decks only. */
  reveal?: RevealApi;
  kind: 'reveal' | 'plain' = 'reveal';
  document!: DeckDocument;
  /** Handler for keyboard events arriving inside the iframe (set by the app). */
  keyHandler: ((ev: KeyboardEvent) => void) | null = null;
  /** Inline mode: maps a deck-relative URL to something the iframe can load (a blob URL); null = leave as is. */
  liveUrlResolver: ((rel: string) => string | null) | null = null;
  private listeners = new Map<keyof StageEvents, Set<Listener<never>>>();
  private _current: SlideRef = { top: 0, sub: null };
  private resizeObserver?: ResizeObserver;
  private liveRoot!: HTMLElement;
  /** Plain decks: how the deck marks the visible slide. */
  private activeClass: string | null = null;
  private activeDisplay = 'block';
  /** Plain decks: logical viewport size. */
  private logical = { width: 1280, height: 720 };
  private frameK = 1;
  /** The deck page's own background, moved onto the slide canvas. */
  private paper: { color: string; image: string; size: string; position: string; repeat: string } | null = null;
  private zoom = 1;
  /**
   * The deck navigates itself (see `detectExternalDriver`): we never show or
   * hide sections, we drive the deck's own navigation instead.
   */
  external = false;
  /** True while we are the ones pressing keys, so our guards let them through. */
  private driving = false;
  /** Bumped by every navigation, so an older drive loop stops when a newer starts. */
  private driveToken = 0;
  /** Decks animate their entrances; see setPlayEntrances. Paused while editing. */
  private playEntrances = false;

  /** animation-name per element, read before the editor pauses them. */
  private animNames = new WeakMap<Element, string>();

  /** How each element on this slide enters, recorded so one row can be played. */
  private captured = new Map<Element, CapturedAnimation[]>();

  /** The slide that `captured` belongs to. */
  private capturedTop = -1;

  /** The slide already walked once to record its entrances. */
  private primedSection: Element | null = null;
  private priming: Promise<void> | null = null;

  /** Animations the animation room started for one row, which a settle must not cut short. */
  private replayOwned = new Set<Animation>();

  /** When a row was last asked to play: the pin pass stands back while it runs. */
  private lastReplayAt = 0;

  /** True while the animation room is open: every slide lands finished. */
  private animRoom = false;

  /** What `load` was handed, so the page can be re-opened after the slides change. */
  private lastSource: string | { srcdoc: string } | null = null;
  ready = false;

  constructor(container: HTMLElement) {
    this.container = container;
    this.iframe = document.createElement('iframe');
    this.iframe.className = 'lec-stage-frame';
    this.iframe.setAttribute('title', 'Slide canvas');
    container.appendChild(this.iframe);
  }

  on<K extends keyof StageEvents>(type: K, fn: Listener<StageEvents[K]>): () => void {
    let set = this.listeners.get(type);
    if (!set) { set = new Set(); this.listeners.set(type, set); }
    set.add(fn as Listener<never>);
    return () => { this.listeners.get(type)?.delete(fn as Listener<never>); };
  }

  private emit<K extends keyof StageEvents>(type: K, payload: StageEvents[K]): void {
    this.listeners.get(type)?.forEach((fn) => (fn as Listener<StageEvents[K]>)(payload));
  }

  // ---------------------------------------------------------------- loading

  /** Loads the deck (by URL, or as inline HTML) into the iframe and waits for it to be ready. */
  async load(source: string | { srcdoc: string }, document: DeckDocument, timeoutMs = 20000): Promise<void> {
    this.ready = false;
    this.lastSource = source;
    this.document = document;
    this.reveal = undefined;
    this.kind = document.info.kind;
    this.logical = { width: document.info.width, height: document.info.height };
    this.fit(this.zoom);
    await new Promise<void>((resolve, reject) => {
      const t = setTimeout(() => reject(new Error('The deck did not finish loading.')), timeoutMs);
      this.iframe.addEventListener('load', () => { clearTimeout(t); resolve(); }, { once: true });
      if (typeof source === 'string') { this.iframe.removeAttribute('srcdoc'); this.iframe.src = source; }
      else { this.iframe.removeAttribute('src'); this.iframe.srcdoc = source.srcdoc; }
    });
    const win = this.iframe.contentWindow;
    if (!win) throw new Error('No iframe window');
    this.win = win;
    this.doc = win.document;

    if (this.kind === 'reveal') {
      // Wait for a ready Reveal instance (decks often initialise asynchronously).
      const start = performance.now();
      while (performance.now() - start < timeoutMs) {
        const R = (win as unknown as { Reveal?: RevealApi }).Reveal;
        if (R && typeof R.isReady === 'function' && R.isReady()) { this.reveal = R; break; }
        await new Promise((r) => setTimeout(r, 50));
      }
      if (!this.reveal) {
        const errors = ((win as unknown as { __lecternErrors?: string[] }).__lecternErrors ?? []).slice(0, 5);
        const R = (win as unknown as { Reveal?: unknown }).Reveal;
        const detail = errors.length ? ` Details: ${errors.join('; ')}.` : R ? ' reveal.js loaded but never reported ready (Reveal.initialize may have thrown — see the browser console).' : ' The reveal.js script did not run.';
        throw new Error('No reveal.js instance found in this page. The deck must expose a global `Reveal` (the usual `Reveal.initialize({...})` does).' + detail);
      }
      this.liveRoot = this.reveal.getSlidesElement();
      this.configureReveal();
    } else {
      // Give the deck's own scripts a moment to run (they may set up the DOM on DOMContentLoaded).
      await new Promise((r) => setTimeout(r, 60));
      const root = findContainer(this.doc);
      if (!root) throw new Error('No slides found: the page needs <section> elements inside a container.');
      this.liveRoot = root as HTMLElement;
      // Does the deck page run its own navigation? Ask before we install the
      // guards that swallow arrow keys.
      this.external = !this.isCardDeck && await this.detectExternalDriver(root as HTMLElement);
      if (!this.external && !this.isCardDeck) this.learnPlainConventions();
    }
    this.liveRoot.classList.add('lec-slides');
    this.reconcile();
    this.doc.documentElement.classList.add('lec-editing');
    this.injectEditingStyles();
    if (this.external) this.hideFixedChrome();
    this.paintSlideCanvas();
    this.installGuards();

    if (this.reveal) {
      this.reveal.on('slidechanged', () => {
        this.syncBackgroundsBox();
        this.syncCurrentFromReveal();
        this.showAllFragments();
        this.emit('slidechanged', this._current);
      });
    } else {
      // The deck's own hash routing is followed only for decks we navigate ourselves
      // (external decks may route on the same hash and would fight us).
      if (!this.external) this.win.addEventListener('hashchange', () => this.applyVisibility());
    }
    this.resizeObserver?.disconnect();
    this.resizeObserver = new ResizeObserver(() => { this.fit(this.zoom); this.reveal?.layout(); this.syncBackgroundsBox(); this.emit('resize', undefined); });
    this.resizeObserver.observe(this.container);
    this.ready = true;
    if (this.reveal) this.syncCurrentFromReveal();
    else if (this.external) this.syncCurrentFromExternal();
    else this.applyVisibility();
    this.showAllFragments();
    // Read the animations while they are still live: once the editor pauses
    // them, their computed `animation-name` is gone, and the strip needs it to
    // say what a slide does.
    this.captureAnimationNames();
    this.emit('ready', undefined);
  }

  /** True when the deck can be re-opened (it came from a URL, not from inlined HTML). */
  get reloadable(): boolean { return typeof this.lastSource === 'string'; }

  /**
   * Re-opens the deck page. A deck that paginates itself reads its slide count
   * once, at load: after the slides change (a page added, deleted or moved) the
   * only honest way to get its navigation back in step is to let it start over.
   */
  async reload(): Promise<void> {
    const source = this.lastSource;
    const doc = this.document;
    if (typeof source !== 'string' || !doc) return;
    this.driveToken++;
    this.driving = false;
    await this.load(source, doc);
  }

  private configureReveal(): void {
    this.reveal!.configure({
      controls: false, progress: false, keyboard: false, touch: false, hash: false, history: false,
      respondToHashChanges: false, overview: false, transition: 'none', backgroundTransition: 'none',
      autoSlide: 0, help: false, autoAnimate: false, mouseWheel: false, previewLinks: false,
      hideInactiveCursor: false, slideNumber: false, loop: false, showNotes: false, embedded: false,
      fragments: true, center: this.reveal!.getConfig().center,
    });
  }

  /** Plain decks: discover the "active" class and display mode from whichever slide is showing. */
  private learnPlainConventions(): void {
    const sections = this.liveTopSections();
    const visible = sections.find((s) => this.isShowing(s));
    if (!visible) { this.activeClass = null; this.activeDisplay = 'block'; return; }
    this.activeDisplay = this.win.getComputedStyle(visible).display || 'block';
    const hidden = sections.filter((s) => s !== visible);
    const candidates = Array.from(visible.classList).filter((c) => hidden.some((h) => !h.classList.contains(c)));
    this.activeClass = candidates.find((c) => /^(active|present|current|is-active|show|visible)$/.test(c)) ?? candidates[0] ?? null;
  }

  private isShowing(el: Element): boolean {
    const cs = this.win.getComputedStyle(el);
    if (cs.display === 'none' || cs.visibility === 'hidden') return false;
    const r = el.getBoundingClientRect();
    return r.width > 0 && r.height > 0;
  }

  /** Plain decks: the deck's own "active" class, if any (used by thumbnails). */
  get plainConventions(): { activeClass: string | null; display: string } {
    return { activeClass: this.activeClass, display: this.activeDisplay };
  }

  private injectEditingStyles(): void {
    const style = this.doc.createElement('style');
    style.id = 'lec-editing-styles';
    style.textContent = `
      /* The deck's colour belongs to the slide, not to the room around it: the
         page goes transparent so the editor's own background shows through, and
         what the page was painting moves onto the slide canvas itself. */
      /* An iframe paints its own white canvas even when its document is transparent,
         so the room's colour is set inside it rather than shown through it. */
      .lec-paper, .lec-paper body, .lec-paper .reveal, .lec-paper .reveal-viewport {
        background: var(--lec-room, transparent) !important;
      }
      /* reveal paints a slide's own background across the whole viewport, which in
         an editor is the whole canvas. Keep it inside the slide. */
      .lec-paper .reveal .backgrounds { overflow: hidden; }
      /* No transitions while editing: measurements right after a style change must be final.
         The whole document, not just the slides — decks also slide a wrapper (the deck
         element, a track, a mask) between pages, and that motion is exactly the judder
         someone sees when they flip back a page. The animation room keeps transitions:
         there they are the animation being edited. */
      .lec-editing:not(.lec-animmode), .lec-editing:not(.lec-animmode) * { transition: none !important; }
      .lec-editing:not(.lec-animmode) .lec-slides section .fragment { visibility: visible !important; opacity: 1 !important; transform: none !important; }
      /* A deck's entrance animations are the one expensive thing on the canvas:
         they repaint the whole slide, inside a scaled frame, on every frame. While
         editing they are off, and slides simply arrive in their finished state. */
      .lec-editing.lec-no-anim, .lec-editing.lec-no-anim *:not(.lec-replaying):not(.lec-read-keyframes) { animation: none !important; }
      /* The animation room shows the deck, it does not edit it: nothing inside the
         frame takes a pointer, so nothing can be dragged, retyped or recoloured. */
      .lec-animroom, .lec-animroom * { pointer-events: none !important; user-select: none !important; }
      /* Slides that animate themselves arrive empty; revealFinalState marks what is
         still invisible with this class so the editor shows the finished slide. */
      ${FINAL_CSS}
     ${NOTYET_CSS}
      /* Replaying one animation from the strip below the canvas: a deck that
         animates with JS has nothing to restart, so the element gets an outline
         that says "this one, here" instead. */
      @keyframes lec-replay-pulse {
        0% { outline: 3px solid rgba(77, 107, 254, 0.95); outline-offset: 2px; }
        100% { outline: 3px solid rgba(77, 107, 254, 0); outline-offset: 10px; }
      }
      .lec-replaying { animation: lec-replay-pulse ${700}ms ease-out !important; }
      /* One frame with no animation name: the browser drops the old animation and
         builds it again from the first keyframe when the class comes off. */
      .lec-anim-restart { animation-name: none !important; }
      /* A deck that navigates itself keeps its own stage furniture (dots, hint bar)
         out of the canvas; the editor draws its own. */
      .lec-editing [data-lec-chrome] { display: none !important; }
      .lec-editing [data-lec-editing] { outline: none; cursor: text; caret-color: auto; }
      .lec-editing [data-lec-editing] * { pointer-events: auto; }
      .lec-editing .lec-slides section [data-lec-editing] .katex-display { display: inline-block; }
      .lec-editing .lec-slides section img { -webkit-user-drag: none; user-select: none; }
      .lec-editing .reveal .controls, .lec-editing .reveal .progress, .lec-editing .reveal .slide-number, .lec-editing .reveal .speaker-notes { display: none !important; }
      .lec-editing .lec-slides:not(.lec-textmode) { user-select: none; }
      /* notes for an AI: visible only while editing */
      .lec-editing [data-ai-note] { display: block !important; box-sizing: border-box; background: #fff3a8; color: #4a3a00; border: 1px solid #e2c34e; border-radius: 6px; padding: 26px 12px 10px; font: 600 0.58em/1.35 -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; text-align: left; box-shadow: 0 6px 18px rgba(80,60,0,.18); z-index: 50; transform: rotate(-1deg); }
      .lec-editing [data-ai-note]::before { content: "✎ note for AI · click to comment"; position: absolute; left: 12px; top: 8px; font-size: 0.62em; font-weight: 700; letter-spacing: .08em; text-transform: uppercase; color: #9a7a00; }
      .lec-editing [data-ai-note] { min-height: 2.6em; cursor: default; }
      .lec-editing [data-ai-note] > p { margin: 0; padding: 4px 0; font-size: 1em; line-height: 1.35; text-align: left; }
      .lec-editing [data-ai-note] > p + p { border-top: 1px dashed rgba(120,100,20,.3); }
      .lec-editing [data-ai-note] > p[data-by="ai"] { color: #2f7d3a; font-weight: 500; }
      .lec-editing [data-ai-note] > p[data-by="ai"]::before { content: "✓ AI · "; font-size: .8em; font-weight: 700; letter-spacing: .06em; }
      .lec-editing [data-ai-note] > p[data-by="author"]:empty::after { content: "Write a comment…"; color: #b39a3a; font-weight: 500; }
      .lec-editing [data-ai-note] > p[data-by="author"][data-lec-editing] { cursor: text; }
      .lec-editing [data-ai-note] > p[data-by="author"][data-lec-editing]:empty::after { content: ""; }
      .lec-editing [data-ai-note="done"] { background: #dff5dc; border-color: #7cc47a; color: #1f4d24; }
      .lec-editing [data-ai-note="done"]::before { content: "✓ done — click to comment · double-click to dismiss"; color: #2f7d3a; }
      .lec-editing [data-ai-note="done"] > p + p { border-top-color: rgba(47,125,58,.3); }
      .lec-editing [data-ai-note="done"][data-ai-reply]::after { content: "✓ AI · " attr(data-ai-reply); display: block; margin-top: 6px; padding-top: 6px; border-top: 1px dashed #9ad197; font-weight: 500; color: #2f7d3a; }
    `;
    if (this.isCardDeck) {
      style.textContent += `
        html.lec-editing, html.lec-editing body { margin: 0 !important; padding: 0 !important; overflow: hidden !important; }
        .lec-editing .lec-slides { display: block !important; margin: 0 !important; padding: 0 !important; }
      `;
    }
    this.doc.head.appendChild(style);
  }

  /**
   * Moves the deck's page background onto the slide canvas and keeps reveal's
   * per-slide backgrounds inside it, so the editor's canvas is one flat colour
   * of its own and the deck's colour appears only where a slide is.
   */
  private paintSlideCanvas(): void {
    if (this.kind !== 'reveal') return;
    const source = this.doc.querySelector('.reveal-viewport') ?? this.doc.body;
    // Read it before the rules below make it transparent. It goes on reveal's
    // background layer rather than on `.slides`, which sits above that layer and
    // would hide a slide's own data-background-color.
    if (source) {
      const cs = this.win.getComputedStyle(source);
      const colour = cs.backgroundColor;
      const image = cs.backgroundImage;
      this.paper = {
        color: colour && colour !== 'transparent' && !/rgba\(0, ?0, ?0, ?0\)/.test(colour) ? colour : '',
        image: image && image !== 'none' ? image : '',
        size: cs.backgroundSize, position: cs.backgroundPosition, repeat: cs.backgroundRepeat,
      };
    }
    this.doc.documentElement.classList.add('lec-paper');
    this.syncBackgroundsBox();
  }

  /** The colour of the room around the slide — the editor's canvas colour. */
  setRoomColour(colour: string): void {
    if (!this.ready || this.kind !== 'reveal') return;
    this.doc.documentElement.style.setProperty('--lec-room', colour);
  }

  /** Pins reveal's background layer to the slide canvas (it is viewport-sized by default). */
  private syncBackgroundsBox(): void {
    if (this.kind !== 'reveal') return;
    const backgrounds = this.doc.querySelector('.reveal .backgrounds') as HTMLElement | null;
    if (!backgrounds) return;
    const r = this.liveRoot.getBoundingClientRect();
    if (!r.width || !r.height) return;
    backgrounds.style.position = 'absolute';
    backgrounds.style.left = `${r.left}px`;
    backgrounds.style.top = `${r.top}px`;
    backgrounds.style.width = `${r.width}px`;
    backgrounds.style.height = `${r.height}px`;
    backgrounds.style.transform = 'none';
    if (this.paper) {
      backgrounds.style.backgroundColor = this.paper.color;
      if (this.paper.image) {
        backgrounds.style.backgroundImage = this.paper.image;
        backgrounds.style.backgroundSize = this.paper.size;
        backgrounds.style.backgroundPosition = this.paper.position;
        backgrounds.style.backgroundRepeat = this.paper.repeat;
      }
    }
  }

  /** Keeps the deck's own click/keyboard handlers from navigating while we edit. */
  private installGuards(): void {
    this.doc.addEventListener('keydown', (ev) => {
      // Keys we press ourselves are the navigation: let them reach the deck.
      if (this.driving) return;
      this.keyHandler?.(ev);
      const editing = this.liveRoot.classList.contains('lec-textmode');
      if (this.kind === 'plain' && !editing && NAV_KEYS.has(ev.key)) ev.stopPropagation();
      // A deck that owns its stage also owns its presenter shortcuts: autoplay,
      // a black/white screen, a rehearsal timer. Those wreck the editor's view,
      // so the editor keeps them — unless the person is typing into a slide.
      if (this.external && !editing && !ev.metaKey && !ev.ctrlKey && !ev.altKey && DECK_SHORTCUTS.has(ev.key)) {
        ev.preventDefault();
        ev.stopPropagation();
      }
    }, true);
    this.doc.addEventListener('click', (ev) => {
      if ((ev.target as Element | null)?.closest?.('a')) ev.preventDefault();
      if (this.kind === 'plain') ev.stopPropagation();
    }, true);
    this.doc.addEventListener('wheel', (ev) => { if (this.kind === 'plain') ev.stopPropagation(); }, true);
  }

  /**
   * Makes sure the live top-level sections correspond 1:1 with the source
   * ones. reveal removes `data-visibility="hidden"` slides at init and some
   * decks build slides from scripts; when the shapes differ we re-render
   * everything from the source and check again.
   */
  private reconcile(): void {
    const live = this.liveTopSections();
    const src = this.document.slides;
    const same = live.length === src.length && live.every((el, i) => el.tagName === src[i].el.tagName);
    if (same) return;
    this.renderAll();
    const after = this.liveTopSections();
    if (after.length !== src.length) {
      throw new Error('This deck builds its slides with a script, so its HTML file cannot be edited directly.');
    }
  }

  dispose(): void {
    this.resizeObserver?.disconnect();
    this.iframe.remove();
  }

  // ---------------------------------------------------------------- frame layout

  /**
   * Sizes the iframe. reveal decks fill the container and scale themselves;
   * plain decks get a fixed logical viewport scaled with a CSS transform.
   */
  fit(zoom: number): void {
    this.zoom = zoom;
    const f = this.iframe;
    if (this.kind === 'reveal') {
      f.style.width = ''; f.style.height = ''; f.style.transform = ''; f.style.left = ''; f.style.top = '';
      this.frameK = 1;
      return;
    }
    const cw = this.container.clientWidth || 1, ch = this.container.clientHeight || 1;
    const { width, height } = this.logical;
    const margin = 0.04;
    const k = Math.min((cw * (1 - 2 * margin)) / width, (ch * (1 - 2 * margin)) / height) * zoom;
    this.frameK = k;
    f.style.width = `${width}px`; f.style.height = `${height}px`;
    f.style.transformOrigin = '0 0';
    f.style.transform = `scale(${k})`;
    f.style.left = `${Math.max(0, (cw - width * k) / 2)}px`;
    f.style.top = `${Math.max(0, (ch - height * k) / 2)}px`;
  }

  /** Offset of the iframe inside the stage container and its CSS scale. */
  frameTransform(): { x: number; y: number; k: number } {
    const fr = this.iframe.getBoundingClientRect();
    const cr = this.container.getBoundingClientRect();
    return { x: fr.left - cr.left, y: fr.top - cr.top, k: this.frameK };
  }

  /** Logical size of a plain deck's viewport (ignored for reveal decks). */
  setLogicalSize(width: number, height: number): void {
    this.logical = { width, height };
    this.fit(this.zoom);
    this.emit('resize', undefined);
  }

  get logicalSize(): { width: number; height: number } { return this.logical; }

  // ---------------------------------------------------------------- slide access

  get liveSlidesRoot(): HTMLElement { return this.liveRoot; }

  liveTopSections(): Element[] {
    return Array.from(this.liveRoot.children).filter((c) => c.tagName.toLowerCase() === 'section');
  }

  liveTopSection(top: number): Element {
    const el = this.liveTopSections()[top];
    if (!el) throw new Error(`No live section ${top}`);
    return el;
  }

  /** Live element for the slide reference (the sub-section for stacks). */
  liveSection(ref: SlideRef): Element {
    const top = this.liveTopSection(ref.top);
    if (ref.sub === null) return top;
    const subs = Array.from(top.children).filter((c) => c.tagName.toLowerCase() === 'section');
    return subs[ref.sub] ?? top;
  }

  srcSection(ref: SlideRef): Element {
    const top = this.document.slides[ref.top].el;
    if (ref.sub === null) return top;
    const subs = Array.from(top.children).filter((c) => c.tagName.toLowerCase() === 'section');
    return subs[ref.sub] ?? top;
  }

  /** All slides in presentation order, flattening vertical stacks (reveal only). */
  slideRefs(): SlideRef[] {
    const out: SlideRef[] = [];
    this.document.slides.forEach((rec, top) => {
      if (this.kind === 'reveal' && isStack(rec.el)) {
        const subs = Array.from(rec.el.children).filter((c) => c.tagName.toLowerCase() === 'section');
        subs.forEach((_, sub) => out.push({ top, sub }));
      } else {
        out.push({ top, sub: null });
      }
    });
    return out;
  }

  get isCardDeck(): boolean { return this.doc.documentElement.dataset.medium === "card"; }

  get current(): SlideRef { return this._current; }

  private syncCurrentFromReveal(): void {
    const idx = this.reveal!.getIndices();
    const top = this.document.slides[idx.h];
    const sub = top && isStack(top.el) ? idx.v : null;
    this._current = { top: Math.min(idx.h, Math.max(0, this.document.length - 1)), sub };
  }

  /** Navigates the live deck. */
  goTo(ref: SlideRef): void {
    if (!this.document.length) return;
    const top = Math.max(0, Math.min(ref.top, this.document.length - 1));
    if (this.reveal) {
      this.reveal.slide(top, ref.sub ?? 0);
      this.syncCurrentFromReveal();
    } else if (this.external) {
      this.driveTo(top);
    } else {
      this._current = { top, sub: null };
      // Let the deck's own chrome (progress bar, page number) follow along.
      try { this.win.history.replaceState(null, '', `#${top + 1}`); this.win.dispatchEvent(new Event('hashchange')); } catch { /* ignore */ }
      this.applyVisibility();
    }
    this.showAllFragments();
  }

  /** Plain decks: show exactly the current top-level section. */
  private applyVisibility(): void {
    if (this.reveal) return;
    if (this.external) { this.settleExternal(); return; }
    const sections = this.liveTopSections();
    sections.forEach((s, i) => {
      const el = s as HTMLElement;
      const on = i === this._current.top;
      if (this.activeClass) el.classList.toggle(this.activeClass, on);
      if (on && this.isCardDeck) el.style.removeProperty('display');
      else el.style.setProperty('display', on ? this.activeDisplay : 'none', 'important');
      if (on) {
        el.style.setProperty('opacity', '1', 'important');
        el.style.setProperty('visibility', 'visible', 'important');
      } else {
        el.style.removeProperty('opacity');
        el.style.removeProperty('visibility');
      }
    });
    if (this.isCardDeck) {
      const card = sections[this._current.top] as HTMLElement | undefined;
      if (card?.offsetWidth && card.offsetHeight) this.setLogicalSize(card.offsetWidth, card.offsetHeight);
    }
    this.showAllFragments();
  }

  // ------------------------------------------------------- decks that navigate themselves

  /**
   * Decides whether the deck runs its own navigation. Three signals, cheapest
   * first; the behavioural one is the ground truth, so it doubles as the test
   * for anything the structural checks miss.
   *
   * Must run before `installGuards` (which swallows arrow keys) and before the
   * deck is told about us.
   */
  private async detectExternalDriver(root: HTMLElement): Promise<boolean> {
    const w = this.win;
    const sections = this.liveTopSections();
    if (sections.length < 2) return false;

    // 1 · a known scripting hook
    const api = w as unknown as Record<string, unknown>;
    for (const key of ['__playSlide', '__goTo', 'goSlide', 'slideTo', 'impress', 'bespoke']) {
      if (typeof api[key] === 'function') return true;
    }

    // 2 · a strip: the sections' container is much wider than the viewport, or
    // something above it is transformed (a translated track).
    const vw = w.innerWidth || this.logical.width;
    const vh = w.innerHeight || this.logical.height;
    if (root.getBoundingClientRect().width > vw * 1.4) return true;
    for (const el of [root, this.doc.body, this.doc.documentElement]) {
      const tf = el ? w.getComputedStyle(el).transform : '';
      if (tf && tf !== 'none') return true;
    }

    // 3 · behaviour: does an arrow key move a different section into view?
    const before = this.sectionInView(vw, vh);
    if (before < 0) return false;
    this.press('ArrowRight');
    await wait(420);
    const after = this.sectionInView(vw, vh);
    if (after === before) return false;
    this.press('ArrowLeft');
    await wait(420);
    return this.sectionInView(vw, vh) === before;
  }

  /** Index of the top-level section that fills the most of the viewport. */
  private sectionInView(vw = this.win.innerWidth, vh = this.win.innerHeight): number {
    let best = -1;
    let bestArea = 0;
    this.liveTopSections().forEach((s, i) => {
      const area = viewportArea(s.getBoundingClientRect(), vw, vh);
      if (area > bestArea) { bestArea = area; best = i; }
    });
    return best;
  }

  /** True once slide `i` has really arrived, not just started to slide in. */
  private hasArrived(i: number): boolean {
    const section = this.liveTopSections()[i];
    if (!section) return false;
    const vw = this.win.innerWidth || this.logical.width;
    const vh = this.win.innerHeight || this.logical.height;
    return viewportArea(section.getBoundingClientRect(), vw, vh) >= vw * vh * 0.94;
  }

  /** Sends one navigation key into the deck, as its own visitor would. */
  private press(key: string): void {
    const w = this.doc.defaultView;
    if (!w) return;
    const code = key === 'ArrowRight' || key === 'PageDown' ? 39 : 37;
    const target = (this.doc.activeElement as HTMLElement | null) ?? this.doc.body;
    target.dispatchEvent(new w.KeyboardEvent('keydown', {
      key, code: key, keyCode: code, which: code, bubbles: true, cancelable: true,
    } as KeyboardEventInit));
  }

  /** Asks the deck to show slide `top`, then waits until it has arrived. */
  private driveTo(top: number): void {
    const sections = this.liveTopSections();
    if (!sections.length) return;
    const target = Math.max(0, Math.min(top, sections.length - 1));
    this._current = { top: target, sub: null };
    const token = ++this.driveToken;
    this.driving = true;
    // The destination is already in its finished state before it slides in, so
    // the turn looks like a page of slides rather than a blank being wiped.
    this.revealFinalStateOf(target);

    const api = this.navApi();
    if (api) this.tryNavApi(api, target, token);
    else this.keyWalk(target, token);
  }

  /** The deck's own "show slide N", if it left one on the window. */
  private navApi(): ((n: number, opts?: unknown) => void) | null {
    const w = this.win as unknown as Record<string, unknown>;
    for (const name of ['__goTo', 'goTo', 'goSlide', 'slideTo', 'showSlide', 'go', 'goto']) {
      const fn = w[name];
      if (typeof fn === 'function') return fn as (n: number, opts?: unknown) => void;
    }
    return null;
  }

  /**
   * Calls the deck's navigator and checks that it took. Decks debounce their own
   * navigation (guizang locks for 700 ms), so a second call with the deck's
   * "force" hint — and then plain keys — are the fallbacks.
   */
  private tryNavApi(api: (n: number, opts?: unknown) => void, target: number, token: number): void {
    let attempt = 0;
    // Look once per frame: a deck needs a couple of frames to land, and a timer
    // would add its tick on top of that.
    const later = (fn: () => void): void => {
      if (typeof this.win.requestAnimationFrame === 'function') this.win.requestAnimationFrame(() => fn());
      else this.win.setTimeout(fn, 16);
    };
    const call = (): void => {
      if (token !== this.driveToken) { this.driving = false; return; }
      try { if (attempt === 0) api.call(this.win, target); else api.call(this.win, target, { force: true }); } catch { /* try keys */ }
      const started = performance.now();
      const poll = (): void => {
        if (token !== this.driveToken) { this.driving = false; return; }
        if (this.sectionInView() === target && this.hasArrived(target)) {
          this.driving = false;
          this.settleExternal();
          return;
        }
        if (performance.now() - started > 1500) {
          attempt += 1;
          if (attempt <= 1) { call(); return; }
          this.keyWalk(target, token);
          return;
        }
        later(poll);
      };
      later(poll);
    };
    call();
  }

  /**
   * Walks to `target` with arrow keys, the way a person would. Presses the deck
   * swallows (its own debounce) are retried without spending the move budget.
   */
  private keyWalk(target: number, token: number): void {
    const from = this.sectionInView();
    this.driving = true;
    if (from < 0 || from === target) { this.driving = false; this.settleExternal(); return; }
    const dir = target > from ? 'ArrowRight' : 'ArrowLeft';
    const maxMoves = Math.abs(target - from) + 2;
    const maxPresses = maxMoves * 3;
    const settleCap = 2500; // one press may animate for a while, but not forever
    const nudgeCap = 800;   // this long without movement = the deck swallowed it
    let moves = 0;
    let presses = 0;
    let dead = 0;
    // One frame per look, not a 60 ms timer: a deck usually needs two or three
    // frames to swap slides, and a timer turns those into two or three ticks of
    // waiting. This is the difference between a switch that feels immediate and
    // one that feels like it is thinking.
    const later = (fn: () => void): void => {
      if (typeof this.win.requestAnimationFrame === 'function') this.win.requestAnimationFrame(() => fn());
      else this.win.setTimeout(fn, 16);
    };
    const step = (): void => {
      if (token !== this.driveToken) { this.driving = false; return; }
      if (moves >= maxMoves || presses >= maxPresses) { this.driving = false; this.syncCurrentFromExternal(); return; }
      const before = this.sectionInView();
      presses += 1;
      this.press(dir);
      const started = performance.now();
      const poll = (): void => {
        if (token !== this.driveToken) { this.driving = false; return; }
        const now = this.sectionInView();
        const elapsed = performance.now() - started;
        if (now !== before) {
          dead = 0;
          moves += 1;
          if (now === target && this.hasArrived(target)) { this.driving = false; this.settleExternal(); return; }
          // Landed somewhere else: keep walking. A deck still mid-transition
          // gets the rest of its animation instead of a second key.
          if (this.hasArrived(now) || elapsed > settleCap) { step(); return; }
        } else if (elapsed > nudgeCap) {
          // Swallowed. Two dead presses in a row: this deck does not take
          // synthetic navigation at all, so stop and let the person drive.
          dead += 1;
          if (dead >= 2) { this.driving = false; this.syncCurrentFromExternal(); return; }
          step();
          return;
        }
        if (elapsed > settleCap) { this.driving = false; this.syncCurrentFromExternal(); return; }
        later(poll);
      };
      later(poll);
    };
    step();
  }

  /** Follows the deck's own idea of the current slide (it may have been dragged). */
  private syncCurrentFromExternal(): void {
    const i = this.sectionInView();
    if (i >= 0) this._current = { top: i, sub: null };
    this.settleExternal();
  }

  /** External decks: nothing to hide, but the current slide must be readable. */
  private settleExternal(): void {
    // Each slide keeps its own record of how its elements enter.
    if (this.capturedTop !== this._current.top) {
      this.captured.clear();
      this.replayOwned.clear();
      this.capturedTop = this._current.top;
    }
    this.revealFinalStateOf(this._current.top);
    this.showAllFragments();
    this.stopDeckAnimations();
    // In the animation room every slide opens finished: a deck that reveals its own
    // content leaves the rest of the room empty, and an empty canvas is the one thing
    // this room must never show.
    if (this.animRoom) {
      this.pinSoon(this._current.top, 0);
      this.pinSoon(this._current.top, 260);
    }
    // A deck that reports its own size can leave the frame smaller than the
    // wrap — going back a slide used to expose the gutter as a dotted strip
    // beside the thumbnails. Re-fitting on every settle keeps the slide filling
    // the room, whatever the deck just measured.
    this.fit(this.zoom);
  }

  private revealFinalStateOf(top: number): void {
    const current = this.liveTopSections()[top];
    clearNotYet(current);
    const sections = this.liveTopSections();
    const section = sections[top];
    if (!section) return;
    // Pin only the slide you are looking at. An earlier slide keeps its pins
    // otherwise, and those pins (`opacity: 1 !important`) out-rank whatever the
    // deck does to hide a slide it has moved away from — the old slide then
    // floats on top of the new one. Clearing every other slide also covers pins
    // that were already in the document (an edit made them, say).
    for (const other of sections) {
      if (other !== section) clearFinalState(other);
    }
    revealFinalState(this.win, section);
  }

  /**
   * Page chrome that belongs to the deck's own stage — a hint bar, dot
   * navigation, a progress strip — would be drawn over the slide canvas. It is
   * positional furniture, so: fixed/sticky, outside the slides, and thin.
   */
  private hideFixedChrome(): void {
    const vh = this.win.innerHeight || this.logical.height;
    for (const el of Array.from(this.doc.body.querySelectorAll<HTMLElement>('*'))) {
      if (this.liveRoot.contains(el)) continue;
      const cs = this.win.getComputedStyle(el);
      if (cs.position !== 'fixed' && cs.position !== 'sticky') continue;
      if (cs.display === 'none' || cs.visibility === 'hidden') continue;
      const r = el.getBoundingClientRect();
      if (r.height <= 0 || r.height > vh * 0.15) continue;
      el.setAttribute('data-lec-chrome', '1');
    }
  }

  /** In edit mode every fragment is shown. */
  showAllFragments(): void {
    if (!this.document.length) return;
    const section = this.liveSection(this._current);
    section.querySelectorAll('.fragment').forEach((f) => f.classList.add('visible'));
  }

  setTextMode(on: boolean): void {
    this.liveRoot.classList.toggle('lec-textmode', on);
  }

  /**
   * Whether the deck's own entrance animations run while editing.
   *
   * Off is the fast setting, and the editor's default: no per-frame repaint of a
   * scaled slide. The animation room turns it on for as long as you are in there,
   * because that is the one place where you came to look at motion.
   */
  setPlayEntrances(on: boolean): void {
    this.playEntrances = on;
    this.doc.documentElement.classList.toggle('lec-no-anim', !on);
    // Elements already sitting at the end of an animation must not be caught
    // half-way: pin them, the same way a finished slide is pinned.
    if (!on) this.settleExternal();
  }

  playEntrancesOn(): boolean {
    return this.playEntrances;
  }

  /**
   * Stops whatever the deck started on its own — a script's WAAPI animation, a
   * slide whose transitions were running when the previous slide was left. CSS
   * animations are already off through `lec-no-anim`; this covers the rest, so
   * "no animation while editing" holds for decks that animate from JavaScript.
   */
  private stopDeckAnimations(): void {
    if (this.playEntrances) return;
    try {
      const running = this.doc.getAnimations?.() ?? [];
      // What each element does is learnt once, in `primeAnimations`, from a deck
      // that is actually entering. Capturing here would record the *finished*
      // animation (one that runs 1 → 1), and the room's second click onwards would
      // then replay nothing at all.
      for (const animation of running) {
        // One the animation room just started for a single row: leave it alone, or
        // a settle a millisecond later would jump it to its last frame.
        if (this.replayOwned.has(animation)) continue;
        try {
          const duration = Number(animation.effect?.getTiming?.().duration);
          if (Number.isFinite(duration)) {
            // `finish()` jumps to the last frame and keeps the object, so the same
            // animation can be played again later; `cancel()` would throw it away.
            animation.finish();
          } else {
            animation.cancel(); // an endless background loop: stop it outright
          }
        } catch {
          try {
            animation.cancel();
          } catch {
            /* already gone */
          }
        }
      }
    } catch {
      /* An engine without getAnimations: the CSS rule still holds. */
    }
  }



  /**
   * Plays one element's entrance again, with the rest of the slide left alone.
   *
   * This is the PowerPoint reading of a row: the other objects stay exactly as
   * they are (finished, on screen), and only the element you picked moves. So
   * the slide is pinned to its finished state first, and the picked element is
   * the single thing taken out of it and brought back in.
   *
   * Prefer the deck's recorded keyframes and scripted motion. A generic preview
   * remains available when the deck does not expose a replayable effect.
   */
  async replayElement(el: Element): Promise<boolean> {
    await this.primeAnimations();
    if (!this.animRoom || !this.liveSection(this._current)?.contains(el)) return false;
    if (!this.doc.contains(el)) return false;
    this.lastReplayAt = Date.now();
    type Animatable = Element & { getAnimations?: (options?: { subtree?: boolean }) => Animation[] };
    const host = el as HTMLElement;
    const section = this.liveSection(this._current);
    if (section) {
      // Everything else goes to — and stays at — its finished state.
      clearNotYet(section);
      for (const entry of collectAnimations(section, this.win, (item) => this.animName(item))) {
        entry.el.classList.add(FINAL_CLASS);
      }
    }
    clearFinalState(host);
    const repin = (): void => {
      host.classList.add(FINAL_CLASS);
    };
    const done = (duration: number): true => {
      this.win.setTimeout(repin, duration + 140);
      return true;
    };
    // A marker can label a group whose recipe animates its children. Stop at
    // nested rows so that each animation still belongs to just one row.
    const rows = new Set(collectAnimations(section, this.win, (item) => this.animName(item)).map(({ el }) => el));
    const targets = [host, ...Array.from(host.querySelectorAll('*'))].filter((target) => {
      for (let node: Element | null = target; node && node !== host; node = node.parentElement) {
        if (rows.has(node)) return false;
      }
      return true;
    });
    const cssTargets = targets.filter((target) => {
      const name = this.animName(target);
      return !this.captured.has(target) && name && name !== 'none';
    });
    for (const target of cssTargets) target.classList.add('lec-read-keyframes');
    let css: Map<Element, CapturedAnimation[]>;
    try {
      css = cssTargets.length ? captureAnimations(section) : new Map();
    } finally {
      for (const target of cssTargets) target.classList.remove('lec-read-keyframes');
    }
    const captured = targets.flatMap((target) => this.captured.get(target) ?? css.get(target) ?? []);
    if (captured.length) {
      for (const { el: target } of captured) target.classList.remove(FINAL_CLASS);
      const played = playCaptured(captured);
      if (played.length) {
        for (const animation of played) this.replayOwned.add(animation);
        void Promise.allSettled(played.map((animation) => animation.finished)).then(() => {
          for (const animation of played) this.replayOwned.delete(animation);
          if (this.animRoom && section === this.liveSection(this._current)) {
            for (const animation of played) {
              // Cancel preview effects without writing temporary styles into the deck.
              animation.cancel();
            }
          }
        });
        return true;
      }
    }

    const live = (el as Animatable).getAnimations?.({ subtree: false }) ?? [];
    const finite = live.filter((animation) => Number.isFinite(Number(animation.effect?.getTiming?.().duration)));
    if (finite.length) {
      let longest = 0;
      for (const animation of finite) {
        try {
          longest = Math.max(longest, Number(animation.effect?.getTiming?.().duration) || 0);
          animation.cancel();
          animation.play();
          this.replayOwned.add(animation);
        } catch {
          /* a stylesheet animation that has since changed: ignore */
        }
      }
      if (longest > 0) return done(longest);
    }

    try {
      const played = host.animate(
        [{ opacity: '0', transform: 'translateY(10px)' }, { opacity: '1', transform: 'none' }],
        { duration: 460, easing: 'cubic-bezier(.22, 1, .36, 1)' },
      );
      this.replayOwned.add(played);
      return done(460);
    } catch {
      repin();
      return false;
    }
  }

  /**
   * Teaches the stage how each element on this slide enters.
   *
   * Decks that animate from a script create their animations only while playing,
   * and the editor keeps them stilled, so there is often nothing to capture. Asking
   * the deck to play the slide once and stepping it through — with every animation
   * finished the moment it appears — records what each element does without showing
   * the person a second of it.
   */
  /**
   * Enter the animation room: hold the deck still, learn how its elements animate,
   * and show the current slide finished rather than empty — a deck that reveals its
   * own content has every element at zero until it plays, and an empty canvas is
   * the one thing this room must never show.
   */
  enterAnimRoom(): void {
    this.animRoom = true;
    try {
      this.doc.documentElement.classList.add('lec-animroom');
    } catch {
      /* ignore */
    }
    this.stopDeckAnimations();
    // Clear the record for this slide: an element's entry may have been learnt
    // differently before, and the room must never show rows it cannot replay.
    this.primedSection = null;
    this.priming = null;
    this.captured.clear();
    this.primeAnimations();
    // A deck that starts its own animation does so on the frame after the call,
    // so the pins have to go on a few frames later as well.
    const top = this._current.top;
    this.pinSoon(top);
    this.pinSoon(top, 220);
    this.pinSoon(top, 700);
  }

  /** Pin the current slide again — for changes that make the deck repaint itself. */
  repinCurrent(delay = 0): void {
    this.pinSoon(this._current.top, delay);
  }

  /** Pin the slide's finished state once the deck has stopped moving. */
  private pinSoon(top: number, delay = 0): void {    const run = (): void => {
      // While a row is replaying, the pins are the caller's business.
      if (Date.now() - this.lastReplayAt < 1500) return;
      try {
        this.revealFinalStateOf(top);
      } catch {
        /* ignore */
      }
    };
    if (delay > 0) {
      this.win.setTimeout(run, delay);
      return;
    }
    if (typeof this.win.requestAnimationFrame === 'function') this.win.requestAnimationFrame(run);
    else run();
  }

  /** Back to editing: the frame takes pointers again. */
  leaveAnimRoom(): void {
    this.animRoom = false;
    for (const animation of this.replayOwned) animation.cancel();
    this.replayOwned.clear();
    this.primedSection = null;
    this.priming = null;
    try {
      this.doc.documentElement.classList.remove('lec-animroom');
    } catch {
      /* ignore */
    }
  }

  primeAnimations(): Promise<void> {
    const section = this.liveSection(this._current);
    const win = this.win as Window & { __playSlide?: (index: number) => void; __pipeAdvance?: () => boolean };
    if (!this.animRoom || !section || typeof win.__playSlide !== 'function') return Promise.resolve();
    if (this.primedSection === section && this.priming) return this.priming;
    const top = this.liveTopSections().indexOf(section);
    if (top < 0) return Promise.resolve();
    this.primedSection = section;
    this.captured = new Map();
    this.priming = this.captureEntrance(section, win, () => win.__playSlide?.(top));
    return this.priming;
  }

  private async captureEntrance(
    section: Element,
    win: Window & { __pipeAdvance?: () => boolean },
    play: () => void,
  ): Promise<void> {
    const capture = this.captured;
    const active = () => this.animRoom && this.captured === capture && this.primedSection === section
      && this.liveSection(this._current) === section;
    const hasStyleMotion = new Map<HTMLElement, Array<{ time: number; transform: string }>>();
    const elements = Array.from(section.querySelectorAll<HTMLElement>('*'));
    const previous = new Map(elements.map((el) => [el, el.style?.transform ?? '']));
    const start = win.performance.now();
    let end = start + 300;
    const tick = () => new Promise<number>((resolve) => win.requestAnimationFrame(resolve));
    try {
      play();
      // Deck libraries may enqueue their native animation and their JS transform
      // on different frames. Sample inline transforms without measuring layout.
      let steps = 0;
      let moreSteps = typeof win.__pipeAdvance === 'function';
      let now = start;
      do {
        if (moreSteps && steps < 60) {
          moreSteps = win.__pipeAdvance?.() === true;
          steps += 1;
        }
        for (const [el, list] of captureAnimations(section)) {
          if (this.captured.has(el)) continue;
          this.captured.set(el, list);
          for (const { timing } of list) {
            const span = (timing.delay ?? 0) + (Number(timing.duration) || 0) * (timing.iterations ?? 1);
            end = Math.max(end, now + span + 100);
          }
        }
        for (const el of elements) {
          const transform = el.style?.transform ?? '';
          const before = previous.get(el) ?? '';
          const frames = hasStyleMotion.get(el);
          if (transform !== before) {
            if (frames) frames.push({ time: now, transform });
            else hasStyleMotion.set(el, [{ time: now, transform }]);
            end = Math.max(end, now + 100);
            previous.set(el, transform);
            end = Math.max(end, now + 120);
          }
        }
        now = await tick();
        if (!active()) return;
      } while (now < Math.min(end, start + 3500));

      for (const [el, frames] of hasStyleMotion) {
        if (frames.length < 2) continue;
        const first = frames[0].time;
        const duration = frames[frames.length - 1].time - first;
        if (duration <= 0) continue;
        const native = this.captured.get(el) ?? [];
        if (native.some(({ keyframes }) => keyframes.some((frame) => frame.transform !== undefined))) continue;
        const delay = native.length ? Math.min(...native.map(({ timing }) => timing.delay ?? 0)) : 0;
        this.captured.set(el, [...native, {
          el,
          timing: { duration, delay, fill: 'both' },
          keyframes: frames.map(({ time, transform }) => ({
            offset: (time - first) / duration,
            transform: transform || 'none',
          })),
        }]);
      }
    } catch {
      // A failing deck hook leaves the existing playback fallbacks available.
    } finally {
      if (active()) {
        this.stopDeckAnimations();
        revealFinalState(win, section);
      }
    }
  }

  /**
   * Plays one element's entrance again, once, for the animation room.
   *
   * Two kinds of animation turn up in a deck, and they need different handling.
   * A script's animation is still an object we can `cancel()` and `play()`.
   * A stylesheet's animation is not: once the editor cancelled it while you were
   * editing, the element carries no animation object any more, and `getAnimations`
   * returns nothing for it. Forcing `animation-name` off for one synchronous frame
   * makes the browser create it again from the first keyframe, with the deck's own
   * duration and delay — which is exactly the replay we want.
   */
  replay(el: Element): boolean {
    if (!this.doc.contains(el)) return false;
    el.classList.remove(FINAL_CLASS);
    type Animatable = Element & { getAnimations?: (options?: { subtree?: boolean }) => Animation[] };
    let played = false;
    for (const animation of (el as Animatable).getAnimations?.({ subtree: false }) ?? []) {
      try {
        animation.cancel();
        animation.play();
        played = true;
      } catch {
        // A cancelled animation from a stylesheet that has since changed: ignore.
      }
    }
    if (!played && this.animName(el) !== 'none') {
      el.classList.add(ANIM_RESTART_CLASS);
      void (el as HTMLElement).getBoundingClientRect(); // one reflow, then back
      el.classList.remove(ANIM_RESTART_CLASS);
      played = true;
    }
    return played;
  }

  /**
   * Asks the deck to play this slide again, whatever its animations are made of.
   *
   * A deck that animates from JavaScript leaves nothing to restart: no keyframes
   * in the stylesheet, and the animation objects it created were cancelled while
   * editing. Its own play entry point is the only way back to the first frame, so
   * the editor looks for the de-facto names decks expose and calls one. Reveal's
   * `slide()` is the same idea for reveal decks; when neither is there the caller
   * falls back to replaying the elements one by one.
   */
  replaySlide(): boolean {
    const section = this.liveSection(this._current);
    if (!section) return false;
    const top = this.liveTopSections().indexOf(section);
    if (top < 0) return false;
    this.lastReplayAt = Date.now();
    // The pin is `!important`: leave it on and the deck animates behind it.
    clearFinalState(section);
    const win = this.win as Window & {
      __playSlide?: (index: number) => void;
      __pipeAdvance?: () => boolean;
      Reveal?: { slide?: (h: number, v?: number) => void };
    };
    try {
      if (typeof win.__playSlide === 'function') {
        win.__playSlide(top);
        this.stepPipeline(win);
        return true;
      }
      if (typeof win.Reveal?.slide === 'function') {
        win.Reveal.slide(top, 0);
        return true;
      }
    } catch {
      /* A deck whose hook throws is no better than one without it. */
    }
    return false;
  }

  /**
   * A "pipeline" slide resets to its first frame and then waits to be advanced one
   * step at a time — that is how its presenter mode plays it, one key press per
   * step. Replaying it means pressing those keys for the person: step every 700 ms
   * until the deck says there is nothing left, with a floor so a deck that keeps
   * answering "true" cannot spin forever.
   */
  private stepPipeline(win: Window & { __pipeAdvance?: () => boolean }): void {
    const section = this.liveSection(this._current);
    const advance = win.__pipeAdvance;
    if (typeof advance !== 'function') return;
    const STEPS = 40;
    const STEP_MS = 700;
    let taken = 0;
    const replay = this.lastReplayAt;
    const tick = (): void => {
      if (!this.animRoom || this.lastReplayAt !== replay || this.liveSection(this._current) !== section) return;
      let moved = false;
      try {
        moved = advance.call(win) === true;
      } catch {
        moved = false;
      }
      taken += 1;
      if (moved && taken < STEPS) win.setTimeout(tick, STEP_MS);
    };
    win.setTimeout(tick, STEP_MS);
  }

  /**
   * Remembers which elements the stylesheet animates, so the strip can list them
   * while the editor is holding those animations still.
   */
  private captureAnimationNames(): void {
    this.animNames = new WeakMap();
    this.captured = new Map();
    this.capturedTop = -1;
    this.primedSection = null;
    this.priming = null;
    if (!this.liveRoot) return;
    for (const el of Array.from(this.liveRoot.querySelectorAll('*'))) {
      const name = this.rawAnimationName(el);
      if (name && name !== 'none') this.animNames.set(el, name);
    }
  }

  private rawAnimationName(el: Element): string {
    try {
      return this.win.getComputedStyle(el as HTMLElement).animationName ?? '';
    } catch {
      return '';
    }
  }

  /** The animation this element carries, whether or not the editor is pausing it. */
  animName(el: Element): string {
    return this.animNames.get(el) ?? this.rawAnimationName(el);
  }

  // ---------------------------------------------------------------- src <-> live mapping

  /** Top-level index of the section containing a source element. */
  topIndexOf(src: Element): number {
    let cur: Element | null = src;
    while (cur && cur.parentElement !== this.document.slidesRoot) cur = cur.parentElement;
    return cur ? this.document.indexOf(cur) : -1;
  }

  /** Live counterpart of a source element, or null if the structures diverged. */
  liveOf(src: Element): Element | null {
    const top = this.topIndexOf(src);
    if (top === -1) return null;
    const srcTop = this.document.slides[top].el;
    const liveTop = this.liveTopSection(top);
    if (src === srcTop) return liveTop;
    const path = pathOf(src, srcTop);
    if (!path) return null;
    const live = resolvePath(liveTop, path);
    if (!live || live.tagName !== src.tagName) return null;
    return live;
  }

  /** Source counterpart of a live element. */
  srcOf(live: Element): Element | null {
    const liveTops = this.liveTopSections();
    let cur: Element | null = live;
    while (cur && cur.parentElement !== this.liveRoot) cur = cur.parentElement;
    if (!cur) return null;
    const top = liveTops.indexOf(cur);
    if (top === -1) return null;
    const srcTop = this.document.slides[top]?.el;
    if (!srcTop) return null;
    if (live === cur) return srcTop;
    const path = pathOf(live, cur);
    if (!path) return null;
    const src = resolvePath(srcTop, path);
    if (!src || src.tagName !== live.tagName) return null;
    return src;
  }

  // ---------------------------------------------------------------- rendering

  /** Rewrites deck-relative URLs on a live clone when the iframe cannot resolve them itself (inline mode). */
  private resolveLiveUrls(el: Element): void {
    const r = this.liveUrlResolver;
    if (!r) return;
    const els = [el, ...Array.from(el.querySelectorAll('[src], [data-background-image], [poster]'))];
    for (const e of els) {
      for (const attr of ['src', 'poster', 'data-background-image']) {
        const v = e.getAttribute(attr);
        if (!v || /^(?:[a-z][a-z0-9+.-]*:|\/\/|#)/i.test(v)) continue;
        const url = r(v);
        if (url) e.setAttribute(attr, url);
      }
    }
  }

  /** Re-creates the live top-level section `top` from its source. */
  renderSection(top: number): Element {
    const src = this.document.slides[top].el;
    const fresh = this.doc.importNode(src, true) as Element;
    this.resolveLiveUrls(fresh);
    const old = this.liveTopSections()[top];
    if (old) old.replaceWith(fresh);
    else this.liveRoot.appendChild(fresh);
    this.afterStructureChange();
    this.typeset(fresh);
    return fresh;
  }

  /** Re-creates every live section from the source. */
  renderAll(): void {
    for (const s of this.liveTopSections()) s.remove();
    for (const rec of this.document.slides) {
      const fresh = this.doc.importNode(rec.el, true) as Element;
      this.resolveLiveUrls(fresh);
      this.liveRoot.appendChild(fresh);
    }
    this.afterStructureChange();
    this.typeset(this.liveRoot);
  }

  /** Inserts a live copy of source slide `top` (which must already exist in the source). */
  insertLiveSection(top: number): void {
    const src = this.document.slides[top].el;
    const fresh = this.doc.importNode(src, true) as Element;
    this.resolveLiveUrls(fresh);
    const ref = this.liveTopSections()[top] ?? null;
    this.liveRoot.insertBefore(fresh, ref);
    this.afterStructureChange();
    this.typeset(fresh);
  }

  removeLiveSection(top: number): void {
    this.liveTopSections()[top]?.remove();
    this.afterStructureChange();
  }

  moveLiveSection(from: number, to: number): void {
    const secs = this.liveTopSections();
    const el = secs[from];
    if (!el) return;
    el.remove();
    const rest = this.liveTopSections();
    this.liveRoot.insertBefore(el, rest[to] ?? null);
    this.afterStructureChange();
  }

  private afterStructureChange(): void {
    const cur = this._current;
    if (this.reveal) {
      try { this.reveal.sync(); } catch (err) { console.warn('Reveal.sync failed', err); }
      if (this.document.length) {
        const top = Math.min(cur.top, this.document.length - 1);
        this.reveal.slide(top, cur.sub ?? 0);
        this.syncCurrentFromReveal();
      }
    } else if (this.document.length) {
      this._current = { top: Math.min(cur.top, this.document.length - 1), sub: null };
      this.applyVisibility();
    }
    this.showAllFragments();
  }

  /** Refreshes reveal's per-slide state (backgrounds etc.) after attribute edits. */
  syncSlide(ref: SlideRef): void {
    if (!this.reveal) return;
    try { this.reveal.syncSlide(this.liveSection(ref)); } catch { /* ignore */ }
  }

  /** Typesets math inside `el` using whatever the deck loaded (KaTeX auto-render or MathJax). */
  typeset(el: Element): void {
    const w = this.win as unknown as {
      renderMathInElement?: (el: Element, opts: Record<string, unknown>) => void;
      MathJax?: { typesetPromise?: (els: Element[]) => Promise<void>; Hub?: { Queue: (args: unknown[]) => void } };
    };
    try {
      if (typeof w.renderMathInElement === 'function') {
        const cfg = this.reveal?.getConfig() ?? {};
        const user = (cfg.katex ?? {}) as Record<string, unknown>;
        const opts = {
          delimiters: [
            { left: '$$', right: '$$', display: true },
            { left: '$', right: '$', display: false },
            { left: '\\(', right: '\\)', display: false },
            { left: '\\[', right: '\\]', display: true },
          ],
          ignoredTags: ['script', 'noscript', 'style', 'textarea', 'pre', 'code'],
          throwOnError: false,
          ...user,
        };
        w.renderMathInElement(el, opts);
      } else if (w.MathJax?.typesetPromise) {
        void w.MathJax.typesetPromise([el]);
      } else if (w.MathJax?.Hub) {
        w.MathJax.Hub.Queue(['Typeset', w.MathJax.Hub, el]);
      }
    } catch (err) {
      console.warn('typeset failed', err);
    }
  }

  /** Whether the deck has a math typesetter loaded. */
  get hasMath(): boolean {
    const w = this.win as unknown as { renderMathInElement?: unknown; MathJax?: unknown };
    return typeof w.renderMathInElement === 'function' || !!w.MathJax;
  }

  // ---------------------------------------------------------------- mirrored edits

  /** Runs the same mutation on a source element and its live rendering (when it has one). */
  applyToBoth(src: Element, fn: (el: Element) => void): void {
    fn(src);
    const live = this.liveOf(src);
    if (live) fn(live);
  }

  /** Sets inline style properties on both trees. `null`/'' removes a property. */
  setStyle(src: Element, props: Record<string, string | null | undefined>): void {
    const live = this.liveOf(src);
    patchInlineStyle(src, props);
    if (live) {
      const s = (live as HTMLElement).style;
      for (const [prop, value] of Object.entries(props)) {
        if (value === null || value === undefined || value === '') s.removeProperty(prop);
        else s.setProperty(prop, value);
      }
      if (live.getAttribute('style') === '') live.removeAttribute('style');
    }
  }

  setAttr(src: Element, name: string, value: string | null): void {
    const live = this.liveOf(src);
    if (value === null) src.removeAttribute(name); else src.setAttribute(name, value);
    if (live) {
      if (value === null) live.removeAttribute(name);
      else {
        const resolved = this.liveUrlResolver && ['src', 'poster', 'data-background-image'].includes(name) && !/^(?:[a-z][a-z0-9+.-]*:|\/\/|#)/i.test(value) ? this.liveUrlResolver(value) : null;
        live.setAttribute(name, resolved ?? value);
      }
    }
  }

  toggleClass(src: Element, cls: string, force?: boolean): boolean {
    const live = this.liveOf(src);
    const result = src.classList.toggle(cls, force);
    if (live) live.classList.toggle(cls, result);
    for (const el of [src, live]) if (el && !el.classList.length) el.removeAttribute('class');
    return result;
  }

  /** Replaces inner HTML on both trees and re-typesets the live copy. */
  setInnerHTML(src: Element, html: string): void {
    const live = this.liveOf(src);
    src.innerHTML = html;
    if (live) {
      live.innerHTML = html;
      this.resolveLiveUrls(live);
      this.typeset(live);
    } else {
      this.renderSection(this.topIndexOf(src));
    }
  }

  /** Copies the (cleaned) live inner HTML back into the source, e.g. after inline editing. */
  commitLiveInnerHTML(src: Element): void {
    const live = this.liveOf(src);
    if (!live) return;
    const clone = live.cloneNode(true) as Element;
    cleanRuntimeArtifacts(clone);
    src.innerHTML = clone.innerHTML;
  }

  /**
   * Inserts HTML (one or more elements) into `parentSrc` before `beforeSrc`
   * (or at the end). Returns the inserted source elements.
   */
  insertHtml(parentSrc: Element, beforeSrc: Element | null, html: string): Element[] {
    const tpl = this.document.doc.createElement('template');
    tpl.innerHTML = html;
    const nodes = Array.from(tpl.content.childNodes);
    const els = nodes.filter((n): n is Element => n.nodeType === 1);
    const liveParent = this.liveOf(parentSrc);
    const liveBefore = beforeSrc ? this.liveOf(beforeSrc) : null;
    const indent = this.indentFor(parentSrc);
    for (const n of nodes) {
      if (n.nodeType === 1) {
        parentSrc.insertBefore(this.document.doc.createTextNode('\n' + indent), beforeSrc);
        parentSrc.insertBefore(n, beforeSrc);
      }
    }
    if (!parentSrc.lastChild || parentSrc.lastChild.nodeType !== 3 || !/\n[ \t]*$/.test(parentSrc.lastChild.textContent ?? '')) {
      parentSrc.appendChild(this.document.doc.createTextNode('\n' + indent.slice(0, Math.max(0, indent.length - 2))));
    }
    if (liveParent) {
      for (const el of els) {
        const liveEl = this.doc.importNode(el, true) as Element;
        this.resolveLiveUrls(liveEl);
        liveParent.insertBefore(liveEl, liveBefore);
        this.typeset(liveEl);
      }
    } else {
      this.renderSection(this.topIndexOf(parentSrc));
    }
    return els;
  }

  /** Removes an element (and its leading whitespace text node) from both trees. */
  remove(src: Element): void {
    const live = this.liveOf(src);
    const prev = src.previousSibling;
    if (prev && prev.nodeType === 3 && /^\s*$/.test(prev.textContent ?? '')) prev.remove();
    src.remove();
    if (live) live.remove();
  }

  /** Moves a source element to a new position (both trees). */
  move(src: Element, newParentSrc: Element, beforeSrc: Element | null): void {
    const live = this.liveOf(src);
    const liveParent = this.liveOf(newParentSrc);
    const liveBefore = beforeSrc ? this.liveOf(beforeSrc) : null;
    const prev = src.previousSibling;
    if (prev && prev.nodeType === 3 && /^\s*$/.test(prev.textContent ?? '')) prev.remove();
    newParentSrc.insertBefore(this.document.doc.createTextNode('\n' + this.indentFor(newParentSrc)), beforeSrc);
    newParentSrc.insertBefore(src, beforeSrc);
    if (live && liveParent) liveParent.insertBefore(live, liveBefore);
    else this.renderSection(this.topIndexOf(newParentSrc));
  }

  private indentFor(parentSrc: Element): string {
    for (const n of Array.from(parentSrc.childNodes)) {
      if (n.nodeType === 3) {
        const m = /\n([ \t]+)\S/.exec(n.textContent ?? '');
        if (m) return m[1];
      }
    }
    const top = this.topIndexOf(parentSrc);
    const depth = top === -1 ? 1 : (pathOf(parentSrc, this.document.slides[top].el)?.length ?? 0) + 1;
    return this.document.indent + '  '.repeat(depth);
  }

  // ---------------------------------------------------------------- geometry (iframe client coordinates)

  /** Scale between slide units and iframe CSS pixels (reveal scales its `.slides` box). */
  get scale(): number {
    const el = this.liveRoot;
    const rect = el.getBoundingClientRect();
    const w = el.offsetWidth || 1;
    return rect.width / w || 1;
  }

  /** The slide canvas in iframe client coordinates. */
  canvasClientRect(): DOMRect {
    return this.liveRoot.getBoundingClientRect();
  }

  /** Slide size in slide units. */
  get slideSize(): { width: number; height: number } {
    const el = this.liveRoot;
    // A deck that paginates itself keeps every slide side by side in one wide
    // container (the strip it translates), so its width is the whole deck, not one
    // slide. One slide is the viewport we render it in.
    if (this.external) return { width: this.logical.width, height: this.logical.height };
    if (this.kind === 'plain') return { width: el.offsetWidth || this.logical.width, height: el.offsetHeight || this.logical.height };
    return { width: el.offsetWidth, height: el.offsetHeight };
  }

  /** Rect of a live element in slide units (relative to the canvas origin). */
  rectOf(live: Element): Rect {
    const r = live.getBoundingClientRect();
    const c = this.canvasClientRect();
    const s = this.scale;
    return { x: (r.left - c.left) / s, y: (r.top - c.top) / s, w: r.width / s, h: r.height / s };
  }

  /** Converts iframe client coordinates to slide units. */
  toSlide(clientX: number, clientY: number): { x: number; y: number } {
    const c = this.canvasClientRect();
    const s = this.scale;
    return { x: (clientX - c.left) / s, y: (clientY - c.top) / s };
  }

  /** Converts slide units to iframe client coordinates. */
  toClient(x: number, y: number): { x: number; y: number } {
    const c = this.canvasClientRect();
    const s = this.scale;
    return { x: c.left + x * s, y: c.top + y * s };
  }

  /** Elements under an iframe client point, topmost first, restricted to the current slide. */
  elementsAt(clientX: number, clientY: number): Element[] {
    const section = this.liveSection(this._current);
    return this.doc.elementsFromPoint(clientX, clientY).filter((el) => el !== section && section.contains(el));
  }

  computed(live: Element): CSSStyleDeclaration {
    return this.win.getComputedStyle(live);
  }
}

/** The slides container of a page: `.slides`, else the parent of the first `<section>`. */
export function findContainer(doc: Document): Element | null {
  const slides = doc.querySelector('.slides');
  if (slides) return slides;
  const first = doc.querySelector('section');
  return first?.parentElement ?? null;
}
