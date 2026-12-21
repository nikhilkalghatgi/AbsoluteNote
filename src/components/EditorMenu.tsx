import { useVault } from "../state/vault";
import { useEditorStore } from "../state/editor";
import { COMMANDS } from "../editor/insertCommands";
import { DEFAULT_LINE_HEIGHT, FONT_SIZES, FONT_STYLES, LINE_HEIGHTS } from "../app/formatOptions";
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

/** Right-click menu inside the editor. With a selection: cut/copy/paste/highlight only. */
export function EditorMenu() {
  const at = useVault((s) => s.editorMenu);
  const editor = useEditorStore((s) => s.editor);
  if (!at || !editor || editor.isDestroyed) return null;
  const s = useVault.getState();
  const hasSel = !editor.state.selection.empty;
  const close = () => s.setEditorMenu(null);

  const items: MenuItem[] = hasSel
    ? [
        { label: "Cut", onClick: () => exec("cut") },
        { label: "Copy", onClick: () => exec("copy") },
        { label: "Paste", onClick: () => void paste() },
        {
          label: editor.isActive("highlight") ? "Remove highlight" : "Highlight",
          separator: true,
          onClick: () => editor.chain().focus().toggleHighlight().run(),
        },
      ]
    : [
        { label: "Cut", disabled: true, onClick: () => {} },
        { label: "Copy", disabled: true, onClick: () => {} },
        { label: "Paste", onClick: () => void paste() },
        { label: "Select all", onClick: () => editor.chain().focus().selectAll().run() },
        {
          label: "Insert",
          separator: true,
          onClick: () => {},
          submenu: COMMANDS.map((c) => ({
            label: c.label,
            onClick: () => {
              const p = editor.state.selection.from;
              c.run(editor, { from: p, to: p });
            },
          })),
        },
        {
          label: "Format",
          onClick: () => {},
          submenu: [
            {
              label: "Font style",
              onClick: () => {},
              submenu: FONT_STYLES.map((f) => ({ label: f.label, checked: s.fontStyle === f.id, onClick: () => s.setFontStyle(f.id) })),
            },
            {
              label: "Font size",
              onClick: () => {},
              submenu: FONT_SIZES.map((n) => ({ label: `${n}px`, checked: s.fontSize === n, onClick: () => s.setFontSize(n) })),
            },
            {
              label: "Line spacing",
              onClick: () => {},
              submenu: LINE_HEIGHTS.map((v) => ({
                label: v === DEFAULT_LINE_HEIGHT ? `${v.toFixed(2)} (default)` : v.toFixed(2),
                checked: s.lineHeight === v,
                onClick: () => s.setLineHeight(v),
              })),
            },
            { label: "Line numbers", checked: s.lineNumbers, separator: true, onClick: () => s.setLineNumbers(!s.lineNumbers) },
          ],
        },
      ];
  return <ContextMenu x={at.x} y={at.y} items={items} onClose={close} />;
}
