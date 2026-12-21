import { useEffect, useState } from "react";
import type { Editor } from "@tiptap/core";
import { useVault } from "../state/vault";
import { useEditorStore } from "../state/editor";
import { IconChevronRight } from "./icons";

interface Hit {
  from: number;
  to: number;
  text: string;
}

/** Highlighted passages in reading order: one entry per contiguous ==highlight== run inside a block. */
function collect(editor: Editor): Hit[] {
  const out: Hit[] = [];
  editor.state.doc.descendants((node, pos) => {
    if (!node.isTextblock) return true;
    let cur: Hit | null = null;
    node.forEach((child, offset) => {
      const lit = child.isText && child.marks.some((m) => m.type.name === "highlight");
      const at = pos + 1 + offset;
      if (lit && cur && cur.to === at) {
        cur.to = at + child.nodeSize;
        cur.text += child.text;
      } else if (lit) {
        cur = { from: at, to: at + child.nodeSize, text: child.text! };
        out.push(cur);
      } else cur = null;
    });
    return false;
  });
  return out.filter((h) => h.text.trim());
}

/** Collapsible list of the note's highlights, under the editor; click one to jump to it. */
export function HighlightsPanel() {
  const editor = useEditorStore((s) => s.editor);
  const open = useVault((s) => s.highlightsOpen);
  const [hits, setHits] = useState<Hit[]>([]);

  useEffect(() => {
    if (!editor) return setHits([]);
    const upd = () => !editor.isDestroyed && setHits(collect(editor));
    upd();
    editor.on("update", upd);
    return () => {
      editor.off("update", upd);
    };
  }, [editor]);

  if (!editor || !hits.length) return null;
  return (
    <div className="no-print shrink-0 border-t border-line bg-sidebar">
      <button className="w-full h-7 flex items-center gap-1 px-2 text-left hover:bg-hover select-none" onClick={() => useVault.getState().toggleHighlights()}>
        <span className={`w-4 h-4 text-muted transition-transform ${open ? "rotate-90" : ""}`}><IconChevronRight /></span>
        <span className="text-[11px] font-semibold uppercase tracking-wide text-muted">Highlights</span>
        <span className="ml-1 px-1.5 rounded-full bg-[var(--mark-bg)] text-[11px] tabular-nums">{hits.length}</span>
      </button>
      {open && (
        <ol className="max-h-48 overflow-y-auto pb-1">
          {hits.map((h, i) => (
            <li
              key={`${h.from}-${i}`}
              className="flex gap-2 px-3 py-1 cursor-pointer hover:bg-hover"
              onClick={() => editor.chain().focus().setTextSelection({ from: h.from, to: h.to }).scrollIntoView().run()}
            >
              <span className="w-6 shrink-0 text-right text-muted tabular-nums">{i + 1}.</span>
              <span className="min-w-0 select-text"><mark className="bg-[var(--mark-bg)] rounded-sm px-0.5">{h.text}</mark></span>
            </li>
          ))}
        </ol>
      )}
    </div>
  );
}
