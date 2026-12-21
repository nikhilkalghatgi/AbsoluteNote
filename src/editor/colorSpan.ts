/** Text colour as inline HTML: <span style="color:#RRGGBB">text</span> (Obsidian renders it). */
import { TextStyle } from "@tiptap/extension-text-style";

export const COLOR_SPAN = /^<span\s+style\s*=\s*"\s*color\s*:\s*(#[0-9a-fA-F]{3,8}|[a-zA-Z]+)\s*;?\s*"\s*>([\s\S]*?)<\/span>/;

export const ColorTextStyle = TextStyle.extend({
  markdownTokenName: "colorSpan",
  markdownTokenizer: {
    name: "colorSpan",
    level: "inline",
    start: (src) => src.indexOf("<span"),
    tokenize(src, _tokens, h) {
      const m = COLOR_SPAN.exec(src);
      if (!m) return undefined;
      return { type: "colorSpan", raw: m[0], text: m[2], color: m[1], tokens: h.inlineTokens(m[2]) };
    },
  },
  parseMarkdown: (token, h) => h.applyMark("textStyle", h.parseInline(token.tokens ?? []), { color: token.color }),
  renderMarkdown: (node, h) => {
    const color = node.attrs?.color;
    const inner = h.renderChildren(node);
    return color ? `<span style="color:${color}">${inner}</span>` : inner;
  },
});
