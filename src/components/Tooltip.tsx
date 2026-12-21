import { useEffect, useLayoutEffect, useRef, useState } from "react";

/**
 * Fast tooltips for every element with a `title`: the native one waits ~1 s and often never shows while the
 * pointer moves. On hover the title is moved to data-tip (so the native tooltip stays away) and shown after 250 ms.
 */
export function Tooltip() {
  const [tip, setTip] = useState<{ text: string; x: number; y: number; below: boolean } | null>(null);

  useEffect(() => {
    let timer: number | undefined;
    let current: HTMLElement | null = null;
    const hide = () => {
      clearTimeout(timer);
      current = null;
      setTip(null);
    };
    const over = (e: MouseEvent) => {
      const el = (e.target as HTMLElement | null)?.closest?.("[title], [data-tip]") as HTMLElement | null;
      if (el === current) return;
      hide();
      if (!el) return;
      const t = el.getAttribute("title");
      if (t !== null) {
        el.dataset.tip = t;
        el.removeAttribute("title");
      }
      const text = el.dataset.tip;
      if (!text) return;
      current = el;
      timer = window.setTimeout(() => {
        if (current !== el || !el.isConnected) return;
        const r = el.getBoundingClientRect();
        const below = r.bottom + 32 < window.innerHeight;
        setTip({ text, x: r.left + r.width / 2, y: below ? r.bottom + 6 : r.top - 6, below });
      }, 250);
    };
    window.addEventListener("mouseover", over, true);
    window.addEventListener("mousedown", hide, true);
    window.addEventListener("keydown", hide, true);
    window.addEventListener("blur", hide);
    window.addEventListener("scroll", hide, true);
    return () => {
      clearTimeout(timer);
      window.removeEventListener("mouseover", over, true);
      window.removeEventListener("mousedown", hide, true);
      window.removeEventListener("keydown", hide, true);
      window.removeEventListener("blur", hide);
      window.removeEventListener("scroll", hide, true);
    };
  }, []);

  // Measure, then keep the whole box inside the window (corner buttons: settings, close, sidebar toggle).
  const box = useRef<HTMLDivElement>(null);
  const [left, setLeft] = useState<number | null>(null);
  useLayoutEffect(() => {
    if (!tip || !box.current) return setLeft(null);
    const w = box.current.offsetWidth;
    setLeft(Math.max(6, Math.min(tip.x - w / 2, window.innerWidth - w - 6)));
  }, [tip]);

  if (!tip) return null;
  return (
    <div
      ref={box}
      className="fixed z-[60] pointer-events-none max-w-xs px-2 py-1 rounded bg-[#2b2f36] text-white text-xs shadow-md whitespace-pre-line"
      style={{ left: left ?? 0, top: tip.y, visibility: left === null ? "hidden" : "visible", transform: tip.below ? undefined : "translateY(-100%)" }}
    >
      {tip.text}
    </div>
  );
}
