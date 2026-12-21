/**
 * Rich table cells on one Markdown line. A GFM row can't span lines, so block content in a
 * cell is written as inline HTML that Obsidian renders inside tables:
 *   paragraphs  a<br>b          headings  <h2>Title</h2>
 *   lists       <ul><li>x</li><li>**y**</li></ul>   (<ol> for numbered; nesting allowed)
 * Markdown inside the tags (bold, links, [[wiki]]) stays Markdown. A cell with one plain
 * paragraph is written exactly as before.
 */
import type { JSONContent, MarkdownParseHelpers, MarkdownRendererHelpers } from "@tiptap/core";

export const CELL_CONTENT = "(paragraph | heading | bulletList | orderedList)+";

// ---------- render ----------

function inline(nodes: JSONContent[], h: MarkdownRendererHelpers): string {
  return h
    .renderChildren(nodes)
    .replace(/(?: {2,}|\\)\n/g, "<br>")
    .replace(/\s*\n\s*/g, " ")
    .trim();
}

function blocks(nodes: JSONContent[], h: MarkdownRendererHelpers): string {
  let out = "";
  nodes.forEach((n, i) => {
    if (i > 0 && n.type === "paragraph" && nodes[i - 1].type === "paragraph") out += "<br>";
    out += block(n, h);
  });
  return out;
}

function block(n: JSONContent, h: MarkdownRendererHelpers): string {
  const kids = n.content ?? [];
  switch (n.type) {
    case "paragraph":
      return inline(kids, h);
    case "heading": {
      const l = Math.min(6, Math.max(1, Number(n.attrs?.level) || 1));
      return `<h${l}>${inline(kids, h)}</h${l}>`;
    }
    case "bulletList":
    case "orderedList": {
      const tag = n.type === "bulletList" ? "ul" : "ol";
      return `<${tag}>${kids.map((li) => `<li>${blocks(li.content ?? [], h)}</li>`).join("")}</${tag}>`;
    }
    default:
      return inline([n], h);
  }
}

export function renderCell(cell: JSONContent, h: MarkdownRendererHelpers): string {
  return blocks(cell.content ?? [], h);
}

// ---------- parse ----------

type Tok = { kind: "text"; s: string } | { kind: "br" } | { kind: "open" | "close"; tag: string };
const TAG = /<(\/?)(ul|ol|li|h[1-6])\s*>|<br\s*\/?>/gi;

function lex(s: string): Tok[] {
  const out: Tok[] = [];
  let last = 0;
  for (const m of s.matchAll(TAG)) {
    if (m.index! > last) out.push({ kind: "text", s: s.slice(last, m.index) });
    if (m[2]) out.push({ kind: m[1] ? "close" : "open", tag: m[2].toLowerCase() });
    else out.push({ kind: "br" });
    last = m.index! + m[0].length;
  }
  if (last < s.length) out.push({ kind: "text", s: s.slice(last) });
  return out;
}

function parseHtmlCell(text: string, inl: (s: string) => JSONContent[]): JSONContent[] {
  const toks = lex(text);
  let i = 0;
  const para = (s: string): JSONContent => (s.trim() ? { type: "paragraph", content: inl(s.trim()) } : { type: "paragraph" });

  const textUntil = (tag: string) => {
    let s = "";
    while (i < toks.length) {
      const t = toks[i++];
      if (t.kind === "close" && t.tag === tag) break;
      if (t.kind === "text") s += t.s;
    }
    return s;
  };

  const list = (tag: string): JSONContent => {
    const items: JSONContent[] = [];
    while (i < toks.length) {
      const t = toks[i++];
      if (t.kind === "close" && t.tag === tag) break;
      if (t.kind === "open" && t.tag === "li") {
        let c = seq("li");
        if (!c.length || c[0].type !== "paragraph") c = [para(""), ...c];
        items.push({ type: "listItem", content: c });
      }
    }
    if (!items.length) items.push({ type: "listItem", content: [para("")] });
    return { type: tag === "ul" ? "bulletList" : "orderedList", content: items };
  };

  function seq(until?: string): JSONContent[] {
    const out: JSONContent[] = [];
    let cur: string | null = null;
    const flush = () => {
      if (cur !== null && cur.trim()) out.push(para(cur));
      cur = null;
    };
    while (i < toks.length) {
      const t = toks[i++];
      if (t.kind === "text") cur = (cur ?? "") + t.s;
      else if (t.kind === "br") {
        out.push(para(cur ?? ""));
        cur = null;
      } else if (t.kind === "close") {
        if (t.tag === until) break; // stray closers are dropped
      } else if (t.tag === "ul" || t.tag === "ol") {
        flush();
        out.push(list(t.tag));
      } else if (t.tag.startsWith("h")) {
        flush();
        const s = textUntil(t.tag).trim();
        out.push({ type: "heading", attrs: { level: Number(t.tag[1]) }, ...(s ? { content: inl(s) } : {}) });
      }
      // a stray <li> outside a list is ignored
    }
    if (cur !== null && ((cur as string).trim() || !out.length)) out.push(para(cur));
    return out;
  }

  const out = seq();
  return out.length ? out : [para("")];
}

/** Cell token (marked) → cell content. */
export function parseCell(cell: { text: string; tokens: never[] }, h: MarkdownParseHelpers): JSONContent[] {
  TAG.lastIndex = 0;
  if (!/<(?:br|ul|ol|li|h[1-6])\b/i.test(cell.text) || !h.tokenizeInline) {
    return [{ type: "paragraph", content: h.parseInline(cell.tokens) }];
  }
  const tokenize = h.tokenizeInline;
  return parseHtmlCell(cell.text, (s) => h.parseInline(tokenize(s)));
}
