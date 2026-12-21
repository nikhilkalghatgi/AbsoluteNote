import { useEffect, useRef, useState } from "react";
import { useVault } from "../state/vault";
import { useEditorStore } from "../state/editor";
import { clearQuery, findInfo, replaceAll, replaceCurrent, setQuery, step } from "../editor/findReplace";
import { IconChevronDown, IconChevronUp, IconClose } from "./icons";

/** Ctrl+F (find) / Ctrl+H (find + replace) bar for the open note. */
export function FindBar() {
  const find = useVault((s) => s.find);
  const editor = useEditorStore((s) => s.editor);
  const [q, setQ] = useState("");
  const [rep, setRep] = useState("");
  const [cs, setCs] = useState(false);
  const [showReplace, setShowReplace] = useState(false);
  const [info, setInfo] = useState({ index: 0, total: 0 });
  const qRef = useRef<HTMLInputElement>(null);
  const rRef = useRef<HTMLInputElement>(null);

  // Opened (again): prefill with a one-line selection, focus the right box.
  useEffect(() => {
    if (!find) return;
    setShowReplace((v) => v || find.replace);
    const ed = useEditorStore.getState().editor;
    if (ed) {
      const { from, to } = ed.state.selection;
      const sel = ed.state.doc.textBetween(from, to, "\n");
      if (sel && !sel.includes("\n") && sel.length < 200) setQ(sel);
    }
    requestAnimationFrame(() => {
      const el = find.replace && q ? rRef.current : qRef.current;
      el?.focus();
      el?.select();
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [find?.tick]);

  // Query → highlights (also re-applied when the note / editor changes).
  useEffect(() => {
    if (!editor || editor.isDestroyed) return;
    if (!find) return clearQuery(editor);
    setQuery(editor, q, cs);
    setInfo(findInfo(editor));
  }, [editor, q, cs, find]);

  // Keep "n of m" fresh while the note changes.
  useEffect(() => {
    if (!editor || !find) return;
    const upd = () => setInfo(findInfo(editor));
    editor.on("transaction", upd);
    return () => {
      editor.off("transaction", upd);
    };
  }, [editor, find]);

  if (!find) return null;
  const close = () => {
    useVault.getState().closeFind();
    editor?.commands.focus();
  };
  const ed = editor && !editor.isDestroyed ? editor : null;
  const btn = "w-6 h-6 rounded flex items-center justify-center text-muted hover:text-fg hover:bg-hover disabled:opacity-40";
  const box = "h-6 px-2 w-56 border border-line rounded bg-app outline-none focus:border-accent select-text text-[13px]";

  return (
    <div className="no-print absolute top-2 right-4 z-30 p-1.5 rounded-md border border-line bg-app shadow-lg flex gap-1">
      <button title={showReplace ? "Hide replace" : "Show replace (Ctrl+H)"} className={`${btn} self-start`} onClick={() => setShowReplace((v) => !v)}>
        <span className={`transition-transform ${showReplace ? "" : "-rotate-90"}`}><IconChevronDown /></span>
      </button>
      <div className="flex flex-col gap-1">
        <div className="flex items-center gap-1">
          <input
            ref={qRef}
            value={q}
            placeholder="Find"
            onChange={(e) => setQ(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Escape") close();
              else if (e.key === "Enter" && ed) step(ed, e.shiftKey ? -1 : 1);
              else return;
              e.preventDefault();
            }}
            className={box}
          />
          <button title="Match case" className={`${btn} w-7 text-[11px] font-semibold ${cs ? "!text-accent bg-selected" : ""}`} onClick={() => setCs((v) => !v)}>
            Aa
          </button>
          <span className="w-16 text-center text-xs text-muted tabular-nums">{q ? (info.total ? `${info.index + 1} of ${info.total}` : "No results") : ""}</span>
          <button title="Previous (Shift+Enter)" className={btn} disabled={!info.total} onClick={() => ed && step(ed, -1)}><IconChevronUp /></button>
          <button title="Next (Enter)" className={btn} disabled={!info.total} onClick={() => ed && step(ed, 1)}><IconChevronDown /></button>
          <button title="Close (Esc)" className={btn} onClick={close}><IconClose /></button>
        </div>
        {showReplace && (
          <div className="flex items-center gap-1">
            <input
              ref={rRef}
              value={rep}
              placeholder="Replace"
              onChange={(e) => setRep(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Escape") close();
                else if (e.key === "Enter" && ed) {
                  if (e.ctrlKey && e.altKey) replaceAll(ed, rep);
                  else replaceCurrent(ed, rep);
                } else return;
                e.preventDefault();
              }}
              className={box}
            />
            <button title="Replace (Enter)" className="h-6 px-2 rounded text-xs border border-line hover:bg-hover disabled:opacity-40" disabled={!info.total} onClick={() => ed && replaceCurrent(ed, rep)}>
              Replace
            </button>
            <button
              title="Replace all (Ctrl+Alt+Enter)"
              className="h-6 px-2 rounded text-xs border border-line hover:bg-hover disabled:opacity-40"
              disabled={!info.total}
              onClick={() => {
                if (!ed) return;
                const n = replaceAll(ed, rep);
                useVault.getState().notify(`Replaced ${n} occurrence${n === 1 ? "" : "s"}.`);
              }}
            >
              All
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
