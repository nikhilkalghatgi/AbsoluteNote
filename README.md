# AbsoluteNote

A lightweight, Obsidian-compatible Markdown notes app for Windows (Tauri 2 + React + TipTap; diagrams via Excalidraw).
Your notes are plain `.md` files in a folder you choose (the *vault*). Obsidian can open the same
folder at the same time; OneDrive (or anything else) can sync it.

## Install

Run `AbsoluteNote_<version>_x64_en-US.msi` (project root after a release build), then start
**AbsoluteNote** from the Start menu. On first run it asks for the vault folder; change it later
in **Settings ▸ Select vault folder…**.

**Updating:** close the app and run a newer `.msi` — it upgrades in place (vault and settings are kept).
Once releases are published (see below), installed copies update themselves.

## Build from source

Prerequisites (see `SETUP.md`): Node 20+, Rust (stable, MSVC), WebView2 (preinstalled on Windows 11).

```
npm install
npm run tauri dev      # dev build with hot reload (vault defaults to ./dev-vault)
npm run tauri build    # release build + .msi installer
```

Checks:

```
npx tsc --noEmit                         # types
cd src-tauri && cargo test               # fs / search / link-rewrite / clipper tests
node scripts/md-roundtrip.mjs            # Markdown load→save round-trip cases
node scripts/md-roundtrip.mjs <folder>   # round-trip every note in a folder (read-only)
```

## Features

**Left panel**
- **Files** with three workspaces — *General*, *Learning*, *Job* (top-level vault folders), switched in the header.
  Confluence-style pages: a folder `X` holding `X.md` is one row; `+` on a row adds a child page.
  Create, rename (F2 / right-click), drag-and-drop move and manual order (also *Move up/down*),
  delete (to `<vault>/.trash/`), collapse / collapse all, live refresh on external changes.
- **Notepad**: quick untitled notes (`Ctrl+N`), starting as an empty checklist. Drag one onto Files to file it.
- **Saved**: pages from the web clipper, grouped by site. Same right-click menu as Files (minus *New*);
  notes can be dragged into Files.
- **Undo move** in any right-click menu reverts the last move.
- **Recent**: last opened notes.

**Editor**
- Bold, italic, strikethrough, text colour, highlight, H1–H3, bullet / numbered / check lists, images
  (paste, drop, toolbar), code blocks with highlighting, links, line numbers, font style and size.
- Lists: the list button on a list line turns it back into normal text; `- ` / `1. ` at the start of an item
  (or Shift+Enter, then the button) makes a sub-list. Nested levels use ○ ■ / a. i. markers.
- **Tables**: open at ⅓ page width; drag column borders and row borders to resize (only that column/row
  changes; double-click a row border to reset). Hover `+` inserts a row/column between existing ones.
  Right-click: *Insert ▸ Row / Column*, *Resize ▸ All rows / All columns*, *Delete ▸ Row / Column / Table*.
  Cells can hold several lines, headings and lists (Enter = new line, Alt+Enter = next row).
- **Status** lozenges (`/status`): To do, In progress, Done, On hold, Blocked, In review — right-click one to change it.
- **Dates**: `//` or *Insert ▸ Date* writes today as `dd-mm-yyyy`; every such date gets a calendar icon to pick another.
- **Diagrams** (toolbar / `/diagram`): Excalidraw editor without grid — shapes, connectors, text, colours.
  Shown as a picture in the note; double-click to edit.
- `/` menu for blocks; faint shortcut list behind the **i** button at the editor's top right.
- Note links `[[Note]]` / `[[Note|alias]]`: `[[` autocompletes, click opens in a new tab (creates if missing);
  renaming or moving notes/folders offers to rewrite links in other notes.

**Everything else**
- Autosave (500 ms after typing, and on tab switch, window blur, close). No Save button.
- External edits reload silently; if you also had unsaved edits, yours are kept as
  `<name> (conflict yyyy-MM-dd HHmm).md`.
- Tabs with back / forward history and session restore (tabs, cursor, scroll, expanded folders, sidebar width).
- Quick open (`Ctrl+P`) and full-text search (`Ctrl+Shift+F`) across the vault.

## Shortcuts

| Key | Action |
|---|---|
| `Ctrl+N` | New note |
| `Ctrl+P` | Quick open |
| `Ctrl+Shift+F` | Search |
| `Ctrl+B` / `Ctrl+I` | Bold / italic |
| `Ctrl+W` | Close tab |
| `Ctrl+Tab` / `Ctrl+Shift+Tab` | Next / previous tab |
| `Ctrl+\` | Toggle sidebar |
| `Ctrl+T` | Show/hide formatting toolbar |
| `Alt+←` / `Alt+→` | Back / forward |
| `F2` | Rename |
| `Delete` | Delete selected tree item (moves to `.trash`) |
| `//` | Insert today's date |
| `/` | Block menu (table, diagram, status, date, …) |
| `Alt+Enter` | Next table row (Enter = new line in the cell) |
| Click | Open a note link |

## File format (Obsidian-compatible)

- CommonMark + GFM tables, `==highlight==`, `<span style="color:#RRGGBB">text</span>`, `[[wiki-links]]`.
- Images are saved to `<vault>/assets/` and written as `![](assets/<file>)`; `![[file.png]]` embeds are read and kept.
- YAML frontmatter and syntax the editor doesn't understand (callouts, Dataview, math, footnotes, HTML)
  are preserved verbatim. CRLF/LF line endings are kept.
- Dot-folders (`.obsidian`, `.trash`, `.git`) and the top-level `assets/` folder are hidden in the tree.
- Tables stay GFM (one line per row). Rich cells use inline HTML Obsidian renders (`a<br>b`, `<ul><li>…</li></ul>`,
  `<h2>…</h2>`); dragged sizes go in a hidden comment above the table: `<!-- table-size cols=120,,80 rows=,40 -->`.
- Status: `<span class="status" style="background:…;color:…">DONE</span>` (coloured in Obsidian too).
- Diagrams: a ```` ```diagram ```` block holding the Excalidraw scene as JSON — **app-only**, Obsidian shows the raw block.
- Manual tree order is kept in `<vault>/.notemaker/order.json`.

App data (settings, session, search index) lives in `%APPDATA%\dev.notemaker.desktop\`, never in the vault.

## Known limitations

- Undo history is per open note and is reset when you switch tabs.
- A list mixing plain items and checkboxes is saved as two adjacent lists.
- Search ignores accents, but the jump-to-match highlight needs the exact spelling.
- A mark spanning a wiki-link is saved split around it (`**a** **[[x]]**`) — same rendering in Obsidian.
- Wiki-link rewriting after rename/move is offered, not automatic; links inside code are never touched.
- Checklists can't go inside table cells (no table syntax Obsidian renders for them).
- Column/row sizes and diagrams are app features: Obsidian ignores the sizes and shows diagrams as raw JSON.
- Images pasted into a diagram are stored inside the note, which makes it larger.
- *Undo move* covers only the most recent move, and puts the note at the end of its old folder's manual order.
- Status lozenges offer only the six presets (no custom text yet).

## Web clipper

`extension/` is a Chrome/Edge extension that saves pages, selections and links into `Saved/<Site>/` in the vault,
even when the app is closed (the app's exe doubles as the browser's native-messaging host). See
[extension/README.md](extension/README.md).

Setup: install and start the app once (registers the host), then in `chrome://extensions` turn on
*Developer mode* → **Load unpacked** → select `extension/` (Chrome requires Developer mode for unpacked extensions).

Security:
- Only the pinned extension ID can start the host; it accepts only `ping` / `save` and writes only inside `Saved/`.
- File names are sanitised and messages over 16 MB are rejected.
- The extension reads a page only when you click it (`activeTab`).
- Remote images are downloaded into `assets/` when clipping, so saved notes never load from the web. Downloads
  use Windows' `curl.exe`, http(s) only, max 40 images × 10 MB, and are kept only if the bytes are a real image;
  anything else becomes a plain link.

## Releasing (auto-update)

Installed copies check `https://github.com/nikhilkalghatgi/AbsoluteNote-releases/releases/latest/download/latest.json`
shortly after start and offer **Update and restart** when a newer signed version exists.

1. Bump `version` in `src-tauri/tauri.conf.json`, `package.json` and `src-tauri/Cargo.toml`.
2. `powershell -ExecutionPolicy Bypass -File scripts\release.ps1 -Notes "What changed"` — builds, signs, and
   writes `AbsoluteNote_<version>_x64_en-US.msi` + `latest.json` to the project root (git-ignored).
3. In the public releases repo, create a release tagged `v<version>` and upload **both** files.

The signing key lives in `%USERPROFILE%\.tauri\absolutenote-updater.key` (never commit it; back it up —
without it installed copies can no longer be updated).
