import { useEffect, useState } from "react";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { IconClose, IconMaximize, IconMinimize, IconRestore } from "./icons";

/** Minimize / maximize-restore / close for the frameless window. Close goes through the normal close-requested flush. */
export function WindowControls() {
  const [maximized, setMaximized] = useState(false);
  useEffect(() => {
    const win = getCurrentWindow();
    let off: (() => void) | undefined;
    let disposed = false;
    const sync = () => void win.isMaximized().then((m) => !disposed && setMaximized(m));
    sync();
    void win.onResized(sync).then((fn) => (disposed ? fn() : (off = fn)));
    return () => {
      disposed = true;
      off?.();
    };
  }, []);
  const win = getCurrentWindow();
  const base = "w-11 h-9 flex items-center justify-center text-muted hover:text-fg";
  return (
    <>
      <button title="Minimize" className={`${base} hover:bg-hover`} onClick={() => void win.minimize()}><IconMinimize /></button>
      <button title={maximized ? "Restore" : "Maximize"} className={`${base} hover:bg-hover`} onClick={() => void win.toggleMaximize()}>
        {maximized ? <IconRestore /> : <IconMaximize />}
      </button>
      <button title="Close" className={`${base} hover:bg-danger hover:text-white`} onClick={() => void win.close()}><IconClose /></button>
    </>
  );
}
