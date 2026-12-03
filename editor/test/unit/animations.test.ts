import { describe, expect, it, beforeEach } from 'vitest';
import { collectAnimations } from '../../src/stage/animations';

/** The live slide is a plain DOM here: jsdom has no computed animations unless styled. */
function slide(html: string): Element {
  const host = document.createElement('div');
  host.innerHTML = `<section class="slide">${html}</section>`;
  document.body.append(host);
  return host.querySelector('section')!;
}

beforeEach(() => {
  document.body.innerHTML = '';
});

describe('collectAnimations', () => {
  it('reads the deck’s own entrance attributes, in document order', () => {
    const section = slide('<h1 data-anim="fade-up">Title</h1><p data-anim>Body</p>');
    const found = collectAnimations(section, window);
    expect(found.map((a) => [a.kind, a.effect])).toEqual([
      ['anim', 'fade-up'],
      ['anim', 'entrance'],
    ]);
    expect(found[0].detail).toBe('h1 · Title');
  });

  it('orders fragments by data-fragment-index and keeps the rest in document order', () => {
    const section = slide(
      '<p class="fragment" data-fragment-index="2">second</p>'
      + '<p class="fragment" data-fragment-index="1">first</p>'
      + '<p class="fragment">last</p>',
    );
    const found = collectAnimations(section, window);
    expect(found.map((a) => a.detail.split(' · ')[1])).toEqual(['first', 'second', 'last']);
    expect(found.every((a) => a.kind === 'fragment')).toBe(true);
  });

  it('names a fragment’s entrance when the deck gives it one', () => {
    const section = slide('<li class="fragment fade-left">item</li>');
    expect(collectAnimations(section, window)[0].effect).toBe('fragment · fade-left');
  });

  it('counts an element once when it both has data-anim and is a fragment', () => {
    const section = slide('<p data-anim="zoom" class="fragment">both</p>');
    const found = collectAnimations(section, window);
    expect(found).toHaveLength(1);
    expect(found[0].kind).toBe('anim');
  });

  it('has nothing to say about a slide without animations', () => {
    expect(collectAnimations(slide('<h2>Quiet</h2>'), window)).toEqual([]);
    expect(collectAnimations(null, window)).toEqual([]);
  });
});
