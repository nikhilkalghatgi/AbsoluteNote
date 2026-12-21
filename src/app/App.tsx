import { useEffect } from "react";
import { open } from "@tauri-apps/plugin-dialog";
import { invoke } from "@tauri-apps/api/core";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { useVault, persistSessionNow } from "../state/vault";
import { flushNow } from "../editor/autosave";
import { ResizeHandle } from "../components/ResizeHandle";
import { TopBar } from "../components/TopBar";
import { WindowControls } from "../components/WindowControls";
import { Sidebar } from "../components/Sidebar";
import { EditorArea } from "../components/EditorArea";
import { FirstRun } from "../components/FirstRun";
import { QuickOpen } from "../components/QuickOpen";
import { WikiLinks } from "../components/WikiLinks";
import { RenamePrompt } from "../components/RenamePrompt";
import { SlashMenu } from "../components/SlashMenu";
import { MarginDialog } from "../components/MarginDialog";
import { EditorMenu } from "../components/EditorMenu";
import { Tooltip } from "../components/Tooltip";
import { UpdateBanner } from "../components/UpdateBanner";
import { useShortcuts } from "./useShortcuts";
import { FONT_STYLES } from "./formatOptions";

export default function App() {
  const status = useVault((s) => s.status);
  const error = useVault((s) => s.error);
  const vaultPath = useVault((s) => s.vaultPath);
  const init = useVault((s) => s.init);
  const chooseVault = useVault((s) => s.chooseVault);
  const sidebarHidden = useVault((s) => s.sidebarHidden);
  const noteWidth = useVault((s) => s.noteWidth);
  const textAlign = useVault((s) => s.textAlign);
  const marginMode = useVault((s) => s.marginMode);
  const customMargins = useVault((s) => s.customMargins);
  const fontSize = useVault((s) => s.fontSize);
  const lineHeight = useVault((s) => s.lineHeight);
  const fontStyle = useVault((s) => s.fontStyle);
  useEffect(() => {
    const f = FONT_STYLES.find((x) => x.id === fontStyle) ?? FONT_STYLES[0];
    document.documentElement.style.setProperty("--font-note", f.css);
  }, [fontStyle]);
  useEffect(() => {
    document.documentElement.style.setProperty("--note-font-size", `${fontSize}px`);
    document.documentElement.style.setProperty("--note-line-height", String(lineHeight));
  }, [fontSize, lineHeight]);
  // Text column layout (see .note-prose rules in index.css).
  useEffect(() => {
    const root = document.documentElement.style;
    const custom = marginMode === "custom";
    root.setProperty("--note-max-width", !custom && noteWidth > 0 ? `${noteWidth}px` : "100000px"); // no cap
    root.setProperty("--note-ml", custom || textAlign === "left" ? "0px" : "auto");
    root.setProperty("--note-mr", custom || textAlign === "right" ? "0px" : "auto");
    if (custom) {
      root.setProperty("--note-pl", `${customMargins.left}px`);
      root.setProperty("--note-pr", `${customMargins.right}px`);
      root.setProperty("--note-pl-lines", `max(12px, ${customMargins.left}px)`);
      root.setProperty("--note-pr-custom", `${customMargins.right}px`);
    } else {
      for (const v of ["--note-pl", "--note-pr", "--note-pl-lines", "--note-pr-custom"]) root.removeProperty(v);
    }
  }, [noteWidth, textAlign, marginMode, customMargins]);
  const notice = useVault((s) => s.notice);

  useShortcuts(status === "ready");

  useEffect(() => {
    init();
  }, [init]);

  // Flush the open note and the session before the window closes.
  useEffect(() => {
    if (status !== "ready") return;
    let off: (() => void) | undefined;
    let disposed = false;
    getCurrentWindow()
      .onCloseRequested(async () => {
        try {
          await flushNow();
          await persistSessionNow();
        } catch {
          /* close anyway */
        }
      })
      .then((fn) => {
        if (disposed) fn(); // StrictMode/unmount raced the registration
        else off = fn;
      });
    return () => {
      disposed = true;
      off?.();
    };
  }, [status]);

  const pickVault = async () => {
    const devVault = await invoke<string | null>("dev_vault_path");
    const dir = await open({ directory: true, multiple: false, defaultPath: vaultPath ?? devVault ?? undefined });
    if (typeof dir === "string") await chooseVault(dir);
  };

  if (status === "loading") return null;
  if (status === "needs-vault" || (status === "error" && !vaultPath)) {
    return (
      <div className="h-full flex flex-col">
        <div className="h-9 shrink-0 flex">
          <div data-tauri-drag-region className="flex-1" />
          <WindowControls />
        </div>
        <div className="flex-1 min-h-0">
          <FirstRun onPick={pickVault} error={error} />
        </div>
      </div>
    );
  }

  return (
    <div className="print-flow h-full flex flex-col">
      <TopBar onChangeVault={pickVault} />
      <div className="flex-1 flex min-h-0">
        {!sidebarHidden && (
          <>
            <Sidebar />
            <ResizeHandle />
          </>
        )}
        <EditorArea />
      </div>
      <QuickOpen />
      <WikiLinks />
      <RenamePrompt />
      <SlashMenu />
      <MarginDialog />
      <EditorMenu />
      <Tooltip />
      <UpdateBanner />
      {notice && (
        <div className="fixed bottom-4 right-4 max-w-sm px-3 py-2 rounded-md shadow-lg border border-line bg-app text-danger">
          {notice}
        </div>
      )}
      {status === "error" && (
        <div className="shrink-0 px-3 py-1 text-xs text-white bg-danger">{error}</div>
      )}
    </div>
  );
}
