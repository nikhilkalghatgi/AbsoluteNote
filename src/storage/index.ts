import { TauriFsAdapter } from "./TauriFsAdapter";
import type { StorageAdapter } from "./StorageAdapter";

export type { StorageAdapter, TreeNode, VaultPath } from "./StorageAdapter";

export const storage: StorageAdapter = new TauriFsAdapter();
