/** YAML frontmatter is kept verbatim outside the editor and re-prepended on save. */
const FM = /^---[ \t]*\r?\n(?:[\s\S]*?\r?\n)?---[ \t]*(?:\r?\n|$)(?:\r?\n)*/;

export type Eol = "\n" | "\r\n";

/** Split off frontmatter; the body is LF-normalised and `eol` remembers the file's line ending. */
export function splitFrontmatter(raw: string): { fm: string; body: string; eol: Eol } {
  const eol: Eol = raw.includes("\r\n") ? "\r\n" : "\n";
  const m = FM.exec(raw);
  const body = m ? raw.slice(m[0].length) : raw;
  return { fm: m ? m[0] : "", body: body.replace(/\r\n/g, "\n"), eol };
}

export function joinNote(fm: string, markdown: string, eol: Eol = "\n"): string {
  let body = markdown.trimEnd();
  // An empty trailing task item needs its space, or "- [ ]" reparses as a bullet with text "[ ]"
  if (/(^|\n)[ \t]*(?:[-*+]|\d+[.)]) \[[ xX]\]$/.test(body)) body += " ";
  if (eol === "\r\n") body = body.replace(/\r?\n/g, "\r\n");
  return fm + (body ? body + eol : "");
}
