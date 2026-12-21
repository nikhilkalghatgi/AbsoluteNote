import { useEffect, useRef } from "react";
import { useVault } from "../state/vault";

/** Custom left/right margins (px), applied live; Cancel restores the previous layout. */
export function MarginDialog() {
  const open = useVault((s) => s.marginDialog);
  const m = useVault((s) => s.customMargins);
  const before = useRef<{ mode: "preset" | "custom"; margins: { left: number; right: number } } | null>(null);

  useEffect(() => {
    if (!open) return;
    const s = useVault.getState();
    before.current = { mode: s.marginMode, margins: s.customMargins };
    s.setMarginMode("custom");
  }, [open]);

  if (!open) return null;
  const s = useVault.getState();
  const done = (keep: boolean) => {
    if (!keep && before.current) {
      s.setCustomMargins(before.current.margins);
      s.setMarginMode(before.current.mode);
    }
    s.setMarginDialog(false);
  };
  const row = (side: "left" | "right") => (
    <label className="flex items-center gap-3">
      <span className="w-12 capitalize">{side}</span>
      <input
        type="range"
        min={0}
        max={600}
        step={8}
        value={m[side]}
        onChange={(e) => s.setCustomMargins({ ...m, [side]: Number(e.target.value) })}
        className="flex-1 accent-[var(--accent)]"
      />
      <input
        type="number"
        min={0}
        max={2000}
        value={m[side]}
        onChange={(e) => s.setCustomMargins({ ...m, [side]: Math.max(0, Math.min(2000, Number(e.target.value) || 0)) })}
        className="w-16 h-7 px-1 border border-line rounded outline-none focus:border-accent text-right select-text"
      />
      <span className="text-muted text-xs">px</span>
    </label>
  );
  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center pt-[14vh]"
      onKeyDown={(e) => {
        e.stopPropagation();
        if (e.key === "Escape") done(false);
        if (e.key === "Enter") done(true);
      }}
    >
      <div className="w-[420px] rounded-lg border border-line bg-app shadow-2xl p-4 space-y-3">
        <div className="font-semibold">Custom margins</div>
        <p className="text-xs text-muted">Space between the editor edges and the text. Applies to every note until you change it.</p>
        {row("left")}
        {row("right")}
        <div className="flex justify-end gap-2 pt-1">
          <button onClick={() => done(false)} className="px-3 h-7 rounded border border-line hover:bg-hover">Cancel</button>
          <button autoFocus onClick={() => done(true)} className="px-3 h-7 rounded bg-accent hover:bg-accent-hover text-white">Done</button>
        </div>
      </div>
    </div>
  );
}
