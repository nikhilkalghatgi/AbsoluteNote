// Markdown round-trip check: parse -> serialize with the editor's extension set.
// Usage: node scripts/md-roundtrip.mjs   (no DOM needed)
import { MarkdownManager } from "@tiptap/markdown";
import { getSchema } from "@tiptap/core";
import { buildExtensions } from "../src/editor/extensions.ts";

// Same extension set as NoteEditor.
const extensions = buildExtensions().filter((e) => e.name !== "markdown");
const md = new MarkdownManager({ extensions });
const schema = getSchema(extensions);

/** Parse and validate against the editor schema (the real editor rejects/drops invalid content). */
function parseChecked(src) {
  const json = md.parse(src);
  if (!json.content?.length) return json; // empty doc: the editor fills in a paragraph
  schema.nodeFromJSON(json).check(); // throws on content that does not fit the schema
  return json;
}

const cases = {
  basics: "# Title\n\nSome **bold**, *italic*, ~~strike~~ and `code`.\n\n## Sub\n\n- one\n- two\n  - nested\n\n1. first\n2. second\n\n> quote\n\n---\n\n[link](https://example.com)",
  codeblock: "```cpp\nint main() { return 0; }\n```",
  wikilink: "See [[Meeting notes]] and [[Roadmap|the plan]].",
  highlight: "This is ==highlighted== text.",
  checklist: "- [ ] todo\n- [x] done",
  table: "| Who | What |\n|---|---|\n| A | B |",
  sizedTable: "<!-- table-size cols=120,,80 rows=,40 -->\n| a | b | c |\n|---|---|---|\n| 1 | 2 | 3 |",
  sizedTableRowsOnly: "<!-- table-size rows=,,55 -->\n| a | b |\n|---|---|\n| 1 | 2 |\n| 3 | 4 |",
  cellLines: "| a | b |\n|---|---|\n| one<br>two | **x**<br><br>y |",
  cellList: "| a | b |\n|---|---|\n| <ul><li>one</li><li>**two**</li></ul> | <ol><li>x<ul><li>nested</li></ul></li></ol> |",
  cellHeading: "| a |\n|---|\n| <h2>Title</h2>text after |",
  cellPipe: "| a |\n|---|\n| x \\| y<br>z |",
  diagram: "Before\n\n```diagram\n{\"type\":\"excalidraw\",\"elements\":[{\"id\":\"a\",\"text\":\"x\\u0060y\"}]}\n```\n\nAfter",
  plainCommentKept: "<!-- just a comment -->\n\n| a |\n|---|\n| 1 |",
  status: 'Build <span class="status" style="background:#E3FCEF;color:#006644;padding:1px 6px;border-radius:3px;font-size:0.8em;font-weight:700">DONE</span> and <span class="status" style="background:#DEEBFF;color:#0747A6;padding:1px 6px;border-radius:3px;font-size:0.8em;font-weight:700">IN PROGRESS</span>.',
  span: 'Coloured <span style="color:#ff0000">red</span> text.',
  callout: "> [!note] Title\n> Body of callout",
  embed: "![[image.png]]",
  html: "<div>raw html</div>",
  tableNoOuterPipes: "a | b\n--- | ---\n1 | 2",
  mixedList: "- plain\n- [ ] task\n  - nested",
  plainListStaysList: "- one\n- two",
  mathBlock: "$$\na^2 + b_1\n$$",
  mathInline: "Euler: $e^{i\\pi}+1=0$ and price $5 or $10.",
  footnote: "Claim[^1].\n\n[^1]: Source here.",
  comment: "Text %%hidden_note%% more.",
  blockquoteTable: "> | a | b |\n> |---|---|\n> | 1 | 2 |",
  // Phase 4 marks/nodes
  bold: "**b** and __not touched__? no: **only stars**",
  colorSpan: 'A <span style="color:#e03e3e">red **bold**</span> word.',
  highlightNested: "==hi **there**==",
  taskNested: "- [ ] parent\n  - [x] child",
  orderedList: "1. one\n2. two",
  codeLangs: "```cpp\nint x;\n```\n\n```python\nx = 1\n```\n\n```ts\nlet y: number;\n```\n\n```json\n{\"a\": 1}\n```\n\n```bash\necho hi\n```",
  codeNoLang: "```\nplain\n```",
  link: "[site](https://example.com) and <https://auto.example.com>",
  headings: "# H1\n\n## H2\n\n### H3",
  // Phase 5
  tableAligned: "| L | C | R |\n|:---|:---:|---:|\n| a | b | c |",
  tableInline: "| **b** | `c` |\n|---|---|\n| [l](x) | ==h== |",
  image: "![alt](assets/20261221-120000-ab12.png)",
  imageEmbedSized: "![[photo.png|300]]",
  noteEmbedStaysRaw: "![[Other note]]",
  // Phase 8
  wikiForms: "[[Note]] [[Note|alias]] [[Note#Heading]] [[Folder/Note|x]] [[Note|]] [[a.md]]",
  wikiInTable: "| [[Note\\|alias]] | [[Plain]] |\n|---|---|\n| 1 | 2 |",
  wikiInMarks: "**[[Bold link]]** and ==[[Marked]]==",
  emIndent: "\u2003\u2003Indented paragraph\n\n\u2003\u2003**bold** start",
  orderedWithBullets: "1. one\n   - sub a\n   - sub b\n2. two",
  wikiMarkSpan: "**pre [[x]] post**",
  wikiNotInCode: "`[[not a link]]`\n\n```\n[[also not]]\n```",
  noteEmbedNextToLink: "![[Embedded note]] then [[Link]]",
  fullNote:
    "# Meeting\n\nWith [[Alice]] about ==budget==.\n\n| Item | Cost |\n|---|---|\n| A | 1 |\n\n- [x] send mail\n- [ ] follow up\n\n> [!warning] Careful\n> details\n\n```python\nx = [1, 2]\n```\n\nEnd with ![[pic.png]].",
};

// Accepted normalizations: output differs from input but renders identically in Obsidian.
const NORMALIZED = {
  wikiMarkSpan: "**pre** **[[x]]** **post**", // a mark spanning a link splits around it
  tableNoOuterPipes: "| a | b |\n|---|---|\n| 1 | 2 |",
  mixedList: "- plain\n\n- [ ] task\n  - nested", // plain + task items split into two lists
  bold: "**b** and **not touched**? no: **only stars**",
  link: "[site](https://example.com) and [https://auto.example.com](https://auto.example.com)",
};

// With file/folder args: round-trip those .md files (read-only) instead of the built-in cases.
//   node scripts/md-roundtrip.mjs dev-vault
const args = process.argv.slice(2);
if (args.length) {
  const fs = await import("node:fs");
  const path = await import("node:path");
  const { splitFrontmatter, joinNote } = await import("../src/editor/frontmatter.ts");
  const files = [];
  const walk = (p) => {
    const st = fs.statSync(p);
    if (st.isDirectory()) {
      for (const e of fs.readdirSync(p)) if (!e.startsWith(".")) walk(path.join(p, e));
    } else if (p.toLowerCase().endsWith(".md")) files.push(p);
  };
  args.forEach(walk);
  for (const k of Object.keys(cases)) delete cases[k];
  for (const f of files) {
    const raw = fs.readFileSync(f, "utf8"); // CRLF must survive too
    const { fm, body, eol } = splitFrontmatter(raw);
    // Compare what NoteEditor would write against the file itself.
    let out;
    try {
      out = joinNote(fm, md.serialize(parseChecked(body)), eol);
    } catch (e) {
      out = `THREW: ${e.message}`;
    }
    cases[f] = { raw, out };
  }
}

let failed = 0;
for (const [name, c] of Object.entries(cases)) {
  if (typeof c === "object") {
    const ok = c.out.trimEnd() === c.raw.trimEnd();
    if (!ok) failed++;
    console.log(`${ok ? "OK  " : "DIFF"} ${name}`);
    if (!ok) console.log("  in : " + JSON.stringify(c.raw) + "\n  out: " + JSON.stringify(c.out));
    continue;
  }
  const input = c;
  let out;
  try {
    out = md.serialize(parseChecked(input)).trimEnd();
  } catch (e) {
    out = `THREW: ${e.message}`;
  }
  const ok = out === (NORMALIZED[name] ?? input).trimEnd();
  if (!ok) failed++;
  console.log(`${ok ? "OK  " : "DIFF"} ${name}`);
  if (!ok) console.log("  in : " + JSON.stringify(input) + "\n  out: " + JSON.stringify(out));
}
console.log(`\n${failed} case(s) changed`);
