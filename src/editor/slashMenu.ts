/** "/" command menu: typing /table, /code, /image … at a word start opens a list of blocks to insert. */
import { Extension } from "@tiptap/core";
import { Plugin, PluginKey, type EditorState } from "@tiptap/pm/state";

export interface SlashMatch {
  from: number;
  to: number;
  query: string;
}

interface SlashHooks {
  onChange(m: SlashMatch | null, at: { left: number; bottom: number } | null): void;
  /** Return true if the key was consumed by the menu. */
  onKey(e: KeyboardEvent): boolean;
}

let hooks: SlashHooks = { onChange: () => {}, onKey: () => false };
export const setSlashHooks = (h: SlashHooks) => {
  hooks = h;
};

/** "/word" right before the caret, at the start of the block or after whitespace; never inside code. */
function findMatch(state: EditorState): SlashMatch | null {
  const { selection } = state;
  if (!selection.empty) return null;
  const { $from } = selection;
  if (!$from.parent.isTextblock || $from.parent.type.spec.code) return null;
  if ($from.marks().some((m) => m.type.name === "code")) return null;
  const before = $from.parent.textBetween(Math.max(0, $from.parentOffset - 30), $from.parentOffset, undefined, "\ufffc");
  const m = /(?:^|\s)\/([A-Za-z0-9-]{0,20})$/.exec(before);
  if (!m) return null;
  const query = m[1];
  return { from: $from.pos - query.length - 1, to: $from.pos, query };
}

const key = new PluginKey("slashMenu");

export const SlashMenu = Extension.create({
  name: "slashMenu",
  priority: 1000, // Enter/Tab/arrows pick from the menu before list/table keymaps see them

  addProseMirrorPlugins() {
    return [
      new Plugin({
        key,
        view: () => ({
          update: (view) => {
            const m = view.hasFocus() ? findMatch(view.state) : null;
            if (!m) return hooks.onChange(null, null);
            const c = view.coordsAtPos(m.to);
            hooks.onChange(m, { left: c.left, bottom: c.bottom });
          },
          destroy: () => hooks.onChange(null, null),
        }),
        props: {
          handleKeyDown: (view, e) => (findMatch(view.state) ? hooks.onKey(e) : false),
        },
      }),
    ];
  },
});
