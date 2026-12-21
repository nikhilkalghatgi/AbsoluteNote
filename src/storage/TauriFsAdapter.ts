import { convertFileSrc, invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import type { StorageAdapter, TreeNode, VaultPath } from "./StorageAdapter";

const pad = (n: number) => String(n).padStart(2, "0");

export class TauriFsAdapter implements StorageAdapter {
  private root = "";

  listTree() {
    return invoke<TreeNode[]>("list_tree");
  }
  readNote(path: VaultPath) {
    return invoke<string>("read_note", { path });
  }
  createNote(dir: VaultPath, name: string) {
    return invoke<VaultPath>("create_note", { dir, name });
  }
  createFolder(dir: VaultPath, name: string) {
    return invoke<VaultPath>("create_folder", { dir, name });
  }
  rename(path: VaultPath, newName: string) {
    return invoke<VaultPath>("rename_path", { path, newName });
  }
  move(path: VaultPath, newDir: VaultPath) {
    return invoke<VaultPath>("move_path", { path, newDir });
  }
  trash(path: VaultPath) {
    return invoke<void>("trash_path", { path });
  }

  writeNote(path: VaultPath, content: string) {
    return invoke<void>("write_note", { path, content });
  }
  /** Bytes go as the raw IPC body (no JSON array blow-up); the name goes in a header. */
  saveAsset(bytes: Uint8Array, ext: string) {
    const d = new Date();
    const stamp = `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}-${pad(d.getHours())}${pad(d.getMinutes())}${pad(d.getSeconds())}`;
    const rand = Math.random().toString(36).slice(2, 6);
    const name = `${stamp}-${rand}.${ext.replace(/[^a-z0-9]/gi, "").toLowerCase()}`;
    return invoke<VaultPath>("save_asset", bytes, { headers: { "x-name": name } });
  }
  async listAssets() {
    const r = await invoke<{ root: string; files: VaultPath[] }>("list_assets");
    this.root = r.root;
    return r.files;
  }
  assetUrl(path: VaultPath) {
    if (!this.root) return "";
    return convertFileSrc(`${this.root.replace(/[\\/]+$/, "")}\\${path.split("/").join("\\")}`);
  }

  createNotepadNote() {
    return invoke<VaultPath>("create_notepad_note");
  }
  listNotepad() {
    return invoke<VaultPath[]>("list_notepad");
  }
  readOrder() {
    return invoke<string>("read_order");
  }
  writeOrder(content: string) {
    return invoke<void>("write_order", { content });
  }
  importFiles(paths: string[], dir: VaultPath) {
    return invoke<VaultPath[]>("import_files", { paths, dir });
  }

  updateLinks(moves: [VaultPath, VaultPath][], apply: boolean) {
    return invoke<{ files: VaultPath[]; links: number }>("update_links", { moves, apply });
  }

  onExternalChange(cb: (paths: VaultPath[]) => void): () => void {
    let unlisten: (() => void) | null = null;
    let disposed = false;
    listen<VaultPath[]>("vault-changed", (e) => cb(e.payload)).then((fn) => {
      if (disposed) fn();
      else unlisten = fn;
    });
    return () => {
      disposed = true;
      unlisten?.();
    };
  }
}
