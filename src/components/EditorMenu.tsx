import { useVault } from "../state/vault";
import { useEditorStore } from "../state/editor";
import type { Editor } from "@tiptap/core";
import { COMMANDS } from "../editor/insertCommands";
import { STATUS_PRESETS } from "../editor/status";
import { insertAt, selectedCell, setAllColumns, setAllRows } from "../editor/tableOps";
import { DEFAULT_LINE_HEIGHT, LINE_HEIGHTS } from "../app/formatOptions";
import { ContextMenu, type MenuItem } from "./ContextMenu";

/** Paste through ProseMirror's own paste pipeline (HTML when available, else plain text). */
async function paste() {
  const editor = useEditorStore.getState().editor;
  if (!editor) return;
  editor.commands.focus();
  try {
    const items = await navigator.clipboard.read();
    for (const it of items) {
      if (it.types.includes("text/html")) {
        const html = await (await it.getType("text/html")).text();
        if (editor.view.pasteHTML(html)) return;
      }
    }
    const text = await navigator.clipboard.readText();
    if (text) editor.view.pasteText(text);
  } catch {
    try {
      const text = await navigator.clipboard.readText();
      if (text) editor.view.pasteText(text);
    } catch {
      useVault.getState().notify("Clipboard not readable here — use Ctrl+V.");
    }
  }
}

const exec = (cmd: "cut" | "copy") => {
  useEditorStore.getState().editor?.commands.focus();
  document.execCommand(cmd); // ProseMirror serialises the selection in its copy/cut handlers
};

/** Insert entries the toolbar doesn't already offer; statuses folded into one submenu. */
const TOOLBAR_IDS = new Set(["h1", "h2", "h3", "bullet", "numbered", "todo", "table", "code", "image"]);
const ROW_SIZES = [32, 40, 56, 80];
const COL_SIZES = [80, 120, 160, 200, 240];

const NOT_IN_TABLE = new Set(["quote", "divider", "diagram"]);

function insertItems(editor: Editor, inTable: boolean): MenuItem[] {
  const at = () => {
    const p = editor.state.selection.from;
    return { from: p, to: p };
  };
  const plain = COMMANDS.filter((c) => !TOOLBAR_IDS.has(c.id) && !c.id.startsWith("status-") && !(inTable && NOT_IN_TABLE.has(c.id)));
  return [
    ...(inTable ? tableInsertItems(editor) : []),
    ...plain.map((c) => ({ label: c.label, onClick: () => c.run(editor, at()) })),
    {
      label: "Status",
      onClick: () => {},
      submenu: COMMANDS.filter((c) => c.id.startsWith("status-")).map((c) => ({
        label: c.label.replace(/^Status: /, ""),
        icon: <Dot color={c.id.slice(7)} />,
        onClick: () => c.run(editor, at()),
      })),
    },
  ];
}

function Dot({ color }: { color: string }) {
  return <span className="inline-block w-2.5 h-2.5 rounded-sm" style={{ background: `var(--status-${color}-fg)` }} />;
}

/** Insert row / column next to the cell under the caret (first entries of Insert in a table). */
function tableInsertItems(editor: Editor): MenuItem[] {
  const cell = selectedCell(editor);
  if (!cell) return [];
  const ins = (where: "above" | "below" | "left" | "right") => () => insertAt(editor, cell.tablePos, cell.row, cell.col, where);
  return [
    {
      label: "Row",
      onClick: () => {},
      submenu: [
        { label: "Above", onClick: ins("above") },
        { label: "Below", onClick: ins("below") },
      ],
    },
    {
      label: "Column",
      onClick: () => {},
      submenu: [
        { label: "Left", onClick: ins("left") },
        { label: "Right", onClick: ins("right") },
      ],
    },
  ];
}

/** Resize / delete for the table under the caret. */
function tableItems(editor: Editor): MenuItem[] {
  const cell = selectedCell(editor);
  if (!cell) return [];
  const table = editor.state.doc.nodeAt(cell.tablePos)!;
  const heights = new Set<number | null>();
  table.forEach((r) => void heights.add((r.attrs.height as number | null) ?? null));
  const widths = new Set<number | null>();
  table.firstChild?.forEach((c) => void widths.add((c.attrs.colwidth as number[] | null)?.[0] ?? null));
  const same = <T,>(set: Set<T>, v: T) => set.size === 1 && set.has(v);
  return [
    {
      label: "Resize",
      separator: true,
      onClick: () => {},
      submenu: [
        {
          label: "All rows",
          onClick: () => {},
          submenu: [
            { label: "Auto (fit text)", checked: same(heights, null), onClick: () => setAllRows(editor, null) },
            ...ROW_SIZES.map((px) => ({ label: `${px} px`, checked: same(heights, px), onClick: () => setAllRows(editor, px) })),
          ],
        },
        {
          label: "All columns",
          onClick: () => {},
          submenu: [
            { label: "Auto (fit text)", checked: same(widths, null), onClick: () => setAllColumns(editor, null) },
            ...COL_SIZES.map((px) => ({ label: `${px} px`, checked: same(widths, px), onClick: () => setAllColumns(editor, px) })),
          ],
        },
      ],
    },
    {
      label: "Delete",
      onClick: () => {},
      submenu: [
        { label: "Row", onClick: () => editor.chain().focus().deleteRow().run() },
        { label: "Column", onClick: () => editor.chain().focus().deleteColumn().run() },
        { label: "Table", danger: true, separator: true, onClick: () => editor.chain().focus().deleteTable().run() },
      ],
    },
  ];
}

/** Right-click on a status lozenge: pick another status. */
function statusItems(editor: Editor, pos: number): MenuItem[] {
  const node = editor.state.doc.nodeAt(pos);
  if (node?.type.name !== "status") return [];
  return [
    { label: "Status", heading: true, onClick: () => {} },
    ...STATUS_PRESETS.map((p) => ({
      label: p.text[0] + p.text.slice(1).toLowerCase(),
      icon: <Dot color={p.color} />,
      checked: node.attrs.text === p.text,
      onClick: () => editor.chain().focus().command(({ tr }) => (tr.setNodeMarkup(pos, undefined, p), true)).run(),
    })),
    { label: "Remove", separator: true, onClick: () => editor.chain().focus().deleteRange({ from: pos, to: pos + node.nodeSize }).run() },
  ];
}

/** Right-click menu inside the editor (formatting lives in the toolbar). */
export function EditorMenu() {
  const at = useVault((s) => s.editorMenu);
  const editor = useEditorStore((s) => s.editor);
  if (!at || !editor || editor.isDestroyed) return null;
  const s = useVault.getState();
  const close = () => s.setEditorMenu(null);

  if (at.statusPos != null) {
    const items = statusItems(editor, at.statusPos);
    if (items.length) return <ContextMenu x={at.x} y={at.y} items={items} onClose={close} />;
  }

  const hasSel = !editor.state.selection.empty;
  const inTable = editor.isActive("table");
  const items: MenuItem[] = [
    { label: "Insert", onClick: () => {}, submenu: insertItems(editor, inTable) },
    { label: "Cut", disabled: !hasSel, separator: true, onClick: () => exec("cut") },
    { label: "Copy", disabled: !hasSel, onClick: () => exec("copy") },
    { label: "Paste", onClick: () => void paste() },
    ...(hasSel
      ? [{ label: editor.isActive("highlight") ? "Remove highlight" : "Highlight", onClick: () => editor.chain().focus().toggleHighlight().run() }]
      : [{ label: "Select all", onClick: () => editor.chain().focus().selectAll().run() }]),
    ...(inTable ? tableItems(editor) : []),
    {
      label: "Line spacing",
      separator: true,
      onClick: () => {},
      submenu: LINE_HEIGHTS.map((v) => ({
        label: v === DEFAULT_LINE_HEIGHT ? `${v.toFixed(2)} (default)` : v.toFixed(2),
        checked: s.lineHeight === v,
        onClick: () => s.setLineHeight(v),
      })),
    },
  ];
  return <ContextMenu x={at.x} y={at.y} items={items} onClose={close} />;
}
