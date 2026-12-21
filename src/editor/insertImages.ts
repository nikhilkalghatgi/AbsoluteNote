import type { Editor } from "@tiptap/react";
import { storage } from "../storage";
import { refreshAssets } from "./assets";

const EXT_BY_TYPE: Record<string, string> = {
  "image/png": "png",
  "image/jpeg": "jpg",
  "image/gif": "gif",
  "image/webp": "webp",
  "image/svg+xml": "svg",
  "image/bmp": "bmp",
  "image/avif": "avif",
};

export const imageFiles = (list: FileList | File[] | null | undefined) =>
  Array.from(list ?? []).filter((f) => f.type in EXT_BY_TYPE);

/** Save files to assets/ via the storage adapter and insert image nodes at `pos` (or the selection). */
export async function insertImages(editor: Editor, files: File[], pos?: number, onError?: (m: string) => void) {
  let at = pos;
  for (const file of files) {
    try {
      const bytes = new Uint8Array(await file.arrayBuffer());
      const path = await storage.saveAsset(bytes, EXT_BY_TYPE[file.type]);
      await refreshAssets();
      if (editor.isDestroyed) return;
      const target = at ?? editor.state.selection.from;
      editor.chain().focus().insertContentAt(target, { type: "image", attrs: { src: path, alt: "" } }).run();
      at = undefined; // subsequent images follow the caret
    } catch (e) {
      onError?.(`Image not saved: ${e instanceof Error ? e.message : String(e)}`);
    }
  }
}
