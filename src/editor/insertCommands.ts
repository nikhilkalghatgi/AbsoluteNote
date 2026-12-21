/** Block insert commands shared by the "/" menu and the editor's right-click Insert submenu. */
import type { Editor } from "@tiptap/core";
import { useVault } from "../state/vault";
import { imageFiles, insertImages } from "./insertImages";
import { STATUS_PRESETS } from "./status";
import { today } from "./dateShortcut";
import { insertDiagram } from "./insertDiagram";

export type Range = { from: number; to: number };
export interface Cmd {
  id: string;
  label: string;
  hint: string;
  keys: string[];
  run(editor: Editor, range: Range): void;
}

const pickImages = (editor: Editor) => {
  const input = document.createElement("input");
  input.type = "file";
  input.accept = "image/*";
  input.multiple = true;
  input.onchange = () => {
    const files = imageFiles(input.files);
    if (files.length) void insertImages(editor, files, undefined, useVault.getState().notify);
  };
  input.click();
};

export const COMMANDS: Cmd[] = [
  { id: "h1", label: "Heading 1", hint: "Big section title", keys: ["h1", "heading", "title"], run: (e, r) => e.chain().focus().deleteRange(r).setNode("heading", { level: 1 }).run() },
  { id: "h2", label: "Heading 2", hint: "Medium title", keys: ["h2", "heading"], run: (e, r) => e.chain().focus().deleteRange(r).setNode("heading", { level: 2 }).run() },
  { id: "h3", label: "Heading 3", hint: "Small title", keys: ["h3", "heading"], run: (e, r) => e.chain().focus().deleteRange(r).setNode("heading", { level: 3 }).run() },
  { id: "bullet", label: "Bullet list", hint: "- item", keys: ["bullet", "list", "ul"], run: (e, r) => e.chain().focus().deleteRange(r).toggleBulletList().run() },
  { id: "numbered", label: "Numbered list", hint: "1. item", keys: ["numbered", "ordered", "list", "ol"], run: (e, r) => e.chain().focus().deleteRange(r).toggleOrderedList().run() },
  { id: "todo", label: "Checklist", hint: "- [ ] task", keys: ["todo", "task", "checklist", "check"], run: (e, r) => e.chain().focus().deleteRange(r).toggleTaskList().run() },
  { id: "table", label: "Table", hint: "3 × 3 with header", keys: ["table", "grid"], run: (e, r) => e.chain().focus().deleteRange(r).insertTable({ rows: 3, cols: 3, withHeaderRow: true }).run() },
  { id: "code", label: "Code block", hint: "``` fenced", keys: ["code", "snippet", "pre"], run: (e, r) => e.chain().focus().deleteRange(r).setCodeBlock().run() },
  { id: "image", label: "Image", hint: "From a file", keys: ["image", "picture", "img", "photo"], run: (e, r) => (e.chain().focus().deleteRange(r).run(), pickImages(e)) },
  { id: "diagram", label: "Diagram", hint: "Shapes, arrows, text", keys: ["diagram", "draw", "drawing", "flowchart", "chart"], run: (e, r) => (e.chain().focus().deleteRange(r).run(), insertDiagram(e)) },
  { id: "quote", label: "Quote", hint: "> text", keys: ["quote", "blockquote"], run: (e, r) => e.chain().focus().deleteRange(r).toggleBlockquote().run() },
  { id: "divider", label: "Divider", hint: "---", keys: ["divider", "hr", "line", "rule"], run: (e, r) => e.chain().focus().deleteRange(r).setHorizontalRule().run() },
  { id: "date", label: "Date", hint: "Today · or type //", keys: ["date", "today"], run: (e, r) => e.chain().focus().deleteRange(r).insertContent(today()).run() },
  ...STATUS_PRESETS.map((p): Cmd => ({
    id: `status-${p.color}`,
    label: `Status: ${p.text[0]}${p.text.slice(1).toLowerCase()}`,
    hint: "Right-click it to change",
    keys: ["status", "lozenge", ...p.text.toLowerCase().split(" ")],
    run: (e, r) => e.chain().focus().deleteRange(r).insertContent([{ type: "status", attrs: p }, { type: "text", text: " " }]).run(),
  })),
  { id: "link", label: "Link to note", hint: "[[Note]]", keys: ["link", "wiki", "note"], run: (e, r) => e.chain().focus().deleteRange(r).insertContent("[[").run() },
];

