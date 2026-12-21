import { useEffect, useMemo, useRef, useState } from "react";
import Fuse from "fuse.js";
import { flattenNotes, useVault } from "../state/vault";

interface Item {
  path: string;
  name: string;
  dir: string;
}

/** Ctrl+P: fuzzy finder over note names (folder path weighs less). Empty query → recent notes. */
export function QuickOpen() {
  const openFlag = useVault((s) => s.quickOpen);
  const tree = useVault((s) => s.tree);
  const recent = useVault((s) => s.recent);
  const notepad = useVault((s) => s.notepad);
  const { setQuickOpen, open } = useVault.getState();
  const [q, setQ] = useState("");
  const [sel, setSel] = useState(0);
  const listRef = useRef<HTMLDivElement>(null);

  const items = useMemo<Item[]>(
    () => [
      ...flattenNotes(tree).map((n) => ({
        path: n.path,
        name: n.name.replace(/\.md$/i, ""),
        dir: n.path.includes("/") ? n.path.slice(0, n.path.lastIndexOf("/")) : "",
      })),
      // Notepad notes show up as "Notepad".
      ...notepad.map((p) => ({ path: p, name: p.slice(p.lastIndexOf("/") + 1).replace(/\.md$/i, ""), dir: "Notepad" })),
    ],
    [tree, notepad],
  );
  const fuse = useMemo(
    () => new Fuse(items, { keys: [{ name: "name", weight: 0.8 }, { name: "dir", weight: 0.2 }], threshold: 0.4, ignoreLocation: true }),
    [items],
  );
  const results = useMemo(() => {
    if (!q.trim()) {
      const byPath = new Map(items.map((i) => [i.path, i]));
      const rec = recent.map((p) => byPath.get(p)).filter((i): i is Item => !!i);
      return [...rec, ...items.filter((i) => !recent.includes(i.path))].slice(0, 50);
    }
    return fuse.search(q.trim(), { limit: 50 }).map((r) => r.item);
  }, [q, fuse, items, recent]);

  useEffect(() => {
    if (openFlag) {
      setQ("");
      setSel(0);
    }
  }, [openFlag]);
  useEffect(() => setSel(0), [q]);
  useEffect(() => {
    listRef.current?.querySelector(`[data-i="${sel}"]`)?.scrollIntoView({ block: "nearest" });
  }, [sel]);

  if (!openFlag) return null;
  const choose = (item?: Item) => {
    setQuickOpen(false);
    if (item) void open(item.path);
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/10 flex justify-center pt-[12vh]" onMouseDown={() => choose()}>
      <div className="w-[560px] max-w-[90vw] h-fit rounded-lg border border-line bg-app shadow-2xl overflow-hidden" onMouseDown={(e) => e.stopPropagation()}>
        <input
          autoFocus
          value={q}
          onChange={(e) => setQ(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "ArrowDown") {
              e.preventDefault();
              setSel((s) => Math.min(s + 1, results.length - 1));
            } else if (e.key === "ArrowUp") {
              e.preventDefault();
              setSel((s) => Math.max(s - 1, 0));
            } else if (e.key === "Enter") {
              e.preventDefault();
              choose(results[sel]);
            } else if (e.key === "Escape") {
              e.preventDefault();
              choose();
            }
          }}
          placeholder="Open note…"
          className="w-full h-11 px-4 text-[15px] outline-none border-b border-line select-text"
        />
        <div ref={listRef} className="max-h-[50vh] overflow-y-auto py-1">
          {results.length === 0 && <div className="px-4 py-2 text-muted">No matching notes</div>}
          {results.map((item, i) => (
            <div
              key={item.path}
              data-i={i}
              onMouseMove={() => setSel(i)}
              onClick={() => choose(item)}
              className={`px-4 py-1.5 cursor-pointer flex items-baseline gap-2 ${i === sel ? "bg-selected" : ""}`}
            >
              <span className="truncate">{item.name}</span>
              <span className="truncate text-xs text-muted">{item.dir}</span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
