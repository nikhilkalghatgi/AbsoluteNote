/** Insert an empty diagram block and open its editor right away. */
import type { Editor } from "@tiptap/core";
import { diagramFlags } from "./diagram";

export function insertDiagram(editor: Editor) {
  diagramFlags.openNew = true;
  if (!editor.chain().focus().insertContent({ type: "diagram", attrs: { data: "" } }).run()) diagramFlags.openNew = false;
}
