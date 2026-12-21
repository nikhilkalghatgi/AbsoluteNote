/**
 * Obsidian-style link resolution over the note list.
 * "Folder/Note" → exact vault path (or a path ending in it); "Note" → note with that name,
 * preferring the linking note's folder, then the shortest path. Case-insensitive, .md optional.
 */
const stripMd = (s: string) => s.replace(/\.md$/i, "");
const dirOf = (p: string) => (p.includes("/") ? p.slice(0, p.lastIndexOf("/")) : "");

export interface NoteIndex {
  byPath: Map<string, string>; // lower-case path without .md → path
  byName: Map<string, string[]>; // lower-case name → paths
}

export function buildNoteIndex(paths: string[]): NoteIndex {
  const byPath = new Map<string, string>();
  const byName = new Map<string, string[]>();
  for (const p of paths) {
    const key = stripMd(p).toLowerCase();
    byPath.set(key, p);
    const name = key.slice(key.lastIndexOf("/") + 1);
    byName.set(name, [...(byName.get(name) ?? []), p]);
  }
  return { byPath, byName };
}

export function resolveWikiTarget(target: string, idx: NoteIndex, fromPath: string | null): string | null {
  const name = stripMd(target.split("#")[0].trim().replace(/\\/g, "/")).toLowerCase().replace(/^\/+/, "");
  if (!name) return fromPath; // [[#Heading]] = this note
  if (name.includes("/")) {
    const exact = idx.byPath.get(name);
    if (exact) return exact;
    let best: string | null = null;
    for (const [key, p] of idx.byPath) if (key.endsWith("/" + name) && (!best || p.length < best.length)) best = p;
    return best;
  }
  const hits = idx.byName.get(name);
  if (!hits?.length) return null;
  if (hits.length === 1) return hits[0];
  const here = fromPath ? dirOf(fromPath) : null;
  return hits.find((p) => dirOf(p) === here) ?? [...hits].sort((a, b) => a.length - b.length || a.localeCompare(b))[0];
}

/** Shortest text that links unambiguously to `path` (name if unique, else path without .md). */
export function linkTextFor(path: string, idx: NoteIndex): string {
  const noExt = stripMd(path);
  const name = noExt.slice(noExt.lastIndexOf("/") + 1);
  return (idx.byName.get(name.toLowerCase())?.length ?? 0) > 1 ? noExt : name;
}
