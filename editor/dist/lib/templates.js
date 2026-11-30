// src/deck/html.ts
function escapeHtml(s) {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

// src/deck/themes.ts
var SHARED = `
/* ---- shared vocabulary ---- */
.reveal .slides { text-align: left; }
.reveal .slides section { padding: 24px 40px; box-sizing: border-box; }
.reveal h1, .reveal h2, .reveal h3 { text-transform: none; letter-spacing: -0.01em; }
.reveal h1 { font-size: 2.4em; line-height: 1.06; margin: 0; }
.reveal h2 { font-size: 1.4em; line-height: 1.12; margin: 0 0 0.6em; }
.reveal h3 { font-size: 1.05em; margin: 0 0 0.4em; }
.reveal p, .reveal li { font-size: 0.72em; line-height: 1.5; }
.reveal ul, .reveal ol { margin: 0.2em 0 0.2em 1em; }
.reveal li { margin: 0.35em 0; }
.reveal strong { font-weight: 650; }
.reveal em { font-style: italic; }
.reveal a { color: var(--accent); }
.reveal .kicker { font-size: 0.42em; text-transform: uppercase; letter-spacing: 0.22em; font-weight: 600; margin: 0 0 14px; }
.reveal .caption { font-size: 0.46em; text-align: center; margin-top: 8px; }
.reveal .cite { position: absolute; left: 40px; right: 40px; bottom: 18px; font-size: 0.46em; margin: 0; }
.reveal .cols { display: flex; gap: 40px; align-items: flex-start; }
.reveal .col { flex: 1; min-width: 0; }
.reveal .card { border-radius: 12px; padding: 18px 22px; }
.reveal .card p, .reveal .card li { font-size: 0.62em; }
.reveal table { font-size: 0.56em; border-collapse: collapse; width: 100%; margin: 10px 0; }
.reveal table th { text-align: left; font-weight: 600; padding: 7px 10px; font-size: 0.85em; letter-spacing: 0.06em; text-transform: uppercase; }
.reveal table td { padding: 7px 10px; vertical-align: top; }
.reveal img.fig { max-width: 100%; display: block; margin: 6px auto; border-radius: 6px; }
.reveal .meta { font-size: 0.58em; line-height: 1.7; }
.reveal .big { font-size: 1.9em; line-height: 1.16; max-width: 22ch; }
.reveal section.title-slide { padding-top: 140px; }
.reveal section.title-slide h1 { max-width: 20ch; }
.reveal section.title-slide .sub { font-size: 0.95em; margin-top: 0.5em; }
.reveal section.title-slide .meta { margin-top: 2em; }
.reveal section.break { padding-top: 180px; }
.reveal section.break .sub { font-size: 0.72em; margin-top: 0.8em; }
`;
var DECK_THEMES = [
  {
    id: "paper",
    name: "Paper",
    description: "Warm off-white, serif headings, amber and indigo accents.",
    swatch: ["#f5f2ea", "#1d1f24", "#a34823"],
    css: `/* Paper \u2014 warm paper, serif headings. Edit freely; the editor exposes these classes as toggles. */
:root {
  --paper: #f5f2ea; --paper-2: #ebe6d9; --ink: #1d1f24; --ink-soft: #5a6070; --rule: #d8d2c4;
  --accent: #a34823; --accent-2: #2b4a8b;
  --serif: "Iowan Old Style", "Palatino Linotype", Palatino, Georgia, serif;
  --sans: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif;
  --mono: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
}
${SHARED}
/* ---- Paper ---- */
.reveal-viewport { background: var(--paper); }
.reveal { font-family: var(--sans); font-size: 30px; color: var(--ink); }
.reveal h1, .reveal h2, .reveal h3 { font-family: var(--serif); font-weight: 600; color: var(--ink); }
.reveal .kicker { color: var(--accent); }
.reveal .accent { color: var(--accent); font-weight: 600; }
.reveal .accent-2 { color: var(--accent-2); font-weight: 600; }
.reveal .soft { color: var(--ink-soft); }
.reveal .caption, .reveal .cite { color: var(--ink-soft); }
.reveal .card { background: var(--paper-2); border: 1px solid var(--rule); }
.reveal img.fig { background: #fff; padding: 8px; box-shadow: 0 6px 26px rgba(0,0,0,.14); }
.reveal table th { color: var(--ink-soft); border-bottom: 2px solid var(--ink); }
.reveal table td { border-bottom: 1px solid var(--rule); }
.reveal .meta { color: var(--ink-soft); }
.reveal .big { font-family: var(--serif); }
.reveal section.title-slide .sub { font-family: var(--serif); font-style: italic; color: var(--ink-soft); }
.reveal section.break .sub { color: var(--ink-soft); }
`
  },
  {
    id: "ink",
    name: "Ink",
    description: "Dark slate background, bright text, teal accent \u2014 good for projectors in bright rooms.",
    swatch: ["#14181f", "#e9edf2", "#3dd6c4"],
    css: `/* Ink \u2014 dark deck. */
:root {
  --paper: #14181f; --paper-2: #1e242e; --ink: #e9edf2; --ink-soft: #9aa5b5; --rule: #2d3440;
  --accent: #3dd6c4; --accent-2: #f2b84b;
  --serif: "Iowan Old Style", "Palatino Linotype", Palatino, Georgia, serif;
  --sans: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif;
  --mono: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
}
${SHARED}
/* ---- Ink ---- */
.reveal-viewport { background: var(--paper); }
.reveal { font-family: var(--sans); font-size: 30px; color: var(--ink); }
.reveal h1, .reveal h2, .reveal h3 { font-family: var(--sans); font-weight: 700; color: #fff; }
.reveal .kicker { color: var(--accent); font-family: var(--mono); letter-spacing: 0.16em; }
.reveal .accent { color: var(--accent); font-weight: 600; }
.reveal .accent-2 { color: var(--accent-2); font-weight: 600; }
.reveal .soft { color: var(--ink-soft); }
.reveal .caption, .reveal .cite { color: var(--ink-soft); }
.reveal .card { background: var(--paper-2); border: 1px solid var(--rule); }
.reveal img.fig { background: #fff; padding: 6px; }
.reveal table th { color: var(--ink-soft); border-bottom: 2px solid var(--accent); }
.reveal table td { border-bottom: 1px solid var(--rule); }
.reveal .meta { color: var(--ink-soft); }
.reveal .big { color: #fff; }
.reveal section.title-slide .sub { color: var(--ink-soft); }
.reveal section.break .sub { color: var(--ink-soft); }
`
  },
  {
    id: "academic",
    name: "Academic",
    description: "Plain white, tight typography, one blue accent \u2014 for lectures and papers.",
    swatch: ["#ffffff", "#111318", "#1f5fbf"],
    css: `/* Academic \u2014 clean white. */
:root {
  --paper: #ffffff; --paper-2: #f3f5f8; --ink: #111318; --ink-soft: #596273; --rule: #d9dee6;
  --accent: #1f5fbf; --accent-2: #b03030;
  --serif: Georgia, "Times New Roman", Times, serif;
  --sans: "Helvetica Neue", Helvetica, Arial, "Segoe UI", Roboto, sans-serif;
  --mono: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
}
${SHARED}
/* ---- Academic ---- */
.reveal-viewport { background: var(--paper); }
.reveal { font-family: var(--sans); font-size: 30px; color: var(--ink); }
.reveal h1, .reveal h2, .reveal h3 { font-family: var(--sans); font-weight: 700; color: var(--ink); }
.reveal h2 { border-bottom: 2px solid var(--accent); padding-bottom: 0.2em; }
.reveal .kicker { color: var(--accent); }
.reveal .accent { color: var(--accent); font-weight: 600; }
.reveal .accent-2 { color: var(--accent-2); font-weight: 600; }
.reveal .soft { color: var(--ink-soft); }
.reveal .caption, .reveal .cite { color: var(--ink-soft); }
.reveal .card { background: var(--paper-2); border-left: 4px solid var(--accent); border-radius: 4px; }
.reveal img.fig { border: 1px solid var(--rule); }
.reveal table th { color: var(--ink); border-bottom: 2px solid var(--ink); }
.reveal table td { border-bottom: 1px solid var(--rule); }
.reveal .meta { color: var(--ink-soft); }
.reveal .big { color: var(--accent); }
.reveal section.title-slide h1 { border: 0; }
.reveal section.title-slide .sub { color: var(--ink-soft); }
.reveal section.break .sub { color: var(--ink-soft); }
`
  },
  {
    id: "aquarelle",
    name: "Aquarelle",
    description: "Blue watercolour washes on textured paper, soft serif headings.",
    swatch: ["#eef4f8", "#17303f", "#2f6f9f"],
    bodyPrefix: `<svg width="0" height="0" style="position:absolute" aria-hidden="true">
    <filter id="wc-edge"><feTurbulence type="fractalNoise" baseFrequency="0.014" numOctaves="3" seed="9" result="n"/><feDisplacementMap in="SourceGraphic" in2="n" scale="22" xChannelSelector="R" yChannelSelector="G"/></filter>
    <filter id="wc-grain"><feTurbulence type="fractalNoise" baseFrequency="0.9" numOctaves="2" seed="3"/><feColorMatrix values="0 0 0 0 0.1  0 0 0 0 0.2  0 0 0 0 0.3  0 0 0 0.10 0"/></filter>
  </svg>`,
    css: `/* Aquarelle \u2014 blue watercolour on paper. Washes are plain HTML elements with the .wash class. */
:root {
  --paper: #eef4f8; --paper-2: #e2ecf3; --ink: #17303f; --ink-soft: #4f6b7d; --rule: #c9d9e4;
  --accent: #2f6f9f; --accent-2: #9c5326; --wash: #3b7fb0; --wash-2: #8ec1e0; --wash-deep: #1d4f74;
  --serif: "Iowan Old Style", "Palatino Linotype", Palatino, "Book Antiqua", Georgia, serif;
  --sans: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif;
  --mono: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
}
${SHARED}
/* ---- Aquarelle ---- */
.reveal-viewport {
  background: var(--paper);
  background-image:
    radial-gradient(60% 40% at 8% 100%, rgba(59,127,176,.22), transparent 70%),
    radial-gradient(45% 35% at 96% 0%, rgba(142,193,224,.35), transparent 70%),
    radial-gradient(30% 25% at 70% 90%, rgba(29,79,116,.12), transparent 70%);
}
.reveal { font-family: var(--sans); font-size: 30px; color: var(--ink); }
.reveal h1, .reveal h2, .reveal h3 { font-family: var(--serif); font-weight: 600; color: var(--wash-deep); }
.reveal .kicker { color: var(--accent-2); }
.reveal .accent { color: var(--accent); font-weight: 600; }
.reveal .accent-2 { color: var(--accent-2); font-weight: 600; }
.reveal .soft { color: var(--ink-soft); }
.reveal .caption, .reveal .cite { color: var(--ink-soft); }
.reveal .card { background: rgba(255,255,255,.55); border: 1px solid rgba(201,217,228,.8); backdrop-filter: blur(2px); }
.reveal img.fig { background: #fff; padding: 8px; box-shadow: 0 10px 30px rgba(23,48,63,.15); }
.reveal table th { color: var(--ink-soft); border-bottom: 2px solid var(--accent); }
.reveal table td { border-bottom: 1px solid var(--rule); }
/* washes must not bleed outside the slide: the section fills the slide and clips what lies beyond its box.
   min-height (not height) so a slide with too much text still grows and the overflow stays visible. */
.reveal .slides > section { min-height: 100%; overflow: hidden; isolation: isolate; }
/* watercolour wash: a soft irregular blob, e.g. behind a title or as a decorative shape */
.reveal .wash { position: absolute; z-index: -1; border-radius: 45% 55% 50% 50% / 55% 45% 55% 45%; background: var(--wash); opacity: .28; filter: url(#wc-edge); pointer-events: none; }
.reveal .wash.light { background: var(--wash-2); opacity: .45; }
.reveal .wash.deep { background: var(--wash-deep); opacity: .22; }
.reveal .wash.warm { background: var(--accent-2); opacity: .22; }
.reveal .meta { color: var(--ink-soft); }
.reveal .big { font-family: var(--serif); color: var(--wash-deep); }
.reveal section.title-slide .sub { font-family: var(--serif); font-style: italic; color: var(--ink-soft); }
.reveal section.break .sub { color: var(--ink-soft); }
`
  }
];
function themeById(id) {
  return DECK_THEMES.find((t) => t.id === id) ?? DECK_THEMES[0];
}

// src/deck/templates.ts
var BLANK_IMAGE = "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='1' height='1'/%3E";
function blankLike(section) {
  let src = section;
  const subs = Array.from(src.children).filter((c) => c.tagName.toLowerCase() === "section");
  if (subs.length) src = subs[subs.length - 1];
  const el = src.cloneNode(true);
  for (const a of ["id", "data-section", "data-visibility"]) el.removeAttribute(a);
  for (const n of Array.from(el.querySelectorAll("[data-ai-note], img, video, iframe, object, svg, table, pre"))) n.remove();
  for (const a of Array.from(el.querySelectorAll("aside.notes"))) a.textContent = "";
  for (const t of Array.from(el.querySelectorAll("h1, h2, h3, h4, p, li, .kicker"))) {
    const tag = t.tagName.toLowerCase();
    const cls = t.classList;
    if (cls.contains("kicker")) t.textContent = "Kicker";
    else if (tag === "h1") t.textContent = "Title";
    else if (tag === "h2" || tag === "h3" || tag === "h4") t.textContent = "Heading";
    else if (tag === "li") t.textContent = "Point";
    else if (cls.contains("cite") || cls.contains("caption") || cls.contains("more")) t.remove();
    else t.textContent = "Text";
  }
  return el.outerHTML;
}
var SLIDE_LAYOUTS = [
  {
    id: "blank",
    name: "Blank",
    hint: "",
    html: () => `<section>
</section>`
  },
  {
    id: "title",
    name: "Title",
    hint: "Title + subtitle",
    html: () => `<section class="title-slide">
  <h1>Title</h1>
  <p class="sub">Subtitle</p>
</section>`
  },
  {
    id: "title-bullets",
    name: "Title & bullets",
    hint: "Heading + list",
    html: () => `<section>
  <h2>Heading</h2>
  <ul>
    <li>First point</li>
    <li>Second point</li>
    <li>Third point</li>
  </ul>
</section>`
  },
  {
    id: "title-text",
    name: "Title & text",
    hint: "Heading + paragraph",
    html: () => `<section>
  <h2>Heading</h2>
  <p>Text.</p>
</section>`
  },
  {
    id: "two-cols",
    name: "Two columns",
    hint: "Heading + two columns",
    html: () => `<section>
  <h2>Heading</h2>
  <div class="cols" style="display:flex;gap:40px;align-items:flex-start;">
    <div class="col" style="flex:1;min-width:0;">
      <ul>
        <li>Left</li>
      </ul>
    </div>
    <div class="col" style="flex:1;min-width:0;">
      <ul>
        <li>Right</li>
      </ul>
    </div>
  </div>
</section>`
  },
  {
    id: "section",
    name: "Section break",
    hint: "Big statement",
    html: () => `<section class="break">
  <p class="big">A statement.</p>
  <p class="sub">Supporting line.</p>
</section>`
  },
  {
    id: "image",
    name: "Heading & image",
    hint: "Heading + figure",
    html: () => `<section>
  <h2>Heading</h2>
  <img class="fig" src="${BLANK_IMAGE}" alt="" style="max-width:100%;max-height:70%;">
</section>`
  }
];
function boxStyle(b, extra = "") {
  const h = b.h !== void 0 ? `height:${Math.round(b.h)}px;` : "";
  return `position:absolute;left:${Math.round(b.x)}px;top:${Math.round(b.y)}px;width:${Math.round(b.w)}px;${h}${extra}`;
}
var ELEMENT_TEMPLATES = {
  text: {
    id: "text",
    name: "Text",
    html: (b) => `<p style="${boxStyle({ ...b, h: void 0 }, "margin:0;")}">Text</p>`
  },
  title: {
    id: "title",
    name: "Title",
    html: (b) => `<h2 style="${boxStyle({ ...b, h: void 0 }, "margin:0;")}">Title</h2>`
  },
  bullets: {
    id: "bullets",
    name: "Bullets",
    html: (b) => `<ul style="${boxStyle({ ...b, h: void 0 }, "margin:0;")}">
  <li>First point</li>
  <li>Second point</li>
</ul>`
  },
  image: {
    id: "image",
    name: "Image",
    html: (b) => `<img src="${BLANK_IMAGE}" alt="" style="${boxStyle({ ...b, h: void 0 })}">`
  },
  rect: {
    id: "rect",
    name: "Rectangle",
    html: (b) => `<div style="${boxStyle(b, "background:#4a7bd0;border-radius:4px;")}"></div>`
  },
  "rounded-rect": {
    id: "rounded-rect",
    name: "Rounded rectangle",
    html: (b) => `<div style="${boxStyle(b, "background:#4a7bd0;border-radius:24px;")}"></div>`
  },
  ellipse: {
    id: "ellipse",
    name: "Ellipse",
    html: (b) => `<div style="${boxStyle(b, "background:#4a7bd0;border-radius:50%;")}"></div>`
  },
  outline: {
    id: "outline",
    name: "Outlined box",
    html: (b) => `<div style="${boxStyle(b, "border:3px solid var(--ink,currentColor);border-radius:8px;")}"></div>`
  },
  line: {
    id: "line",
    name: "Line",
    html: (b) => lineSvg({ ...b, h: Math.max(b.h, 2) }, false)
  },
  arrow: {
    id: "arrow",
    name: "Arrow",
    html: (b) => lineSvg({ ...b, h: Math.max(b.h, 2) }, true)
  },
  callout: {
    id: "callout",
    name: "Callout",
    html: (b) => `<div style="${boxStyle(b, "background:var(--paper-2,#fff3c4);color:var(--ink,#333);border:2px solid var(--accent-2,#e0b400);border-radius:8px;padding:12px 16px;font-size:0.6em;")}">Note</div>`
  },
  table: {
    id: "table",
    name: "Table",
    html: (b) => `<table style="${boxStyle({ ...b, h: void 0 })}">
  <thead>
    <tr><th scope="col">Column</th><th scope="col">Column</th><th scope="col">Column</th></tr>
  </thead>
  <tbody>
    <tr><td>Cell</td><td>Cell</td><td>Cell</td></tr>
    <tr><td>Cell</td><td>Cell</td><td>Cell</td></tr>
  </tbody>
</table>`
  },
  code: {
    id: "code",
    name: "Code",
    html: (b) => `<pre style="${boxStyle({ ...b, h: void 0 })}"><code>// code</code></pre>`
  },
  equation: {
    id: "equation",
    name: "Equation",
    html: (b) => `<p class="eq" style="${boxStyle({ ...b, h: void 0 }, "margin:0;text-align:center;")}">\\[ E = mc^2 \\]</p>`
  },
  ainote: {
    id: "ainote",
    name: "Note for AI",
    html: (b) => `<div hidden data-ai-note style="${boxStyle({ ...b, h: void 0 })}"><p data-by="author"></p></div>`
  },
  iframe: {
    id: "iframe",
    name: "Web embed",
    html: (b) => `<iframe src="https://example.com" title="Web embed" style="${boxStyle(b, "border:0;")}"></iframe>`
  }
};
function lineSvg(b, arrow, opts = {}) {
  const color = opts.color ?? "currentColor";
  const sw = opts.width ?? 3;
  const w = Math.max(1, Math.round(b.w));
  const h = Math.max(1, Math.round(b.h));
  const y = Math.round(h / 2);
  const head = arrow ? `<polygon points="${w - 14},${y - 7} ${w},${y} ${w - 14},${y + 7}" fill="${color}"/>` : "";
  const lineEnd = arrow ? w - 12 : w;
  return `<svg data-shape="${arrow ? "arrow" : "line"}" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" style="${boxStyle({ ...b, w, h }, "overflow:visible;")}"><line x1="0" y1="${y}" x2="${lineEnd}" y2="${y}" stroke="${color}" stroke-width="${sw}" stroke-linecap="round"/>${head}</svg>`;
}
function updateLineSvg(svg) {
  const w = Math.max(1, Math.round(parseFloat(svg.style.width) || Number(svg.getAttribute("width")) || 100));
  const h = Math.max(1, Math.round(parseFloat(svg.style.height) || Number(svg.getAttribute("height")) || 2));
  const line = svg.querySelector("line");
  const poly = svg.querySelector("polygon");
  const color = line?.getAttribute("stroke") ?? "currentColor";
  const sw = line?.getAttribute("stroke-width") ?? "3";
  const y = Math.round(h / 2);
  svg.setAttribute("width", String(w));
  svg.setAttribute("height", String(h));
  svg.setAttribute("viewBox", `0 0 ${w} ${h}`);
  if (line) {
    line.setAttribute("y1", String(y));
    line.setAttribute("y2", String(y));
    line.setAttribute("x2", String(poly ? w - 12 : w));
    line.setAttribute("stroke-width", sw);
  }
  if (poly) {
    poly.setAttribute("points", `${w - 14},${y - 7} ${w},${y} ${w - 14},${y + 7}`);
    poly.setAttribute("fill", color);
  }
}
function starterDeckHtml(opts) {
  const title = escapeHtml(opts.title);
  const author = escapeHtml(opts.author ?? "");
  const lang = escapeHtml(opts.lang || "en");
  const r = opts.revealPath.replace(/\/$/, "");
  const theme = typeof opts.theme === "string" ? themeById(opts.theme) : opts.theme ?? themeById("paper");
  const prefix = theme.bodyPrefix ? "\n  " + theme.bodyPrefix : "";
  const katexLocal = /^[a-z]+:\/\//i.test(r) ? "" : `      katex: { local: '${r}/katex' },
`;
  const decoration = theme.id === "aquarelle" ? '\n        <div class="wash deep" style="left:-120px;top:40px;width:520px;height:400px;"></div>\n        <div class="wash light" style="left:800px;top:-60px;width:560px;height:480px;"></div>' : "";
  return `<!doctype html>
<html lang="${lang}">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>${title}</title>
  <link rel="stylesheet" href="${r}/dist/reset.css">
  <link rel="stylesheet" href="${r}/dist/reveal.css">
  <link rel="stylesheet" href="theme.css">
</head>
<body>${prefix}
  <div class="reveal">
    <div class="slides">

      <!-- 1 \xB7 title -->
      <section class="title-slide">${decoration}
        <h1>${title}</h1>
        <p class="sub">A subtitle</p>
        <p class="meta"><b>${author || "Your name"}</b><br>Occasion \xB7 Date</p>
      </section>

      <!-- 2 \xB7 first slide -->
      <section>
        <div class="kicker">Introduction</div>
        <h2>A heading that says one thing.</h2>
        <ul>
          <li>Double-click any text to edit it</li>
          <li>Drag things around; guides snap to the slide and to other objects</li>
          <li>Press <strong>\u2318S</strong> to save straight back into this HTML file</li>
        </ul>
        <aside class="notes">Speaker notes; put sources here.</aside>
      </section>

    </div>
  </div>

  <script src="${r}/dist/reveal.js"></script>
  <script src="${r}/plugin/math/math.js"></script>
  <script src="${r}/plugin/notes/notes.js"></script>
  <script>
    Reveal.initialize({
      width: ${opts.width}, height: ${opts.height}, margin: 0.04,
      center: false, hash: true, transition: 'none',
      controls: false, progress: true, slideNumber: 'c/t',
${katexLocal}      plugins: [ RevealMath.KaTeX, RevealNotes ],
    });
  </script>
</body>
</html>
`;
}
export {
  BLANK_IMAGE,
  DECK_THEMES,
  ELEMENT_TEMPLATES,
  SLIDE_LAYOUTS,
  blankLike,
  lineSvg,
  starterDeckHtml,
  themeById,
  updateLineSvg
};
