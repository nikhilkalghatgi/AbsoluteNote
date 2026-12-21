import { useEffect, useRef } from "react";
import { useVault } from "../state/vault";

/** Ctrl+S on an untitled Notepad note: ask for a name. */
export function RenamePrompt() {
  const path = useVault((s) => s.renamePrompt);
  const done = useRef(false);
  useEffect(() => {
    done.current = false;
  }, [path]);
  if (!path) return null;
  const stem = path.slice(path.lastIndexOf("/") + 1).replace(/\.md$/i, "");
  const close = (name: string | null) => {
    if (done.current) return;
    done.current = true;
    const s = useVault.getState();
    s.setRenamePrompt(null);
    if (name && name.trim() && name.trim() !== stem) void s.rename(path, name.trim());
  };
  return (
    <div className="fixed inset-0 z-50 bg-black/10 flex items-start justify-center pt-[18vh]" onMouseDown={(e) => e.target === e.currentTarget && close(null)}>
      <form
        className="w-[380px] rounded-lg border border-line bg-app shadow-2xl p-4 space-y-3"
        onSubmit={(e) => {
          e.preventDefault();
          close(new FormData(e.currentTarget).get("name") as string);
        }}
      >
        <div className="font-semibold">{/^Untitled ?\d*$/i.test(stem) ? "Name this note" : "Rename note"}</div>
        <input
          name="name"
          autoFocus
          defaultValue={stem}
          onFocus={(e) => e.currentTarget.select()}
          onKeyDown={(e) => {
            e.stopPropagation();
            if (e.key === "Escape") close(null);
          }}
          className="w-full h-8 px-2 border border-line rounded outline-none focus:border-accent select-text"
        />
        <div className="flex justify-end gap-2">
          <button type="button" onClick={() => close(null)} className="px-3 h-7 rounded border border-line hover:bg-hover">Later</button>
          <button type="submit" className="px-3 h-7 rounded bg-accent hover:bg-accent-hover text-white">Save</button>
        </div>
      </form>
    </div>
  );
}
