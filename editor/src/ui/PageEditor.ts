import { colorField, numberField, segmented, selectField, textField } from './fields';
import { discoverFontFamilies } from '../deck/cssClasses';
import { parse, type DefaultTreeAdapterTypes } from 'parse5';
import type { Workspace } from '../workspace/Workspace';

type Node = DefaultTreeAdapterTypes.Node;
type Target = { start: number; end: number; kind: 'text' | 'src' | 'href' | 'style'; value: string; tag?: string; styleStart?: number; styleEnd?: number };

function escape(value: string): string {
  return value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

/** Edit source-backed content without serializing the browser's DOM. */
export function openPageEditor(ws: Workspace, path: string, initialSource: string): void {
  const dialog = document.createElement('dialog');
  dialog.style.cssText = 'position:fixed;inset:0;width:100%;height:100%;max-width:none;max-height:none;margin:0;padding:0;border:0;background:var(--panel);color:var(--text)';
  dialog.innerHTML = `
    <style>
      .lec-web-shell{height:100%;display:grid;grid-template-rows:auto minmax(0,1fr)}
      .lec-web-body{min-height:0;display:grid;grid-template-columns:clamp(158px,16vw,208px) minmax(0,1fr) 264px}
      .lec-web-side{min-width:0;overflow:auto;padding:14px;border-inline-end:1px solid var(--line)}
      .lec-web-side:last-child{border-inline-start:1px solid var(--line);border-inline-end:0}
      .lec-web-side h2{font-size:14px;margin:0 0 12px}
      .lec-web-side [data-properties]>label{display:grid;gap:5px;margin:4px 0 8px;font-size:12px}
      .lec-web-side label textarea{min-height:44px}
      .lec-web-side .lec-field{width:100%;min-width:0}
      .lec-web-side .lec-color{width:fit-content;max-width:100%}
      .lec-web-side .lec-color .lec-field{width:82px;flex:0 1 82px}
      .lec-web-side .lec-font-select{width:142px;max-width:100%}
      .lec-web-group{margin:10px 0 0;padding-top:8px;border-top:1px solid var(--line)}
      .lec-web-group h3{font-size:12px;color:var(--text-soft);font-weight:500;margin:0 0 5px}
      .lec-web-pair{display:flex;flex-wrap:wrap;column-gap:8px}
      .lec-web-side .lec-field.lec-num{width:72px;max-width:100%;flex:none}
      .lec-web-pair .lec-web-control>select{width:68px;max-width:100%}
      .lec-web-edges{display:grid;grid-template-columns:repeat(4,minmax(0,56px));gap:6px;margin-bottom:7px}
      .lec-web-edges .lec-web-control{grid-template-columns:minmax(0,1fr);gap:3px;margin:0}
      .lec-web-edges .lec-field{font-variant-numeric:tabular-nums}
      @container (max-width:218px){.lec-web-edges{grid-template-columns:repeat(2,minmax(0,56px))}}
      .lec-web-control,.lec-web-group>label{display:grid;grid-template-columns:62px minmax(0,1fr);align-items:center;gap:6px;margin:3px 0;min-height:26px;font-size:12px}
      .lec-web-control>span,.lec-web-group>label{color:var(--text-soft)}
      .lec-web-pair .lec-web-control{grid-template-columns:auto max-content;max-width:100%}
      .lec-web-pair .lec-web-control>span{white-space:nowrap}
      .lec-web-side [data-properties]{container-type:inline-size}
      @container (max-width:183px){.lec-web-control,.lec-web-group>label{grid-template-columns:50px minmax(0,1fr)}.lec-web-pair .lec-web-control{grid-template-columns:auto max-content;max-width:100%}}
      .lec-web-control .lec-seg{width:fit-content}
      .lec-web-outline[hidden]{display:none}
      .lec-web-body.lec-web-outline-closed{grid-template-columns:minmax(0,1fr) 264px}
      .lec-web-outline nav{display:grid;gap:2px}
      .lec-web-outline nav button{display:block;text-align:left;width:100%;height:auto;min-height:30px;white-space:normal;line-height:1.35;padding:6px 8px;color:var(--text-soft);overflow-wrap:anywhere}
      .lec-web-outline nav button[data-level="3"]{padding-inline-start:20px}
      .lec-web-outline nav button[aria-current]{background:var(--accent-soft);color:var(--text);font-weight:600}
      .lec-web-outline nav button:first-child{margin-bottom:4px}
      .lec-web-outline nav p{margin:4px 0;color:var(--text-soft);font-size:12px}
      .lec-web-frame{display:block;border:0;width:100%;height:100%}
      @media(max-width:740px){
        .lec-web-body,.lec-web-body.lec-web-outline-closed{grid-template-columns:minmax(0,1fr) clamp(155px,42vw,244px);position:relative}
        .lec-web-outline:not([hidden]){position:absolute;z-index:1;inset:0 auto 0 0;width:min(208px,48%);background:var(--panel);box-shadow:4px 0 14px rgb(0 0 0 / .12)}
      }
    </style>
    <div class="lec-web-shell">
      <header class="lec-toolbar" aria-label="网页工具栏"><strong>网页编辑</strong>
        <button class="lec-btn" type="button" data-toggle-outline aria-controls="lec-web-outline" aria-expanded="true">大纲</button>
        <button class="lec-btn" type="button" data-undo disabled>撤销</button>
        <button class="lec-btn" type="button" data-redo disabled>重做</button>
        <span class="lec-spacer"></span><span role="status"></span>
        <button class="lec-btn" type="button" data-save disabled>保存 HTML</button>
        <button class="lec-btn" type="button" data-close>关闭</button>
      </header>
      <div class="lec-web-body">
        <aside id="lec-web-outline" class="lec-web-side lec-web-outline"><h2>大纲</h2><nav aria-label="文章大纲"></nav></aside>
        <iframe class="lec-web-frame" title="网页预览" sandbox="allow-same-origin"></iframe>
        <aside class="lec-web-side" aria-label="属性"><h2>属性</h2><div data-properties>点选页面中的元素</div></aside>
      </div>
    </div>`;
  const frame = dialog.querySelector('iframe')!;
  const status = dialog.querySelector('[role=status]')!;
  const save = dialog.querySelector<HTMLButtonElement>('[data-save]')!;
  const close = dialog.querySelector<HTMLButtonElement>('[data-close]')!;
  let saved = initialSource;
  let source = initialSource;
  let scroll = 0;
  let saving = false;
  let selected = -1;
  const undo = dialog.querySelector<HTMLButtonElement>('[data-undo]')!;
  const redo = dialog.querySelector<HTMLButtonElement>('[data-redo]')!;
  const properties = dialog.querySelector<HTMLElement>('[data-properties]')!;
  const outline = dialog.querySelector('nav')!;
  const outlinePanel = dialog.querySelector<HTMLElement>('.lec-web-outline')!;
  const outlineToggle = dialog.querySelector<HTMLButtonElement>('[data-toggle-outline]')!;
  const body = dialog.querySelector('.lec-web-body')!;
  const narrow = window.matchMedia('(max-width:740px)');
  function setOutline(open: boolean): void {
    outlinePanel.hidden = !open;
    outlineToggle.setAttribute('aria-expanded', String(open));
    body.classList.toggle('lec-web-outline-closed', !open);
  }
  setOutline(!narrow.matches);
  outlineToggle.onclick = () => setOutline(outlinePanel.hidden);
  const updateOutlineLayout = () => setOutline(!narrow.matches);
  narrow.addEventListener('change', updateOutlineLayout);
  const previous: string[] = [];
  const next: string[] = [];

  function refresh(): void {
    scroll = frame.contentWindow?.scrollY ?? scroll;
    save.disabled = !ws.writable || source === saved;
    undo.disabled = previous.length === 0;
    redo.disabled = next.length === 0;
    status.textContent = source === saved ? '' : '有未保存的修改';
    render();
  }

  function change(start: number, end: number, replacement: string): void {
    if (saving || source.slice(start, end) === replacement) return;
    previous.push(source);
    next.length = 0;
    source = source.slice(0, start) + replacement + source.slice(end);
    refresh();
  }

  function moveHistory(from: string[], to: string[]): void {
    if (saving) return;
    const value = from.pop();
    if (value === undefined) return;
    to.push(source);
    source = value;
    refresh();
  }

  undo.onclick = () => moveHistory(previous, next);
  redo.onclick = () => moveHistory(next, previous);

  function inspect(target: Target, element: HTMLElement): void {
    properties.replaceChildren();
    const name = document.createElement('p');
    name.textContent = '<' + target.tag + '>';
    properties.append(name);
    function field(labelText: string, value: string, apply: (value: string) => void, multiline = false): void {
      const label = document.createElement('label');
      label.textContent = labelText;
      const input = document.createElement(multiline ? 'textarea' : 'input');
      input.className = 'lec-field';
      input.value = value;
      input.addEventListener('change', () => apply(input.value.trim() || (multiline ? input.value : '')));
      label.append(input);
      (properties.querySelector('.lec-web-group:last-child') ?? properties).append(label);
    }
    if (target.kind !== 'style') {
      const kind = target.kind;
      field(kind === 'text' ? '文字' : kind === 'src' ? '图片地址' : '链接地址', target.value, (value) => {
        if (value === target.value) return;
        if (kind !== 'text' && /^[\s\u0000-\u001f]*(?:javascript|vbscript):/i.test(value)) {
          status.textContent = '请输入有效的资源地址';
          return;
        }
        change(target.start, target.end, kind === 'text' ? escape(value) : kind + '="' + escape(value) + '"');
      }, kind === 'text');
    }
    const computed = element.ownerDocument.defaultView!.getComputedStyle(element);
    const inline = element.getAttribute('style') ?? '';
    const valueOf = (property: string) => computed.getPropertyValue(property);
    function applyStyle(property: string, value: string): void {
      if (value && !CSS.supports(property, value)) { status.textContent = '请输入有效的 CSS 值'; return; }
      const probe = document.createElement('span');
      probe.style.cssText = inline;
      if (value) probe.style.setProperty(property, value);
      else probe.style.removeProperty(property);
      if (target.styleStart === undefined || target.styleEnd === undefined || probe.style.cssText === inline) return;
      const insert = target.styleStart === target.styleEnd;
      if (insert && !probe.style.length) return;
      const replacement = (insert ? ' ' : '') + 'style="' + escape(probe.style.cssText) + '"';
      change(target.styleStart, target.styleEnd, replacement);
    }

    let group: HTMLElement = properties;
    function section(title: string): void {
      group = document.createElement('section');
      group.className = 'lec-web-group';
      const heading = document.createElement('h3');
      heading.textContent = title;
      group.append(heading);
      properties.append(group);
    }
    function pairRow(): HTMLElement {
      const row = document.createElement('div');
      row.className = 'lec-web-pair';
      group.append(row);
      return row;
    }
    function control(label: string, widget: HTMLElement, parent = group, shortLabel = label): void {
      const row = document.createElement('div');
      row.className = 'lec-web-control';
      const caption = document.createElement('span');
      caption.textContent = shortLabel;
      if (shortLabel !== label) caption.title = label;
      if (widget.matches('input,select')) widget.setAttribute('aria-label', label);
      else {
        widget.setAttribute('aria-label', label);
        widget.setAttribute('role', 'group');
      }
      row.append(caption, widget);
      parent.append(row);
    }
    function numeric(label: string, property: string, min = 0, parent = group, shortLabel = label): void {
      const current = Number.parseFloat(valueOf(property));
      control(label, numberField(current, (value) => {
        if (!Number.isFinite(value) || value >= min) applyStyle(property, Number.isFinite(value) ? value + 'px' : '');
      }, 1, min), parent, shortLabel);
    }
    function colour(label: string, property: string): void {
      const widget = colorField(valueOf(property), (value) => applyStyle(property, value ?? ''), true);
      const picker = widget.querySelector<HTMLInputElement>('input[type=color]')!;
      picker.setAttribute('aria-label', label + '选色');
      // Commit when the native picker closes; rebuilding on each input closes the wheel.
      widget.addEventListener('input', (event) => {
        if (event.target === picker) event.stopPropagation();
      }, true);
      picker.addEventListener('change', () => applyStyle(property, picker.value));
      control(label, widget);
    }
    if (target.kind !== 'src') {
      section('文字格式');
      const family = valueOf('font-family');
      const fonts = [...new Set([family, ...discoverFontFamilies(element.ownerDocument),
        'Arial', 'Georgia', 'Microsoft YaHei', 'Noto Sans SC', 'sans-serif', 'serif'])].filter(Boolean);
      const fontPicker = selectField(fonts, family, (font) => applyStyle('font-family', font), (font) => {
        const first = /^\s*(?:"([^"]*)"|'([^']*)'|([^,]+))/.exec(font);
        return (first?.[1] ?? first?.[2] ?? first?.[3] ?? font).trim();
      });
      fontPicker.classList.add('lec-font-select');
      fontPicker.title = family;
      Array.from(fontPicker.options).forEach((option) => { option.title = option.value; });
      control('字体', fontPicker);
      const typeMetrics = pairRow();
      numeric('字号', 'font-size', 1, typeMetrics);
      const weight = valueOf('font-weight');
      const weights = [...new Set(['100','200','300','400','500','600','700','800','900',weight])].sort();
      control('字重', selectField(weights, weight, (value) => applyStyle('font-weight', value),
        (value) => ({ '400': '常规', '500': '中等', '600': '半粗', '700': '加粗' })[value] ?? value), typeMetrics);
      numeric('行高', 'line-height', 1);
      control('对齐', segmented([
        { value: 'left', label: '', icon: 'alignLeft', title: '左对齐' },
        { value: 'center', label: '', icon: 'alignCenter', title: '居中对齐' },
        { value: 'right', label: '', icon: 'alignRight', title: '右对齐' },
        { value: 'justify', label: '两端' },
      ], valueOf('text-align').replace(/^start$/, 'left').replace(/^end$/, 'right'),
      (value) => applyStyle('text-align', value)));
      colour('文字颜色', 'color');
    }
    section('尺寸与位置');
    properties.insertBefore(group, properties.querySelector('.lec-web-group'));
    const translation = valueOf('translate');
    const axes = /^(\S+)(?:\s+(\S+))?$/.exec(translation);
    const offset = axes && translation !== 'none' ? [axes[1], axes[2] ?? '0px'] : ['0px', '0px'];
    const position = pairRow();
    offset.forEach((raw, index) => {
      const current = raw.endsWith('px') ? Number.parseFloat(raw) : NaN;
      control(index ? 'Y 偏移 (px)' : 'X 偏移 (px)', numberField(current, (value) => {
        if (!Number.isFinite(value)) return;
        const values = [...offset];
        values[index] = value + 'px';
        applyStyle('translate', values.join(' '));
      }), position, index ? 'Y' : 'X');
    });
    const dimensions = pairRow();
    numeric('宽度 (px)', 'width', 1, dimensions, '宽');
    numeric('最大宽度 (px)', 'max-width', 1, dimensions, '限宽');
    numeric('圆角 (px)', 'border-radius', 0, group, '圆角');
    section('间距');
    const inlineStyles = element.style;
    for (const [label, property] of [['内边距', 'padding'], ['外边距', 'margin']]) {
      const caption = document.createElement('h3');
      caption.textContent = label;
      const edges = document.createElement('div');
      edges.className = 'lec-web-edges';
      edges.setAttribute('role', 'group');
      edges.setAttribute('aria-label', label);
      group.append(caption, edges);
      for (const [direction, side] of [['上', 'top'], ['右', 'right'], ['下', 'bottom'], ['左', 'left']]) {
        const edge = property + '-' + side;
        const current = inlineStyles.getPropertyValue(edge) || valueOf(edge);
        control(label + ' · ' + direction, textField(current, (raw) => {
          const value = raw.trim();
          const cssValue = /^[-+]?(?:\d+\.?\d*|\.\d+)$/.test(value) ? value + 'px' : value;
          applyStyle(edge, cssValue);
        }), edges, direction);
      }
    }
    section('外观');
    colour('背景色', 'background-color');
  }

  function render(): void {
    const targets: Target[] = [];
    const locations: number[] = [];
    const tree = parse(source, { sourceCodeLocationInfo: true });
    function visit(node: Node): void {
      if ('tagName' in node) {
        const { tagName, sourceCodeLocation: loc } = node;
        let target: Target | undefined;
        const attr = tagName === 'img' ? 'src' : tagName === 'a' ? 'href' : null;
        const originalAttr = attr && node.attrs.find(({ name }) => name === attr);
        const attrLocation = attr && loc?.attrs?.[attr];
        if (attr && originalAttr && attrLocation) {
          target = { start: attrLocation.startOffset, end: attrLocation.endOffset, kind: attr, value: originalAttr.value };
        } else if (/^(h[1-6]|p|span|li|blockquote|figcaption|td|th|strong|em|label)$/.test(tagName)
          && loc?.startTag && loc.endTag && node.childNodes.length > 0
          && node.childNodes.every((child) => 'value' in child)) {
          const value = node.childNodes.map((child) => 'value' in child ? child.value : '').join('');
          if (value.trim()) target = { start: loc.startTag.endOffset, end: loc.endTag.startOffset, kind: 'text', value };
        }
        const attributeAt = loc?.startTag && loc.startTag.startOffset + 1 + tagName.length;
        if (!target && attributeAt && /^(main|section|article|div|figure|p|h[1-6]|ul|ol|table)$/.test(tagName)) {
          target = { start: attributeAt, end: attributeAt, kind: 'style', value: '' };
        }
        if (target && loc?.startTag) {
          target.tag = tagName;
          target.styleStart = loc.attrs?.style?.startOffset ?? attributeAt;
          target.styleEnd = loc.attrs?.style?.endOffset ?? attributeAt;
          targets.push(target);
          locations.push(loc.startTag.startOffset + 1 + tagName.length);
        }
      }
      if ('childNodes' in node) node.childNodes.forEach(visit);
    }
    visit(tree);
    let preview = source;
    for (const i of locations.map((_, index) => index).sort((a, b) => locations[b] - locations[a])) {
      const at = locations[i];
      preview = preview.slice(0, at) + ` data-lec-page-target="${i}"` + preview.slice(at);
    }
    const href = escape(new URL(ws.urlFor(path), location.href).href);
    const head = /<head\b[^>]*>/i.exec(preview);
    const at = head ? head.index + head[0].length : 0;
    properties.replaceChildren();
    properties.textContent = '点选页面中的元素';
    frame.style.pointerEvents = 'none';
    frame.srcdoc = preview.slice(0, at) + `<base href="${href}"><style>[data-lec-page-target]:hover{outline:2px solid #6e75ce;cursor:pointer}[data-lec-selected]{outline:2px solid #2f5fd0;outline-offset:2px}</style>` + preview.slice(at);
    frame.onload = () => {
      frame.style.pointerEvents = 'auto';
      frame.contentWindow?.scrollTo(0, scroll);
      frame.contentDocument?.addEventListener('keydown', handleSaveShortcut);
      const doc = frame.contentDocument;
      if (!doc) return;
      function select(element: HTMLElement): void {
        const index = Number(element.dataset.lecPageTarget);
        if (!targets[index]) return;
        doc?.querySelector('[data-lec-selected]')?.removeAttribute('data-lec-selected');
        element.setAttribute('data-lec-selected', '');
        selected = index;
        inspect(targets[index], element);
      }
      outline.replaceChildren();
      const entries: { heading: HTMLElement; button: HTMLButtonElement }[] = [];
      for (const heading of doc.querySelectorAll<HTMLElement>('h1,h2,h3')) {
        const title = heading.textContent?.replace(/\s+/g, ' ').trim();
        if (!title || !heading.getClientRects().length || heading.closest('nav,aside,footer,[aria-hidden=true]')) continue;
        const jump = document.createElement('button');
        jump.type = 'button';
        jump.className = 'lec-btn';
        jump.dataset.level = heading.tagName.slice(1);
        jump.textContent = title;
        jump.onclick = () => {
          if (narrow.matches) {
            setOutline(false);
            outlineToggle.focus();
          }
          heading.scrollIntoView({ block: 'start' });
          highlight(jump);
        };
        entries.push({ heading, button: jump });
        outline.append(jump);
      }
      if (!entries.length) {
        const empty = document.createElement('p');
        empty.textContent = '这份网页没有章节标题';
        outline.append(empty);
      }
      let current: HTMLButtonElement | undefined;
      function highlight(button: HTMLButtonElement | undefined): void {
        if (current === button) return;
        current?.removeAttribute('aria-current');
        current = button;
        button?.setAttribute('aria-current', 'location');
        const panel = outlinePanel.getBoundingClientRect(), item = button?.getBoundingClientRect();
        if (!outlinePanel.hidden && item && panel.height && (item.top < panel.top || item.bottom > panel.bottom)) {
          button?.scrollIntoView({ block: 'nearest' });
        }
      }
      const win = doc.defaultView!;
      function updateCurrentHeading(): void {
        let active = entries[0]?.button;
        const nearTop = Math.max(48, Math.min(144, win.innerHeight * 0.22));
        const scroller = doc?.scrollingElement;
        const atEnd = scroller && scroller.scrollHeight > scroller.clientHeight
          && scroller.scrollTop + scroller.clientHeight >= scroller.scrollHeight - 2;
        if (atEnd) {
          highlight(entries[entries.length - 1]?.button);
          return;
        }
        for (const { heading, button } of entries) {
          if (heading.getBoundingClientRect().top <= nearTop) active = button;
        }
        highlight(active);
      }
      let queued = false;
      const scheduleOutline = () => {
        if (queued) return;
        queued = true;
        win.requestAnimationFrame(() => { queued = false; updateCurrentHeading(); });
      };
      doc.addEventListener('scroll', scheduleOutline, { capture: true, passive: true });
      win.addEventListener('resize', scheduleOutline);
      updateCurrentHeading();
      const active = doc.querySelector<HTMLElement>('[data-lec-page-target="' + selected + '"]');
      if (active) select(active);
      doc.addEventListener('click', (event) => {
        const clicked = event.target as Element | null;
        const element = clicked?.closest<HTMLElement>('[data-lec-page-target]');
        if (element || clicked?.closest('a,button,form')) event.preventDefault();
        if (element && !saving) select(element);
      });
      doc.addEventListener('dblclick', () => properties.querySelector('textarea')?.focus());
    };
  }

  async function savePage(): Promise<void> {
    if (saving || !ws.writable || source === saved) return;
    saving = true;
    save.disabled = true;
    close.disabled = true;
    try {
      if (await ws.readText(path) !== saved) throw new Error('文件已被其他程序修改，请关闭后重新打开。');
      await ws.writeText(path, source);
      saved = source;
      status.textContent = '已保存';
    } catch (error) {
      status.textContent = error instanceof Error ? error.message : '保存失败';
    } finally {
      saving = false;
      save.disabled = source === saved;
      close.disabled = false;
    }
  }
  save.onclick = () => void savePage();
  const dismiss = () => {
    if (!saving && (source === saved || window.confirm('放弃未保存的修改？'))) dialog.close();
  };
  close.onclick = dismiss;
  dialog.oncancel = (event) => { event.preventDefault(); dismiss(); };
  dialog.onclose = () => {
    narrow.removeEventListener('change', updateOutlineLayout);
    dialog.remove();
    const url = new URL(location.href);
    url.searchParams.delete('deck');
    location.assign(url);
  };
  function handleSaveShortcut(event: KeyboardEvent): void {
    if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 's') {
      event.preventDefault();
      void savePage();
    }
  };
  dialog.onkeydown = handleSaveShortcut;
  document.body.append(dialog);
  dialog.showModal();
  render();
}
