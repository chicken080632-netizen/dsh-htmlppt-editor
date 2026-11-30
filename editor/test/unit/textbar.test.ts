import { describe, expect, it } from 'vitest';
import { TextSession } from '../../src/stage/textEditing';

/** A paragraph (or two) in the editor's iframe, plus the source element it stands for. */
function paragraph(html: string): HTMLElement {
  const p = document.createElement('p');
  p.innerHTML = html;
  document.body.append(p);
  return p;
}

interface Applied { src: Element; props: Record<string, string | null | undefined> }

/**
 * TextSession only needs a few Stage members for style work. The live element is normally
 * assigned by `start()`; a format bar always runs after that, so the test sets it directly.
 */
function session(live: HTMLElement, applied: Applied[]): TextSession {
  const src = document.createElement('p');
  const stage = {
    doc: document,
    win: window,
    liveOf: () => live,
    computed: (el: Element) => getComputedStyle(el),
    srcOf: (el: Element) => (live.contains(el) ? src : null),
    setStyle: (el: Element, props: Record<string, string | null | undefined>) => { applied.push({ src: el, props }); },
  };
  return new TextSession(stage as never, src, { onEnd: () => {} });
}

function select(node: Node, from = 0, to = (node.textContent ?? '').length): Range {
  const r = document.createRange();
  r.setStart(node, from);
  r.setEnd(node, to);
  const sel = window.getSelection();
  sel?.removeAllRanges();
  sel?.addRange(r);
  return r;
}

describe('the format bar styles text', () => {
  it('wraps the selected words in a span, which the commit writes back into the source', () => {
    const p = paragraph('Keep this and set these words in 28px.');
    const applied: Applied[] = [];
    const s = session(p, applied);
    const text = p.firstChild as Text;
    const at = (text.textContent ?? '').indexOf('these words');
    select(text, at, at + 'these words'.length);

    expect(s.applyStyles({ 'font-size': '28px' })).toBe(true);
    const span = p.querySelector('span')!;
    expect(span).toBeTruthy();
    expect(span.style.fontSize).toBe('28px');
    expect(span.textContent).toBe('these words');
    expect(p.textContent).toBe('Keep this and set these words in 28px.');
    // The element itself keeps no inline style: only the run of text changed.
    expect(p.getAttribute('style')).toBeNull();
    expect(applied).toHaveLength(0);
  });

  it('keeps the styled words selected, so the next change refines the same run', () => {
    const p = paragraph('one two three four');
    const s = session(p, []);
    select(p.firstChild as Text, 4, 7);
    s.applyStyles({ 'font-weight': '700' });
    const range = s.selectionRange()!;
    expect(range.toString()).toBe('two');
    expect(p.querySelector('span')?.style.fontWeight).toBe('700');
  });

  it('styles the whole text when the caret is collapsed', () => {
    const p = paragraph('whole paragraph');
    const s = session(p, []);
    const r = document.createRange();
    r.setStart(p.firstChild as Text, 3);
    r.collapse(true);
    const sel = window.getSelection();
    sel?.removeAllRanges();
    sel?.addRange(r);

    s.applyStyles({ 'font-family': 'Georgia, serif' });
    expect(p.querySelector('span')?.style.fontFamily).toBe('Georgia, serif');
    expect(p.querySelector('span')?.textContent).toBe('whole paragraph');
  });

  it('styles the blocks when the selection crosses them: a span may not contain a paragraph', () => {
    const a = paragraph('first block');
    const b = paragraph('second block');
    const live = document.createElement('section');
    live.append(a, b);
    document.body.append(live);
    const applied: Applied[] = [];
    const s = session(live, applied);
    const r = document.createRange();
    r.setStart(a.firstChild as Text, 2);
    r.setEnd(b.firstChild as Text, 4);
    const sel = window.getSelection();
    sel?.removeAllRanges();
    sel?.addRange(r);

    expect(s.applyStyles({ 'text-align': 'center' })).toBe(true);
    expect(applied).toHaveLength(2);
    expect(applied.every((a) => a.props['text-align'] === 'center')).toBe(true);
    expect(live.querySelector('span')).toBeNull();
  });

  it('does nothing when there is no property to set', () => {
    const p = paragraph('text');
    const s = session(p, []);
    select(p.firstChild as Text);
    expect(s.applyStyles({})).toBe(false);
    expect(s.applyStyles({ 'font-size': null })).toBe(false);
    expect(p.querySelector('span')).toBeNull();
  });
});
