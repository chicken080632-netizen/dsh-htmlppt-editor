# Third-party notices

`editor/` in this package is the **complete upstream source of the Lectern
editor plus its local build output**, copied into this repository verbatim (a
single `.gitignore` line was changed so `dist/` is tracked). The plugin does not
install `lectern-editor` from npm and needs no global install: it launches
`editor/cli/index.js` and serves `editor/dist/`.

| | |
| --- | --- |
| Upstream | https://github.com/calumhrmurray/lectern |
| Version | `lectern-editor@2.4.0` |
| Commit copied | `3c8281622483789e2644daafbc2d2a466aa7b2c2` (2026-11-17) |
| Author | Calum Murray |
| License | MIT — original text at [`editor/LICENSE`](editor/LICENSE) |

See [`editor/UPSTREAM.md`](editor/UPSTREAM.md) for the directory map and the
build/update workflow.

## What is inside

| Path | Content |
| --- | --- |
| `editor/src/` | the editor's TypeScript source (`app/ deck/ stage/ ui/ workspace/`) |
| `editor/cli/` | the local editor server: serves `dist/`, writes edits back to the deck file |
| `editor/dist/` | built front end (`index.html`, `assets/index-*.js` + sourcemap, `Lectern.html` single-file build) |
| `editor/dist/reveal/` | reveal.js and KaTeX copies shipped with Lectern, plus theme fonts |
| `editor/test/` | upstream unit and end-to-end tests |

## Bundled libraries inside `editor/dist`

Each keeps its own license file in place:

- **reveal.js** — MIT, `editor/dist/reveal/LICENSE`
- **KaTeX** — MIT, `editor/dist/reveal/katex/LICENSE`
- **Fonts** (Source Sans Pro, League Gothic) — SIL Open Font License,
  `editor/dist/reveal/dist/theme/fonts/*/LICENSE`

## Working on the editor

`editor/dist/assets/index-*.js` is a minified Vite build (a `.map` ships next to
it, so browser devtools still show the original modules). Real changes belong in
`editor/src` — `cd editor && npm ci && npm run build` regenerates `dist/`, which
is what the plugin actually serves.
