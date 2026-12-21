/** Find / replace inside the open note: match highlighting (decorations) + step / replace helpers. */
import { Extension, type Editor } from "@tiptap/core";
import type { Node as PMNode } from "@tiptap/pm/model";
import { Plugin, PluginKey, TextSelection } from "@tiptap/pm/state";
import { Decoration, DecorationSet } from "@tiptap/pm/view";

interface FindState {
  query: string;
  caseSensitive: boolean;
  index: number;
}
export interface Range {
  from: number;
  to: number;
}

const key = new PluginKey<FindState>("findReplace");

/** All matches, per text block (so a match may span bold/italic boundaries but not blocks). */
export function findMatches(doc: PMNode, query: string, caseSensitive: boolean): Range[] {
  if (!query) return [];
  const needle = caseSensitive ? query : query.toLowerCase();
  const out: Range[] = [];
  doc.descendants((node, pos) => {
    if (!node.isTextblock) return true;
    // Inline leaves (wiki-links, images, hard breaks) are 1 position wide: keep offsets aligned.
    let text = "";
    node.forEach((child) => (text += child.isText ? child.text! : "\ufffc"));
    const hay = caseSensitive ? text : text.toLowerCase();
    for (let i = hay.indexOf(needle); i >= 0; i = hay.indexOf(needle, i + needle.length)) {
      out.push({ from: pos + 1 + i, to: pos + 1 + i + needle.length });
    }
    return false;
  });
  return out;
}

const stateOf = (editor: Editor) => key.getState(editor.state) ?? { query: "", caseSensitive: false, index: 0 };

export function findInfo(editor: Editor): { index: number; total: number } {
  const s = stateOf(editor);
  const total = findMatches(editor.state.doc, s.query, s.caseSensitive).length;
  return { index: total ? Math.min(s.index, total - 1) : 0, total };
}

/** Select match `index` and scroll to it (editor focus stays where it is). */
function select(editor: Editor, ms: Range[], index: number, patch: Partial<FindState> = {}) {
  const tr = editor.state.tr.setMeta(key, { ...patch, index });
  const m = ms[index];
  if (m) tr.setSelection(TextSelection.create(tr.doc, m.from, m.to)).scrollIntoView();
  editor.view.dispatch(tr);
}

/** New query: jump to the first match at/after the caret. */
export function setQuery(editor: Editor, query: string, caseSensitive: boolean) {
  const ms = findMatches(editor.state.doc, query, caseSensitive);
  const at = editor.state.selection.from;
  const i = Math.max(0, ms.findIndex((m) => m.from >= at));
  select(editor, ms, i, { query, caseSensitive });
}

export function clearQuery(editor: Editor) {
  if (stateOf(editor).query) editor.view.dispatch(editor.state.tr.setMeta(key, { query: "", index: 0 }));
}

export function step(editor: Editor, delta: number) {
  const s = stateOf(editor);
  const ms = findMatches(editor.state.doc, s.query, s.caseSensitive);
  if (ms.length) select(editor, ms, (Math.min(s.index, ms.length - 1) + delta + ms.length) % ms.length);
}

export function replaceCurrent(editor: Editor, replacement: string) {
  const s = stateOf(editor);
  const ms = findMatches(editor.state.doc, s.query, s.caseSensitive);
  if (!ms.length) return;
  const m = ms[Math.min(s.index, ms.length - 1)];
  const tr = replacement ? editor.state.tr.insertText(replacement, m.from, m.to) : editor.state.tr.delete(m.from, m.to);
  editor.view.dispatch(tr);
  // Continue with the next match after the replaced text.
  const next = findMatches(editor.state.doc, s.query, s.caseSensitive);
  const after = m.from + replacement.length;
  const i = next.findIndex((x) => x.from >= after);
  select(editor, next, i < 0 ? 0 : i);
}

export function replaceAll(editor: Editor, replacement: string): number {
  const s = stateOf(editor);
  const ms = findMatches(editor.state.doc, s.query, s.caseSensitive);
  if (!ms.length) return 0;
  const tr = editor.state.tr;
  for (const m of [...ms].reverse()) {
    if (replacement) tr.insertText(replacement, m.from, m.to);
    else tr.delete(m.from, m.to);
  }
  editor.view.dispatch(tr.setMeta(key, { index: 0 }));
  return ms.length;
}

export const FindReplace = Extension.create({
  name: "findReplace",
  addProseMirrorPlugins() {
    return [
      new Plugin<FindState>({
        key,
        state: {
          init: () => ({ query: "", caseSensitive: false, index: 0 }),
          apply: (tr, v) => {
            const meta = tr.getMeta(key) as Partial<FindState> | undefined;
            return meta ? { ...v, ...meta } : v;
          },
        },
        props: {
          decorations(state) {
            const s = key.getState(state);
            if (!s?.query) return null;
            const ms = findMatches(state.doc, s.query, s.caseSensitive);
            const cur = Math.min(s.index, ms.length - 1);
            return DecorationSet.create(
              state.doc,
              ms.map((m, i) => Decoration.inline(m.from, m.to, { class: i === cur ? "find-hit find-hit-current" : "find-hit" })),
            );
          },
        },
      }),
    ];
  },
});
