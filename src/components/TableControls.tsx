/**
 * Table helpers drawn over the editor scroller (Confluence-style):
 *  - a "+" left of the nearest row border / above the nearest column border inserts there
 *    (the last border adds at the end)
 *  - dragging a row's bottom border sets that row's height (double-click resets it)
 *  - before a column drag, every column is pinned to its width so only the dragged one changes
 */
import { useEffect, useState, type RefObject } from "react";
import type { Editor } from "@tiptap/react";
import { freezeColumns, insertAt, tablePosOf } from "../editor/tableOps";

const EDGE = 4; // px from a row border that counts as "on" it
const NEAR = 32; // px around a table that keeps its controls visible
const MIN_ROW = 24;
const BTN = 16;

type Hover = { el: HTMLTableElement; x: number; y: number }; // client coords of the mouse
type Line = { left: number; top: number; width: number; height: number };

function rowAt(table: HTMLTableElement, x: number, y: number): HTMLTableRowElement | null {
  const t = table.getBoundingClientRect();
  if (x < t.left || x > t.right) return null;
  for (const tr of Array.from(table.rows)) if (Math.abs(y - tr.getBoundingClientRect().bottom) <= EDGE) return tr;
  return null;
}

function rowPos(editor: Editor, tr: HTMLTableRowElement): number | null {
  const cell = tr.cells[0];
  if (!cell) return null;
  const $p = editor.state.doc.resolve(editor.view.posAtDOM(cell, 0));
  for (let d = $p.depth; d > 0; d--) if ($p.node(d).type.name === "tableRow") return $p.before(d);
  return null;
}

const nearest = (vals: number[], v: number) => vals.reduce((best, x, i) => (Math.abs(x - v) < Math.abs(vals[best] - v) ? i : best), 0);

export function TableControls({ editor, scroller }: { editor: Editor | null; scroller: RefObject<HTMLDivElement | null> }) {
  const [hover, setHover] = useState<Hover | null>(null);
  const [guide, setGuide] = useState<Line | null>(null);
  const [, bump] = useState(0);

  useEffect(() => {
    const sc = scroller.current;
    if (!sc || !editor) return;
    let dragging = false;
    const setCursor = (on: boolean) => document.body.classList.toggle("an-row-resize", on);

    const onMove = (e: MouseEvent) => {
      if (dragging) return;
      if ((e.target as HTMLElement).closest?.(".table-add")) return; // keep the button where it is
      const hit = Array.from(sc.querySelectorAll<HTMLTableElement>(".ProseMirror table")).find((t) => {
        const r = t.getBoundingClientRect();
        return e.clientX >= r.left - NEAR && e.clientX <= r.right + NEAR && e.clientY >= r.top - NEAR && e.clientY <= r.bottom + NEAR;
      });
      setHover(hit ? { el: hit, x: e.clientX, y: e.clientY } : null);
      setCursor(!!hit && editor.isEditable && !!rowAt(hit, e.clientX, e.clientY));
    };

    const onDown = (e: MouseEvent) => {
      if (e.button !== 0 || !editor.isEditable) return;
      const t = (e.target as HTMLElement).closest?.("table") as HTMLTableElement | null;
      if (!t) return;
      // Column border grabbed (prosemirror-tables marks the editor): pin all widths first.
      if (editor.view.dom.classList.contains("resize-cursor")) {
        freezeColumns(editor.view, t);
        return;
      }
      const tr = rowAt(t, e.clientX, e.clientY);
      if (!tr) return;
      e.preventDefault();
      e.stopPropagation();
      dragging = true;
      setHover(null);
      const startY = e.clientY;
      const startH = tr.getBoundingClientRect().height;
      const place = (h: number) => {
        const s = sc.getBoundingClientRect();
        const tb = t.getBoundingClientRect();
        setGuide({ left: tb.left - s.left + sc.scrollLeft, top: tr.getBoundingClientRect().top - s.top + sc.scrollTop + h, width: tb.width, height: 0 });
      };
      place(startH);
      const move = (ev: MouseEvent) => place(Math.max(MIN_ROW, startH + ev.clientY - startY));
      const up = (ev: MouseEvent) => {
        window.removeEventListener("mousemove", move);
        window.removeEventListener("mouseup", up);
        dragging = false;
        setGuide(null);
        setCursor(false);
        const h = Math.round(Math.max(MIN_ROW, startH + ev.clientY - startY));
        const pos = rowPos(editor, tr);
        if (pos == null || Math.abs(h - startH) < 2) return;
        const node = editor.state.doc.nodeAt(pos)!;
        editor.view.dispatch(editor.state.tr.setNodeMarkup(pos, undefined, { ...node.attrs, height: h }));
      };
      window.addEventListener("mousemove", move);
      window.addEventListener("mouseup", up);
    };

    const onDbl = (e: MouseEvent) => {
      const t = (e.target as HTMLElement).closest?.("table") as HTMLTableElement | null;
      const tr = t && rowAt(t, e.clientX, e.clientY);
      const pos = tr && rowPos(editor, tr);
      if (pos == null) return;
      e.preventDefault();
      const node = editor.state.doc.nodeAt(pos)!;
      editor.view.dispatch(editor.state.tr.setNodeMarkup(pos, undefined, { ...node.attrs, height: null }));
    };

    const onLeave = () => {
      if (dragging) return;
      setHover(null);
      setCursor(false);
    };
    const remeasure = () => bump((n) => n + 1); // table moved / resized

    editor.on("update", remeasure);
    sc.addEventListener("scroll", remeasure);
    sc.addEventListener("mousemove", onMove);
    sc.addEventListener("mousedown", onDown, true);
    sc.addEventListener("dblclick", onDbl, true);
    sc.addEventListener("mouseleave", onLeave);
    return () => {
      editor.off("update", remeasure);
      sc.removeEventListener("scroll", remeasure);
      sc.removeEventListener("mousemove", onMove);
      sc.removeEventListener("mousedown", onDown, true);
      sc.removeEventListener("dblclick", onDbl, true);
      sc.removeEventListener("mouseleave", onLeave);
      setCursor(false);
    };
  }, [editor, scroller]);

  const sc = scroller.current;
  if (!editor || !editor.isEditable || !sc || !hover || !hover.el.isConnected) return guide ? <GuideLine l={guide} /> : null;

  // Geometry in scroller coordinates.
  const el = hover.el;
  const s = sc.getBoundingClientRect();
  const ox = sc.scrollLeft - s.left;
  const oy = sc.scrollTop - s.top;
  const r = el.getBoundingClientRect();
  const right = Math.min(r.right, el.parentElement!.getBoundingClientRect().right); // wide tables scroll
  const rows = Array.from(el.rows);
  const cells = Array.from(rows[0]?.cells ?? []);
  if (!rows.length || !cells.length) return null;

  // Row borders below each row (insert after row i); column borders 0..n (insert before col j / after last).
  const rowYs = rows.map((tr) => tr.getBoundingClientRect().bottom);
  const colXs = [cells[0].getBoundingClientRect().left, ...cells.map((c) => c.getBoundingClientRect().right)];
  const ri = nearest(rowYs, hover.y);
  const ci = nearest(colXs, hover.x);
  const tablePos = tablePosOf(editor.view, el);

  const run = (fn: (tp: number) => void) => () => {
    if (tablePos == null) return;
    setGuide(null);
    fn(tablePos);
  };
  const addRowAfter = (i: number) => run((tp) => insertAt(editor, tp, i, 0, "below"));
  const addColAt = (j: number) => run((tp) => (j === 0 ? insertAt(editor, tp, 0, 0, "left") : insertAt(editor, tp, 0, j - 1, "right")));

  const hLine = (y: number): Line => ({ left: r.left + ox, top: y + oy, width: right - r.left, height: 0 });
  const vLine = (x: number): Line => ({ left: x + ox, top: r.top + oy, width: 0, height: r.height });

  const buttons = [
    // in between: left of the nearest row border, above the nearest column border
    { key: "row", title: "Insert row here", x: r.left - BTN - 4, y: rowYs[ri] - BTN / 2, line: hLine(rowYs[ri]), onClick: addRowAfter(ri) },
    { key: "col", title: "Insert column here", x: colXs[ci] - BTN / 2, y: r.top - BTN - 4, line: vLine(colXs[ci]), onClick: addColAt(ci) },
  ];

  return (
    <>
      {buttons.map((b) => (
        <button
          key={b.key}
          className="table-add"
          style={{ left: b.x + ox, top: b.y + oy, width: BTN, height: BTN }}
          title={b.title}
          onMouseDown={(e) => e.preventDefault()}
          onMouseEnter={() => setGuide(b.line)}
          onMouseLeave={() => setGuide(null)}
          onClick={b.onClick}
        >
          +
        </button>
      ))}
      {guide && <GuideLine l={guide} />}
    </>
  );
}

function GuideLine({ l }: { l: Line }) {
  return <div className="table-guide" style={{ left: l.left, top: l.top, width: Math.max(l.width, 2), height: Math.max(l.height, 2) }} />;
}
