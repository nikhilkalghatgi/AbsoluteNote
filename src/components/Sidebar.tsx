import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { Tree, type NodeApi, type NodeRendererProps, type TreeApi } from "react-arborist";
import { findNode, flattenNotes, isNotepad, useVault, WORKSPACES, workspaceNode, workspaceOf, type Workspace } from "../state/vault";
import type { TreeNode } from "../storage";
import { useSize } from "./useSize";
import { ContextMenu, type MenuItem } from "./ContextMenu";
import { SearchPanel } from "./SearchPanel";
import { IconChevronRight, IconFilePlus, IconCompose, IconFolderSmall, IconNote, IconPlus, IconHome, IconBook, IconBriefcase } from "./icons";

type OpenMenu = (e: React.MouseEvent, node: NodeApi<TreeNode> | null) => void;
const MenuCtx = createContext<OpenMenu>(() => {});

const displayName = (n: TreeNode) => (n.kind === "file" ? n.name.replace(/\.md$/i, "") : n.name);

function RenameInput({ node }: { node: NodeApi<TreeNode> }) {
  const done = useRef(false);
  const finish = (value: string | null) => {
    if (done.current) return;
    done.current = true;
    if (value === null) node.reset();
    else node.submit(value);
  };
  return (
    <input
      autoFocus
      defaultValue={displayName(node.data)}
      onFocus={(e) => e.currentTarget.select()}
      onBlur={(e) => finish(e.currentTarget.value)}
      onKeyDown={(e) => {
        e.stopPropagation();
        if (e.key === "Enter") finish(e.currentTarget.value);
        if (e.key === "Escape") finish(null);
      }}
      onClick={(e) => e.stopPropagation()}
      className="flex-1 min-w-0 h-5 px-1 border border-accent rounded-sm outline-none bg-app select-text"
    />
  );
}

/**
 * Confluence-style pages: a folder holding a note with its own name ("X/X.md") is shown as one page row
 * (click opens the note, the arrow shows the children) and the inner note is hidden.
 */
function toPages(nodes: TreeNode[]): TreeNode[] {
  return nodes.map((n) => {
    if (n.kind !== "dir" || !n.children) return n;
    const inner = n.children.find((c) => c.kind === "file" && c.name.toLowerCase() === `${n.name}.md`.toLowerCase());
    const kids = toPages(inner ? n.children.filter((c) => c !== inner) : n.children);
    return inner ? { ...n, note: inner.path, children: kids.length ? kids : undefined } : { ...n, children: kids };
  });
}
function pageNotes(nodes: TreeNode[], out = new Map<string, string>()) {
  for (const n of nodes) {
    if (n.note) out.set(n.note, n.path);
    if (n.children) pageNotes(n.children, out);
  }
  return out;
}

function Row({ node, style, dragHandle }: NodeRendererProps<TreeNode>) {
  const openMenu = useContext(MenuCtx);
  const isPage = !!node.data.note;
  const isOpenNote = useVault((s) => s.openPath === node.id || (isPage && s.openPath === node.data.note));
  const isDir = node.data.kind === "dir" && !isPage;
  // Pages/folders that contain the open note get a subtle tint (the branch you are reading in).
  const onTrail = useVault((s) => !!s.openPath && s.openPath !== node.data.note && s.openPath.startsWith(node.id + "/"));
  const bg = node.willReceiveDrop
    ? "bg-selected ring-1 ring-inset ring-accent"
    : node.isSelected
      ? "bg-selected"
      : onTrail
        ? "bg-[var(--bg-tree-trail)] hover:bg-hover"
        : "hover:bg-hover";

  return (
    <div
      ref={dragHandle}
      style={style}
      className={`group flex items-center h-full pr-1 cursor-pointer ${bg} ${isOpenNote ? "font-medium" : ""}`}
      title={node.id}
      onContextMenu={(e) => {
        if (!node.isSelected) node.select();
        openMenu(e, node);
      }}
    >
      <span
        className="w-4 h-full shrink-0 flex items-center justify-center text-muted text-[10px] hover:text-fg"
        onClick={(e) => {
          if (node.isLeaf) return;
          e.stopPropagation();
          node.toggle();
        }}
      >
        {node.isLeaf ? "" : node.isOpen ? "▾" : "▸"}
      </span>
      <span className={`shrink-0 flex items-center justify-center w-4 mr-1 ${isDir ? "text-[#d9a441]" : "text-fg"}`}>{isDir ? <IconFolderSmall /> : <IconNote />}</span>
      {node.isEditing ? (
        <RenameInput node={node} />
      ) : (
        <span className={`truncate ${isDir ? "text-[13.5px] text-fg" : ""} ${onTrail ? "font-bold" : isDir ? "font-semibold" : ""}`}>{displayName(node.data)}</span>
      )}
      {!node.isEditing && <span className="ml-auto" />}
      {!node.isEditing && (
        <button
          title={node.data.kind === "dir" ? "Add a child note" : "Add a child note (turns this note into a page)"}
          className="shrink-0 w-5 h-5 rounded flex items-center justify-center text-muted hover:text-fg hover:bg-hover opacity-0 group-hover:opacity-100"
          onClick={(e) => {
            e.stopPropagation();
            const s = useVault.getState();
            if (node.data.kind === "dir") {
              node.open();
              void s.newNote(node.id);
            } else void s.addChild(node.id);
          }}
          onDoubleClick={(e) => e.stopPropagation()}
        >
          <IconPlus />
        </button>
      )}
    </div>
  );
}

const WS_ICONS: Record<Workspace, () => React.JSX.Element> = { General: IconHome, Learning: IconBook, Job: IconBriefcase };

/** Segmented switch between the workspace folders. */
function WorkspaceBar() {
  const active = useVault((s) => s.workspace);
  return (
    <div className="shrink-0 mr-1 p-0.5 flex gap-0.5 rounded-md bg-hover">
      {WORKSPACES.map((w) => {
        const Icon = WS_ICONS[w];
        const on = w === active;
        return (
          <button
            key={w}
            title={`${w} workspace`}
            onClick={() => useVault.getState().setWorkspace(w)}
            className={`h-5 rounded flex items-center justify-center gap-1 text-[11.5px] ${on ? "px-1.5" : "w-6"} ${
              on ? "bg-app text-accent font-semibold shadow-sm" : "text-muted hover:text-fg"
            }`}
          >
            <span className="shrink-0"><Icon /></span>
            {on && <span>{w}</span>}
          </button>
        );
      })}
    </div>
  );
}

const stem = (p: string) => p.slice(p.lastIndexOf("/") + 1).replace(/\.md$/i, "");
const folderOf = (p: string) => (p.includes("/") ? p.slice(0, p.lastIndexOf("/")) : "");

/** Collapsible sidebar section with a header (chevron, title, optional action buttons). */
function Section({ id, title, minH, actions, children }: { id: string; title: string; minH?: string; actions?: React.ReactNode; children: React.ReactNode }) {
  const closed = useVault((s) => s.sectionsClosed.includes(id));
  return (
    <section className={`flex flex-col border-t border-line ${minH && !closed ? `min-h-0 shrink ${minH}` : "shrink-0"}`}>
      <div className="h-7 shrink-0 flex items-center pl-1 pr-1 select-none cursor-pointer hover:bg-hover" onClick={() => useVault.getState().toggleSection(id)}>
        <span className={`w-4 h-4 shrink-0 text-muted transition-transform ${closed ? "" : "rotate-90"}`}><IconChevronRight /></span>
        <span className="flex-1 text-[11px] font-semibold uppercase tracking-wide text-muted">{title}</span>
        <span className="flex items-center" onClick={(e) => e.stopPropagation()}>{actions}</span>
      </div>
      <div className={closed ? "hidden" : minH ? "min-h-0 flex flex-col" : ""}>{children}</div>
    </section>
  );
}

function NoteRow({ path, hint, onContextMenu, children }: { path: string; hint?: string; onContextMenu?: (e: React.MouseEvent) => void; children?: React.ReactNode }) {
  const active = useVault((s) => s.openPath === path);
  return (
    <div
      className={`flex items-center h-6 px-3 cursor-pointer ${active ? "bg-selected font-medium" : "hover:bg-hover"}`}
      title={path}
      onClick={() => void useVault.getState().open(path)}
      onContextMenu={onContextMenu}
    >
      <span className="shrink-0 flex items-center justify-center w-4 mr-1 text-fg"><IconNote /></span>
      {children ?? (
        <>
          <span className="truncate">{stem(path)}</span>
          {hint && <span className="ml-3 truncate text-xs text-muted">{hint}</span>}
        </>
      )}
    </div>
  );
}

function NotepadRow({ path, onMenu, editing, setEditing }: { path: string; onMenu: (e: React.MouseEvent) => void; editing: boolean; setEditing: (on: boolean) => void }) {
  const done = useRef(false);
  const finish = (value: string | null) => {
    if (done.current) return;
    done.current = true;
    setEditing(false);
    if (value !== null && value.trim() && value !== stem(path)) void useVault.getState().rename(path, value);
  };
  return (
    <div onDoubleClick={() => setEditing(true)}>
      <NoteRow path={path} onContextMenu={onMenu}>
        {editing ? (
          <input
            autoFocus
            defaultValue={stem(path)}
            onFocus={(e) => e.currentTarget.select()}
            onBlur={(e) => finish(e.currentTarget.value)}
            onKeyDown={(e) => {
              e.stopPropagation();
              if (e.key === "Enter") finish(e.currentTarget.value);
              if (e.key === "Escape") finish(null);
            }}
            onClick={(e) => e.stopPropagation()}
            className="flex-1 min-w-0 h-5 px-1 border border-accent rounded-sm outline-none bg-app select-text"
          />
        ) : undefined}
      </NoteRow>
    </div>
  );
}

export function Sidebar() {
  const tree = useVault((s) => s.tree);
  const pendingEdit = useVault((s) => s.pendingEdit);
  const width = useVault((s) => s.sidebarWidth);
  const mode = useVault((s) => s.sidebarMode);
  const recent = useVault((s) => s.recent);
  const notepad = useVault((s) => s.notepad);
  const actions = useVault.getState;

  const treeRef = useRef<TreeApi<TreeNode> | undefined>(undefined);
  // Files box sizes to its visible rows (shrinks + scrolls when the panel is short)
  const [rows, setRows] = useState(1);
  const recount = () => setRows(Math.max(1, treeRef.current?.visibleNodes.length ?? 1));
  useEffect(() => {
    const id = requestAnimationFrame(recount);
    return () => cancelAnimationFrame(id);
  });
  const [boxRef, size] = useSize<HTMLDivElement>();
  const [menu, setMenu] = useState<{ x: number; y: number; items: MenuItem[] } | null>(null);
  const [padEdit, setPadEdit] = useState<string | null>(null);
  /** Ctrl+F file-name filter for the tree; null = hidden. */
  const [filter, setFilter] = useState<string | null>(null);
  const filterRef = useRef<HTMLInputElement>(null);

  const openFilter = () => {
    const s = actions();
    if (s.sidebarMode !== "tree") s.setSidebarMode("tree");
    if (s.sectionsClosed.includes("files")) s.toggleSection("files");
    setFilter((f) => f ?? "");
    requestAnimationFrame(() => {
      filterRef.current?.focus();
      filterRef.current?.select();
    });
  };
  // Ctrl+F while working in the left panel (routed by useShortcuts).
  const filterTick = useVault((s) => s.fileFilterTick);
  const seenTick = useRef(filterTick); // a remount must not reopen it
  useEffect(() => {
    if (filterTick === seenTick.current) return;
    seenTick.current = filterTick;
    openFilter();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [filterTick]);

  const closeFilter = () => {
    setFilter(null);
    requestAnimationFrame(() => (document.querySelector("[data-files-box] [role=tree]") as HTMLElement | null)?.focus());
  };
  const [initialOpen] = useState(() => actions().expanded);
  const workspace = useVault((s) => s.workspace);
  const wsNode = workspaceNode(tree, workspace);
  const wsDir = wsNode?.path ?? "";
  const data = useMemo(() => toPages(wsNode?.children ?? []), [wsNode]);
  const pageOf = useMemo(() => pageNotes(data), [data]);


  // Keep the tree in step with the active note (VS Code "reveal active file"); that is also the folder
  // the + buttons use.
  // Once per note switch (not on every tree refresh, which would undo a folder the user just clicked).
  const openPath = useVault((s) => s.openPath);
  const revealed = useRef<string | null>(null);
  // Opening a note from another workspace (Recent, Ctrl+P, search) switches to it.
  useEffect(() => {
    const w = openPath && workspaceOf(openPath);
    if (w) actions().setWorkspace(w);
  }, [openPath]);
  useEffect(() => {
    const api = treeRef.current;
    const id = openPath && (pageOf.get(openPath) ?? openPath); // a page's note is shown as its folder row
    if (!openPath || !id || revealed.current === openPath || !api?.get(id) || api.isEditing) return;
    revealed.current = openPath;
    if (api.selectedIds.has(id)) return;
    api.openParents(id);
    // setSelection never scrolls. Scrolling (select/scrollTo) before the tree has its real height leaves
    // react-window with a stale offset: blank space on top and only the rows below drawn.
    api.setSelection({ ids: [id], anchor: id, mostRecent: id });
    if (size.height > 0) api.scrollTo(id, "auto");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [openPath, tree, workspace, pageOf]);

  const recentNotes = recent.filter((p) => !isNotepad(p) && findNode(tree, p)?.kind === "file").slice(0, 3);

  // Enter rename mode for a freshly created node (or F2) once it exists in the tree.
  useEffect(() => {
    if (!pendingEdit) return;
    if (isNotepad(pendingEdit)) {
      actions().clearPendingEdit();
      setPadEdit(pendingEdit);
      return;
    }
    const t = setTimeout(() => {
      const api = treeRef.current;
      if (!api?.get(pendingEdit)) return;
      actions().clearPendingEdit();
      api.openParents(pendingEdit);
      api.select(pendingEdit);
      api.scrollTo(pendingEdit);
      api.edit(pendingEdit);
    });
    return () => clearTimeout(t);
  }, [pendingEdit, tree, actions]);

  const openMenu = useCallback<OpenMenu>(
    (e, node) => {
      e.preventDefault();
      e.stopPropagation();
      const s = actions();
      const dir = !node ? wsDir : node.data.kind === "dir" ? node.id : node.parent?.isRoot ? wsDir : (node.parent?.id ?? wsDir);
      const items: MenuItem[] = [
        { label: "New note", icon: <IconFilePlus />, onClick: () => s.newNote(dir) },
        {
          label: "Collapse all",
          separator: true,
          onClick: () => {
            treeRef.current?.closeAll();
            s.collapseAll();
          },
        },
      ];
      // Collapse: an open folder itself, otherwise the folder containing the clicked file/folder.
      const folder = node && (node.data.kind === "dir" && node.isOpen ? node : node.parent && !node.parent.isRoot ? node.parent : null);
      if (folder) {
        // just before "Collapse all", in the same group
        items[1] = { ...items[1], separator: false };
        items.splice(1, 0, {
          label: "Collapse",
          separator: true,
          onClick: () => {
            folder.close();
            if (folder !== node) folder.select();
          },
        });
      }
      if (node) {
        const targets = node.isSelected ? [...(treeRef.current?.selectedIds ?? [node.id])] : [node.id];
        const sibs = node.parent?.children ?? [];
        const at = sibs.indexOf(node);
        items.push(
          { label: "Move up", separator: true, disabled: at <= 0, onClick: () => s.nudge(node.id, -1) },
          { label: "Move down", disabled: at < 0 || at >= sibs.length - 1, onClick: () => s.nudge(node.id, 1) },
          { label: "Rename", onClick: () => node.edit(), separator: true },
          { label: targets.length > 1 ? `Delete ${targets.length} items` : "Delete", danger: true, onClick: () => s.trash(targets) },
        );
      }
      setMenu({ x: e.clientX, y: e.clientY, items });
    },
    [actions],
  );

  const padMenu = (path: string) => (e: React.MouseEvent) => {
    e.preventDefault();
    const s = actions();
    const dir = s.targetDir();
    setMenu({
      x: e.clientX,
      y: e.clientY,
      items: [
        { label: "Rename", onClick: () => setPadEdit(path) },
        { label: `Move to ${dir ? `"${stem(dir + "/x")}"` : "vault root"}`, onClick: () => void s.move([path], dir) },
        { label: "Delete", danger: true, separator: true, onClick: () => void s.trash([path]) },
      ],
    });
  };

  const iconBtn = "w-6 h-6 shrink-0 rounded flex items-center justify-center text-muted hover:text-fg hover:bg-hover";

  return (
    <aside
      style={{ width }}
      className="no-print shrink-0 border-r border-line bg-sidebar flex flex-col min-h-0"
    >
      <div className="shrink-0 px-2 pt-2 pb-1.5">
        <button
          title="New note (Ctrl+N)"
          onClick={() => void actions().newNotepadNote()}
          className="w-full h-10 flex items-center justify-center rounded-md bg-accent hover:bg-accent-hover text-white shadow-sm"
        >
          <IconCompose />
        </button>
      </div>
      <div className={mode === "search" ? "flex flex-col flex-1 min-h-0 border-t border-line" : "hidden"}>
        <div className="h-7 shrink-0 flex items-center pl-2 pr-1 select-none">
          <span className="flex-1 text-[11px] font-semibold uppercase tracking-wide text-muted">Search</span>
          <button title="Close search" className={iconBtn} onClick={() => actions().setSidebarMode("tree")}>✕</button>
        </div>
        <SearchPanel active={mode === "search"} />
      </div>
      <div className={mode === "tree" ? "flex-1 min-h-0 flex flex-col gap-[5px]" : "hidden"}>
        <Section
          id="files"
          title="Files"
          minH="min-h-[84px]"
          actions={
            <>
              <WorkspaceBar />
              <button title={`New note in ${workspace}`} className={iconBtn} onClick={() => void actions().newNote(wsDir)}><IconPlus /></button>
            </>
          }
        >
          {filter !== null && (
            <div className="shrink-0 px-2 py-1">
              <div className="flex items-center h-6 rounded border border-accent bg-app">
                <input
                  ref={filterRef}
                  value={filter}
                  placeholder="Filter files…"
                  onChange={(e) => setFilter(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Escape") {
                      e.preventDefault();
                      closeFilter();
                    } else if (e.key === "Enter") {
                      const q = filter.trim().toLowerCase();
                      const hit = q && flattenNotes(wsNode?.children ?? []).find((n) => n.name.toLowerCase().includes(q));
                      if (hit) void actions().open(hit.path);
                    }
                  }}
                  className="flex-1 min-w-0 h-full px-2 bg-transparent outline-none select-text text-[13px]"
                />
                <button title="Close filter (Esc)" className="w-5 h-5 mr-0.5 rounded text-muted hover:text-fg hover:bg-hover text-[11px]" onClick={closeFilter}>✕</button>
              </div>
            </div>
          )}
          <MenuCtx.Provider value={openMenu}>
            <div
              data-files-box
              ref={boxRef}
              className="min-h-0 shrink"
              style={{ height: data.length ? rows * 24 + 6 : undefined }}
              onContextMenu={(e) => openMenu(e, null)}
              onKeyDown={(e) => {
                const api = treeRef.current;
                if (e.key === "Delete" && api && !api.isEditing && api.selectedIds.size) {
                  e.preventDefault();
                  actions().trash([...api.selectedIds]);
                }
              }}
            >
              {data.length === 0 ? (
                <div className="px-3 py-2 text-muted text-xs">Empty — use the buttons above or right-click</div>
              ) : (
                <Tree<TreeNode>
                  ref={treeRef}
                  data={data}
                  idAccessor="path"
                  childrenAccessor="children"
                  width={size.width}
                  height={size.height}
                  rowHeight={24}
                  indent={14}
                  paddingTop={2}
                  initialOpenState={initialOpen}
                  searchTerm={filter?.trim() ?? ""}
                  searchMatch={(node, term) => node.data.name.toLowerCase().includes(term.toLowerCase())}
                  disableDrop={({ parentNode }) => !parentNode.isRoot && parentNode.data.kind !== "dir"}
                  openByDefault={false}
                  onActivate={(node) => {
                    // page: open its note and expand/collapse it (one level)
                    if (node.data.note) {
                      void actions().open(node.data.note);
                      node.toggle();
                    } else if (node.isLeaf) void actions().open(node.id);
                    else node.toggle();
                  }}
                  onSelect={(nodes) => actions().select(nodes.length ? nodes[nodes.length - 1].id : null)}
                  onToggle={(id) => {
                    actions().setExpanded(id, !!treeRef.current?.isOpen(id));
                    requestAnimationFrame(recount);
                  }}
                  onRename={async ({ id, name, node }) => {
                    const wasOpen = node.isOpen;
                    // a page renames its note and its folder together (keeps "X/X.md")
                    if (node.data.note && name.trim() && name.trim() !== node.data.name) await actions().rename(node.data.note, name);
                    const to = await actions().rename(id, name);
                    if (to && wasOpen) treeRef.current?.open(to);
                  }}
                  onMove={async ({ dragIds, parentId, parentNode, index }) => {
                    const inFolder = parentNode && !parentNode.isRoot;
                    const dir = inFolder ? (parentId ?? wsDir) : wsDir;
                    // Manual order: the target folder's children as shown, with the dragged items at the drop index.
                    const siblings = (inFolder ? parentNode.children : treeRef.current?.root.children) ?? [];
                    const before = siblings.slice(0, index).filter((n) => dragIds.includes(n.id)).length;
                    const names = siblings.filter((n) => !dragIds.includes(n.id)).map((n) => n.data.name);
                    names.splice(Math.max(0, index - before), 0, ...dragIds.map((id) => id.slice(id.lastIndexOf("/") + 1)));
                    const outside = dragIds.filter((id) => folderOf(id) !== dir);
                    if (inFolder) treeRef.current?.open(dir);
                    if (outside.length) await actions().move(outside, dir);
                    actions().reorder(dir, names);
                  }}
                >
                  {Row}
                </Tree>
              )}
            </div>
          </MenuCtx.Provider>
        </Section>

        <Section
          id="notepad"
          title="Notepad"
          minH="min-h-[56px]"
          actions={<button title="New untitled note (Ctrl+N)" className={iconBtn} onClick={() => void actions().newNotepadNote()}><IconFilePlus /></button>}
        >
          <div className="min-h-0 overflow-y-auto">
            {notepad.length === 0 ? (
              <div className="px-3 py-1 text-xs text-muted">Ctrl+N creates an untitled note here</div>
            ) : (
              notepad.map((p) => <NotepadRow key={p} path={p} onMenu={padMenu(p)} editing={padEdit === p} setEditing={(on) => setPadEdit(on ? p : null)} />)
            )}
          </div>
        </Section>

        <Section id="recent" title="Recent">
          {recentNotes.length === 0 ? (
            <div className="px-3 py-1 text-xs text-muted">Nothing opened yet</div>
          ) : (
            recentNotes.map((p) => <NoteRow key={p} path={p} hint={folderOf(p) ? folderOf(p).split("/").slice(-2).join(" / ") : "vault root"} />)
          )}
        </Section>
        <div className="shrink-0 border-t border-line" />
      </div>
      {menu && <ContextMenu {...menu} onClose={() => setMenu(null)} />}
    </aside>
  );
}
