import type { App } from '../app/App';
import { collectAnimations, replayAnimation, type SlideAnimation } from '../stage/animations';
import { h } from './dom';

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
    this.count.textContent = this.current.length === 1 ? '1 animation' : `${this.current.length} animations`;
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
    replayAnimation(entry.el, entry.el.ownerDocument?.defaultView ?? null);
    this.app.editor.select([entry.el], 'replace');
  }

  /** The whole slide, from the top: every entrance again, in order. */
  private playAll(): void {
    for (const entry of this.current) {
      if (entry.el.isConnected) replayAnimation(entry.el, entry.el.ownerDocument?.defaultView ?? null);
    }
  }
}
