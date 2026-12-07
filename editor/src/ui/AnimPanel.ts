import type { App } from '../app/App';
import { collectAnimations, spotlight, type SlideAnimation } from '../stage/animations';
import { h, } from './dom';
import { tf } from './i18n';

const KIND_LABEL: Record<SlideAnimation['kind'], string> = {
  anim: 'entrance',
  fragment: 'reveal',
  css: 'css',
};

/**
 * The right-hand list of the animation room: what animates on this slide, in the
 * order it plays.
 *
 * It is its own room for a reason. Animated slides are expensive — the whole
 * slide repaints every frame — so the editor holds them still while you work,
 * and only this room lets them run. Here you are looking at motion; there is no
 * text to type and nothing to drag.
 */
export class AnimPanel {
  readonly el: HTMLElement;
  private readonly list: HTMLElement;
  private readonly count: HTMLElement;
  private readonly playBtn: HTMLButtonElement;
  private current: SlideAnimation[] = [];
  private active = -1;
  private playback = 0;

  constructor(readonly app: App) {
    this.count = h('span', { class: 'lec-anim-count' });
    this.list = h('div', { class: 'lec-anim-list', role: 'list', 'aria-label': 'Animations on this slide' });
    this.playBtn = h('button', {
      class: 'lec-btn lec-anim-playall',
      type: 'button',
      title: 'Play this slide from the top',
      onclick: () => this.playAll(),
    }, 'Play slide');
    this.el = h('aside', { class: 'lec-anim-panel', 'aria-label': 'Animations' },
      h('div', { class: 'lec-anim-head' },
        h('span', { class: 'lec-anim-title' }, 'Animations'),
        this.count,
        h('span', { class: 'lec-spacer' }),
        this.playBtn,
      ),
      h('p', { class: 'lec-anim-hint' }, 'Slides are held still while you edit. This room lets them run.'),
      this.list,
    );
    this.el.hidden = true;
  }

  /** The slide the list is describing, or null when there is nothing to describe. */
  private section(): Element | null {
    const ed = this.app.editor;
    if (!ed.ready || !ed.doc.length) return null;
    try {
      return ed.stage.liveSection(ed.current);
    } catch {
      return null;
    }
  }

  render(): void {
    if (!this.app.animMode) {
      this.el.hidden = true;
      return;
    }
    const section = this.section();
    if (!section) {
      this.el.hidden = true;
      return;
    }
    this.current = collectAnimations(
      section,
      section.ownerDocument?.defaultView ?? null,
      (el) => this.app.editor.stage.animName(el),
    );
    this.el.hidden = false;
    this.count.textContent = tf(this.current.length === 1 ? '1 animation' : `${this.current.length} animations`);
    this.playBtn.disabled = this.current.length === 0;

    if (!this.current.length) {
      this.list.replaceChildren(h('span', { class: 'lec-anim-none' }, 'Nothing animates on this slide yet.'));
      this.active = -1;
      return;
    }

    const chips: HTMLElement[] = this.current.map((entry, i) => h('button', {
      class: 'lec-anim-chip',
      type: 'button',
      role: 'listitem',
      dataset: { kind: entry.kind, index: String(i) },
      title: `${KIND_LABEL[entry.kind]} · ${entry.detail}`,
      onclick: () => this.pick(i),
    },
      h('span', { class: 'lec-anim-step' }, String(i + 1)),
      h('span', { class: 'lec-anim-effect' }, entry.effect),
      h('span', { class: 'lec-anim-what' }, entry.detail),
    ));
    this.list.replaceChildren(...chips);
    this.markActive();
  }

  private markActive(): void {
    for (const chip of Array.from(this.list.querySelectorAll('.lec-anim-chip'))) {
      const index = Number.parseInt((chip as HTMLElement).dataset.index ?? '', 10);
      chip.classList.toggle('lec-active', index === this.active);
    }
  }

  private pick(index: number): void {
    const entry = this.current[index];
    if (!entry || !entry.el.isConnected) return;
    this.active = index;
    this.markActive();
    // Select first, then play: selecting settles the stage, and settling stills
    // whatever the deck has running — the replay must come after that.
    this.app.editor.select([entry.el], 'replace');
    void this.playPicked(entry.el);
  }

  /**
   * A row is one object's entrance, the way PowerPoint reads it: the rest of the
   * slide stays exactly as it is — finished, on screen — and only the element you
   * picked plays again. "Play slide" is the button that runs the page from the top.
   */
  private async play(el: Element): Promise<void> {
    const stage = this.app.editor.stage;
    const win = el.ownerDocument?.defaultView ?? null;
    if (await stage.replayElement(el) || !this.app.animMode || !el.isConnected) return;
    // Nothing to replay for this element: point at it rather than replaying the
    // whole slide, which would reset every other element on the page.
    spotlight(el, win);
  }

  private async playPicked(el: Element): Promise<void> {
    const playback = ++this.playback;
    await this.app.editor.stage.primeAnimations();
    if (playback === this.playback && this.app.animMode && el.isConnected) await this.play(el);
  }

  /** The whole slide, from the top: every entrance again, in order. */
  private async playAll(): Promise<void> {
    const playback = ++this.playback;
    const entries = this.current;
    await this.app.editor.stage.primeAnimations();
    if (playback !== this.playback || !this.app.animMode || entries !== this.current) return;
    this.active = -1;
    this.markActive();
    if (this.app.editor.stage.replaySlide()) return;
    // A deck with no play hook of its own: replay what we can reach, one by one.
    for (const entry of this.current) {
      if (entry.el.isConnected) this.play(entry.el);
    }
  }
}
