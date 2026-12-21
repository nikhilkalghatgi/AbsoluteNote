# CLAUDE.md — Notes App

Personal, lightweight Obsidian-style notes app. Single user. Read this whole file at session start.

## Working rules (Claude Code)

- The user is on the **Claude Pro plan**. Be token-efficient:
  - Implement **only the phase the user names**. Don't start the next one.
  - Read only files relevant to the current task. Don't re-read files you just wrote.
  - Keep explanations short: what changed, how to test, known gaps. No long summaries.
  - Ask before adding any dependency not listed in **Stack**.
- The user is an experienced C++/CV engineer: no beginner explanations.
- After finishing a phase: run the app/build, fix compile errors, then list how to test manually.
- When asked to commit: `git add -A && git commit -m "Phase N: <short description>"`.
- Never write inside the vault except through the app's storage layer. Never delete user notes in tests — use a temp folder.

## Scope constraints (current)

- **Build phase by phase.** Phases 1–9 below = Windows desktop MVP. iPhone (web app via OneDrive) is a later phase — don't build it now, but keep the frontend free of Windows-only assumptions (all disk access goes through the StorageAdapter).
- **Light mode only.** No theme switching, no dark styles. Use CSS variables so dark mode can be added later.
- No cloud sync code. The vault lives in a OneDrive folder; OneDrive handles sync.

## Stack

| Layer | Choice |
|---|---|
| Shell | Tauri 2 (+ plugin-updater, plugin-process for auto-update) |
| Frontend | React 18 + TypeScript + Vite |
| Styling | Tailwind CSS + CSS variables (`src/styles/theme.css`) |
| Editor | TipTap (StarterKit, Table, Image, Color, TextStyle, Highlight, CodeBlockLowlight, Link, Placeholder) + a TipTap Markdown extension for load/save |
| Tree | react-arborist |
| State | zustand |
| Fuzzy find | fuse.js |
| Backend | Rust: `notify` (file watching), `rusqlite` with `bundled` feature (FTS5), `serde`, `walkdir` |

## Storage format (Obsidian-compatible — critical)

The vault is a plain folder. The app must produce files that open correctly in Obsidian, and must open files Obsidian wrote.

- One note = one `.md` file. Folder tree on disk = tree in the app. Top-level folders are "workspaces".
- Markdown = CommonMark + GFM tables + these extensions:
  - Highlight: `==text==`
  - Text colour: inline HTML `<span style="color:#RRGGBB">text</span>`
  - Wiki-links: `[[Note Name]]`, `[[Note Name|alias]]`
  - Images: write `![](assets/<file>)` relative to vault root; **read** both that and `![[file.png]]` (embeds are saved back in `![[...]]` form)
  - Code blocks: fenced with language tag (```cpp)
- Tables: GFM only (no merged cells; each row one line) — required for Obsidian compatibility. Multi-line cells, lists and headings inside a cell are written as inline HTML on the row line (`a<br>b`, `<ul><li>…</li></ul>`, `<h2>…</h2>`), which Obsidian renders. Column/row sizes: `<!-- table-size … -->` comment above the table.
- Preserve YAML frontmatter (`---` block) and any unknown syntax verbatim (callouts, Dataview). Never drop content the editor doesn't understand.
- Pasted images → `<vault>/assets/<yyyyMMdd-HHmmss>-<rand>.png` (visible folder: Obsidian ignores dot-folders; hidden in our tree).
- Ignore dotfolders in the tree (`.obsidian`, `.trash`, `.git`) and the top-level `assets/` folder.
- Delete = move to `<vault>/.trash/` (Obsidian convention), never hard delete.

## Architecture

```
src/
  app/            App shell, layout, keyboard shortcuts
  components/     Sidebar/Tree, Toolbar, Tabs, Editor, QuickOpen, SearchPanel
  editor/         TipTap setup, markdown serialize/parse, custom extensions (highlight, wikilink)
  storage/        StorageAdapter interface + TauriFsAdapter
  state/          zustand stores (vault, tabs, session)
  styles/         theme.css (CSS variables, light only)
src-tauri/src/
  fs.rs           list tree, read, write (atomic: temp file + rename), move, trash
  watch.rs        notify watcher → emit "vault-changed" events
  search.rs       SQLite FTS5 index (stored in app data dir, NOT in the vault)
  settings.rs     settings.json in app data dir (vault path, session state)
```

### StorageAdapter (frontend calls ONLY this — an iPhone/OneDrive adapter comes later)

```ts
interface StorageAdapter {
  listTree(): Promise<TreeNode[]>;
  readNote(path: string): Promise<string>;
  writeNote(path: string, content: string): Promise<void>;
  createNote(dir: string, name: string): Promise<string>;
  createFolder(dir: string, name: string): Promise<string>;
  rename(path: string, newName: string): Promise<string>;
  move(path: string, newDir: string): Promise<string>;
  trash(path: string): Promise<void>;
  saveAsset(bytes: Uint8Array, ext: string): Promise<string>; // returns vault-relative path
  onExternalChange(cb: (paths: string[]) => void): () => void;
}
```

Paths are vault-relative with `/` separators everywhere in the frontend; Rust converts to Windows paths.

## Behaviour requirements

- **Autosave:** debounce 500 ms after last edit; also save on tab switch, window blur, and app close. No Save button. Atomic writes.
- **External edits** (Obsidian/OneDrive changed a file): if the note is open with no unsaved edits → reload silently. If it has unsaved edits → keep both: save ours as `<name> (conflict yyyy-MM-dd HHmm).md` and notify.
- **Session restore:** open tabs, active tab, scroll and cursor position, expanded tree folders, sidebar width.
- **Performance:** cold start < 1.5 s; tree for 5,000 notes renders without lag; search results < 100 ms.

## UI (light mode only)

- Layout: collapsible toolbar (top) · resizable sidebar with tree (left) · tabs + editor (right).
- Clean and minimal, like VS Code light / Obsidian default light. System font for UI; readable serif or sans for notes (configurable later).
- Toolbar (collapsible, toggle with a chevron): Bold, Italic, Strikethrough (no Underline — Markdown has none), Text colour (8-colour palette), Highlight, H1–H3, Bullet list, Numbered list, Checklist, Table (insert + row/col add/delete), Image, Code block, Link.
- Shortcuts: `Ctrl+N` new note · `Ctrl+P` quick-open · `Ctrl+Shift+F` search · `Ctrl+B/I` · `Ctrl+W` close tab · `Ctrl+Tab` next tab · `Ctrl+\` toggle sidebar · `F2` rename.

## Build phases (implement ONE per session)

Each phase must end with the app compiling and running (`npm run tauri dev`).

1. **Phase 1 — Scaffold** — Tauri 2 + React + TS + Vite + Tailwind. Layout skeleton (toolbar placeholder, sidebar, editor area). `settings.rs` + first-run folder picker for the vault path. `StorageAdapter` interface + `TauriFsAdapter` with `listTree` + `readNote`. Sidebar shows the vault's folders/files (read-only list is fine).
   *Done when:* app opens, asks for the vault once, remembers it, shows the tree.
2. **Phase 2 — Folder tree** — react-arborist tree: expand/collapse, create note/folder, rename (F2/right-click; no double-click rename), drag-and-drop move, trash, right-click context menu. File watcher refreshes the tree on external changes.
   *Done when:* all tree operations work and changes made in Explorer/Obsidian appear live.
3. **Phase 3 — Editor + autosave** — TipTap with StarterKit. Load/save Markdown via the storage adapter. Autosave rules. Conflict rule. Session restore (single editor, no tabs yet).
   *Done when:* edits persist without saving; a note edited here opens unchanged in Obsidian, and vice versa.
4. **Phase 4 — Toolbar 1** — collapsible toolbar; bold/italic/strike, headings, lists, checklist, text colour (span), highlight (`==`), code blocks with lowlight (cpp, python, ts, json, bash), links. Round-trip tests for each mark.
   *Done when:* every format survives save → reopen → open in Obsidian.
5. **Phase 5 — Toolbar 2** — GFM tables (insert, add/remove rows/cols, Tab to move between cells), images (paste from clipboard, drag-drop file, toolbar insert) saved to `assets/`, read `![[img]]` embeds.
   *Done when:* tables and images round-trip and render in Obsidian.
6. **Phase 6 — Tabs + quick-open** — tab bar (open, close, reorder, dirty indicator), session restores all tabs. `Ctrl+P` fuzzy finder over note names (fuse.js).
   *Done when:* tab state survives restart; Ctrl+P opens any note in < 3 keystrokes typically.
7. **Phase 7 — Search** — `search.rs` FTS5 index built on startup (incremental via watcher). `Ctrl+Shift+F` panel: results with snippet + match highlight, click opens note at match.
   *Done when:* searches across all workspaces return < 100 ms.
8. **Phase 8 — Wiki-links** — custom TipTap node/mark for `[[...]]`: renders as link, Ctrl+click opens target (create if missing), `[[` triggers autocomplete of note names. Renames update links in other notes (ask first).
   *Done when:* links work and survive round-trip in Obsidian.
9. **Phase 9 — Ship** — fix known bugs list, app icon, `tauri build` → `.msi` installer, README.
   *Done when:* installer installs, app runs from Start menu, vault and session restore work.

## Out of scope (for now)

Dark mode · iPhone/mobile (later phase) · macOS/Linux · sync code · backlinks · tags panel · graph view · callout rendering · PDF export · .docx import · plugins.

## Commands

```
npm install
npm run tauri dev      # run in dev
npm run tauri build    # produce installer
```

## Progress log

Append one line per completed phase: `- Phase N: done (yyyy-mm-dd) — notes`.

- Phase 1: done (2026-12-21) — scaffold, first-run vault picker (plugin-dialog added), tree read-only; dev vault at ./dev-vault
- Phase 2: done (2026-12-21) — react-arborist tree, create/rename/move/trash, context menu, notify watcher; Delete key trashes (Backspace does not)
- Phase 3: done (2026-12-21) — TipTap 3 + @tiptap/markdown, autosave (500ms + blur/switch/close, compare-and-swap writes), conflict copies, session restore, raw passthrough for unsupported syntax (src/editor/rawMarkdown.ts), round-trip script scripts/md-roundtrip.mjs
- Phase 4: done (2026-12-22) — collapsible toolbar, colour spans, ==highlight==, lowlight code blocks (cpp/python/ts/json/bash), links; SVG toolbar icons (src/components/icons.tsx)
- Phase 5: done (2026-12-22) — GFM tables (compact serializer, single-line cells), images to visible assets/, ![[embed]] read + kept on save, paste/drop/toolbar insert
- Phase 6: done (2026-12-22) — tabs (reorder, dirty dot, middle-click), session restores tabs/views, Ctrl+P fuse over notes with recents first
- Phase 7: done (2026-12-22) — FTS5 index in app data dir (bm25, title x5), incremental via watcher, sidebar search panel with snippets, jump to match
- Phase 8: done (2026-12-22) — wikiLink atom node, [[ autocomplete, Ctrl+click open/create, rename → links.rs rewrite after confirm
