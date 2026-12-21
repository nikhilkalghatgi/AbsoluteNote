/** Table helpers for the right-click menu and the hover controls (TableControls). */
import type { Editor } from "@tiptap/core";
import type { EditorView } from "@tiptap/pm/view";
import { TableMap } from "@tiptap/pm/tables";

/** Table around `pos` (or the selection): its node and position. */
export function tableAt(editor: Editor, pos = editor.state.selection.from) {
  const $p = editor.state.doc.resolve(pos);
  for (let d = $p.depth; d > 0; d--) {
    const n = $p.node(d);
    if (n.type.spec.tableRole === "table") return { node: n, pos: $p.before(d) };
  }
  return null;
}

/** Table node position for a rendered <table>. */
export function tablePosOf(view: EditorView, el: HTMLTableElement): number | null {
  const cell = el.rows[0]?.cells[0];
  if (!cell) return null;
  const $p = view.state.doc.resolve(view.posAtDOM(cell, 0));
  for (let d = $p.depth; d > 0; d--) if ($p.node(d).type.spec.tableRole === "table") return $p.before(d);
  return null;
}

/** Text position inside cell (row, col) of the table at `tablePos`. */
export function cellTextPos(editor: Editor, tablePos: number, row: number, col: number): number {
  const table = editor.state.doc.nodeAt(tablePos)!;
  const map = TableMap.get(table);
  const r = Math.max(0, Math.min(map.height - 1, row));
  const c = Math.max(0, Math.min(map.width - 1, col));
  return tablePos + 1 + map.map[r * map.width + c] + 2; // into cell, into its paragraph
}

type Where = "above" | "below" | "left" | "right";
/** Insert a row/column next to cell (row, col). */
export function insertAt(editor: Editor, tablePos: number, row: number, col: number, where: Where) {
  const frozen = allColumnsSized(editor, tablePos);
  const neighbour = colWidths(editor, tablePos)[col] ?? 120;
  const chain = editor.chain().focus().setTextSelection(cellTextPos(editor, tablePos, row, col));
  ({ above: () => chain.addRowBefore(), below: () => chain.addRowAfter(), left: () => chain.addColumnBefore(), right: () => chain.addColumnAfter() })[where]().run();
  // A new column in a sized table: size it like its neighbour so nothing else reflows.
  if (frozen && (where === "left" || where === "right")) fillMissingWidths(editor, tablePos, neighbour);
}

/** Width per column from the first row (null = auto). */
function colWidths(editor: Editor, tablePos: number): (number | null)[] {
  const row = editor.state.doc.nodeAt(tablePos)?.firstChild;
  const out: (number | null)[] = [];
  row?.forEach((cell) => {
    const cw = cell.attrs.colwidth as number[] | null;
    for (let i = 0; i < (cell.attrs.colspan ?? 1); i++) out.push(cw?.[i] ?? null);
  });
  return out;
}

const allColumnsSized = (editor: Editor, tablePos: number) => {
  const w = colWidths(editor, tablePos);
  return w.length > 0 && w.every((x) => x != null);
};

/** Set the width of every column (null = auto) for the table at `tablePos`. */
function setColumnWidths(view: EditorView, tablePos: number, widthOf: (col: number, current: number | null) => number | null) {
  const { state } = view;
  const table = state.doc.nodeAt(tablePos);
  if (!table) return;
  const map = TableMap.get(table);
  const tr = state.tr;
  const seen = new Set<number>();
  for (let r = 0; r < map.height; r++) {
    for (let c = 0; c < map.width; c++) {
      const rel = map.map[r * map.width + c];
      if (seen.has(rel)) continue;
      seen.add(rel);
      const cell = table.nodeAt(rel)!;
      if ((cell.attrs.colspan ?? 1) !== 1) continue;
      const cur = (cell.attrs.colwidth as number[] | null)?.[0] ?? null;
      const w = widthOf(c, cur);
      if (w !== cur) tr.setNodeMarkup(tablePos + 1 + rel, undefined, { ...cell.attrs, colwidth: w ? [Math.round(w)] : null });
    }
  }
  if (tr.docChanged) view.dispatch(tr);
}

function fillMissingWidths(editor: Editor, tablePos: number, w: number) {
  setColumnWidths(editor.view, tablePos, (_c, cur) => cur ?? w);
}

/** Pin every column to its rendered width, so dragging one column leaves the others alone. */
export function freezeColumns(view: EditorView, el: HTMLTableElement) {
  const tablePos = tablePosOf(view, el);
  if (tablePos == null) return;
  const first = el.rows[0];
  if (!first) return;
  const widths = Array.from(first.cells).map((c) => c.getBoundingClientRect().width);
  setColumnWidths(view, tablePos, (c, cur) => cur ?? widths[c] ?? 120);
}

/** All columns of the selected table to `px` (null = auto). */
export function setAllColumns(editor: Editor, px: number | null) {
  const t = tableAt(editor);
  if (t) setColumnWidths(editor.view, t.pos, () => px);
}

/** All rows of the selected table to `px` (null = auto). */
export function setAllRows(editor: Editor, px: number | null) {
  const t = tableAt(editor);
  if (!t) return;
  const tr = editor.state.tr;
  t.node.forEach((row, off) => {
    if ((row.attrs.height ?? null) !== px) tr.setNodeMarkup(t.pos + 1 + off, undefined, { ...row.attrs, height: px });
  });
  if (tr.docChanged) editor.view.dispatch(tr);
}

/** Row / column of the cell holding the selection. */
export function selectedCell(editor: Editor): { tablePos: number; row: number; col: number } | null {
  const t = tableAt(editor);
  if (!t) return null;
  const $p = editor.state.selection.$from;
  for (let d = $p.depth; d > 0; d--) {
    const role = $p.node(d).type.spec.tableRole;
    if (role !== "cell" && role !== "header_cell") continue;
    const map = TableMap.get(t.node);
    const rect = map.findCell($p.before(d) - t.pos - 1);
    return { tablePos: t.pos, row: rect.top, col: rect.left };
  }
  return null;
}
