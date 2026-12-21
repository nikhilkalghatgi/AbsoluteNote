import { useEffect } from "react";
import { goBack, goForward, useVault } from "../state/vault";

/**
 * App-wide shortcuts. Capture phase + preventDefault so they win over the editor and over
 * WebView2's own accelerators (Ctrl+P = print, Ctrl+N = new window, Ctrl+W, Ctrl+Tab).
 */
/** Where the user last clicked: Ctrl+F means "filter files" in the left panel, "find in note" elsewhere. */
let lastPointerInSidebar = false;

export function useShortcuts(enabled: boolean) {
  useEffect(() => {
    if (!enabled) return;
    const onPointer = (e: MouseEvent) => {
      lastPointerInSidebar = !!(e.target as HTMLElement | null)?.closest?.("aside");
    };
    window.addEventListener("mousedown", onPointer, true);
    const onKey = (e: KeyboardEvent) => {
      if (document.body.classList.contains("diagram-open")) return; // the diagram editor owns the keyboard
      const s = useVault.getState();
      const typing = e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement;
      const key = e.key.toLowerCase();
      const ctrl = e.ctrlKey && !e.altKey && !e.metaKey;
      const handled = () => {
        e.preventDefault();
        e.stopPropagation();
      };

      if (ctrl && !e.shiftKey && key === "n") {
        handled();
        void s.newNotepadNote();
      } else if (ctrl && !e.shiftKey && (key === "f" || key === "h")) {
        const inPanel = !!(e.target as HTMLElement | null)?.closest?.("aside") || (lastPointerInSidebar && !(e.target as HTMLElement | null)?.closest?.(".ProseMirror"));
        if (key === "f" && inPanel) {
          handled();
          s.openFileFilter();
          return;
        }
        if (!s.openPath) return;
        handled();
        s.openFind(key === "h");
      } else if (ctrl && !e.shiftKey && key === "s") {
        handled();
        void s.saveActive();
      } else if (ctrl && !e.shiftKey && key === "p") {
        handled();
        s.setQuickOpen(!s.quickOpen);
      } else if (ctrl && e.shiftKey && key === "f") {
        handled();
        s.setQuickOpen(false);
        s.focusSearch();
      } else if (ctrl && !e.shiftKey && key === "w") {
        handled();
        if (s.openPath && !s.pinned.includes(s.openPath)) void s.closeTab(s.openPath);
      } else if (ctrl && key === "tab") {
        handled();
        s.cycleTab(e.shiftKey ? -1 : 1);
      } else if (ctrl && !e.shiftKey && (e.code === "Backslash" || e.key === "\\")) {
        handled();
        s.toggleSidebar();
      } else if (e.altKey && !e.ctrlKey && !e.shiftKey && (e.key === "ArrowLeft" || e.key === "ArrowRight")) {
        handled();
        void (e.key === "ArrowLeft" ? goBack() : goForward());
      } else if (ctrl && !e.shiftKey && e.key.toLowerCase() === "t") {
        handled();
        s.setToolbarCollapsed(!s.toolbarCollapsed);
      } else if (e.key === "F2" && !typing && !e.ctrlKey) {
        handled();
        s.requestRename();
      }
    };
    // Ctrl held → wiki-links show a pointer (Ctrl+click opens them).
    const ctrl = (e: KeyboardEvent) => document.body.classList.toggle("ctrl-down", e.ctrlKey);
    const clearCtrl = () => document.body.classList.remove("ctrl-down");
    window.addEventListener("keydown", onKey, true);
    window.addEventListener("keydown", ctrl);
    window.addEventListener("keyup", ctrl);
    window.addEventListener("blur", clearCtrl);
    return () => {
      window.removeEventListener("keydown", onKey, true);
      window.removeEventListener("mousedown", onPointer, true);
      window.removeEventListener("keydown", ctrl);
      window.removeEventListener("keyup", ctrl);
      window.removeEventListener("blur", clearCtrl);
    };
  }, [enabled]);
}
