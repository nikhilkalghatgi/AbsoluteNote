import { create } from "zustand";
import { storage, type TreeNode, type VaultPath } from "../storage";
import { getSettings, setVaultPath, saveSession, type SessionData, type ViewState } from "../app/settings";
import { flushNow } from "../editor/autosave";
import { refreshAssets } from "../editor/assets";
import type { FontStyle } from "../app/formatOptions";

type Status = "loading" | "needs-vault" | "ready" | "error";

interface VaultState {
  status: Status;
  error: string | null;
  notice: string | null;
  vaultPath: string | null;
  tree: TreeNode[];
  expanded: Record<string, boolean>;
  selectedPath: VaultPath | null;
  /** Tree row that should enter rename mode once it appears. */
  pendingEdit: VaultPath | null;

  /** Open tabs, in display order. */
  tabs: VaultPath[];
  /** Active tab (the note in the editor). */
  openPath: VaultPath | null;
  /** Per-note cursor/scroll, for tab switches and session restore. */
  views: Record<VaultPath, ViewState>;
  /** Notes with unsaved edits (tab dirty dot). */
  dirty: Record<VaultPath, true>;
  /** Most recently opened first (quick-open default list). */
  recent: VaultPath[];
  /** Untitled notes that belong to no folder (the sidebar's Notepad section). */
  notepad: VaultPath[];

  sidebarWidth: number;
  sidebarHidden: boolean;
  sidebarMode: "tree" | "search";
  /** Newly created note whose editor should take focus once loaded. */
  focusNext: string | null;
  /** Editor history for the back/forward buttons. */
  navBack: VaultPath[];
  /** Manual tree order (persisted in the vault). */
  order: TreeOrder;
  navFwd: VaultPath[];
  /** Bumped to (re)focus the search box. */
  searchFocus: number;
  toolbarCollapsed: boolean;
  noteWidth: number;
  lineNumbers: boolean;
  /** Note text size in px. */
  fontSize: number;
  /** Note line height (unitless). */
  lineHeight: number;
  fontStyle: FontStyle;
  workspace: Workspace;
  /** Highlights panel under the editor expanded. */
  highlightsOpen: boolean;
  /** Editor shortcut hints (top-right "i") expanded. */
  hintsOpen: boolean;
  /** Right-click menu in the editor (viewport coords). */
  editorMenu: EditorMenuAt | null;
  /** Bumped to open the left panel's file-name filter (Ctrl+F there). */
  fileFilterTick: number;
  /** Where a width-capped text column sits in the pane. */
  textAlign: "center" | "left" | "right";
  /** preset = width cap (noteWidth) + textAlign; custom = fixed left/right margins. */
  marginMode: "preset" | "custom";
  customMargins: { left: number; right: number };
  marginDialog: boolean;
  /** Pinned tabs (kept at the left, not closed by Ctrl+W / middle-click / Close others). */
  pinned: VaultPath[];
  /** Collapsed sidebar sections ("recent" | "files" | "notepad"). */
  sectionsClosed: string[];
  quickOpen: boolean;
  /** After opening from search: select this term in that note. */
  reveal: { path: VaultPath; term: string } | null;
  /** Asked after renaming a note that other notes link to. */
  /** Find bar in the editor (tick re-focuses it). */
  find: { replace: boolean; tick: number } | null;
  /** Untitled Notepad note awaiting a name (Ctrl+S). */
  renamePrompt: VaultPath | null;
  linkPrompt: { moves: [VaultPath, VaultPath][]; files: VaultPath[]; links: number } | null;

  init(): Promise<void>;
  chooseVault(path: string): Promise<void>;
  refreshTree(): Promise<void>;
  setExpanded(path: VaultPath, open: boolean): void;
  collapseAll(): void;
  /** Set the manual order of a folder's children (names). */
  reorder(dir: VaultPath, names: string[]): void;
  /** Move a tree item one place up (-1) or down (+1) among its siblings. */
  nudge(path: VaultPath, delta: -1 | 1): void;
  /** Confluence-style child page: a note becomes folder "X" holding "X/X.md", then a new child note is created in it. */
  addChild(path: VaultPath): Promise<void>;
  select(path: VaultPath | null): void;
  open(path: VaultPath): Promise<void>;
  closeTab(path: VaultPath): Promise<void>;
  cycleTab(delta: number): void;
  moveTab(from: number, to: number): void;
  setView(v: ViewState): void;
  setDirty(path: VaultPath, dirty: boolean): void;
  setSidebarWidth(w: number): void;
  toggleSidebar(): void;
  setSidebarMode(m: "tree" | "search"): void;
  focusSearch(): void;
  setToolbarCollapsed(c: boolean): void;
  setNoteWidth(w: number): void;
  setLineNumbers(on: boolean): void;
  setFontSize(px: number): void;
  setLineHeight(lh: number): void;
  setFontStyle(f: FontStyle): void;
  setWorkspace(w: Workspace): void;
  /** Create any missing workspace folders at the vault root. */
  ensureWorkspaces(): Promise<void>;
  toggleHighlights(): void;
  toggleHints(): void;
  setEditorMenu(m: EditorMenuAt | null): void;
  openFileFilter(): void;
  setTextAlign(a: "center" | "left" | "right"): void;
  setMarginMode(m: "preset" | "custom"): void;
  setCustomMargins(m: { left: number; right: number }): void;
  setMarginDialog(open: boolean): void;
  togglePin(path: VaultPath): void;
  closeOthers(path: VaultPath): Promise<void>;
  setRenamePrompt(p: VaultPath | null): void;
  openFind(replace: boolean): void;
  closeFind(): void;
  /** Ctrl+S: save now; an untitled Notepad note with text gets the rename popup. */
  saveActive(): Promise<void>;
  toggleSection(id: string): void;
  setQuickOpen(open: boolean): void;
  setReveal(r: { path: VaultPath; term: string } | null): void;
  notify(msg: string): void;
  resolveLinkPrompt(apply: boolean): Promise<void>;

  targetDir(): VaultPath;
  newNote(dir?: VaultPath): Promise<void>;
  /** New untitled note in the Notepad section. */
  newNotepadNote(): Promise<void>;
  importFiles(paths: string[]): Promise<void>;
  newFolder(dir?: VaultPath): Promise<void>;
  rename(path: VaultPath, name: string): Promise<VaultPath | null>;
  move(paths: VaultPath[], dir: VaultPath): Promise<void>;
  /** Moves of the last move() as [from, to]; null once undone. */
  lastMove: [VaultPath, VaultPath][] | null;
  /** Move the last moved items back where they came from. */
  undoMove(): Promise<void>;
  trash(paths: VaultPath[]): Promise<void>;
  requestRename(path?: VaultPath | null): void;
  clearPendingEdit(): void;
}

const msg = (e: unknown) => (e instanceof Error ? e.message : String(e));
const parentOf = (p: VaultPath) => (p.includes("/") ? p.slice(0, p.lastIndexOf("/")) : "");
const isUnder = (p: VaultPath, base: VaultPath) => p === base || p.startsWith(base + "/");
const remap = (p: VaultPath, from: VaultPath, to: VaultPath) => (isUnder(p, from) ? to + p.slice(from.length) : p);
const remapKeys = <T,>(o: Record<string, T>, from: VaultPath, to: VaultPath) =>
  Object.fromEntries(Object.entries(o).map(([k, v]) => [remap(k, from, to), v])) as Record<string, T>;
const omitKeys = <T,>(o: Record<string, T>, drop: (k: string) => boolean) =>
  Object.fromEntries(Object.entries(o).filter(([k]) => !drop(k))) as Record<string, T>;
export const NOTEPAD_DIR = ".notepad";
/** Web clips from the browser extension: Saved/<Site>/<note>.md (written by the clipper host in clip.rs). */
export const SAVED_DIR = "Saved";

/** Manual sibling order: folder path ("" = vault root) -> child names (files with .md). */
export type TreeOrder = Record<string, string[]>;
/** Apply the manual order: listed names first (in that order), the rest keep the default order after them. */
function sortTree(nodes: TreeNode[], order: TreeOrder, dir = ""): TreeNode[] {
  const list = order[dir];
  const rank = new Map(list?.map((n, i) => [n, i]));
  const sorted = list?.length
    ? nodes.map((n, i) => [n, i] as const).sort(([a, ai], [b, bi]) => (rank.get(a.name) ?? 1e9 + ai) - (rank.get(b.name) ?? 1e9 + bi)).map(([n]) => n)
    : nodes;
  return sorted.map((n) => (n.children ? { ...n, children: sortTree(n.children, order, n.path) } : n));
}
const baseName = (p: VaultPath) => p.slice(p.lastIndexOf("/") + 1);
export const DEFAULT_MARGINS = { left: 40, right: 40 };

/** Top-level folders shown one at a time in the Files section. */
/** Editor right-click: viewport coords; `statusPos` when a status lozenge was clicked. */
export type EditorMenuAt = { x: number; y: number; statusPos?: number };

export const WORKSPACES = ["General", "Learning", "Job"] as const;
export type Workspace = (typeof WORKSPACES)[number];
/** The workspace's folder node (matched case-insensitively), if it exists. */
export const workspaceNode = (tree: TreeNode[], ws: string) =>
  tree.find((n) => n.kind === "dir" && n.name.toLowerCase() === ws.toLowerCase());
/** Workspace a vault path belongs to, if any. */
export const workspaceOf = (path: string): Workspace | undefined => {
  const top = path.split("/")[0].toLowerCase();
  return WORKSPACES.find((w) => w.toLowerCase() === top);
};
export const isNotepad = (p: VaultPath) => p.startsWith(NOTEPAD_DIR + "/");
const naturalSort = (a: string, b: string) => a.localeCompare(b, undefined, { numeric: true, sensitivity: "base" });
const IMAGE = /\.(png|jpe?g|gif|webp|svg|bmp|avif)$/i;
const MAX_RECENT = 30;

export function findNode(nodes: TreeNode[], path: VaultPath): TreeNode | null {
  for (const n of nodes) {
    if (n.path === path) return n;
    if (n.children && path.startsWith(n.path + "/")) return findNode(n.children, path);
  }
  return null;
}

/** All notes in the tree, flat (quick-open). */
export function flattenNotes(nodes: TreeNode[], out: TreeNode[] = []): TreeNode[] {
  for (const n of nodes) {
    if (n.kind === "file") out.push(n);
    else if (n.children) flattenNotes(n.children, out);
  }
  return out;
}

let unwatch: (() => void) | null = null;
let refreshTimer: number | undefined;
let noticeTimer: number | undefined;
let sessionTimer: number | undefined;
let sessionUnsub: (() => void) | null = null;
let lastSession = "";

export const FONT_MIN = 11;
export const FONT_MAX = 28;
const clampFont = (n: number) => Math.min(FONT_MAX, Math.max(FONT_MIN, Math.round(n)));
const clampWidth = (w: number) => Math.min(600, Math.max(160, Math.round(w)));

function currentSession(): SessionData {
  const s = useVault.getState();
  return {
    tabs: s.tabs,
    openPath: s.openPath,
    views: Object.fromEntries(s.tabs.filter((t) => s.views[t]).map((t) => [t, s.views[t]])),
    recent: s.recent,
    expanded: Object.keys(s.expanded).filter((k) => s.expanded[k]),
    sidebarWidth: s.sidebarWidth,
    sidebarHidden: s.sidebarHidden,
    toolbarCollapsed: s.toolbarCollapsed,
    noteWidth: s.noteWidth,
    lineNumbers: s.lineNumbers,
    fontSize: s.fontSize,
    lineHeight: s.lineHeight,
    fontStyle: s.fontStyle,
    workspace: s.workspace,
    highlightsOpen: s.highlightsOpen,
    hintsOpen: s.hintsOpen,
    textAlign: s.textAlign,
    marginMode: s.marginMode,
    customMargins: s.customMargins,
    marginsV: 2,
    pinned: s.pinned,
    sectionsClosed: s.sectionsClosed,
  };
}

/** Write the session to settings.json if it changed. */
export async function persistSessionNow() {
  clearTimeout(sessionTimer);
  if (useVault.getState().status !== "ready") return;
  const sess = currentSession();
  const json = JSON.stringify(sess);
  if (json === lastSession) return;
  lastSession = json;
  try {
    await saveSession(sess);
  } catch {
    lastSession = "";
  }
}

function startSessionSaver() {
  if (sessionUnsub) return;
  sessionUnsub = useVault.subscribe(() => {
    clearTimeout(sessionTimer);
    sessionTimer = window.setTimeout(persistSessionNow, 400);
  });
}

let orderLoaded = false;
let orderTimer: number | undefined;
/** Persist the manual order (debounced; JSON in the vault's hidden app folder). */
function saveOrder() {
  clearTimeout(orderTimer);
  orderTimer = window.setTimeout(() => {
    const { order, tree } = useVault.getState();
    // drop entries for folders that no longer exist
    const clean = Object.fromEntries(Object.entries(order).filter(([d, l]) => l.length && (d === "" || findNode(tree, d))));
    storage.writeOrder(JSON.stringify(clean, null, 1)).catch((e) => useVault.getState().notify(msg(e)));
  }, 300);
}

export const useVault = create<VaultState>((set, get) => {
  /** Rewrite every stored path after a rename/move. */
  /** Keep the manual order in step with a rename/move. */
  const remapOrder = (from: VaultPath, to: VaultPath) => {
    const o = remapKeys(get().order, from, to);
    const list = o[parentOf(from)];
    if (list && parentOf(from) === parentOf(to)) o[parentOf(to)] = list.map((n) => (n === baseName(from) ? baseName(to) : n));
    set({ order: o });
    saveOrder();
  };
  const applyRemap = (from: VaultPath, to: VaultPath) => {
    remapOrder(from, to);
    applyRemapState(from, to);
  };
  const applyRemapState = (from: VaultPath, to: VaultPath) =>
    set((s) => ({
      openPath: s.openPath && remap(s.openPath, from, to),
      selectedPath: s.selectedPath && remap(s.selectedPath, from, to),
      tabs: s.tabs.map((t) => remap(t, from, to)),
      pinned: s.pinned.map((t) => remap(t, from, to)),
      recent: s.recent.map((t) => remap(t, from, to)),
      views: Object.fromEntries(Object.entries(s.views).map(([k, v]) => [remap(k, from, to), { ...v, path: remap(v.path, from, to) }])),
      dirty: remapKeys(s.dirty, from, to),
      expanded: remapKeys(s.expanded, from, to),
    }));

  /** After renames/moves: dry-run the [[link]] rewrite and ask if anything points at the old paths. */
  const checkLinks = (moves: [VaultPath, VaultPath][]) => {
    if (!moves.length) return;
    storage
      .updateLinks(moves, false)
      .then((r) => r.links > 0 && set({ linkPrompt: { moves, ...r } }))
      .catch((e) => get().notify(`Link check failed: ${msg(e)}`));
  };

  /** Close every tab whose path satisfies `gone` (deleted/trashed), picking a neighbour if the active one goes. */
  const dropTabs = (gone: (p: VaultPath) => boolean) =>
    set((s) => {
      const tabs = s.tabs.filter((t) => !gone(t));
      let openPath = s.openPath;
      if (openPath && gone(openPath)) {
        const i = s.tabs.indexOf(openPath);
        const after = s.tabs.slice(i + 1).find((t) => !gone(t));
        const before = s.tabs.slice(0, i).reverse().find((t) => !gone(t));
        openPath = after ?? before ?? null;
      }
      return {
        tabs,
        openPath,
        pinned: s.pinned.filter((t) => !gone(t)),
        recent: s.recent.filter((t) => !gone(t)),
        views: omitKeys(s.views, gone),
        dirty: omitKeys(s.dirty, gone),
        selectedPath: s.selectedPath && gone(s.selectedPath) ? null : s.selectedPath,
      };
    });

  const watch = () => {
    unwatch?.();
    unwatch = storage.onExternalChange((paths) => {
      clearTimeout(refreshTimer);
      refreshTimer = window.setTimeout(() => get().refreshTree(), 100);
      // The open note's own reload/conflict handling lives in NoteEditor.
      if (paths.some((p) => IMAGE.test(p))) void refreshAssets();
    });
  };

  return {
    status: "loading",
    error: null,
    notice: null,
    vaultPath: null,
    tree: [],
    expanded: {},
    selectedPath: null,
    pendingEdit: null,
    tabs: [],
    openPath: null,
    views: {},
    dirty: {},
    recent: [],
    notepad: [],
    sidebarWidth: 256,
    sidebarHidden: false,
    sidebarMode: "tree",
    searchFocus: 0,
    toolbarCollapsed: false,
    focusNext: null,
    navBack: [],
    order: {},
    navFwd: [],
    noteWidth: 1200,
    lineNumbers: false,
    fontSize: 15,
    lineHeight: 1.4,
    fontStyle: "default",
    workspace: "General",
    highlightsOpen: false,
    hintsOpen: false,
    editorMenu: null,
    lastMove: null,
    fileFilterTick: 0,
    textAlign: "center",
    marginMode: "custom",
    customMargins: DEFAULT_MARGINS,
    marginDialog: false,
    pinned: [],
    sectionsClosed: [],
    quickOpen: false,
    reveal: null,
    linkPrompt: null,
    renamePrompt: null,
    find: null,

    async init() {
      try {
        const s = await getSettings();
        if (!s.vaultPath) return set({ status: "needs-vault" });
        const sess = s.session ?? {};
        set({
          vaultPath: s.vaultPath,
          sidebarWidth: clampWidth(sess.sidebarWidth ?? 256),
          expanded: Object.fromEntries((sess.expanded ?? []).map((p) => [p, true])),
          views: sess.views ?? {},
          recent: sess.recent ?? [],
          toolbarCollapsed: !!sess.toolbarCollapsed,
          noteWidth: typeof sess.noteWidth === "number" && sess.noteWidth >= 0 ? sess.noteWidth : 1200,
          sidebarHidden: !!sess.sidebarHidden,
          lineNumbers: !!sess.lineNumbers,
          fontSize: clampFont(sess.fontSize ?? 15),
          textAlign: sess.textAlign === "left" || sess.textAlign === "right" ? sess.textAlign : "center",
          // v2 default: small equal margins on both sides (resets older left-flush layouts once)
          ...((sess.marginsV ?? 1) < 2
            ? { marginMode: "custom" as const, customMargins: DEFAULT_MARGINS }
            : { marginMode: sess.marginMode === "custom" ? ("custom" as const) : ("preset" as const), customMargins: sess.customMargins ?? DEFAULT_MARGINS }),
          fontStyle: sess.fontStyle === "notepad" || sess.fontStyle === "obsidian" ? sess.fontStyle : "default",
          highlightsOpen: !!sess.highlightsOpen,
          hintsOpen: !!sess.hintsOpen,
          lineHeight: typeof sess.lineHeight === "number" && sess.lineHeight >= 1 && sess.lineHeight <= 3 ? sess.lineHeight : 1.4,
          sectionsClosed: sess.sectionsClosed ?? [],
          workspace: WORKSPACES.find((w) => w === sess.workspace) ?? "General",
        });
        void refreshAssets();
        await get().refreshTree();
        await get().ensureWorkspaces();
        // Restore tabs that still exist (Phase 3 sessions had only openPath).
        const tree = get().tree;
        const isNote = (p: string) => findNode(tree, p)?.kind === "file" || get().notepad.includes(p);
        const tabs = (sess.tabs ?? (sess.openPath ? [sess.openPath] : [])).filter(isNote);
        const openPath = sess.openPath && tabs.includes(sess.openPath) ? sess.openPath : (tabs[0] ?? null);
        set({ tabs, openPath, selectedPath: openPath, recent: get().recent.filter(isNote), pinned: (sess.pinned ?? []).filter((p) => tabs.includes(p)) });
        watch();
        startSessionSaver();
      } catch (e) {
        set({ status: "error", error: msg(e) });
      }
    },

    async chooseVault(path) {
      try {
        await flushNow(); // save into the OLD vault before Rust switches roots
        const s = await setVaultPath(path);
        orderLoaded = false;
        set({
          order: {},
          vaultPath: s.vaultPath,
          expanded: {},
          selectedPath: null,
          tabs: [],
          pinned: [],
          openPath: null,
          views: {},
          dirty: {},
          recent: [],
          notepad: [],
          reveal: null,
        });
        await get().refreshTree();
        await get().ensureWorkspaces();
        void refreshAssets();
        watch();
      } catch (e) {
        set({ status: "error", error: msg(e) });
      }
    },

    async refreshTree() {
      try {
        const [tree, pad] = await Promise.all([storage.listTree(), storage.listNotepad().catch(() => [] as VaultPath[])]);
        const notepad = pad.sort(naturalSort);
        if (!orderLoaded) {
          orderLoaded = true;
          try {
            set({ order: JSON.parse(await storage.readOrder()) as TreeOrder });
          } catch {
            /* no saved order */
          }
        }
        set({ tree: sortTree(tree, get().order), notepad, status: "ready", error: null });
        const missing = get().tabs.filter((t) => !findNode(tree, t) && !notepad.includes(t));
        if (missing.length) dropTabs((p) => missing.includes(p));
      } catch (e) {
        set({ status: "error", error: msg(e) });
      }
    },

    setExpanded(path, open) {
      set((s) => ({ expanded: { ...s.expanded, [path]: open } }));
    },

    collapseAll() {
      set({ expanded: {} });
    },

    reorder(dir, names) {
      const order = { ...get().order, [dir]: names };
      set({ order, tree: sortTree(get().tree, order) });
      saveOrder();
    },

    async addChild(path) {
      try {
        await flushNow();
        const dir = parentOf(path);
        const stem = baseName(path).replace(/\.md$/i, "");
        const existing = findNode(get().tree, dir ? `${dir}/${stem}` : stem);
        const folder = existing?.kind === "dir" ? existing.path : await storage.createFolder(dir, stem);
        const to = await storage.move(path, folder); // [[stem]] links still resolve: same note name
        applyRemap(path, to);
        // keep the page where the note was in a manually ordered folder
        const list = get().order[dir];
        if (list) {
          const names = list.map((n) => (n === baseName(path) ? baseName(folder) : n));
          get().reorder(dir, names.filter((n, i) => names.indexOf(n) === i));
        }
        set((s) => ({ expanded: { ...s.expanded, [folder]: true } }));
        await get().newNote(folder);
      } catch (e) {
        get().notify(msg(e));
      }
    },

    nudge(path, delta) {
      const dir = parentOf(path);
      const siblings = (dir ? findNode(get().tree, dir)?.children : get().tree) ?? [];
      const names = siblings.map((n) => n.name);
      const i = names.indexOf(baseName(path));
      const j = i + delta;
      if (i < 0 || j < 0 || j >= names.length) return;
      [names[i], names[j]] = [names[j], names[i]];
      get().reorder(dir, names);
    },

    select(path) {
      set({ selectedPath: path });
    },

    /** Activate the note's tab, opening one right after the active tab if needed. */
    async open(path) {
      const s = get();
      if (s.openPath !== path) await flushNow(); // save the note we are leaving
      set((st) => {
        let tabs = st.tabs;
        if (!tabs.includes(path)) {
          const i = Math.max(st.openPath ? tabs.indexOf(st.openPath) : -1, st.pinned.length - 1);
          tabs = [...tabs.slice(0, i + 1), path, ...tabs.slice(i + 1)];
        }
        return { tabs, openPath: path, recent: [path, ...st.recent.filter((r) => r !== path)].slice(0, MAX_RECENT) };
      });
    },

    async closeTab(path) {
      if (get().openPath === path) await flushNow();
      set((s) => {
        const i = s.tabs.indexOf(path);
        if (i < 0) return {};
        const tabs = s.tabs.filter((t) => t !== path);
        const openPath = s.openPath === path ? (tabs[i] ?? tabs[i - 1] ?? null) : s.openPath;
        return { tabs, openPath, pinned: s.pinned.filter((p) => p !== path), views: omitKeys(s.views, (k) => k === path) };
      });
      // An untitled Notepad note left empty is just clutter: move it to .trash on close.
      if (isNotepad(path)) {
        try {
          const raw = await storage.readNote(path);
          // empty = no text, or only the default empty checklist item(s)
          if (!raw.replace(/^[ \t]*[-*+] \[ \][ \t]*$/gm, "").trim()) await storage.trash(path);
        } catch {
          /* keep it */
        }
        await get().refreshTree();
      }
    },

    cycleTab(delta) {
      const { tabs, openPath } = get();
      if (tabs.length < 2) return;
      const i = openPath ? tabs.indexOf(openPath) : 0;
      void get().open(tabs[(i + delta + tabs.length) % tabs.length]);
    },

    moveTab(from, to) {
      set((s) => {
        if (from === to || from < 0 || from >= s.tabs.length) return {};
        const tabs = [...s.tabs];
        const [t] = tabs.splice(from, 1);
        const n = s.pinned.length;
        const lo = s.pinned.includes(t) ? 0 : n;
        const hi = s.pinned.includes(t) ? n - 1 : tabs.length;
        tabs.splice(Math.max(lo, Math.min(to, hi)), 0, t);
        return { tabs };
      });
    },

    setView(v) {
      set((s) => ({ views: { ...s.views, [v.path]: v } }));
    },

    setDirty(path, d) {
      if (!!get().dirty[path] === d) return;
      set((s) => ({ dirty: d ? { ...s.dirty, [path]: true } : omitKeys(s.dirty, (k) => k === path) }));
    },

    setSidebarMode(m) {
      set({ sidebarMode: m });
    },

    focusSearch() {
      set((s) => ({ sidebarMode: "search", sidebarHidden: false, searchFocus: s.searchFocus + 1 }));
    },

    setNoteWidth(w) {
      set({ noteWidth: w, marginMode: "preset" });
    },

    openFind(replace) {
      set((s) => ({ find: { replace, tick: (s.find?.tick ?? 0) + 1 } }));
    },

    closeFind() {
      set({ find: null });
    },

    setRenamePrompt(p) {
      set({ renamePrompt: p });
    },

    async saveActive() {
      const path = get().openPath;
      await flushNow();
      if (!path || !isNotepad(path) || !/^Untitled ?\d*\.md$/i.test(path.slice(path.lastIndexOf("/") + 1))) return;
      try {
        if ((await storage.readNote(path)).trim()) set({ renamePrompt: path });
      } catch {
        /* ignore */
      }
    },

    setTextAlign(a) {
      set({ textAlign: a, marginMode: "preset" });
    },

    setMarginMode(m) {
      set({ marginMode: m });
    },

    setCustomMargins(m) {
      set({ customMargins: m });
    },

    setMarginDialog(open) {
      set({ marginDialog: open });
    },

    setFontStyle(f) {
      set({ fontStyle: f });
    },

    setWorkspace(w) {
      if (w !== get().workspace) set({ workspace: w, selectedPath: null });
      void get().ensureWorkspaces(); // recreate it if it was deleted outside the app
    },

    async ensureWorkspaces() {
      const missing = WORKSPACES.filter((w) => !workspaceNode(get().tree, w));
      if (!missing.length) return;
      try {
        for (const w of missing) await storage.createFolder("", w);
        await get().refreshTree();
      } catch (e) {
        get().notify(msg(e));
      }
    },

    toggleHighlights() {
      set((s) => ({ highlightsOpen: !s.highlightsOpen }));
    },

    toggleHints() {
      set((s) => ({ hintsOpen: !s.hintsOpen }));
    },

    setEditorMenu(m) {
      set({ editorMenu: m });
    },

    openFileFilter() {
      set((s) => ({ fileFilterTick: s.fileFilterTick + 1, sidebarHidden: false }));
    },

    setLineHeight(lh) {
      set({ lineHeight: lh });
    },

    togglePin(path) {
      set((s) => {
        const pinned = s.pinned.includes(path) ? s.pinned.filter((p) => p !== path) : [...s.pinned, path];
        // Pinned tabs first (in pin order), then the rest in their current order.
        const tabs = [...pinned.filter((p) => s.tabs.includes(p)), ...s.tabs.filter((t) => !pinned.includes(t))];
        return { pinned, tabs };
      });
    },

    async closeOthers(path) {
      const { tabs, pinned } = get();
      for (const t of tabs) if (t !== path && !pinned.includes(t)) await get().closeTab(t);
      if (get().openPath !== path) await get().open(path);
    },

    setFontSize(px) {
      set({ fontSize: clampFont(px) });
    },

    setLineNumbers(on) {
      set({ lineNumbers: on });
    },

    toggleSection(id) {
      set((s) => ({ sectionsClosed: s.sectionsClosed.includes(id) ? s.sectionsClosed.filter((x) => x !== id) : [...s.sectionsClosed, id] }));
    },

    setToolbarCollapsed(c) {
      set({ toolbarCollapsed: c });
    },

    setQuickOpen(open) {
      set({ quickOpen: open });
    },

    setReveal(r) {
      set({ reveal: r });
    },

    toggleSidebar() {
      set((s) => ({ sidebarHidden: !s.sidebarHidden }));
    },

    setSidebarWidth(w) {
      set({ sidebarWidth: clampWidth(w) });
    },

    notify(text) {
      clearTimeout(noticeTimer);
      set({ notice: text });
      noticeTimer = window.setTimeout(() => set({ notice: null }), 4000);
    },

    targetDir() {
      const { selectedPath, tree, workspace } = get();
      const ws = workspaceNode(tree, workspace)?.path ?? "";
      if (!selectedPath) return ws;
      const node = findNode(tree, selectedPath);
      if (!node) return ws;
      return node.kind === "dir" ? node.path : parentOf(node.path);
    },

    async newNote(dir) {
      try {
        const path = await storage.createNote(dir ?? get().targetDir(), "Untitled");
        await get().refreshTree();
        set({ selectedPath: path, pendingEdit: path });
        await get().open(path);
      } catch (e) {
        get().notify(msg(e));
      }
    },

    async newNotepadNote() {
      try {
        const path = await storage.createNotepadNote();
        set((s) => ({ sectionsClosed: s.sectionsClosed.filter((x) => x !== "notepad"), sidebarMode: "tree", focusNext: path }));
        await get().refreshTree();
        await get().open(path);
      } catch (e) {
        get().notify(msg(e));
      }
    },

    async importFiles(paths) {
      if (!paths.length) return;
      try {
        const dir = get().targetDir();
        const made = await storage.importFiles(paths, dir);
        await get().refreshTree();
        const where = dir ? `"${dir}"` : "the vault root";
        get().notify(`Imported ${made.length} of ${paths.length} file${paths.length === 1 ? "" : "s"} into ${where}.`);
        if (made.length) {
          set({ selectedPath: made[0] });
          await get().open(made[0]);
        }
      } catch (e) {
        get().notify(msg(e));
      }
    },

    async newFolder(dir) {
      try {
        const path = await storage.createFolder(dir ?? get().targetDir(), "New folder");
        await get().refreshTree();
        set({ selectedPath: path, pendingEdit: path });
      } catch (e) {
        get().notify(msg(e));
      }
    },

    async rename(path, name) {
      const node = findNode(get().tree, path);
      const current = node?.kind === "file" ? node.name.replace(/\.md$/i, "") : node?.name;
      if (!name.trim() || name === current) return null;
      try {
        await flushNow();
        const to = await storage.rename(path, name.trim());
        applyRemap(path, to);
        await get().refreshTree();
        checkLinks([[path, to]]);
        return to;
      } catch (e) {
        get().notify(msg(e));
        return null;
      }
    },

    async move(paths, dir) {
      await flushNow();
      const moved: [VaultPath, VaultPath][] = [];
      for (const path of paths) {
        try {
          const to = await storage.move(path, dir);
          if (to !== path) {
            applyRemap(path, to);
            moved.push([path, to]);
          }
        } catch (e) {
          get().notify(msg(e));
        }
      }
      if (moved.length) set({ lastMove: moved });
      await get().refreshTree();
      checkLinks(moved);
    },

    async undoMove() {
      const last = get().lastMove;
      if (!last) return;
      set({ lastMove: null });
      await flushNow();
      const back: [VaultPath, VaultPath][] = [];
      for (const [from, to] of [...last].reverse()) {
        try {
          const now = await storage.move(to, parentOf(from));
          if (now !== to) {
            applyRemap(to, now);
            back.push([to, now]);
          }
        } catch (e) {
          get().notify(msg(e));
        }
      }
      await get().refreshTree();
      checkLinks(back);
    },

    async trash(paths) {
      await flushNow();
      // Skip children of folders that are trashed in the same batch.
      const roots = paths.filter((p) => !paths.some((q) => q !== p && isUnder(p, q)));
      for (const path of roots) {
        try {
          await storage.trash(path);
          dropTabs((p) => isUnder(p, path));
        } catch (e) {
          get().notify(msg(e));
        }
      }
      await get().refreshTree();
    },

    async resolveLinkPrompt(apply) {
      const p = get().linkPrompt;
      set({ linkPrompt: null });
      if (!p || !apply) return;
      try {
        await flushNow(); // the open note may be one of them; watcher reloads it after
        const r = await storage.updateLinks(p.moves, true);
        get().notify(`Updated ${r.links} link${r.links === 1 ? "" : "s"} in ${r.files.length} note${r.files.length === 1 ? "" : "s"}.`);
      } catch (e) {
        get().notify(`Updating links failed: ${msg(e)}`);
      }
    },

    requestRename(path) {
      const p = path ?? get().selectedPath;
      if (p) set({ pendingEdit: p });
    },

    clearPendingEdit() {
      set({ pendingEdit: null });
    },
  };
});

// ---- Back/forward navigation over the notes shown in the editor (VS Code style).
let navigating = false;
useVault.subscribe((st, prev) => {
  if (navigating || st.openPath === prev.openPath || !prev.openPath || !st.openPath) return;
  useVault.setState({ navBack: [...st.navBack.filter((p) => p !== prev.openPath), prev.openPath].slice(-50), navFwd: [] });
});
async function navigate(dir: "back" | "fwd") {
  const s = useVault.getState();
  const from = dir === "back" ? [...s.navBack] : [...s.navFwd];
  const exists = (p: string) => findNode(s.tree, p)?.kind === "file" || s.notepad.includes(p);
  let target: string | undefined;
  while ((target = from.pop()) && (target === s.openPath || !exists(target)));
  if (!target) return useVault.setState(dir === "back" ? { navBack: [] } : { navFwd: [] });
  const cur = s.openPath ? [s.openPath] : [];
  useVault.setState(
    dir === "back"
      ? { navBack: from, navFwd: [...s.navFwd.filter((p) => p !== s.openPath), ...cur] }
      : { navFwd: from, navBack: [...s.navBack.filter((p) => p !== s.openPath), ...cur] },
  );
  navigating = true;
  try {
    await s.open(target);
  } finally {
    navigating = false;
  }
}
export const goBack = () => navigate("back");
export const goForward = () => navigate("fwd");
