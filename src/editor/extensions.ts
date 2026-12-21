/** The editor's extension set. Shared by NoteEditor and scripts/md-roundtrip.mjs (tests run what ships). */
import StarterKit from "@tiptap/starter-kit";
import { Markdown } from "@tiptap/markdown";
import "./textEscape.ts";
import { Paragraph } from "@tiptap/extension-paragraph";
import { CodeBlockLowlight } from "@tiptap/extension-code-block-lowlight";
import { Color } from "@tiptap/extension-text-style";
import { Highlight } from "@tiptap/extension-highlight";
import { TaskItem, TaskList } from "@tiptap/extension-list";
import { common, createLowlight } from "lowlight";
import { ColorTextStyle } from "./colorSpan.ts";
import { ImageEmbedSyntax, VaultImage } from "./image.ts";
import { tableExtensions } from "./table.ts";
import { RawBlock, RawInline } from "./rawMarkdown.ts";
import { WikiLink } from "./wikiLink.ts";
import { ListKeys, TabIndent } from "./listKeys.ts";
import { SlashMenu } from "./slashMenu.ts";
import { CurrentLine } from "./currentLine.ts";
import { FindReplace } from "./findReplace.ts";
import { Status } from "./status.ts";
import { DateShortcut } from "./dateShortcut.ts";
import { Diagram } from "./diagram.ts";

export const lowlight = createLowlight(common);
/** Languages offered in the toolbar (any other fence tag is kept as-is). */
export const CODE_LANGUAGES = ["cpp", "python", "typescript", "json", "bash"];

/** Images are inline here, so an image-only paragraph must stay a paragraph (stock parser unwraps it). */
const InlineImageParagraph = Paragraph.extend({
  parseMarkdown(token, h) {
    const tokens = token.tokens ?? [];
    if (tokens.length === 1 && tokens[0].type === "image") return h.createNode("paragraph", undefined, h.parseInline(tokens));
    return this.parent!(token, h);
  },
});

export function buildExtensions() {
  return [
    // No Underline (Markdown has none); links never navigate the webview.
    StarterKit.configure({ underline: false, codeBlock: false, paragraph: false, link: { openOnClick: false, autolink: true } }),
    InlineImageParagraph,
    CodeBlockLowlight.configure({ lowlight }),
    ColorTextStyle,
    Color,
    Highlight.configure({ multicolor: false }),
    TaskList,
    TaskItem.configure({ nested: true }),
    ...tableExtensions,
    VaultImage.configure({ inline: true }),
    ImageEmbedSyntax,
    WikiLink,
    Status,
    Diagram,
    DateShortcut,
    ListKeys,
    TabIndent,
    SlashMenu,
    CurrentLine,
    FindReplace,
    RawBlock,
    RawInline,
    Markdown,
  ];
}
