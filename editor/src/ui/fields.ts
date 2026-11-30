/** Small form widgets shared by the inspector and the floating text bar. */

import { fmtNum, h, svgIcon, toHex } from './dom';
import { icons, type IconName } from './icons';

export function numberField(value: number, on: (n: number) => void, step = 1, min?: number, max?: number): HTMLInputElement {
  const input = h('input', { class: 'lec-field lec-num', type: 'number', step: String(step), value: isFinite(value) ? fmtNum(value, 2) : '', min: min !== undefined ? String(min) : null, max: max !== undefined ? String(max) : null }) as HTMLInputElement;
  input.addEventListener('change', () => on(parseFloat(input.value)));
  input.addEventListener('keydown', (ev) => { ev.stopPropagation(); if (ev.key === 'Enter') input.blur(); });
  return input;
}

export function textField(value: string, on: (v: string) => void): HTMLInputElement {
  const input = h('input', { class: 'lec-field', type: 'text', value }) as HTMLInputElement;
  input.addEventListener('change', () => on(input.value));
  input.addEventListener('keydown', (ev) => { ev.stopPropagation(); if (ev.key === 'Enter') input.blur(); });
  return input;
}

export function selectField(options: string[], value: string, on: (v: string) => void, labelFor?: (v: string) => string): HTMLSelectElement {
  const sel = h('select', { class: 'lec-field' }, ...options.map((o) => h('option', { value: o, selected: o === value }, labelFor ? labelFor(o) : o || 'default'))) as HTMLSelectElement;
  sel.addEventListener('change', () => on(sel.value));
  sel.addEventListener('keydown', (ev) => ev.stopPropagation());
  return sel;
}

export function colorField(value: string | null | undefined, on: (v: string | null) => void, allowClear: boolean): HTMLElement {
  const hex = toHex(value);
  const picker = h('input', { type: 'color', value: hex ?? '#000000', title: 'Pick a colour' }) as HTMLInputElement;
  const text = h('input', { class: 'lec-field', type: 'text', value: hex ?? '', placeholder: allowClear ? 'none' : '' }) as HTMLInputElement;
  const wrap = h('div', { class: `lec-color${hex ? '' : ' lec-none'}` }, picker, text,
    allowClear ? h('button', { class: 'lec-btn', type: 'button', title: 'Clear', 'aria-label': 'Clear colour', style: 'height:26px;min-width:26px;padding:0', onclick: () => { text.value = ''; wrap.classList.add('lec-none'); on(null); } }, svgIcon(icons.close)) : null);
  picker.addEventListener('input', () => { text.value = picker.value; wrap.classList.remove('lec-none'); on(picker.value); });
  text.addEventListener('change', () => {
    const v = text.value.trim();
    if (!v) { wrap.classList.add('lec-none'); on(null); return; }
    const hx = toHex(v);
    if (hx) picker.value = hx;
    wrap.classList.remove('lec-none');
    on(v);
  });
  text.addEventListener('keydown', (ev) => { ev.stopPropagation(); if (ev.key === 'Enter') text.blur(); });
  return wrap;
}

export function checkbox(checked: boolean, on: (v: boolean) => void, label = ''): HTMLElement {
  const input = h('input', { type: 'checkbox', checked }) as HTMLInputElement;
  input.addEventListener('change', () => on(input.checked));
  return h('label', { class: 'lec-check' }, input, label ? h('span', { class: 'lec-help', style: 'margin:0' }, label) : null);
}

export function segmented(options: { value: string; label: string; icon?: IconName; title?: string }[], value: string | string[], on: (v: string) => void, multi = false): HTMLElement {
  const values = Array.isArray(value) ? value : [value];
  return h('div', { class: 'lec-seg' }, ...options.map((o) =>
    h('button', { class: values.includes(o.value) ? 'lec-active' : '', type: 'button', title: o.title ?? o.label, onclick: () => on(o.value), 'aria-pressed': String(values.includes(o.value)), 'aria-label': o.label ? null : o.title ?? null },
      o.icon ? svgIcon(icons[o.icon]) : null, o.label || null)));
}
