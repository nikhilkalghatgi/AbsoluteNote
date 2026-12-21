/** Image index (vault paths + by-name lookup for ![[name]]) and the src → URL resolver. */
import { storage, type VaultPath } from "../storage";
import { setImageResolver, type ImageAttrs } from "./image.ts";

let files = new Set<VaultPath>();
let byName = new Map<string, VaultPath>();
let notePath: VaultPath = "";

const dirOf = (p: string) => (p.includes("/") ? p.slice(0, p.lastIndexOf("/")) : "");
const safeDecode = (s: string) => {
  try {
    return decodeURI(s);
  } catch {
    return s;
  }
};

/** Normalise "a/./b/../c" → "a/c"; null if it escapes the vault. */
function normalise(path: string): string | null {
  const out: string[] = [];
  for (const part of path.split("/")) {
    if (!part || part === ".") continue;
    if (part === "..") {
      if (!out.length) return null;
      out.pop();
    } else out.push(part);
  }
  return out.join("/");
}

function resolve({ src, embed }: ImageAttrs): string {
  if (/^(https?:|data:|blob:)/i.test(src)) return src;
  const s = safeDecode(src.trim());
  let rel: string | undefined;
  if (embed) {
    // Obsidian: shortest unique name, or a path from the vault root.
    rel = files.has(s) ? s : byName.get(s.slice(s.lastIndexOf("/") + 1).toLowerCase());
  } else {
    // Our own links are vault-root relative; Obsidian/others may be note-relative.
    const candidates = [normalise(s), normalise(`${dirOf(notePath)}/${s}`)];
    rel = candidates.find((c): c is string => !!c && files.has(c)) ?? candidates[0] ?? undefined;
  }
  return rel ? storage.assetUrl(rel) : "";
}

export async function refreshAssets() {
  try {
    const list = await storage.listAssets();
    files = new Set(list);
    byName = new Map();
    for (const f of list) {
      const name = f.slice(f.lastIndexOf("/") + 1).toLowerCase();
      if (!byName.has(name)) byName.set(name, f);
    }
  } catch {
    /* no vault yet */
  }
  setImageResolver(resolve); // repaints mounted images
}

/** Note-relative image links resolve against the open note's folder. */
export function setCurrentNote(path: VaultPath) {
  notePath = path;
}
