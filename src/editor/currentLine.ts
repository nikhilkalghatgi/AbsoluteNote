/** Marks the text block holding the caret (`ln-current`) so its line number can be highlighted. */
import { Extension } from "@tiptap/core";
import { Plugin, PluginKey } from "@tiptap/pm/state";
import { Decoration, DecorationSet } from "@tiptap/pm/view";

const NUMBERED = new Set(["paragraph", "heading", "codeBlock"]);

/** Lines the gutter numbers (same rule as the CSS counter: textblocks outside tables). */
function countLines(doc: import("@tiptap/pm/model").Node): number {
  let n = 0;
  doc.descendants((node) => {
    if (node.type.name === "table") return false;
    if (NUMBERED.has(node.type.name)) {
      n++;
      return false;
    }
    return true;
  });
  return n;
}

/** Gutter width in px for the line count: 2 digits minimum, ~6.6px per digit (11px mono) + 2–3px each side. */
const gutterWidth = (lines: number) => Math.ceil(Math.max(2, String(lines).length) * 6.6 + 6);

export const CurrentLine = Extension.create({
  name: "currentLine",
  addProseMirrorPlugins() {
    return [
      new Plugin({
        key: new PluginKey("currentLine"),
        view: (view) => {
          let last = -1;
          const sync = () => {
            const w = gutterWidth(countLines(view.state.doc));
            if (w !== last) document.documentElement.style.setProperty("--gutter-w", `${(last = w)}px`);
          };
          sync();
          return { update: (v, prev) => void (v.state.doc !== prev.doc && sync()) };
        },
        props: {
          decorations: (state) => {
            const { $head } = state.selection;
            if ($head.depth < 1 || !$head.parent.isTextblock) return null;
            return DecorationSet.create(state.doc, [Decoration.node($head.before(), $head.after(), { class: "ln-current" })]);
          },
        },
      }),
    ];
  },
});
