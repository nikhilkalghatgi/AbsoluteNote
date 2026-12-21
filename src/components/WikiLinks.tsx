import { useEffect, useMemo, useRef, useState } from "react";
import Fuse from "fuse.js";
import { storage } from "../storage";
import { findNode, flattenNotes, useVault } from "../state/vault";
import { useEditorStore } from "../state/editor";
import { setWikiHooks, type SuggestMatch } from "../editor/wikiLink";
import { buildNoteIndex, linkTextFor, resolveWikiTarget, type NoteIndex } from "../editor/wikiResolve";

type Item = { kind: "note"; path: string; name: string; dir: string } | { kind: "new"; text: string };

/** Wires wiki-link behaviour (resolve / Ctrl+click open / [[ autocomplete) and the rename prompt. */
export function WikiLinks() {
  const tree = useVault((s) => s.tree);
  const notes = useMemo(() => flattenNotes(tree), [tree]);
  const idx = useMemo(() => buildNoteIndex(notes.map((n) => n.path)), [notes]);
  const idxRef = useRef<NoteIndex>(idx);
  idxRef.current = idx;

  // Resolution + opening (repaints mounted links whenever the note list changes).
  useEffect(() => {
    setWikiHooks({
      resolve: (target) => resolveWikiTarget(target, idxRef.current, useVault.getState().openPath),
      open: (target) => void openTarget(target, idxRef.current),
    });
  }, [idx]);

  return (
    <>
      <Suggest notes={notes} idx={idx} />
      <LinkPrompt />
    </>
  );
}

async function openTarget(target: string, idx: NoteIndex) {
  const s = useVault.getState();
  const path = resolveWikiTarget(target, idx, s.openPath);
  if (path) return s.open(path);
  // Missing → create it: in the named folder if it exists, else at the vault root (Obsidian default).
  const clean = target.split("#")[0].trim().replace(/\\/g, "/").replace(/\.md$/i, "");
  const slash = clean.lastIndexOf("/");
  const dir = slash > 0 ? clean.slice(0, slash) : "";
  const name = clean.slice(slash + 1);
  if (!name) return;
  try {
    const created = await storage.createNote(dir && findNode(s.tree, dir)?.kind === "dir" ? dir : "", name);
    await s.refreshTree();
    await s.open(created);
  } catch (e) {
    s.notify(`Couldn't create "${name}": ${e instanceof Error ? e.message : String(e)}`);
  }
}

function Suggest({ notes, idx }: { notes: ReturnType<typeof flattenNotes>; idx: NoteIndex }) {
  const [match, setMatch] = useState<SuggestMatch | null>(null);
  const [at, setAt] = useState<{ left: number; bottom: number } | null>(null);
  const [sel, setSel] = useState(0);
  const dismissedAt = useRef<number | null>(null); // Escape hides the list until a new [[ is typed
  const listRef = useRef<HTMLDivElement>(null);

  const all = useMemo(
    () => notes.map((n) => ({ kind: "note" as const, path: n.path, name: n.name.replace(/\.md$/i, ""), dir: n.path.includes("/") ? n.path.slice(0, n.path.lastIndexOf("/")) : "" })),
    [notes],
  );
  const fuse = useMemo(() => new Fuse(all, { keys: [{ name: "name", weight: 0.8 }, { name: "dir", weight: 0.2 }], threshold: 0.4, ignoreLocation: true }), [all]);

  const items = useMemo<Item[]>(() => {
    if (!match) return [];
    const q = match.query.trim();
    if (!q) {
      const recent = useVault.getState().recent;
      const byPath = new Map(all.map((n) => [n.path, n]));
      return [...recent.map((p) => byPath.get(p)).filter((n): n is (typeof all)[number] => !!n), ...all.filter((n) => !recent.includes(n.path))].slice(0, 8);
    }
    const found: Item[] = fuse.search(q, { limit: 8 }).map((r) => r.item);
    const exact = all.some((n) => n.name.toLowerCase() === q.toLowerCase());
    return exact ? found : [...found, { kind: "new", text: q }];
  }, [match, fuse, all]);

  // Latest values for the key handler (called from inside ProseMirror).
  const live = useRef({ match, items, sel });
  live.current = { match, items, sel };

  const choose = (item: Item | undefined) => {
    const m = live.current.match;
    const editor = useEditorStore.getState().editor;
    if (!item || !m || !editor) return;
    const target = item.kind === "note" ? linkTextFor(item.path, idx) : item.text;
    editor.chain().focus().insertContentAt({ from: m.from, to: m.to }, { type: "wikiLink", attrs: { target, alias: null } }).run();
  };

  useEffect(() => {
    setWikiHooks({
      suggest: {
        onChange: (raw, pos) => {
          if (!raw) dismissedAt.current = null; // the [[ is gone: next one may show the list again
          const m = raw && dismissedAt.current === raw.from ? null : raw;
          setMatch((prev) => (prev?.from === m?.from && prev?.query === m?.query ? prev : m));
          setAt(pos);
          if (!m) setSel(0);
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
      },
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [idx]);

  useEffect(() => setSel(0), [match?.query]);
  useEffect(() => {
    listRef.current?.querySelector(`[data-i="${sel}"]`)?.scrollIntoView({ block: "nearest" });
  }, [sel]);

  if (!match || !at || !items.length) return null;
  const left = Math.min(at.left, window.innerWidth - 330);
  return (
    <div
      ref={listRef}
      className="fixed z-50 w-80 max-h-64 overflow-y-auto py-1 rounded-md border border-line bg-app shadow-lg"
      style={{ left, top: at.bottom + 4 }}
      onMouseDown={(e) => e.preventDefault()} // keep editor focus (and the match) while clicking
    >
      {items.map((item, i) => (
        <div
          key={item.kind === "note" ? item.path : "__new"}
          data-i={i}
          onMouseMove={() => setSel(i)}
          onClick={() => choose(item)}
          className={`px-3 py-1 cursor-pointer flex items-baseline gap-2 ${i === sel ? "bg-selected" : ""}`}
        >
          {item.kind === "note" ? (
            <>
              <span className="truncate">{item.name}</span>
              <span className="truncate text-xs text-muted">{item.dir}</span>
            </>
          ) : (
            <span className="truncate text-muted">
              Link to new note “<span className="text-fg">{item.text}</span>”
            </span>
          )}
        </div>
      ))}
    </div>
  );
}

function LinkPrompt() {
  const p = useVault((s) => s.linkPrompt);
  const resolve = useVault((s) => s.resolveLinkPrompt);
  useEffect(() => {
    if (!p) return;
    const key = (e: KeyboardEvent) => {
      if (e.key === "Escape") void resolve(false);
      if (e.key === "Enter") void resolve(true);
    };
    window.addEventListener("keydown", key, true);
    return () => window.removeEventListener("keydown", key, true);
  }, [p, resolve]);
  if (!p) return null;
  const name = (x: string) => x.slice(x.lastIndexOf("/") + 1).replace(/\.md$/i, "");
  return (
    <div className="fixed inset-0 z-50 bg-black/10 flex items-start justify-center pt-[18vh]">
      <div className="w-[440px] rounded-lg border border-line bg-app shadow-2xl p-4 space-y-3">
        <div className="font-semibold">Update links?</div>
        <p className="text-muted">
          {p.links} link{p.links === 1 ? "" : "s"} in {p.files.length} note{p.files.length === 1 ? "" : "s"} {p.moves.length === 1 ? <>point to “{name(p.moves[0][0])}”. Rewrite them to “{p.moves[0][1]}”?</> : <>point to the moved items. Rewrite them?</>}
        </p>
        <div className="max-h-32 overflow-y-auto text-xs text-muted">
          {p.files.map((f) => (
            <div key={f} className="truncate">{f}</div>
          ))}
        </div>
        <div className="flex justify-end gap-2">
          <button onClick={() => void resolve(false)} className="px-3 h-7 rounded border border-line hover:bg-hover">Don't update</button>
          <button autoFocus onClick={() => void resolve(true)} className="px-3 h-7 rounded bg-accent hover:bg-accent-hover text-white">Update links</button>
        </div>
      </div>
    </div>
  );
}
