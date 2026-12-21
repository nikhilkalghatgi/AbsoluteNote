import { invoke } from "@tauri-apps/api/core";

export interface ViewState {
  path: string;
  from: number;
  to: number;
  scrollTop: number;
}

/** UI session (Rust stores it opaquely). */
export interface SessionData {
  tabs: string[];
  /** Active tab. */
  openPath: string | null;
  views: Record<string, ViewState>;
  recent: string[];
  expanded: string[];
  sidebarWidth: number;
  sidebarHidden?: boolean;
  toolbarCollapsed: boolean;
  /** Max width of the note text column in px; 0 = full width. */
  noteWidth?: number;
  lineNumbers?: boolean;
  fontSize?: number;
  lineHeight?: number;
  fontStyle?: "default" | "notepad" | "obsidian";
  highlightsOpen?: boolean;
  hintsOpen?: boolean;
  textAlign?: "center" | "left" | "right";
  marginMode?: "preset" | "custom";
  customMargins?: { left: number; right: number };
  pinned?: string[];
  /** Collapsed sidebar sections. */
  sectionsClosed?: string[];
  workspace?: string;
  /** Layout defaults version; 2 = small equal side margins. */
  marginsV?: number;
}

export interface Settings {
  vaultPath: string | null;
  session: Partial<SessionData> | null;
}

export const getSettings = () => invoke<Settings>("get_settings");
export const setVaultPath = (path: string) => invoke<Settings>("set_vault_path", { path });
export const saveSession = (session: SessionData) => invoke<void>("set_session", { session });
