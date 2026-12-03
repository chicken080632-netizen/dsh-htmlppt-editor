# HTML PPT editor (dsh-htmlppt-editor)

Adds a sidebar entry that drives the Lectern visual editor for HTML slide decks: pick a folder, list the decks in it, start a server bound to `127.0.0.1`, and edit slides in a browser tab where `Ctrl+S` writes back into the same file.

## What it does

- Sidebar icon `Deck editor` (order 7); selecting it opens the panel.
- The panel has three groups: choose a folder, scan for decks, start or stop the editor server. "Edit in browser" opens `http://127.0.0.1:<port>/?ws=local&deck=<relative path>`.
- No path typing required: "Choose folder…" opens the native folder picker and scans the choice immediately; "Type the path instead" switches back to a text field.
- The port is the first free one from 8765 upward. On a successful start the folder and port are remembered in `~/.dsh/dsh-htmlppt-editor.json` (the older `dsh-lectern-panel.json` / `lectern.json` are still read).
- The spawned lectern process is stopped when this plugin is turned off or DSH exits, so it cannot keep writing to your decks.

## Where the editor comes from

**No separate install, and nothing is pulled from npm.** The editor's **full upstream source** and its
**build output** both ship inside this package under `editor/`: `editor/src` (TypeScript), `editor/cli`
(the local editor server), `editor/dist` (the build the server actually loads). The host half starts that
bundled copy, whether or not `lectern-editor` happens to be installed on the machine.

Lookup order for `cli/index.js`: `entry` from `~/.dsh/dsh-htmlppt-editor.json` (manual), then this package's
`editor/cli/index.js`, then a global `%APPDATA%\npm\node_modules\lectern-editor`,
`%LOCALAPPDATA%\npm\node_modules\lectern-editor`, `~/.npm-global/lib/node_modules/…`, `/usr/local/lib/…`,
`/opt/homebrew/lib/…` (fallback only, rarely used).

To change the editor itself, edit `editor/src` and run `cd editor && npm ci && npm run build` to regenerate
`editor/dist`. Details in `editor/UPSTREAM.md` inside the package.

## Pick the right folder

Choose the folder **one level above** the deck. Many HTML decks keep `vendor/` and `assets/` next to the deck folder and reference them as `../vendor/...`; pointing this panel at the deck folder itself makes those stylesheets 404 and the page renders as unstyled text.

## What saves, what does not

- Saved: text, images, size, position, stacking, grouping, inserting and deleting elements. Only the slides you touched are rewritten; the rest is copied byte for byte.
- In the quiet room (press `Q`, or load with `&panels=off`) a format dock sits at the top of the canvas (the panelled room leaves this to the inspector): selected words get typography (font, size, weight, italic, colour, line height, letter spacing, alignment), a selected element gets its own properties (width, height, radius, padding, fill, text colour, border, opacity). `Ctrl+S` writes either back into the source.
- The toolbar's animation button opens the animation room: the canvas on the left, this slide's animations listed on the right in playback order — the deck's own `data-anim` marks, reveal's `fragment`, and CSS `animation` on an element — each row selecting its element and replaying it once, `Play slide` for the whole page. The canvas takes no clicks in there: that room is for motion only.
- While you edit, those animations are held still (CSS through `lec-no-anim`, script-driven ones cancelled), so slides arrive in their finished state — which is also why switching slides is fast. Animation plays only in the animation room and in Present.
- Not saved: anything the deck's own runtime script generates (nav arrows, page numbers, the `is-active` state). Those do not exist in the file, so editing them leaves nothing behind.
- The editor is Lectern's own page on its own port and does not use DSH theme tokens; DSH only starts, stops, and opens it.
- **Open in another browser**: the picker in card 3 hands the same `127.0.0.1` URL to Edge or Chrome by launching it directly. Chrome drops frames on decks with a WebGL backdrop; the same file is smooth in Edge.
