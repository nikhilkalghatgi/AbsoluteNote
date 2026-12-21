/**
 * Raw passthrough for Markdown the editor can't edit yet (Obsidian-compat rule:
 * never drop or rewrite what we don't understand). Captured source is saved
 * byte-for-byte. Tables, checklists, colour spans and image embeds are real
 * nodes now (Phases 4/5), wiki-links too (Phase 8). Note embeds ![[Note]] stay raw.
 */
import { Node } from "@tiptap/core";
import { STATUS_SPAN } from "./status.ts";

// ---------- block level ----------

const CALLOUT = /^\s{0,3}> ?\[![^\]\n]+\]/;
const HTML_BLOCK =
  /^\s{0,3}(?:<!--|<\/?(?:div|details|summary|table|thead|tbody|tfoot|tr|td|th|p|section|article|aside|header|footer|nav|figure|figcaption|center|iframe|video|audio|pre|blockquote|ul|ol|li|dl|dt|dd|h[1-6]|hr|img|br)\b)/i;
const FOOTNOTE_DEF = /^\[\^[^\]\s]+\]:/;

/** Split off the first line; `rest` starts after its newline. */
function firstLine(src: string): { line: string; rest: string; len: number } {
  const i = src.indexOf("\n");
  return i < 0 ? { line: src, rest: "", len: src.length } : { line: src.slice(0, i), rest: src.slice(i + 1), len: i + 1 };
}

/** Consume whole lines while `keep(line, index)` holds; returns the consumed prefix (with newlines). */
function takeLines(src: string, keep: (line: string, i: number) => boolean): string {
  let pos = 0;
  for (let i = 0; pos < src.length; i++) {
    const nl = src.indexOf("\n", pos);
    const end = nl < 0 ? src.length : nl;
    if (!keep(src.slice(pos, end), i)) break;
    pos = nl < 0 ? src.length : nl + 1;
  }
  return src.slice(0, pos);
}

/** Consume lines up to and including the first line (from index `from`) that satisfies `isEnd`. */
function takeUntil(src: string, isEnd: (line: string, i: number) => boolean): string {
  let done = false;
  return takeLines(src, (line, i) => {
    if (done) return false;
    if (isEnd(line, i)) done = true;
    return true;
  });
}

const nonBlank = (l: string) => l.trim() !== "";

export function matchRawBlock(src: string): string | null {
  const { line } = firstLine(src);
  if (!nonBlank(line)) return null;

  // Obsidian callout: the whole > block.
  if (CALLOUT.test(line)) return takeLines(src, (l) => /^\s{0,3}>/.test(l));
  // Table size comment right above a table belongs to the table (table.ts).
  if (/^<!-- table-size\b/.test(line) && /^\s{0,3}\|/.test(firstLine(firstLine(src).rest).line)) return null;
  // Block HTML / comments: up to the next blank line.
  if (HTML_BLOCK.test(line)) return takeLines(src, nonBlank);
  // Math block $$ ... $$
  if (/^\s*\$\$/.test(line)) {
    const singleLine = line.trim().length > 4 && /\$\$\s*$/.test(line);
    return singleLine ? takeLines(src, (_, i) => i === 0) : takeUntil(src, (l, i) => i > 0 && /\$\$\s*$/.test(l));
  }
  // Obsidian comment block %% ... %%
  if (/^\s*%%/.test(line)) {
    const closesSameLine = line.indexOf("%%", line.indexOf("%%") + 2) >= 0;
    return closesSameLine ? takeLines(src, (_, i) => i === 0) : takeUntil(src, (l, i) => i > 0 && l.includes("%%"));
  }
  // Footnote definition + indented continuation lines.
  if (FOOTNOTE_DEF.test(line)) return takeLines(src, (l, i) => i === 0 || (nonBlank(l) && /^\s/.test(l)));
  return null;
}

export const RawBlock = Node.create({
  name: "rawBlock",
  group: "block",
  content: "text*",
  marks: "",
  code: true,
  defining: true,

  parseHTML: () => [{ tag: "pre[data-raw-md]", preserveWhitespace: "full" }],
  renderHTML: () => ["pre", { "data-raw-md": "", class: "raw-md", spellcheck: "false" }, 0],

  markdownTokenName: "rawBlock",
  markdownTokenizer: {
    name: "rawBlock",
    level: "block",
    // Where a raw block could interrupt the current paragraph. Must be provided: without it
    // @tiptap/markdown probes via a fresh lexer mid-lex, which drops inline tokens.
    // Only scans to the paragraph's end (first blank line), so it stays linear.
    start(src) {
      let nl = src.indexOf("\n");
      while (nl >= 0) {
        const s = nl + 1;
        const next = src.indexOf("\n", s);
        const line = src.slice(s, next < 0 ? undefined : next);
        if (!line.trim()) return -1;
        if (matchRawBlock(src.slice(s))) return s;
        nl = next;
      }
      return -1;
    },
    tokenize(src) {
      const raw = matchRawBlock(src);
      if (!raw) return undefined;
      return { type: "rawBlock", raw, text: raw.replace(/\n+$/, "") };
    },
  },
  parseMarkdown: (token) => ({
    type: "rawBlock",
    content: token.text ? [{ type: "text", text: token.text }] : [],
  }),
  renderMarkdown: (node) => (node.content ?? []).map((c) => c.text ?? "").join(""),
});

// ---------- inline ----------

const INLINE_PATTERNS: RegExp[] = [
  /^!\[\[[^\]\n]+\]\]/, // ![[Note]] transclusion (image embeds are real nodes)
  /^\[\^[^\]\s]+\](?!:)/, // footnote ref [^1]
  /^<(span|mark|font|u|sub|sup|kbd|small|abbr|cite|q|s|ins|del)\b[^>]*>[\s\S]*?<\/\1>/i, // inline HTML element
  /^<(?:br|wbr|img)\b[^>]*\/?>/i,
  /^<!--[\s\S]*?-->/,
  /^\$\$[^$\n]+?\$\$/, // inline display math
  /^\$(?=\S)[^$\n]*?\S\$(?!\d)/, // $math$
  /^\$(?=\S)[^$\s]\$(?!\d)/, // $x$
  /^%%[\s\S]*?%%/, // %%comment%%
];
const INLINE_START = /!?\[\[|\[\^|<[a-zA-Z!]|\$|%%/;

const IMAGE_EMBED = /^!\[\[[^\]|\n]+?\.(?:png|jpe?g|gif|webp|svg|bmp|avif)\s*(?:\|[^\]\n]*)?\]\]/i;
const COLOR_SPAN_START = /^<span\s+style\s*=\s*"\s*color\s*:/i;

export function matchRawInline(src: string): string | null {
  // Handled by real nodes (image.ts, colorSpan.ts).
  if (IMAGE_EMBED.test(src) || COLOR_SPAN_START.test(src) || STATUS_SPAN.test(src)) return null;
  for (const re of INLINE_PATTERNS) {
    const m = re.exec(src);
    if (m) return m[0];
  }
  return null;
}

export const RawInline = Node.create({
  name: "rawInline",
  group: "inline",
  inline: true,
  atom: true,
  selectable: true,

  addAttributes: () => ({
    raw: {
      default: "",
      parseHTML: (el) => el.getAttribute("data-raw") ?? "",
      renderHTML: (attrs) => ({ "data-raw": attrs.raw }),
    },
  }),
  parseHTML: () => [{ tag: "span[data-raw-inline]" }],
  renderHTML: ({ node }) => ["span", { "data-raw-inline": "", class: "raw-inline", title: "Preserved as-is" }, node.attrs.raw],
  renderText: ({ node }) => node.attrs.raw,

  markdownTokenName: "rawInline",
  markdownTokenizer: {
    name: "rawInline",
    level: "inline",
    start: (src) => src.search(INLINE_START),
    tokenize(src) {
      const raw = matchRawInline(src);
      if (!raw) return undefined;
      return { type: "rawInline", raw, text: raw };
    },
  },
  parseMarkdown: (token) => ({ type: "rawInline", attrs: { raw: token.raw } }),
  renderMarkdown: (node) => node.attrs?.raw ?? "",
});
