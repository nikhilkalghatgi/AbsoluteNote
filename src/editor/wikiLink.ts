/**
 * Obsidian wiki-links: [[Target]], [[Target|alias]], [[Target#Heading|alias]].
 * Inline atom node, saved back verbatim. Behaviour (resolve, open, autocomplete UI) is
 * injected by the app via setWikiHooks so this module stays app-independent (tests load it).
 */
import { InputRule, Node } from "@tiptap/core";
import { Plugin, PluginKey, type EditorState } from "@tiptap/pm/state";
import { MarkdownManager } from "@tiptap/markdown";

export interface SuggestMatch {
  from: number; // position of the opening [[
  to: number; // caret
  query: string;
}
export interface WikiHooks {
  /** Vault path the target resolves to, or null if the note doesn't exist. */
  resolve(target: string): string | null;
  /** Ctrl+click: open (creating if missing). */
  open(target: string): void;
  suggest: {
    onChange(m: SuggestMatch | null, at: { left: number; bottom: number } | null): void;
    /** Return true if the key was consumed by the suggestion list. */
    onKey(e: KeyboardEvent): boolean;
  };
}

let hooks: WikiHooks = {
  resolve: () => null,
  open: () => {},
  suggest: { onChange: () => {}, onKey: () => false },
};
const painters = new Set<() => void>();

export function setWikiHooks(h: Partial<WikiHooks>) {
  hooks = { ...hooks, ...h };
  painters.forEach((p) => p());
}

/** "Target#H\|alias" → parts. A trailing \ before | is GFM-table escaping. */
export function parseWikiInner(inner: string): { target: string; alias: string | null } {
  const bar = inner.indexOf("|");
  if (bar < 0) return { target: inner.trim(), alias: null };
  return { target: inner.slice(0, bar).replace(/\\$/, "").trim(), alias: inner.slice(bar + 1) };
}

export const wikiMarkdown = (target: string, alias: string | null) => `[[${target}${alias !== null ? `|${alias}` : ""}]]`;

/**
 * @tiptap/markdown only puts marks on text nodes, both when parsing (applyMarkToContent) and
 * when serializing. Patch the parse side so **[[x]]** keeps its bold on the link node; the
 * node wraps itself in its marks when rendering (renderMarkdown below). Guarded: if a TipTap
 * upgrade renames the method this is a no-op and the round-trip test (wikiInMarks) fails.
 */
const proto = MarkdownManager.prototype as unknown as { applyMarkToContent?: (t: string, c: any[], a?: any) => any[]; __wikiPatched?: boolean };
if (typeof proto.applyMarkToContent === "function" && !proto.__wikiPatched) {
  const original = proto.applyMarkToContent;
  proto.applyMarkToContent = function (type, content, attrs) {
    return original.call(this, type, content, attrs).map((n: any) =>
      n.type === "wikiLink" ? { ...n, marks: [...(n.marks ?? []), attrs ? { type, attrs } : { type }] } : n,
    );
  };
  proto.__wikiPatched = true;
}

const MARK_SYNTAX: Record<string, (s: string, attrs?: Record<string, unknown>) => string> = {
  bold: (s) => `**${s}**`,
  italic: (s) => `*${s}*`,
  strike: (s) => `~~${s}~~`,
  highlight: (s) => `==${s}==`,
  textStyle: (s, a) => (a?.color ? `<span style="color:${a.color}">${s}</span>` : s),
};

const WIKI = /^\[\[([^[\]\n]+?)\]\]/;
/** `[[query` right before the caret (not an ![[embed); query has no ] | # or atoms. */
const OPEN_BEFORE_CARET = /(?:^|[^!])\[\[([^[\]|#\n\ufffc]*)$/;

function findMatch(state: EditorState): SuggestMatch | null {
  const { selection } = state;
  if (!selection.empty) return null;
  const $from = selection.$from;
  if ($from.parent.type.spec.code) return null;
  const before = $from.parent.textBetween(0, $from.parentOffset, undefined, "\ufffc");
  const m = OPEN_BEFORE_CARET.exec(before);
  if (!m) return null;
  const query = m[1];
  return { from: $from.pos - query.length - 2, to: $from.pos, query };
}

const suggestKey = new PluginKey("wikiSuggest");

export const WikiLink = Node.create({
  name: "wikiLink",
  // Run before StarterKit/table keymaps so Enter/Tab pick a suggestion instead of splitting a list item.
  priority: 1000,
  group: "inline",
  inline: true,
  atom: true,
  selectable: true,

  addAttributes: () => ({
    target: { default: "" },
    alias: { default: null },
  }),

  parseHTML: () => [
    {
      tag: "a[data-wikilink]",
      getAttrs: (el) => ({ target: (el as HTMLElement).dataset.target ?? "", alias: (el as HTMLElement).dataset.alias ?? null }),
    },
  ],
  renderHTML: ({ node }) => [
    "a",
    { "data-wikilink": "", "data-target": node.attrs.target, ...(node.attrs.alias !== null ? { "data-alias": node.attrs.alias } : {}) },
    node.attrs.alias || node.attrs.target,
  ],
  renderText: ({ node }) => wikiMarkdown(node.attrs.target, node.attrs.alias),

  addNodeView() {
    return ({ node }) => {
      let current = node;
      const a = document.createElement("a");
      const paint = () => {
        const { target, alias } = current.attrs;
        const path = hooks.resolve(target);
        a.textContent = alias || target;
        a.className = path ? "wikilink" : "wikilink is-missing";
        a.title = `${path ?? `${target} (not created yet)`} — Ctrl+click to open`;
      };
      a.addEventListener("mousedown", (e) => {
        if (!(e.ctrlKey || e.metaKey) || e.button !== 0) return;
        e.preventDefault();
        e.stopPropagation();
        hooks.open(current.attrs.target);
      });
      paint();
      painters.add(paint);
      return {
        dom: a,
        update: (n) => {
          if (n.type !== current.type) return false;
          current = n;
          paint();
          return true;
        },
        destroy: () => void painters.delete(paint),
      };
    };
  },

  // Typing the closing ]] turns [[Target|alias]] into a link.
  addInputRules() {
    return [
      new InputRule({
        find: /(?:^|[^![])(\[\[([^[\]\n]+)\]\])$/,
        handler: ({ state, range, match }) => {
          const start = range.from + (match[0].length - match[1].length);
          const { target, alias } = parseWikiInner(match[2]);
          if (!target) return null;
          state.tr.replaceWith(start, range.to, this.type.create({ target, alias }));
        },
      }),
    ];
  },

  // Backspace right after a link turns it back into editable text (minus the last ]).
  addKeyboardShortcuts() {
    return {
      Backspace: () => {
        const { selection } = this.editor.state;
        const before = selection.empty ? selection.$from.nodeBefore : null;
        if (before?.type !== this.type) return false;
        const text = wikiMarkdown(before.attrs.target, before.attrs.alias).slice(0, -1);
        const pos = selection.from;
        return this.editor.chain().insertContentAt({ from: pos - before.nodeSize, to: pos }, text).run();
      },
    };
  },

  addProseMirrorPlugins() {
    return [
      new Plugin({
        key: suggestKey,
        view: () => ({
          update: (view) => {
            const m = view.hasFocus() ? findMatch(view.state) : null;
            if (!m) return hooks.suggest.onChange(null, null);
            const c = view.coordsAtPos(m.to);
            hooks.suggest.onChange(m, { left: c.left, bottom: c.bottom });
          },
          destroy: () => hooks.suggest.onChange(null, null),
        }),
        props: {
          handleKeyDown: (view, e) => (findMatch(view.state) ? hooks.suggest.onKey(e) : false),
        },
      }),
    ];
  },

  markdownTokenName: "wikiLink",
  markdownTokenizer: {
    name: "wikiLink",
    level: "inline",
    start: (src) => src.indexOf("[["),
    tokenize(src) {
      const m = WIKI.exec(src);
      if (!m) return undefined;
      const { target, alias } = parseWikiInner(m[1]);
      if (!target) return undefined;
      return { type: "wikiLink", raw: m[0], text: m[1], target, alias };
    },
  },
  parseMarkdown: (token, h) => h.createNode("wikiLink", { target: token.target, alias: token.alias }),
  renderMarkdown: (node) =>
    (node.marks ?? []).reduce(
      (s, m) => MARK_SYNTAX[m.type]?.(s, m.attrs) ?? s,
      wikiMarkdown(node.attrs?.target ?? "", node.attrs?.alias ?? null),
    ),
});
