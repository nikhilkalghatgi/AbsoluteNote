/** Vault-relative paths, always '/'-separated. */
export type VaultPath = string;

export interface TreeNode {
  name: string;
  path: VaultPath;
  kind: "dir" | "file";
  children?: TreeNode[];
  /** Frontend only: a folder shown as a page (Confluence style) carries its same-name note here. */
  note?: VaultPath;
}

/** The only way the frontend touches the vault. */
export interface StorageAdapter {
  listTree(): Promise<TreeNode[]>;
  readNote(path: VaultPath): Promise<string>;
  writeNote(path: VaultPath, content: string): Promise<void>;
  createNote(dir: VaultPath, name: string): Promise<VaultPath>;
  createFolder(dir: VaultPath, name: string): Promise<VaultPath>;
  rename(path: VaultPath, newName: string): Promise<VaultPath>;
  move(path: VaultPath, newDir: VaultPath): Promise<VaultPath>;
  trash(path: VaultPath): Promise<void>;
  saveAsset(bytes: Uint8Array, ext: string): Promise<VaultPath>;
  /** All image files in the vault (for ![[name]] resolution). */
  listAssets(): Promise<VaultPath[]>;
  /** URL the webview can load for a vault file (valid after listAssets has run once). */
  assetUrl(path: VaultPath): string;
  /** After renames/moves ([old, new] note or folder paths): count (apply=false) or rewrite (apply=true) [[links]] in other notes. */
  /** Untitled notes that belong to no folder (hidden folder in the vault). */
  createNotepadNote(): Promise<VaultPath>;
  listNotepad(): Promise<VaultPath[]>;
  /** Manual tree order as JSON ({ dir: [child names] }), stored in a hidden app folder in the vault. */
  readOrder(): Promise<string>;
  writeOrder(json: string): Promise<void>;
  /** Copy external .md/.txt files into vault folder `dir` as notes; returns the new paths. */
  importFiles(paths: string[], dir: VaultPath): Promise<VaultPath[]>;
  updateLinks(moves: [VaultPath, VaultPath][], apply: boolean): Promise<{ files: VaultPath[]; links: number }>;
  onExternalChange(cb: (paths: VaultPath[]) => void): () => void;
}
