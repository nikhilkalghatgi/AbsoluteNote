import { useEffect, useRef, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { useVault } from "../state/vault";

interface Hit {
  path: string;
  snippet: string;
}

/** Snippet from FTS5 with \u0001…\u0002 around matches → React nodes (no innerHTML). */
function Snippet({ text }: { text: string }) {
  const parts = text.replace(/\s+/g, " ").split(/(\u0001[^\u0002]*\u0002)/);
  return (
    <>
      {parts.map((p, i) =>
        p.startsWith("\u0001") ? (
          <mark key={i} className="bg-[var(--mark-bg)] text-fg rounded-sm">{p.slice(1, -1)}</mark>
        ) : (
          <span key={i}>{p}</span>
        ),
      )}
    </>
  );
}

/** Ctrl+Shift+F: full-text search across the vault (SQLite FTS5 in Rust). */
export function SearchPanel({ active }: { active: boolean }) {
  const [q, setQ] = useState("");
  const [hits, setHits] = useState<Hit[]>([]);
  const [ms, setMs] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [tick, setTick] = useState(0); // re-run when the index changes
  const input = useRef<HTMLInputElement>(null);
  const focusTick = useVault((s) => s.searchFocus);

  useEffect(() => {
    if (active) input.current?.select();
  }, [active, focusTick]);

  // Re-query when the initial index build finishes or files change.
  useEffect(() => {
    const offs = [listen("search-ready", () => setTick((t) => t + 1)), listen("vault-changed", () => setTick((t) => t + 1))];
    return () => offs.forEach((p) => p.then((f) => f()));
  }, []);

  useEffect(() => {
    if (!q.trim()) {
      setHits([]);
      setMs(null);
      return;
    }
    let stale = false;
    const t = setTimeout(async () => {
      try {
        const r = await invoke<{ hits: Hit[]; ms: number }>("search_notes", { query: q, limit: 100 });
        if (stale) return;
        setHits(r.hits);
        setMs(r.ms);
        setError(null);
      } catch (e) {
        if (!stale) setError(String(e));
      }
    }, 120);
    return () => {
      stale = true;
      clearTimeout(t);
    };
  }, [q, tick]);

  const openHit = async (h: Hit) => {
    const term = q.trim().split(/\s+/)[0] ?? "";
    const s = useVault.getState();
    s.setReveal({ path: h.path, term });
    await s.open(h.path);
  };

  return (
    <div className="flex flex-col min-h-0 flex-1">
      <div className="p-2 border-b border-line">
        <input
          ref={input}
          value={q}
          onChange={(e) => setQ(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && hits[0]) void openHit(hits[0]);
            if (e.key === "Escape") useVault.getState().setSidebarMode("tree");
          }}
          placeholder="Search all notes…"
          className="w-full h-7 px-2 border border-line rounded bg-app outline-none focus:border-accent select-text"
        />
        {ms !== null && (
          <div className="mt-1 text-[11px] text-muted">
            {hits.length} result{hits.length === 1 ? "" : "s"} · {ms.toFixed(1)} ms
          </div>
        )}
        {error && <div className="mt-1 text-[11px] text-danger">{error}</div>}
      </div>
      <div className="flex-1 overflow-y-auto">
        {hits.map((h) => (
          <div key={h.path} onClick={() => void openHit(h)} className="px-3 py-2 border-b border-line cursor-pointer hover:bg-hover">
            <div className="font-medium truncate">{h.path.slice(h.path.lastIndexOf("/") + 1).replace(/\.md$/i, "")}</div>
            <div className="text-[11px] text-muted truncate">{h.path}</div>
            <div className="mt-0.5 text-xs text-fg/80 line-clamp-2 select-text">
              <Snippet text={h.snippet} />
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
