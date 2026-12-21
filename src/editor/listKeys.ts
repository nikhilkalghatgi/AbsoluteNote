/** Keyboard behaviour: Tab indents, "- " in a list nests a bullet sub-list, Enter on an empty item ends the list. */
import { Extension, InputRule, type Editor } from "@tiptap/core";
import { TextSelection, type Transaction } from "@tiptap/pm/state";

/** Indent unit for plain paragraphs. Leading ASCII spaces/tabs would turn into a Markdown code block or be
 *  stripped; an em space survives the round trip and shows as indentation in Obsidian too. */
const EM = "\u2003";

const LIST_ITEMS = ["listItem", "taskItem"];
const LISTS = ["bulletList", "orderedList", "taskList"];
type ListType = "bulletList" | "orderedList";

/** Bullet markers make a bullet sub-list, "1." / "1)" a numbered one. */
const listTypeFor = (marker: string): ListType => (/^\d/.test(marker) ? "orderedList" : "bulletList");

/** Give the innermost list around the selection the wanted type (sinkListItem copies the parent's type). */
function setInnermostListType(tr: Transaction, type: ListType) {
  const { $from } = tr.selection;
  for (let d = $from.depth; d > 0; d--) {
    const n = $from.node(d);
    if (!LISTS.includes(n.type.name)) continue;
    if (n.type.name !== type) tr.setNodeMarkup($from.before(d), tr.doc.type.schema.nodes[type]);
    return;
  }
}

/** High priority: runs before the stock list-item Enter handling. */
export const ListKeys = Extension.create({
  name: "listKeys",
  priority: 1000,

  addKeyboardShortcuts() {
    return {
      // Empty item + Enter → leave the list (outdent one level when nested), caret on the paragraph after it.
      Enter: ({ editor }) => {
        const { selection } = editor.state;
        if (!selection.empty) return false;
        const { $from } = selection;
        if ($from.depth < 3 || $from.parent.type.name !== "paragraph" || $from.parent.content.size !== 0) return false;
        const item = $from.node(-1);
        if (!LIST_ITEMS.includes(item.type.name) || item.childCount !== 1) return false;
        return editor.commands.liftListItem(item.type.name);
      },
    };
  },

  addInputRules() {
    return [
      // "- " / "* " / "+ " / "1. " at the start of a list item → nested sub-list (bullet or numbered),
      // also inside a list of the other type.
      new InputRule({
        find: /^([-*+]|\d+[.)])\s$/,
        handler: ({ state, range, match, chain, can }) => {
          const { $from } = state.selection;
          if ($from.depth < 3 || $from.node(-1).type.name !== "listItem") return null;
          if (!can().sinkListItem("listItem")) return null; // first item: nothing to nest under
          const type = listTypeFor(match[1]);
          chain()
            .deleteRange(range)
            .sinkListItem("listItem")
            .command(({ tr }) => (setInnermostListType(tr, type), true))
            .run();
        },
      }),
      // Shift+Enter (line break) then "- " or "1. " inside a list item → new nested sub-list item there.
      new InputRule({
        find: /(?:%leaf%|\ufffc|\n)([-*+]|\d+[.)])\s$/,
        handler: ({ state, match, chain }) => {
          const { $from } = state.selection;
          if ($from.depth < 3 || $from.node(-1).type.name !== "listItem") return null;
          const marker = match[1];
          const br = $from.pos - marker.length - 1; // the hard break sits right before the marker
          if (state.doc.nodeAt(br)?.type.name !== "hardBreak") return null;
          const type = listTypeFor(marker);
          chain()
            .deleteRange({ from: br, to: $from.pos })
            .splitListItem("listItem")
            .sinkListItem("listItem")
            .command(({ tr }) => (setInnermostListType(tr, type), true))
            .run();
        },
      }),
    ];
  },
});

/** Low priority: list items and table cells handle Tab first; this only catches what is left, so focus never leaves the editor. */
export const TabIndent = Extension.create({
  name: "tabIndent",
  priority: 10,

  addKeyboardShortcuts() {
    return {
      Tab: ({ editor }) => {
        if (editor.isActive("codeBlock")) {
          if (editor.state.selection.empty) editor.commands.insertContent("  ");
          return true;
        }
        if (editor.isActive("listItem") || editor.isActive("taskItem") || editor.isActive("table")) return true;
        editor.commands.insertContent(EM + EM);
        return true;
      },
      "Shift-Tab": ({ editor }) => {
        const { selection } = editor.state;
        if (selection.empty && !editor.isActive("codeBlock")) {
          const { $from } = selection;
          const before = $from.parent.textBetween(Math.max(0, $from.parentOffset - 2), $from.parentOffset);
          const n = before.endsWith(EM + EM) ? 2 : before.endsWith(EM) ? 1 : 0;
          if (n) editor.commands.deleteRange({ from: $from.pos - n, to: $from.pos });
        }
        return true;
      },
    };
  },
});

/**
 * Toolbar bullet / numbered button:
 * - not in a list → make one;
 * - caret on a line started with Shift+Enter inside an item → that line becomes a sub-item of this type;
 * - in a list of the same type → the line(s) leave the list and become normal paragraphs;
 * - in a list of the other type → that (innermost) list switches type.
 * Sub-lists otherwise come from Shift+Enter + button, or typing "- " / "1. " at the start of an item.
 */
export function listButton(editor: Editor, type: ListType) {
  const toggle = () => (type === "bulletList" ? editor.chain().focus().toggleBulletList().run() : editor.chain().focus().toggleOrderedList().run());
  const { selection } = editor.state;
  const { $from } = selection;
  let inner = -1;
  for (let d = $from.depth; d > 0; d--) {
    if (LISTS.includes($from.node(d).type.name)) {
      inner = d;
      break;
    }
  }
  if (inner < 0) return toggle();
  const item = $from.node(inner + 1);
  if (item?.type.name !== "listItem") return toggle(); // checklists keep the stock behaviour

  const para = $from.parent;
  // Caret on a line started with Shift/Ctrl+Enter (hard break): that line becomes the sub-item, in place.
  let br = -1;
  para.forEach((child, offset) => {
    if (child.type.name === "hardBreak" && offset < $from.parentOffset) br = $from.start() + offset;
  });
  if (br >= 0) {
    const caret = $from.pos - (br + 1); // caret offset within that line
    return editor
      .chain()
      .focus()
      .deleteRange({ from: br, to: br + 1 })
      .setTextSelection(br)
      .splitListItem("listItem")
      .sinkListItem("listItem")
      .command(({ tr }) => {
        setInnermostListType(tr, type);
        const p = Math.min(tr.selection.from + caret, tr.selection.$from.end());
        tr.setSelection(TextSelection.create(tr.doc, p));
        return true;
      })
      .run();
  }
  if ($from.node(inner).type.name !== type) {
    return editor.chain().focus().command(({ tr }) => (setInnermostListType(tr, type), true)).run();
  }
  return unlist(editor);
}

/** Lift the selected list item(s) all the way out, so they become plain paragraphs. */
function unlist(editor: Editor): boolean {
  editor.commands.focus();
  for (let i = 0; i < 12 && editor.isActive("listItem"); i++) {
    if (!editor.commands.liftListItem("listItem")) break;
  }
  return true;
}
