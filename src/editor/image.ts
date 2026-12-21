/**
 * Images. Standard ![alt](path) and Obsidian embeds ![[file.png|300]] (kept in that form on save).
 * Display URLs come from a resolver set by the app (asset protocol); the editor never sees disk paths.
 */
import { Extension } from "@tiptap/core";
import { Image } from "@tiptap/extension-image";

export const IMAGE_FILE = /\.(png|jpe?g|gif|webp|svg|bmp|avif)$/i;
const EMBED = /^!\[\[([^\]|\n]+?)(?:\|([^\]\n]*))?\]\]/;

export type ImageAttrs = { src: string; embed: boolean; alt?: string | null };
type Resolver = (attrs: ImageAttrs) => string;

let resolver: Resolver = (a) => a.src;
const painters = new Set<() => void>();

/** Install the src → display-URL resolver and repaint mounted images. */
export function setImageResolver(fn: Resolver) {
  resolver = fn;
  painters.forEach((p) => p());
}

export const VaultImage = Image.extend({
  addAttributes() {
    return {
      ...this.parent?.(),
      embed: { default: false, rendered: false },
      size: { default: null, rendered: false }, // "300" or "300x200" from ![[x.png|300]]
    };
  },

  addNodeView() {
    return ({ node }) => {
      let current = node;
      const img = document.createElement("img");
      img.className = "note-img";
      img.draggable = false;
      const paint = () => {
        const a = current.attrs;
        const url = resolver({ src: a.src, embed: a.embed, alt: a.alt });
        if (url) img.src = url;
        else img.removeAttribute("src");
        img.alt = a.alt || a.src;
        img.title = a.src;
        const w = /^(\d+)/.exec(a.size ?? "");
        img.style.width = w ? `${w[1]}px` : "";
      };
      paint();
      painters.add(paint);
      return {
        dom: img,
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

  renderMarkdown(node, h, ctx) {
    const a = node.attrs ?? {};
    if (a.embed) return `![[${a.src}${a.size ? `|${a.size}` : ""}]]`;
    return this.parent?.(node, h, ctx) ?? "";
  },
});

/** Tokenizer for ![[file.png]] embeds → image nodes. Non-image embeds stay raw (rawMarkdown). */
export const ImageEmbedSyntax = Extension.create({
  name: "imageEmbedSyntax",
  markdownTokenName: "imageEmbed",
  markdownTokenizer: {
    name: "imageEmbed",
    level: "inline",
    start: (src) => src.indexOf("![["),
    tokenize(src) {
      const m = EMBED.exec(src);
      if (!m || !IMAGE_FILE.test(m[1].trim())) return undefined;
      return { type: "imageEmbed", raw: m[0], text: m[1].trim(), size: m[2] ?? null };
    },
  },
  parseMarkdown: (token, h) => h.createNode("image", { src: token.text, embed: true, size: token.size }),
});
