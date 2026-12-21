import { goBack, goForward, useVault } from "../state/vault";
import { exportNote, importNotes, printNote } from "../app/importExport";
import { DEFAULT_LINE_HEIGHT, LINE_HEIGHTS } from "../app/formatOptions";
import type { MenuItem } from "./ContextMenu";
import { MenuButton } from "./MenuButton";
import { Tabs } from "./Tabs";
import { WindowControls } from "./WindowControls";
import { IconArrowLeft, IconArrowRight, IconSettings, IconSidebar } from "./icons";

const WIDTHS = [
  { label: "Narrow (768 px)", value: 768 },
  { label: "Medium (960 px)", value: 960 },
  { label: "Wide (1200 px)", value: 1200 },
  { label: "Full width", value: 0 },
];

/** Replaces the native title bar: sidebar toggle, tabs, new note, drag area, settings + window buttons. */
export function TopBar({ onChangeVault }: { onChangeVault: () => void }) {
  const noteWidth = useVault((s) => s.noteWidth);
  const lineHeight = useVault((s) => s.lineHeight);
  const textAlign = useVault((s) => s.textAlign);
  const marginMode = useVault((s) => s.marginMode);
  const sidebarHidden = useVault((s) => s.sidebarHidden);
  const sidebarWidth = useVault((s) => s.sidebarWidth);
  const canBack = useVault((s) => s.navBack.length > 0);
  const canFwd = useVault((s) => s.navFwd.length > 0);
  const { toggleSidebar, setNoteWidth, setTextAlign, setMarginDialog } = useVault.getState();

  const settings: MenuItem[] = [
    {
      label: "Margins",
      onClick: () => {},
      submenu: [
        ...WIDTHS.map((w) => ({ label: w.label, checked: marginMode === "preset" && noteWidth === w.value, onClick: () => setNoteWidth(w.value) })),
        { label: "Custom…", separator: true, checked: marginMode === "custom", onClick: () => setMarginDialog(true) },
      ],
    },
    {
      label: "Text position",
      onClick: () => {},
      submenu: (["left", "center", "right"] as const).map((a) => ({
        label: a === "center" ? "Centre" : a === "left" ? "Left" : "Right",
        checked: marginMode === "preset" && textAlign === a,
        onClick: () => setTextAlign(a),
      })),
    },
    {
      label: "Line spacing",
      onClick: () => {},
      submenu: LINE_HEIGHTS.map((v) => ({
        label: v === DEFAULT_LINE_HEIGHT ? `${v.toFixed(2)} (default)` : v.toFixed(2),
        checked: lineHeight === v,
        onClick: () => useVault.getState().setLineHeight(v),
      })),
    },
    { label: "Search all notes (Ctrl+Shift+F)", separator: true, onClick: () => useVault.getState().focusSearch() },
    { label: "Select vault folder…", onClick: onChangeVault },
    { label: "Import notes (.md, .txt)…", onClick: () => void importNotes() },
    {
      label: "Export",
      onClick: () => {},
      submenu: [
        { label: "Markdown…", onClick: () => void exportNote("md") },
        { label: "Plain text…", onClick: () => void exportNote("txt") },
        { label: "HTML…", onClick: () => void exportNote("html") },
      ],
    },
    { label: "Print / save as PDF…", onClick: printNote },
  ];
  const icon = "w-8 h-8 shrink-0 rounded flex items-center justify-center text-muted hover:text-fg hover:bg-hover";

  return (
    <div className="no-print h-9 shrink-0 flex items-stretch bg-sidebar border-b border-line select-none" onContextMenu={(e) => e.preventDefault()}>
      {/* Left block lines up with the sidebar, so tabs start where the editor starts. */}
      <div className="shrink-0 flex items-center gap-0.5 px-1" style={sidebarHidden ? undefined : { width: sidebarWidth }} data-tauri-drag-region>
        <button title={`${sidebarHidden ? "Show" : "Hide"} sidebar (Ctrl+\\)`} onClick={toggleSidebar} className={icon}>
          <IconSidebar />
        </button>
      </div>
      {/* Back/forward sit right before the first tab. */}
      <div className="shrink-0 flex items-center gap-0.5 pl-1 pr-0.5">
        <button title="Back (Alt+←)" disabled={!canBack} onClick={() => void goBack()} className={`${icon} disabled:opacity-35 disabled:hover:bg-transparent`}>
          <IconArrowLeft />
        </button>
        <button title="Forward (Alt+→)" disabled={!canFwd} onClick={() => void goForward()} className={`${icon} disabled:opacity-35 disabled:hover:bg-transparent`}>
          <IconArrowRight />
        </button>
      </div>
      <Tabs />
      <MenuButton title="Settings" items={settings} className={`${icon} self-center mr-1`}>
        <IconSettings />
      </MenuButton>
      <WindowControls />
    </div>
  );
}
