/** GFM tables: single-line cells (one paragraph), no merging, Enter moves down a row. */
import type { Editor, JSONContent, MarkdownRendererHelpers } from "@tiptap/core";
import { Table, TableCell, TableHeader, TableRow } from "@tiptap/extension-table";
import { TableMap } from "@tiptap/pm/tables";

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
    // cell start + 1 (into cell) + 1 (into its paragraph)
    editor.commands.setTextSelection(tableStart + below + 2);
    return true;
  }
  return false;
}

type Align = "left" | "center" | "right" | null;

/** Compact GFM: `| a | b |` rows, `|---|:---:|` separator, no padding, no surrounding blank lines. */
function renderGfm(node: JSONContent, h: MarkdownRendererHelpers): string {
  const rows = (node.content ?? []).map((row) =>
    (row.content ?? []).map((cell) => ({
      text: h
        .renderChildren(cell.content ?? [])
        .trim()
        .replace(/\s*\n\s*/g, " ")
        .replace(/\\.|\|/g, (m) => (m === "|" ? "\\|" : m)),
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
  return [line(header), sep, ...body].join("\n");
}

const GfmTable = Table.extend({
  renderMarkdown: (node, h) => renderGfm(node, h),
  addKeyboardShortcuts() {
    return {
      ...this.parent?.(),
      Enter: () => moveDown(this.editor),
      // No hard breaks inside cells: GFM can't represent them.
      "Shift-Enter": () => this.editor.isActive("table"),
    };
  },
}).configure({ resizable: false, allowTableNodeSelection: false });

export const tableExtensions = [
  GfmTable,
  TableRow,
  TableHeader.extend({ content: "paragraph" }),
  TableCell.extend({ content: "paragraph" }),
];
