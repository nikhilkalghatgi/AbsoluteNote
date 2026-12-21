/**
 * Dates are plain, editable text in dd-MM-yyyy (Obsidian sees ordinary text).
 *  - typing `//` at a word start inserts today's date (Confluence shortcut)
 *  - every dd-MM-yyyy date gets a small calendar icon after it; clicking it opens a date picker
 *    that replaces the date
 */
import { Extension, InputRule } from "@tiptap/core";
import { Plugin, PluginKey } from "@tiptap/pm/state";
import { Decoration, DecorationSet, type EditorView } from "@tiptap/pm/view";
import type { Node as PMNode } from "@tiptap/pm/model";

const pad = (n: number) => String(n).padStart(2, "0");
export const formatDate = (d: Date) => `${pad(d.getDate())}-${pad(d.getMonth() + 1)}-${d.getFullYear()}`;
export const today = () => formatDate(new Date());

const DATE = /\b(\d{2})-(\d{2})-(\d{4})\b/g;
const valid = (d: number, m: number, y: number) => {
  const t = new Date(y, m - 1, d);
  return t.getFullYear() === y && t.getMonth() === m - 1 && t.getDate() === d;
};

function findDates(doc: PMNode): { from: number; to: number; text: string }[] {
  const out: { from: number; to: number; text: string }[] = [];
  doc.descendants((node, pos, parent) => {
    if (!node.isText) return !node.type.spec.code;
    if (parent?.type.spec.code || node.marks.some((m) => m.type.name === "code")) return false;
    for (const m of node.text!.matchAll(DATE)) {
      if (!valid(+m[1], +m[2], +m[3])) continue;
      out.push({ from: pos + m.index!, to: pos + m.index! + m[0].length, text: m[0] });
    }
    return false;
  });
  return out;
}

/** Native date picker anchored at the icon; picking a date rewrites the text it belongs to. */
function pick(view: EditorView, icon: HTMLElement, date: { from: number; text: string }) {
  const [d, m, y] = date.text.split("-");
  const input = document.createElement("input");
  input.type = "date";
  input.value = `${y}-${m}-${d}`;
  const r = icon.getBoundingClientRect();
  Object.assign(input.style, { position: "fixed", left: `${r.left}px`, top: `${r.bottom}px`, width: "1px", height: "1px", opacity: "0", border: "0", padding: "0" });
  document.body.appendChild(input);
  const done = () => input.remove();
  input.addEventListener("change", () => {
    if (input.value) {
      const [yy, mm, dd] = input.value.split("-");
      const text = `${dd}-${mm}-${yy}`;
      // The doc may have changed since the icon was drawn: only replace if the date is still there.
      const at = date.from;
      if (view.state.doc.textBetween(at, at + date.text.length) === date.text && text !== date.text) {
        view.dispatch(view.state.tr.insertText(text, at, at + date.text.length));
      }
    }
    view.focus();
    done();
  });
  input.addEventListener("blur", done);
  input.focus();
  try {
    input.showPicker();
  } catch {
    input.click();
  }
}

const key = new PluginKey<DecorationSet>("datePicker");

function build(doc: PMNode): DecorationSet {
  return DecorationSet.create(
    doc,
    findDates(doc).map((dt) =>
      Decoration.widget(
        dt.to,
        (view) => {
          const b = document.createElement("span");
          b.className = "date-pick";
          b.title = "Pick a date";
          b.contentEditable = "false";
          b.innerHTML =
            '<svg viewBox="0 0 16 16" width="12" height="12" fill="none" stroke="currentColor" stroke-width="1.4"><rect x="2" y="3" width="12" height="11" rx="1.5"/><path d="M2 6.5h12M5.5 1.5v3M10.5 1.5v3"/></svg>';
          b.addEventListener("mousedown", (e) => {
            e.preventDefault();
            e.stopPropagation();
            if (view.editable) pick(view, b, dt);
          });
          return b;
        },
        { side: 1, ignoreSelection: true, key: `${dt.from}:${dt.text}`, stopEvent: () => true },
      ),
    ),
  );
}

export const DateShortcut = Extension.create({
  name: "dateShortcut",
  addInputRules() {
    return [
      new InputRule({
        // not in URLs (https://): needs line start or whitespace before
        find: /(?:^|\s)(\/\/)$/,
        handler: ({ state, range, match }) => {
          const $from = state.doc.resolve(range.from);
          if ($from.parent.type.spec.code || $from.marks().some((m) => m.type.name === "code")) return null;
          const start = range.to - match[1].length;
          state.tr.insertText(today(), start, range.to);
        },
      }),
    ];
  },
  addProseMirrorPlugins() {
    return [
      new Plugin({
        key,
        state: {
          init: (_, state) => build(state.doc),
          apply: (tr, old) => (tr.docChanged ? build(tr.doc) : old),
        },
        props: { decorations: (state) => key.getState(state) },
      }),
    ];
  },
});
