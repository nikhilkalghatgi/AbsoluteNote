import { useLayoutEffect, useRef, useState } from "react";
import { useVault } from "../state/vault";
import { ContextMenu, type MenuItem } from "./ContextMenu";
import { saveNoteAs } from "../app/importExport";
import { IconChevronDown, IconNote, IconPin, IconPlus } from "./icons";
import { useSize } from "./useSize";

const nameOf = (p: string) => p.slice(p.lastIndexOf("/") + 1).replace(/\.md$/i, "");

/** Space kept for the "+" button and a grabbable drag area, and the overflow button's width. */
const PLUS_W = 40;
const MIN_DRAG_W = 48;
const OVERFLOW_W = 44;
const EST_TAB_W = 150; // until a tab has been measured

/**
 * Which tabs to hide: unpinned tabs collapse from the left once the strip is full. Pinned tabs and the
 * active tab always stay visible.
 */
function overflowed(tabs: string[], pinned: string[], active: string | null, width: (p: string) => number, room: number): Set<string> {
  const total = tabs.reduce((n, p) => n + width(p), 0);
  if (total <= room) return new Set();
  let budget = room - OVERFLOW_W;
  const keep = new Set<string>();
  for (const p of tabs) if (pinned.includes(p) || p === active) (keep.add(p), (budget -= width(p)));
  for (let i = tabs.length - 1; i >= 0; i--) {
    const p = tabs[i];
    if (keep.has(p)) continue;
    if (width(p) > budget) break; // everything further left collapses too
    keep.add(p);
    budget -= width(p);
  }
  return new Set(tabs.filter((p) => !keep.has(p)));
}

/** Tabs: click to activate, ✕ / middle-click to close, drag to reorder, ● = unsaved edits, right-click menu.
 *  Pinned tabs stay at the left and ignore Ctrl+W / middle-click. Tabs that don't fit go into a dropdown at the
 *  left of the unpinned tabs. Also holds the "+" button and the window drag area of the top bar. */
export function Tabs() {
  const tabs = useVault((s) => s.tabs);
  const active = useVault((s) => s.openPath);
  const dirty = useVault((s) => s.dirty);
  const pinned = useVault((s) => s.pinned);
  const [menu, setMenu] = useState<{ x: number; y: number; items: MenuItem[] } | null>(null);
  const { open, closeTab, moveTab, newNotepadNote } = useVault.getState();
  const [drag, setDrag] = useState<number | null>(null);
  const [over, setOver] = useState<number | null>(null);

  // Measure the strip and each rendered tab; re-render when a measured width changes.
  const [rootRef, size] = useSize<HTMLDivElement>();
  const widths = useRef(new Map<string, number>());
  const [, bump] = useState(0);
  useLayoutEffect(() => {
    let changed = false;
    rootRef.current?.querySelectorAll<HTMLElement>("[data-tab]").forEach((el) => {
      const w = el.offsetWidth;
      if (Math.abs((widths.current.get(el.dataset.tab!) ?? -10) - w) > 1) {
        widths.current.set(el.dataset.tab!, w);
        changed = true;
      }
    });
    if (changed) bump((n) => n + 1);
  });

  const room = size.width - PLUS_W - MIN_DRAG_W;
  const hidden = size.width ? overflowed(tabs, pinned, active, (p) => widths.current.get(p) ?? EST_TAB_W, room) : new Set<string>();
  const visible = tabs.filter((p) => !hidden.has(p));
  const firstUnpinned = visible.findIndex((p) => !pinned.includes(p));

  const showOverflow = (e: React.MouseEvent) => {
    const r = e.currentTarget.getBoundingClientRect();
    setMenu({
      x: r.left,
      y: r.bottom + 2,
      items: [
        { label: `${hidden.size} more tab${hidden.size === 1 ? "" : "s"}`, heading: true, onClick: () => {} },
        ...tabs.filter((p) => hidden.has(p)).map((p) => ({ label: `${dirty[p] ? "● " : ""}${nameOf(p)}`, onClick: () => void open(p) })),
      ],
    });
  };

  const overflowBtn = hidden.size > 0 && (
    <button
      key="__overflow"
      title={`${hidden.size} more tab${hidden.size === 1 ? "" : "s"}`}
      onClick={showOverflow}
      className="h-7 mb-0.5 mx-1 px-1.5 shrink-0 self-end flex items-center gap-0.5 rounded-md text-xs text-muted hover:text-fg hover:bg-hover tabular-nums"
    >
      <IconChevronDown />
      {hidden.size}
    </button>
  );

  return (
    <div ref={rootRef} className="flex-1 min-w-0 self-stretch flex items-end overflow-hidden">
      {visible.map((path, vi) => {
        const i = tabs.indexOf(path); // index in the full list (reorder / drag)
        const isActive = path === active;
        const isPinned = pinned.includes(path);
        // Thin divider between two inactive tabs (Obsidian style).
        const prev = visible[vi - 1];
        const divider = vi > 0 && !isActive && prev !== active && !(vi === firstUnpinned && hidden.size);
        return [
          vi === firstUnpinned ? overflowBtn : null,
          <div
            key={path}
            data-tab={path}
            draggable
            title={path}
            onClick={() => void open(path)}
            onAuxClick={(e) => e.button === 1 && !isPinned && void closeTab(path)}
            onContextMenu={(e) => {
              e.preventDefault();
              e.stopPropagation();
              const s = useVault.getState();
              setMenu({
                x: e.clientX,
                y: e.clientY,
                items: [
                  { label: "Close", onClick: () => void closeTab(path) },
                  { label: "Close others", onClick: () => void s.closeOthers(path) },
                  { label: "Save as…", separator: true, onClick: () => void saveNoteAs(path) },
                  { label: isPinned ? "Unpin tab" : "Pin tab", onClick: () => s.togglePin(path) },
                  { label: "Rename…", separator: true, onClick: () => s.setRenamePrompt(path) },
                  { label: "Delete", danger: true, onClick: () => void s.trash([path]) },
                ],
              });
            }}
            onDragStart={(e) => {
              setDrag(i);
              e.dataTransfer.effectAllowed = "move";
              e.dataTransfer.setData("text/plain", path);
            }}
            onDragOver={(e) => {
              if (drag === null) return;
              e.preventDefault();
              setOver(i);
            }}
            onDrop={(e) => {
              e.preventDefault();
              if (drag !== null) moveTab(drag, i);
              setDrag(null);
              setOver(null);
            }}
            onDragEnd={() => {
              setDrag(null);
              setOver(null);
            }}
            className={`group relative h-8 shrink-0 flex items-center gap-1.5 max-w-52 min-w-24 pl-2.5 pr-1.5 rounded-t-lg cursor-pointer select-none ${
              isActive
                ? "bg-app text-fg font-medium border border-b-0 border-line -mb-px h-[33px] shadow-[inset_0_2px_0_var(--accent)] z-10"
                : "text-muted hover:bg-hover hover:text-fg"
            } ${divider ? "before:absolute before:left-0 before:top-2 before:bottom-2 before:w-px before:bg-line" : ""} ${over === i && drag !== null && drag !== i ? "shadow-[inset_2px_0_0_var(--accent)]" : ""}`}
          >
            <span className={`shrink-0 flex ${isActive ? "text-fg" : "text-muted"}`}><IconNote /></span>
            <span className="truncate flex-1">{nameOf(path)}</span>
            {isPinned && dirty[path] && <span className="shrink-0 text-[11px]">●</span>}
            {isPinned && <span className="shrink-0 text-muted pr-1" title="Pinned"><IconPin /></span>}
            {!isPinned && (
              <button
                title="Close (Ctrl+W)"
                onClick={(e) => {
                  e.stopPropagation();
                  void closeTab(path);
                }}
                className="relative w-5 h-5 shrink-0 rounded hover:bg-line text-[11px] leading-none"
              >
                {/* Dirty dot, replaced by ✕ on hover (VS Code style). */}
                {dirty[path] ? (
                  <>
                    <span className="group-hover:hidden">●</span>
                    <span className="hidden group-hover:inline">✕</span>
                  </>
                ) : (
                  <span className={isActive ? "" : "invisible group-hover:visible"}>✕</span>
                )}
              </button>
            )}
          </div>,
        ];
      })}
      {firstUnpinned < 0 && overflowBtn}
      <button
        title="New note (Ctrl+N)"
        onClick={() => void newNotepadNote()}
        className="w-8 h-8 ml-1 shrink-0 self-center rounded flex items-center justify-center text-muted hover:text-fg hover:bg-hover"
      >
        <IconPlus />
      </button>
      <div data-tauri-drag-region className="flex-1 self-stretch min-w-12" />
      {menu && <ContextMenu {...menu} onClose={() => setMenu(null)} />}
    </div>
  );
}
