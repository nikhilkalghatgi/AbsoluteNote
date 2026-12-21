import { useEffect, useMemo, useRef, useState } from "react";
import { useEditorStore } from "../state/editor";
import { setSlashHooks, type SlashMatch } from "../editor/slashMenu";
import { COMMANDS, type Cmd } from "../editor/insertCommands";

/** Popup for the "/" command menu (see editor/slashMenu.ts). */
export function SlashMenu() {
  const [match, setMatch] = useState<SlashMatch | null>(null);
  const [at, setAt] = useState<{ left: number; bottom: number } | null>(null);
  const [sel, setSel] = useState(0);
  const dismissedAt = useRef<number | null>(null); // Escape hides the menu until a new "/" is typed
  const listRef = useRef<HTMLDivElement>(null);

  const items = useMemo(() => {
    if (!match) return [];
    const q = match.query.toLowerCase();
    if (!q) return COMMANDS;
    const starts = COMMANDS.filter((c) => c.keys.some((k) => k.startsWith(q)) || c.label.toLowerCase().startsWith(q));
    const contains = COMMANDS.filter((c) => !starts.includes(c) && (c.label.toLowerCase().includes(q) || c.keys.some((k) => k.includes(q))));
    return [...starts, ...contains];
  }, [match]);

  const live = useRef({ match, items, sel });
  live.current = { match, items, sel };

  const choose = (cmd: Cmd | undefined) => {
    const m = live.current.match;
    const editor = useEditorStore.getState().editor;
    if (!cmd || !m || !editor) return;
    setMatch(null);
    cmd.run(editor, { from: m.from, to: m.to });
  };

  useEffect(() => {
    setSlashHooks({
      onChange: (raw, pos) => {
        if (!raw) dismissedAt.current = null;
        const m = raw && dismissedAt.current === raw.from ? null : raw;
        setMatch((prev) => (prev?.from === m?.from && prev?.query === m?.query ? prev : m));
        setAt(pos);
      },
      onKey: (e) => {
        const { match: m, items: list } = live.current;
        if (!m || !list.length) return false;
        if (e.key === "ArrowDown") setSel((s) => (s + 1) % list.length);
        else if (e.key === "ArrowUp") setSel((s) => (s - 1 + list.length) % list.length);
        else if (e.key === "Enter" || e.key === "Tab") choose(list[live.current.sel]);
        else if (e.key === "Escape") {
          dismissedAt.current = m.from;
          setMatch(null);
        } else return false;
        e.preventDefault();
        return true;
      },
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => setSel(0), [match?.query]);
  useEffect(() => {
    listRef.current?.querySelector(`[data-i="${sel}"]`)?.scrollIntoView({ block: "nearest" });
  }, [sel]);

  if (!match || !at || !items.length) return null;
  const left = Math.min(at.left, window.innerWidth - 270);
  const top = at.bottom + 4 + 300 > window.innerHeight ? Math.max(8, at.bottom - 330) : at.bottom + 4;
  return (
    <div
      ref={listRef}
      className="fixed z-50 w-64 max-h-80 overflow-y-auto py-1 rounded-md border border-line bg-app shadow-lg"
      style={{ left, top }}
      onMouseDown={(e) => e.preventDefault()}
    >
      <div className="px-3 pt-1 pb-0.5 text-[11px] font-semibold uppercase tracking-wide text-muted">Insert</div>
      {items.map((c, i) => (
        <div
          key={c.id}
          data-i={i}
          onMouseMove={() => setSel(i)}
          onClick={() => choose(c)}
          className={`px-3 py-1 cursor-pointer flex items-baseline gap-2 ${i === sel ? "bg-selected" : ""}`}
        >
          <span className="flex-1">{c.label}</span>
          <span className="text-xs text-muted font-mono">{c.hint}</span>
        </div>
      ))}
    </div>
  );
}
