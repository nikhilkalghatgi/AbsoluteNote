import { MarkdownManager } from "@tiptap/markdown";

/**
 * @tiptap/markdown runs every text node through encodeHtmlEntities, so "Fast & slow" is saved as
 * "Fast &amp; slow" (Obsidian renders it fine, but the file churns on every edit). Only encode what a
 * Markdown parser would actually misread: `&` starting an entity, `<` starting a tag/comment, and `>`
 * at the start of a line (blockquote). Markdown-syntax escaping is unchanged.
 */
const encodeMinimal = (text: string) =>
  text
    .replace(/&(?=#\d+;|#x[0-9a-f]+;|[a-z][a-z0-9]*;)/gi, "&amp;")
    .replace(/<(?=[a-z/!?])/gi, "&lt;")
    .replace(/(^|\n)>/g, "$1&gt;");

type Manager = {
  codeTypes: Set<string>;
  escapeMarkdownSyntax(t: string): string;
  encodeTextForMarkdown(text: string, node: { marks?: (string | { type: string })[] }, parent?: { type?: string } | null): string;
};
const proto = MarkdownManager.prototype as unknown as Manager;
proto.encodeTextForMarkdown = function (this: Manager, text, node, parent) {
  const inCode =
    (parent?.type != null && this.codeTypes.has(parent.type)) ||
    (node.marks ?? []).some((m) => this.codeTypes.has(typeof m === "string" ? m : m.type));
  return inCode ? text : this.escapeMarkdownSyntax(encodeMinimal(text));
};
