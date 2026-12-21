import { useRef, useState, type ReactNode } from "react";
import { ContextMenu, type MenuItem } from "./ContextMenu";

/** Icon button that opens a dropdown menu under it; clicking it again closes the menu. */
export function MenuButton({ title, items, children, className = "" }: { title: string; items: MenuItem[]; children: ReactNode; className?: string }) {
  const [pos, setPos] = useState<{ x: number; y: number } | null>(null);
  const closedAt = useRef(0);
  return (
    <>
      <button
        title={title}
        className={className}
        onClick={(e) => {
          if (Date.now() - closedAt.current < 200) return; // the outside-click that just closed it was this click
          const r = e.currentTarget.getBoundingClientRect();
          setPos({ x: r.left, y: r.bottom + 2 });
        }}
      >
        {children}
      </button>
      {pos && (
        <ContextMenu
          x={pos.x}
          y={pos.y}
          items={items}
          onClose={() => {
            closedAt.current = Date.now();
            setPos(null);
          }}
        />
      )}
    </>
  );
}
