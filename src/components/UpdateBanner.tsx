import { useEffect, useState } from "react";
import { check, type Update } from "@tauri-apps/plugin-updater";
import { relaunch } from "@tauri-apps/plugin-process";
import { flushNow } from "../editor/autosave";
import { persistSessionNow } from "../state/vault";

/**
 * Checks the public releases feed once, shortly after start. If a newer signed version exists, offers
 * "Update and restart": unsaved edits and the session are flushed first, then the MSI installs and the app relaunches.
 */
export function UpdateBanner() {
  const [update, setUpdate] = useState<Update | null>(null);
  const [state, setState] = useState<"idle" | "busy" | "error">("idle");
  const [progress, setProgress] = useState<string>("");

  useEffect(() => {
    if (import.meta.env.DEV) return; // dev builds are never updated
    const t = setTimeout(() => {
      check()
        .then((u) => u && setUpdate(u))
        .catch(() => {}); // offline / no release yet: stay quiet
    }, 3000);
    return () => clearTimeout(t);
  }, []);

  if (!update) return null;

  const install = async () => {
    setState("busy");
    try {
      await flushNow();
      await persistSessionNow();
      let total = 0;
      let got = 0;
      await update.downloadAndInstall((ev) => {
        if (ev.event === "Started") total = ev.data.contentLength ?? 0;
        else if (ev.event === "Progress") {
          got += ev.data.chunkLength;
          if (total) setProgress(`${Math.round((got / total) * 100)}%`);
        } else if (ev.event === "Finished") setProgress("Installing…");
      });
      await relaunch(); // Windows usually exits for the installer before reaching this
    } catch (e) {
      setState("error");
      setProgress(e instanceof Error ? e.message : String(e));
    }
  };

  return (
    <div className="no-print fixed bottom-4 right-4 z-50 w-72 rounded-lg border border-line bg-app shadow-lg p-3 text-[13px]">
      <div className="font-semibold">AbsoluteNote {update.version} is available</div>
      {update.body && <div className="mt-1 text-muted text-xs whitespace-pre-line max-h-24 overflow-auto">{update.body}</div>}
      {state === "error" && <div className="mt-1 text-danger text-xs">Update failed: {progress}</div>}
      <div className="mt-2.5 flex items-center justify-end gap-2">
        {state === "busy" ? (
          <span className="text-muted text-xs">Downloading… {progress}</span>
        ) : (
          <>
            <button className="px-2.5 h-7 rounded hover:bg-hover text-muted" onClick={() => setUpdate(null)}>Later</button>
            <button className="px-2.5 h-7 rounded bg-accent hover:bg-accent-hover text-white" onClick={() => void install()}>
              {state === "error" ? "Retry" : "Update and restart"}
            </button>
          </>
        )}
      </div>
    </div>
  );
}
