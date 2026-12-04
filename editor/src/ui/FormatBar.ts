/**
 * The format dock: a floating strip pinned to the top centre of the canvas. What it offers
 * depends on what is going on:
 *
 * - **text** — the text tool is open, so the controls are typography (family, size, weight,
 *   B/I/U/S, colour, line height, spacing, alignment) and they act on the words being edited.
 * - **object** — one or more objects are selected: size, radius, fill, text colour, border,
 *   padding and opacity, written as inline styles on the selection.
 *
 * Both paths go through the editor (`TextSession.applyStyles` for a run of words, `Editor.setStyles`
 * for objects), so every change is undoable, marks the deck dirty, and is written back into the
 * HTML on ⌘S / autosave.
 *
 * It is docked, not anchored: a bar that trails the selection ends up sitting on top of whatever
 * is next to it, and the dock keeps one stable home for controls that will grow (each mode is a
 * `lec-fb-row`; adding a control means appending to the row and nothing else).
 */

import type { App } from '../app/App';
import { fmtNum, h, svgIcon, toHex, } from './dom';
import { tf } from './i18n';
import { numberField } from './fields';
import { icons, type IconName } from './icons';
import type { TextSession } from '../stage/textEditing';

const WEIGHTS = ['', '300', '400', '500', '600', '700', '800'];
const FALLBACK_FONTS = ['serif', 'sans-serif', 'monospace'];

type Mode = 'text' | 'object';
type Target = { els: Element[]; anchor: HTMLElement; range: Range | null };

function firstFamily(font: string): string {
  return font.split(',')[0].replace(/["']/g, '').trim();
}

function normalizeFont(font: string): string {
  return font.replace(/["']/g, '').replace(/\s+/g, ' ').toLowerCase().trim();
}

/** A short, honest word for what is selected — the chip at the front of the object row. */
function describe(el: Element): string {
  const tag = el.tagName.toLowerCase();
  const map: Record<string, string> = {
    h1: 'Heading', h2: 'Heading', h3: 'Heading', h4: 'Heading', h5: 'Heading', h6: 'Heading',
    p: 'Text', li: 'Item', ul: 'List', ol: 'List', pre: 'Code', code: 'Code', blockquote: 'Quote',
    img: 'Image', svg: 'Shape', button: 'Button', a: 'Link', div: 'Box', span: 'Text',
    table: 'Table', video: 'Video', iframe: 'Embed', figure: 'Figure', aside: 'Note',
  };
  return map[tag] ?? tag.toUpperCase();
}

export class FormatBar {
  private el: HTMLElement;
  private textRow: HTMLElement;
  private objectRow: HTMLElement;
  private objTag: HTMLElement;

  // text mode
  private family: HTMLSelectElement;
  private size: HTMLInputElement;
  private weight: HTMLSelectElement;
  private lineHeight: HTMLInputElement;
  private spacing: HTMLInputElement;
  private colour: HTMLInputElement;
  private toggles = new Map<'bold' | 'italic' | 'underline' | 'strike', HTMLButtonElement>();
  private aligns = new Map<string, HTMLButtonElement>();
  private knownFonts = new Set<string>();

  // object mode
  private objW: HTMLInputElement;
  private objH: HTMLInputElement;
  private objRadius: HTMLInputElement;
  private objFill: HTMLInputElement;
  private objText: HTMLInputElement;
  private objBorder: HTMLInputElement;
  private objBorderColour: HTMLInputElement;
  private objPadding: HTMLInputElement;
  private objOpacity: HTMLInputElement;

  private visible = false;

  constructor(private readonly app: App) {
    // ----- text row -------------------------------------------------------
    this.family = h('select', { class: 'lec-field lec-tb-family', title: 'Font family', 'aria-label': 'Font family' }) as HTMLSelectElement;
    this.family.addEventListener('change', () => this.applyText({ 'font-family': this.family.value || null }, 'Font', 'textbar:family'));
    this.weight = h('select', { class: 'lec-field lec-tb-weight', title: 'Font weight', 'aria-label': 'Font weight' }) as HTMLSelectElement;
    this.weight.addEventListener('change', () => this.applyText({ 'font-weight': this.weight.value || null }, 'Weight', 'textbar:weight'));
    this.size = numberField(NaN, (n) => { if (isFinite(n) && n > 0) this.applyText({ 'font-size': `${n}px` }, 'Font size', 'textbar:size'); }, 1, 4, 400);
    this.size.classList.add('lec-tb-num');
    this.size.title = 'Font size (px)';
    this.size.setAttribute('aria-label', 'Font size');
    this.lineHeight = numberField(NaN, (n) => { if (isFinite(n) && n > 0) this.applyText({ 'line-height': String(n) }, 'Line height', 'textbar:line-height'); }, 0.05, 0.5, 4);
    this.lineHeight.classList.add('lec-tb-num');
    this.lineHeight.title = 'Line height';
    this.lineHeight.setAttribute('aria-label', 'Line height');
    this.spacing = numberField(NaN, (n) => { if (isFinite(n)) this.applyText({ 'letter-spacing': n === 0 ? null : `${n}px` }, 'Letter spacing', 'textbar:spacing'); }, 0.1, -5, 40);
    this.spacing.classList.add('lec-tb-num');
    this.spacing.title = 'Letter spacing (px)';
    this.spacing.setAttribute('aria-label', 'Letter spacing');
    this.colour = h('input', { class: 'lec-tb-color', type: 'color', title: 'Text colour', 'aria-label': 'Text colour' }) as HTMLInputElement;
    this.colour.addEventListener('input', () => this.applyText({ color: this.colour.value }, 'Text colour', 'textbar:colour'));

    const toggle = (kind: 'bold' | 'italic' | 'underline' | 'strike', icon: IconName, label: string) => {
      const btn = h('button', { class: 'lec-btn', type: 'button', title: label, 'aria-label': label, 'aria-pressed': 'false', onclick: () => this.toggle(kind) }, svgIcon(icons[icon])) as HTMLButtonElement;
      this.toggles.set(kind, btn);
      return btn;
    };
    const align = (value: string, icon: IconName, label: string) => {
      const btn = h('button', { class: 'lec-btn', type: 'button', title: label, 'aria-label': label, 'aria-pressed': 'false', onclick: () => this.applyText({ 'text-align': value === 'start' ? null : value }, 'Align', 'textbar:align') }, svgIcon(icons[icon])) as HTMLButtonElement;
      this.aligns.set(value, btn);
      return btn;
    };
    const unit = (input: HTMLInputElement, suffix: string, label?: string) =>
      h('label', { class: 'lec-tb-unit' }, label ? h('span', { class: 'lec-fb-label' }, label) : null, input, h('span', {}, suffix));

    this.textRow = h('div', { class: 'lec-fb-row', 'data-row': 'text' },
      this.family,
      h('span', { class: 'lec-tb-sep' }),
      unit(this.size, 'px'),
      this.weight,
      h('span', { class: 'lec-tb-sep' }),
      toggle('bold', 'bold', 'Bold (⌘B)'),
      toggle('italic', 'italic', 'Italic (⌘I)'),
      toggle('underline', 'underline', 'Underline (⌘U)'),
      toggle('strike', 'strike', 'Strikethrough'),
      h('span', { class: 'lec-tb-sep' }),
      this.colour,
      h('button', {
        class: 'lec-btn', type: 'button', title: 'Clear formatting', 'aria-label': 'Clear formatting',
        onclick: () => this.clear(),
      }, svgIcon(icons.close)),
      h('span', { class: 'lec-tb-sep' }),
      unit(this.lineHeight, 'lh'),
      unit(this.spacing, 'ls'),
      h('span', { class: 'lec-tb-sep' }),
      align('left', 'alignLeft', 'Align left'),
      align('center', 'alignCenter', 'Align centre'),
      align('right', 'alignRight', 'Align right'),
      align('justify', 'alignJustify', 'Justify'),
    );

    // ----- object row -----------------------------------------------------
    this.objTag = h('span', { class: 'lec-fb-tag', title: 'What is selected' }, 'Object');
    const num = (label: string, aria: string, step: number, min: number, max: number | undefined, on: (n: number) => void) => {
      const input = numberField(NaN, (n) => { if (isFinite(n)) on(n); }, step, min, max);
      input.title = `${label} (px)`;
      input.setAttribute('aria-label', aria);
      input.classList.add('lec-fb-num');
      return input;
    };
    const colourOf = (label: string, aria: string, on: (hex: string | null) => void) => {
      const input = h('input', { class: 'lec-tb-color', type: 'color', title: label, 'aria-label': aria, value: '#000000' }) as HTMLInputElement;
      input.addEventListener('input', () => on(input.value));
      const x = h('button', {
        class: 'lec-btn lec-fb-x', type: 'button', title: `Clear ${label.toLowerCase()}`, 'aria-label': `Clear ${aria.toLowerCase()}`,
        onclick: () => on(null),
      }, svgIcon(icons.close)) as HTMLButtonElement;
      return { input, wrap: h('span', { class: 'lec-tb-unit lec-fb-color' }, h('span', { class: 'lec-fb-label' }, label), input, x) };
    };

    this.objW = num('W', 'Width', 1, 0, undefined, (n) => this.applyObj({ width: n ? `${n}px` : null }, 'Width'));
    this.objH = num('H', 'Height', 1, 0, undefined, (n) => this.applyObj({ height: n ? `${n}px` : null }, 'Height'));
    this.objRadius = num('Radius', 'Radius', 1, 0, undefined, (n) => this.applyObj({ 'border-radius': n ? `${n}px` : null }, 'Radius'));
    this.objPadding = num('Pad', 'Padding', 1, 0, undefined, (n) => this.applyObj({ padding: n ? `${n}px` : null }, 'Padding'));
    this.objOpacity = num('Opacity', 'Opacity', 5, 0, 100, (n) => this.applyObj({ opacity: n >= 100 ? null : String(n / 100) }, 'Opacity'));
    this.objBorder = num('Border', 'Border width', 1, 0, undefined, (n) => this.applyObj({ 'border-width': n ? `${n}px` : null, 'border-style': n ? 'solid' : null }, 'Border'));

    const fill = colourOf('Fill', 'Fill', (hex) => this.applyObj({ 'background-color': hex }, 'Fill'));
    const text = colourOf('Text', 'Text colour', (hex) => this.applyObj({ color: hex }, 'Text colour'));
    const border = colourOf('Colour', 'Border colour', (hex) => this.applyObj({ 'border-color': hex, 'border-style': hex ? 'solid' : null, 'border-width': hex && !parseFloat(this.objBorder.value) ? '2px' : null }, 'Border colour'));
    this.objFill = fill.input;
    this.objText = text.input;
    this.objBorderColour = border.input;

    this.objectRow = h('div', { class: 'lec-fb-row', 'data-row': 'object', hidden: true },
      this.objTag,
      h('span', { class: 'lec-tb-sep' }),
      unit(this.objW, 'px', 'W'),
      unit(this.objH, 'px', 'H'),
      h('span', { class: 'lec-tb-sep' }),
      unit(this.objRadius, 'px', 'Radius'),
      unit(this.objPadding, 'px', 'Pad'),
      h('span', { class: 'lec-tb-sep' }),
      fill.wrap,
      text.wrap,
      h('span', { class: 'lec-tb-sep' }),
      unit(this.objBorder, 'px', 'Border'),
      border.wrap,
      h('span', { class: 'lec-tb-sep' }),
      unit(this.objOpacity, '%', 'Opacity'),
    );

    this.el = h('div', { class: 'lec-formatbar', role: 'toolbar', 'aria-label': 'Formatting', hidden: true },
      this.textRow, this.objectRow);

    // A press on a button must not take the focus (or the selection) out of the text being edited.
    // In object mode the fields need the focus, so this only guards the text row.
    this.el.addEventListener('pointerdown', (ev) => {
      if (this.el.dataset.mode !== 'text') return;
      const t = ev.target as HTMLElement | null;
      if (t && t.closest('input, select')) return;
      ev.preventDefault();
    });
    // Keyboard focus does land in the number/colour fields, so the keys that belong to the text
    // tool have to be caught here first: the fields stop propagation on keydown (they are built
    // for the side panel), hence the capture phase. Escape closes the text tool — which commits
    // the change — and Enter hands the caret back to the words being edited.
    this.el.addEventListener('keydown', (ev) => {
      if (ev.key === 'Escape') {
        ev.preventDefault();
        ev.stopImmediatePropagation();
        if (this.session()) {
          this.app.editor.endTextEdit();
          this.hide();
        } else if (document.activeElement instanceof HTMLElement) {
          document.activeElement.blur();
        }
      } else if (ev.key === 'Enter') {
        // The field blurs on Enter itself; take the focus back once it has finished.
        setTimeout(() => this.session()?.live?.focus({ preventScroll: true }), 0);
      }
    }, true);
    app.root.append(this.el);
    this.buildFontOptions();
    this.weight.replaceChildren(...WEIGHTS.map((w) =>
      h('option', { value: w }, w === '' ? 'Weight' : w === '400' ? '400' : w === '700' ? '700 bold' : w)));
    if (typeof requestAnimationFrame === 'function') requestAnimationFrame(this.tick);
  }

  /** Recomputes whether the dock belongs on screen, which row it shows, and where it sits. */
  render(): void {
    const mode = this.mode();
    if (!mode) { this.hide(); return; }
    this.el.hidden = false;
    this.visible = true;
    this.el.dataset.mode = mode;
    this.textRow.hidden = mode !== 'text';
    this.objectRow.hidden = mode !== 'object';
    if (mode === 'text') {
      const t = this.targets();
      if (!t) { this.hide(); return; }
      this.syncText(t);
    } else {
      this.syncObject();
    }
    this.place();
  }

  private hide(): void {
    if (!this.visible) return;
    this.visible = false;
    this.el.hidden = true;
  }

  private tick = (): void => {
    requestAnimationFrame(this.tick);
    if (!this.visible) return;
    if (!this.mode()) { this.hide(); return; }
    this.place();
  };

  // ---------------------------------------------------------------- what is selected

  private session(): TextSession | null {
    return this.app.editor.textSession;
  }

  /** Which row the dock should show, or null when it has no business being on screen. */
  private mode(): Mode | null {
    const ed = this.app.editor;
    if (!ed.ready || this.app.map.visible) return null;
    // The panelled room has the whole Inspector on the right; the dock is for the quiet room,
    // where that panel is out of reach.
    if (!this.app.quiet) return null;
    if (document.querySelector('.lec-modal-backdrop')) return null;
    const sess = this.session();
    if (sess) return sess.live?.isConnected ? 'text' : null;
    return ed.selection().length ? 'object' : null;
  }

  private targets(): Target | null {
    const sess = this.session();
    if (!sess) return null;
    const live = sess.live;
    if (!live || !live.isConnected) return null;
    return { els: [sess.src], anchor: sess.styleAnchor(), range: sess.selectionRange() };
  }

  private stage() { return this.app.editor.stage; }

  // ---------------------------------------------------------------- text controls

  private syncText(t: Target): void {
    const cs = this.stage().computed(t.anchor);
    const set = (input: HTMLInputElement, value: string) => {
      if (document.activeElement !== input) input.value = value;
    };
    const fit = (sel: HTMLSelectElement, value: string) => {
      if (document.activeElement === sel) return;
      if (Array.from(sel.options).some((o) => o.value === value)) sel.value = value;
    };

    this.ensureFontOption(cs.fontFamily);
    fit(this.family, cs.fontFamily);
    set(this.size, fmtNum(parseFloat(cs.fontSize)));
    fit(this.weight, cs.fontWeight === 'bold' ? '700' : /^\d+$/.test(cs.fontWeight) ? cs.fontWeight : '');
    const sizePx = parseFloat(cs.fontSize) || 1;
    set(this.lineHeight, fmtNum(parseFloat(cs.lineHeight) / sizePx || 0, 2));
    set(this.spacing, fmtNum(parseFloat(cs.letterSpacing) || 0, 2));
    const hex = toHex(cs.color);
    if (hex) this.colour.value = hex;

    const weight = parseInt(cs.fontWeight, 10);
    const bold = cs.fontWeight === 'bold' || (isFinite(weight) && weight >= 600);
    const deco = cs.textDecorationLine || '';
    this.press('bold', bold);
    this.press('italic', cs.fontStyle === 'italic' || cs.fontStyle === 'oblique');
    this.press('underline', /\bunderline\b/.test(deco));
    this.press('strike', /line-through/.test(deco));
    const align = cs.textAlign === 'start' || cs.textAlign === 'left' ? 'left'
      : cs.textAlign === 'center' ? 'center'
        : cs.textAlign === 'right' || cs.textAlign === 'end' ? 'right'
          : cs.textAlign === 'justify' ? 'justify' : '';
    for (const [value, btn] of this.aligns) btn.setAttribute('aria-pressed', String(value === align));
    this.updateLabel(t);
  }

  private press(kind: 'bold' | 'italic' | 'underline' | 'strike', on: boolean): void {
    const btn = this.toggles.get(kind);
    if (!btn) return;
    btn.setAttribute('aria-pressed', String(on));
    btn.classList.toggle('lec-on', on);
  }

  /** A quiet line telling the user what the changes will touch. */
  private updateLabel(t: Target): void {
    const range = t.range;
    const words = range && !range.collapsed ? range.toString().replace(/\s+/g, ' ').trim() : '';
    const text = words ? `Selected: ${words.length > 42 ? `${words.slice(0, 42)}…` : words}` : 'Whole text';
    this.el.dataset.scope = text;
    this.el.title = text;
  }

  private applyText(props: Record<string, string | null>, label: string, coalesce?: string): void {
    const sess = this.session();
    if (!sess) return;
    if ('text-align' in props) {
      // Alignment is the block's business, not the run's: let the editor patch the element.
      this.app.editor.setStyles(props, label, coalesce);
    } else {
      sess.applyStyles(props);
    }
    this.render();
  }

  private toggle(kind: 'bold' | 'italic' | 'underline' | 'strike'): void {
    const t = this.targets();
    if (!t) return;
    const cs = this.stage().computed(t.anchor);
    const deco = cs.textDecorationLine || '';
    const weight = parseInt(cs.fontWeight, 10);
    const bold = cs.fontWeight === 'bold' || (isFinite(weight) && weight >= 600);
    if (kind === 'bold') {
      this.applyText({ 'font-weight': bold ? '400' : '700' }, bold ? 'Bold off' : 'Bold');
    } else if (kind === 'italic') {
      const italic = cs.fontStyle === 'italic' || cs.fontStyle === 'oblique';
      this.applyText({ 'font-style': italic ? 'normal' : 'italic' }, italic ? 'Italic off' : 'Italic');
    } else if (kind === 'underline') {
      const on = /\bunderline\b/.test(deco);
      const rest = deco.split(/\s+/).filter((d) => d && d !== 'underline' && d !== 'none').join(' ');
      this.applyText({ 'text-decoration': on ? (rest || 'none') : (rest ? `${rest} underline` : 'underline') }, on ? 'Underline off' : 'Underline');
    } else {
      const on = /line-through/.test(deco);
      const rest = deco.split(/\s+/).filter((d) => d && d !== 'line-through' && d !== 'none').join(' ');
      this.applyText({ 'text-decoration': on ? (rest || 'none') : (rest ? `${rest} line-through` : 'line-through') }, on ? 'Strikethrough off' : 'Strikethrough');
    }
  }

  private clear(): void {
    const sess = this.session();
    if (!sess) return;
    sess.clearFormatting();
    this.render();
  }

  // ---------------------------------------------------------------- object controls

  private selection(): Element[] {
    return this.app.editor.selection();
  }

  private syncObject(): void {
    const sel = this.selection();
    const first = sel[0];
    const live = first ? this.stage().liveOf(first) as HTMLElement | null : null;
    if (!live) { this.hide(); return; }
    this.objTag.textContent = tf(sel.length > 1 ? `${sel.length} objects` : describe(first));
    this.objTag.title = sel.length > 1 ? 'Multiple objects' : `<${first.tagName.toLowerCase()}>`;
    const cs = this.stage().computed(live);
    const set = (input: HTMLInputElement, value: string) => {
      if (document.activeElement !== input) input.value = value;
    };
    set(this.objW, fmtNum(Math.round(parseFloat(cs.width) || 0)));
    set(this.objH, fmtNum(Math.round(parseFloat(cs.height) || 0)));
    set(this.objRadius, fmtNum(parseFloat(cs.borderTopLeftRadius) || 0));
    set(this.objPadding, fmtNum(parseFloat(cs.paddingTop) || 0));
    set(this.objBorder, fmtNum(parseFloat(cs.borderTopWidth) || 0));
    set(this.objOpacity, fmtNum(Math.round((parseFloat(cs.opacity) || 1) * 100)));
    this.showColour(this.objFill, cs.backgroundColor);
    this.showColour(this.objText, cs.color);
    this.showColour(this.objBorderColour, parseFloat(cs.borderTopWidth) ? cs.borderTopColor : '');
  }

  private showColour(input: HTMLInputElement, value: string): void {
    if (document.activeElement === input) return;
    const hex = toHex(value);
    input.parentElement?.classList.toggle('is-none', !hex);
    if (hex) input.value = hex;
  }

  private applyObj(props: Record<string, string | null>, label: string): void {
    if (!this.selection().length) return;
    this.app.editor.setStyles(props, label);
    this.render();
  }

  // ---------------------------------------------------------------- font list

  private buildFontOptions(): void {
    const fonts = [''].concat(this.app.fonts ?? [], FALLBACK_FONTS);
    this.family.replaceChildren(...fonts.map((f) => {
      this.knownFonts.add(normalizeFont(f));
      return h('option', { value: f }, f ? firstFamily(f) : 'Theme default');
    }));
    this.knownFonts.add(normalizeFont(''));
  }

  /** Deck themes may name a family the editor does not list; show it rather than lie. */
  private ensureFontOption(family: string): void {
    const key = normalizeFont(family);
    if (!family || this.knownFonts.has(key)) return;
    this.knownFonts.add(key);
    this.family.append(h('option', { value: family }, `${firstFamily(family)} (deck)`));
  }

  // ---------------------------------------------------------------- placement

  /**
   * Docked: centred horizontally over the canvas, as high as it can sit without pushing the slide
   * around. It goes into the gap under the toolbar when there is one, and otherwise onto the very
   * top of the window — the same place every time, so the hand learns it.
   */
  private place(): void {
    const wrap = this.app.stageWrap.getBoundingClientRect();
    const barW = this.el.offsetWidth;
    const vw = window.innerWidth;
    let left = wrap.left + wrap.width / 2 - barW / 2;
    left = Math.max(8, Math.min(vw - barW - 8, left));
    // Inside the canvas viewport, under the compass row and hard against the top edge: above the
    // slide when there is a margin, over the slide's top strip when there is not — never on top of
    // the toolbar or of the compass, which both own that strip.
    const compass = this.app.compassEl?.getBoundingClientRect();
    const belowCompass = compass && compass.height ? compass.bottom + 4 : 0;
    const top = Math.max(8, wrap.top + 6, belowCompass);
    this.el.style.transform = `translate(${Math.round(left)}px, ${Math.round(top)}px)`;
  }
}
