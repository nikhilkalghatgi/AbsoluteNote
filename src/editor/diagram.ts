/**
 * Diagram block (Excalidraw scene), stored in the note as a fenced block:
 *   ```diagram
 *   {"type":"excalidraw","version":2,"elements":[…],"appState":{…},"files":{…}}
 *   ```
 * App-only (not rendered by Obsidian). The scene JSON is one line; backticks are \u0060-escaped
 * so a label can never close the fence. The React view is registered by DiagramView.tsx,
 * so this file stays DOM-free for scripts/md-roundtrip.mjs.
 */
import { Node, type NodeViewRenderer } from "@tiptap/core";

let viewFactory: NodeViewRenderer | null = null;
export const setDiagramView = (f: NodeViewRenderer) => {
  viewFactory = f;
};

/** Set right before inserting a new diagram: its view opens the editor on mount. */
export const diagramFlags = { openNew: false };

const FENCE = /^```diagram[ \t]*\n([\s\S]*?)\n?```[ \t]*(?:\n|$)/;

export const Diagram = Node.create({
  name: "diagram",
  group: "block",
  atom: true,
  selectable: true,
  draggable: true,

  addAttributes: () => ({ data: { default: "" } }),
  parseHTML: () => [{ tag: "div[data-diagram]", getAttrs: (el) => ({ data: (el as HTMLElement).getAttribute("data-diagram") ?? "" }) }],
  renderHTML: ({ node }) => ["div", { "data-diagram": node.attrs.data, class: "diagram-block" }],
  renderText: () => "[diagram]",

  markdownTokenName: "diagram",
  markdownTokenizer: {
    name: "diagram",
    level: "block",
    start: (src) => src.indexOf("```diagram"),
    tokenize(src) {
      const m = FENCE.exec(src);
      if (!m) return undefined;
      return { type: "diagram", raw: m[0], text: m[1].trim() };
    },
  },
  parseMarkdown: (token) => ({ type: "diagram", attrs: { data: token.text ?? "" } }),
  renderMarkdown: (node) => "```diagram\n" + String(node.attrs?.data ?? "").replace(/`/g, "\\u0060") + "\n```",

  addNodeView() {
    return viewFactory;
  },
});
