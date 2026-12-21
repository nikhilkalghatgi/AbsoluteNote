/**
 * GFM tables, no merging. Enter = new line inside the cell, Alt+Enter = next row.
 * A cell may hold paragraphs, headings and lists; each table row stays one Markdown line by
 * writing them as inline HTML that Obsidian renders in tables (see tableCells.ts).
 * Column widths / row heights (dragged in the editor) can't live in GFM, so they go in an
 * HTML comment on the line above the table, which Obsidian hides:
 *   <!-- table-size cols=120,,80 rows=,40, -->
 */
import { Extension, type Editor, type JSONContent, type MarkdownRendererHelpers } from "@tiptap/core";
import { Table, TableCell, TableHeader, TableRow } from "@tiptap/extension-table";
import { TableMap } from "@tiptap/pm/tables";
import { Selection } from "@tiptap/pm/state";
import { CELL_CONTENT, parseCell, renderCell } from "./tableCells.ts";

/** Move the caret to the cell below; add a row at the bottom. */
function moveDown(editor: Editor): boolean {
  const { $from } = editor.state.selection;
  for (let d = $from.depth; d > 2; d--) {
    const role = $from.node(d).type.spec.tableRole;
    if (role !== "cell" && role !== "header_cell") continue;
    const table = $from.node(d - 2);
    const tableStart = $from.start(d - 2);
    const map = TableMap.get(table);
    const rect = map.findCell($from.before(d) - tableStart);
    if (rect.bottom >= map.height) {
      if (!editor.commands.addRowAfter()) return true;
      return moveDown(editor);
    }
    const below = map.map[rect.bottom * map.width + rect.left];
    // first text position in that cell
    const { state } = editor;
    editor.view.dispatch(state.tr.setSelection(Selection.near(state.doc.resolve(tableStart + below + 1))).scrollIntoView());
    return true;
  }
  return false;
}

type Align = "left" | "center" | "right" | null;

/** Compact GFM: `| a | b |` rows, `|---|:---:|` separator, no padding, no surrounding blank lines. */
function renderGfm(node: JSONContent, h: MarkdownRendererHelpers): string {
  const sizes = sizeComment(node);
  const rows = (node.content ?? []).map((row) =>
    (row.content ?? []).map((cell) => ({
      text: renderCell(cell, h).replace(/\\.|\|/g, (m) => (m === "|" ? "\\|" : m)),
      header: cell.type === "tableHeader",
      align: ((cell.attrs?.align as Align) ?? null) as Align,
    })),
  );
  const cols = Math.max(0, ...rows.map((r) => r.length));
  if (!cols) return "";
  const hasHeader = rows[0].some((c) => c.header);
  const align = Array.from({ length: cols }, (_, i) => rows.find((r) => r[i]?.align)?.[i]?.align ?? null);
  const line = (cells: string[]) => `| ${Array.from({ length: cols }, (_, i) => cells[i] ?? "").join(" | ")} |`;
  const sep = `|${align.map((a) => (a === "left" ? ":---" : a === "center" ? ":---:" : a === "right" ? "---:" : "---")).join("|")}|`;
  const header = hasHeader ? rows[0].map((c) => c.text) : [];
  const body = (hasHeader ? rows.slice(1) : rows).map((r) => line(r.map((c) => c.text)));
  return [...(sizes ? [sizes] : []), line(header), sep, ...body].join("\n");
}

export const SIZE_COMMENT = /^<!-- table-size(?: cols=([\d,]*))?(?: rows=([\d,]*))? -->[ \t]*(?:\n|$)/;

function sizeComment(node: JSONContent): string | null {
  const rows = node.content ?? [];
  const cols = (rows[0]?.content ?? []).map((c) => {
    const w = (c.attrs?.colwidth as number[] | null)?.[0];
    return w ? String(Math.round(w)) : "";
  });
  const heights = rows.map((r) => (r.attrs?.height ? String(Math.round(r.attrs.height as number)) : ""));
  const hasCols = cols.some(Boolean);
  const hasRows = heights.some(Boolean);
  if (!hasCols && !hasRows) return null;
  return `<!-- table-size${hasCols ? ` cols=${cols.join(",")}` : ""}${hasRows ? ` rows=${heights.join(",")}` : ""} -->`;
}

const nums = (s: string | undefined) => (s ?? "").split(",").map((x) => (x ? Number(x) : null));

/** `<!-- table-size … -->` + the GFM table right under it → one table with sizes applied. */
const SizedTable = Extension.create({
  name: "sizedTable",
  markdownTokenName: "sizedTable",
  markdownTokenizer: {
    name: "sizedTable",
    level: "block",
    start: (src) => src.indexOf("<!-- table-size"),
    tokenize(src, _tokens, lexer) {
      const m = SIZE_COMMENT.exec(src);
      if (!m) return undefined;
      const rest = src.slice(m[0].length);
      let end = 0;
      while (end < rest.length) {
        const nl = rest.indexOf("\n", end);
        const ln = rest.slice(end, nl < 0 ? undefined : nl);
        if (!/^\s{0,3}\|/.test(ln)) break;
        end = nl < 0 ? rest.length : nl + 1;
      }
      if (!end) return undefined;
      const inner = lexer.blockTokens(rest.slice(0, end));
      if (inner.length !== 1 || inner[0].type !== "table") return undefined;
      return { type: "sizedTable", raw: m[0] + rest.slice(0, end), tokens: inner, cols: nums(m[1]), rows: nums(m[2]) };
    },
  },
  parseMarkdown: (token, h) => {
    const [table] = h.parseChildren(token.tokens ?? []);
    const cols = token.cols as (number | null)[];
    const heights = token.rows as (number | null)[];
    (table?.content ?? []).forEach((row, i) => {
      if (heights[i]) row.attrs = { ...row.attrs, height: heights[i] };
      (row.content ?? []).forEach((cell, j) => {
        if (cols[j]) cell.attrs = { ...cell.attrs, colwidth: [cols[j]] };
      });
    });
    return table ?? [];
  },
});

type Align2 = "left" | "center" | "right";
const normAlign = (a: unknown): Align2 | null => (a === "left" || a === "center" || a === "right" ? a : null);

const GfmTable = Table.extend({
  renderMarkdown: (node, h) => renderGfm(node, h),
  parseMarkdown: (token, h) => {
    const aligns: unknown[] = Array.isArray(token.align) ? token.align : [];
    const row = (cells: { text: string; tokens: never[]; align?: unknown }[], type: string) =>
      h.createNode(
        "tableRow",
        {},
        cells.map((c, i) => {
          const align = normAlign(aligns[i] ?? c.align);
          return h.createNode(type, align ? { align } : {}, parseCell(c, h));
        }),
      );
    const rows = [];
    if (token.header) rows.push(row(token.header, "tableHeader"));
    for (const r of token.rows ?? []) rows.push(row(r, "tableCell"));
    return h.createNode("table", undefined, rows);
  },
  addKeyboardShortcuts() {
    return {
      ...this.parent?.(),
      "Alt-Enter": () => moveDown(this.editor),
      // No hard breaks in cells (they'd need their own syntax): Shift+Enter = Enter.
      "Shift-Enter": () =>
        this.editor.isActive("table") && (this.editor.commands.splitListItem("listItem") || this.editor.commands.splitBlock() || true),
    };
  },
}).configure({ resizable: true, cellMinWidth: 40, lastColumnResizable: true, allowTableNodeSelection: false });

/** Row height (px) set by dragging a row's bottom border (see TableControls). */
const SizedRow = TableRow.extend({
  addAttributes() {
    return {
      ...this.parent?.(),
      height: {
        default: null,
        parseHTML: (el) => parseInt(el.style.height) || null,
        renderHTML: (a) => (a.height ? { style: `height: ${a.height}px` } : {}),
      },
    };
  },
});

export const tableExtensions = [
  SizedTable,
  GfmTable,
  SizedRow,
  TableHeader.extend({ content: CELL_CONTENT }),
  TableCell.extend({ content: CELL_CONTENT }),
];
