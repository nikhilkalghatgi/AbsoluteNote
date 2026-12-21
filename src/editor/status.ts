/**
 * Confluence-style status lozenge. Saved as an inline HTML span that Obsidian renders
 * as a coloured badge: <span class="status" style="background:#E3FCEF;color:#006644;…">DONE</span>.
 * Right-click a lozenge to change it (EditorMenu).
 */
import { Node } from "@tiptap/core";

export const STATUS_COLORS = {
  grey: { bg: "#DFE1E6", fg: "#42526E" },
  blue: { bg: "#DEEBFF", fg: "#0747A6" },
  green: { bg: "#E3FCEF", fg: "#006644" },
  yellow: { bg: "#FFF0B3", fg: "#974F0C" },
  red: { bg: "#FFEBE6", fg: "#BF2600" },
  purple: { bg: "#EAE6FF", fg: "#403294" },
} as const;
export type StatusColor = keyof typeof STATUS_COLORS;

export const STATUS_PRESETS: { text: string; color: StatusColor }[] = [
  { text: "TO DO", color: "grey" },
  { text: "IN PROGRESS", color: "blue" },
  { text: "DONE", color: "green" },
  { text: "ON HOLD", color: "yellow" },
  { text: "BLOCKED", color: "red" },
  { text: "IN REVIEW", color: "purple" },
];

const REST = "padding:1px 6px;border-radius:3px;font-size:0.8em;font-weight:700";
export const STATUS_SPAN = /^<span class="status" style="background:\s*(#[0-9A-Fa-f]{6})[^"]*">([^<]*)<\/span>/;

const colorOf = (bg: string): StatusColor =>
  (Object.keys(STATUS_COLORS) as StatusColor[]).find((k) => STATUS_COLORS[k].bg.toLowerCase() === bg.toLowerCase()) ?? "grey";
const unescape = (s: string) => s.replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&amp;/g, "&");
const escape = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

export const Status = Node.create({
  name: "status",
  group: "inline",
  inline: true,
  atom: true,
  selectable: true,

  addAttributes: () => ({
    text: { default: "TO DO" },
    color: { default: "grey" },
  }),
  parseHTML: () => [
    {
      tag: "span[data-status]",
      getAttrs: (el) => ({ color: (el as HTMLElement).dataset.status, text: (el as HTMLElement).textContent ?? "" }),
    },
  ],
  renderHTML: ({ node }) => [
    "span",
    { "data-status": node.attrs.color, class: `status status-${node.attrs.color}`, title: "Right-click to change status" },
    node.attrs.text,
  ],
  renderText: ({ node }) => node.attrs.text,

  markdownTokenName: "status",
  markdownTokenizer: {
    name: "status",
    level: "inline",
    start: (src) => src.indexOf('<span class="status"'),
    tokenize(src) {
      const m = STATUS_SPAN.exec(src);
      if (!m) return undefined;
      return { type: "status", raw: m[0], text: unescape(m[2]), color: colorOf(m[1]) };
    },
  },
  parseMarkdown: (token) => ({ type: "status", attrs: { text: token.text, color: token.color } }),
  renderMarkdown: (node) => {
    const c = STATUS_COLORS[(node.attrs?.color as StatusColor) ?? "grey"] ?? STATUS_COLORS.grey;
    return `<span class="status" style="background:${c.bg};color:${c.fg};${REST}">${escape(node.attrs?.text ?? "")}</span>`;
  },

});
