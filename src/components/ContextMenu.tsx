import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { IconCheck, IconChevronRight } from "./icons";

export interface MenuItem {
  label: string;
  onClick: () => void;
  /** Small icon before the label. */
  icon?: React.ReactNode;
  danger?: boolean;
  separator?: boolean;
  /** Non-clickable section label. */
  heading?: boolean;
  /** Defined → a check mark column is shown at the right (visible when true). */
  checked?: boolean;
  disabled?: boolean;
  /** Nested menu, opened on hover/click (onClick is ignored). */
  submenu?: MenuItem[];
}

const PANEL = "fixed z-50 min-w-44 py-1 rounded-md border border-line bg-app shadow-lg";

/** Menu rows; a row with `submenu` opens a nested panel beside itself. */
function Items({ items, onClose }: { items: MenuItem[]; onClose: () => void }) {
  const [sub, setSub] = useState<{ i: number; rect: DOMRect } | null>(null);
  return (
    <>
      {items.map((it, i) => (
        <div key={i}>
          {it.separator && <div className="my-1 border-t border-line" />}
          {it.heading ? (
            <div className="px-3 pt-1 pb-0.5 text-[11px] font-semibold uppercase tracking-wide text-muted">{it.label}</div>
          ) : (
            <button
              disabled={it.disabled}
              onMouseDown={(e) => e.preventDefault()}
              className={`w-full flex items-center gap-4 text-left px-3 py-1 hover:bg-hover disabled:opacity-40 disabled:hover:bg-transparent ${it.danger ? "text-danger" : ""} ${sub?.i === i ? "bg-hover" : ""}`}
              onMouseEnter={(e) => setSub(it.submenu ? { i, rect: e.currentTarget.getBoundingClientRect() } : null)}
              onClick={(e) => {
                if (it.submenu) return setSub({ i, rect: e.currentTarget.getBoundingClientRect() });
                onClose();
                it.onClick();
              }}
            >
              {it.icon && <span className="w-4 -mr-2 shrink-0 flex items-center text-muted">{it.icon}</span>}
              <span className="flex-1">{it.label}</span>
              {it.checked !== undefined && <span className={`w-4 ${it.checked ? "text-accent" : "invisible"}`}><IconCheck /></span>}
              {it.submenu && <span className="w-4 text-muted"><IconChevronRight /></span>}
            </button>
          )}
        </div>
      ))}
      {sub && items[sub.i]?.submenu && <SubPanel anchor={sub.rect} items={items[sub.i].submenu!} onClose={onClose} />}
    </>
  );
}

/** Nested panel: right of its row, or left of it when there is no room (menus near the right edge). */
function SubPanel({ anchor, items, onClose }: { anchor: DOMRect; items: MenuItem[]; onClose: () => void }) {
  const ref = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState({ x: anchor.right - 2, y: anchor.top - 5 });
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const { width, height } = el.getBoundingClientRect();
    const x = anchor.right - 2 + width > window.innerWidth - 4 ? anchor.left - width + 2 : anchor.right - 2;
    setPos({ x: Math.max(4, x), y: Math.max(4, Math.min(anchor.top - 5, window.innerHeight - height - 4)) });
  }, [anchor]);
  // Rendered inside the root menu element, so clicks here are not "outside" clicks.
  return (
    <div ref={ref} className={PANEL} style={{ left: pos.x, top: pos.y }}>
      <Items items={items} onClose={onClose} />
    </div>
  );
}

export function ContextMenu({ x, y, items, onClose }: { x: number; y: number; items: MenuItem[]; onClose: () => void }) {
  const ref = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState({ x, y });

  // Keep the menu inside the window.
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const { width, height } = el.getBoundingClientRect();
    setPos({ x: Math.min(x, window.innerWidth - width - 4), y: Math.min(y, window.innerHeight - height - 4) });
  }, [x, y]);

  useEffect(() => {
    const close = (e: Event) => {
      if (e instanceof KeyboardEvent && e.key !== "Escape") return;
      if (e instanceof MouseEvent && ref.current?.contains(e.target as Node)) return;
      onClose();
    };
    window.addEventListener("mousedown", close, true);
    window.addEventListener("keydown", close, true);
    window.addEventListener("blur", onClose);
    return () => {
      window.removeEventListener("mousedown", close, true);
      window.removeEventListener("keydown", close, true);
      window.removeEventListener("blur", onClose);
    };
  }, [onClose]);

  return (
    <div ref={ref} className={PANEL} style={{ left: pos.x, top: pos.y }} onContextMenu={(e) => e.preventDefault()}>
      <Items items={items} onClose={onClose} />
    </div>
  );
}
