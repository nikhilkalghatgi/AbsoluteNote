# AbsoluteNote

A lightweight, Obsidian-compatible Markdown notes app for Windows (Tauri 2 + React + TipTap).
Your notes are plain `.md` files in a folder you choose (the *vault*). Obsidian can open the same
folder at the same time; OneDrive (or anything else) can sync it.

## Install

Run `src-tauri/target/release/bundle/msi/AbsoluteNote_<version>_x64_en-US.msi`, then start
**AbsoluteNote** from the Start menu. On first run it asks for the vault folder; change it later
from the sidebar.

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
cd src-tauri && cargo test               # fs / search / link-rewrite tests
node scripts/md-roundtrip.mjs            # Markdown load→save round-trip cases
node scripts/md-roundtrip.mjs <folder>   # round-trip every note in a folder (read-only)
```

## Features

- Folder tree: create, rename (F2 / right-click), drag-and-drop move, delete (to `<vault>/.trash/`), live refresh on external changes.
- Editor: bold, italic, strikethrough, text colour, highlight, H1–H3, bullet/numbered/check lists,
  GFM tables, images (paste, drop, toolbar), code blocks with highlighting, links.
- Autosave (500 ms after typing, and on tab switch, window blur, close). No Save button.
- External edits reload silently; if you also had unsaved edits, yours are kept as
  `<name> (conflict yyyy-MM-dd HHmm).md`.
- Tabs with session restore (tabs, cursor, scroll, expanded folders, sidebar width).
- Quick open (`Ctrl+P`) and full-text search (`Ctrl+Shift+F`) across the vault.
- Wiki-links `[[Note]]` / `[[Note|alias]]`: `[[` autocompletes, Ctrl+click opens (creates if missing),
  renaming or moving notes/folders offers to rewrite links in other notes.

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
| `F2` | Rename |
| `Delete` | Delete selected tree item (moves to `.trash`) |
| Ctrl+click | Open a wiki-link |

## File format (Obsidian-compatible)

- CommonMark + GFM tables, `==highlight==`, `<span style="color:#RRGGBB">text</span>`, `[[wiki-links]]`.
- Images are saved to `<vault>/assets/` and written as `![](assets/<file>)`; `![[file.png]]` embeds are read and kept.
- YAML frontmatter and syntax the editor doesn't understand (callouts, Dataview, math, footnotes, HTML)
  are preserved verbatim. CRLF/LF line endings are kept.
- Dot-folders (`.obsidian`, `.trash`, `.git`) and the top-level `assets/` folder are hidden in the tree.

App data (settings, session, search index) lives in `%APPDATA%\dev.notemaker.desktop\`, never in the vault.

## Known limitations

- Undo history is per open note and is reset when you switch tabs.
- A list mixing plain items and checkboxes is saved as two adjacent lists.
- Search ignores accents, but the jump-to-match highlight needs the exact spelling.
- A mark spanning a wiki-link is saved split around it (`**a** **[[x]]**`) — same rendering in Obsidian.
- Wiki-link rewriting after rename/move is offered, not automatic; links inside code are never touched.
