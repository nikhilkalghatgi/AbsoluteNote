import { useVault } from "../state/vault";

export function ResizeHandle() {
  const onDown = (e: React.MouseEvent) => {
    e.preventDefault();
    const startX = e.clientX;
    const startW = useVault.getState().sidebarWidth;
    const move = (ev: MouseEvent) => useVault.getState().setSidebarWidth(startW + ev.clientX - startX);
    const up = () => {
      window.removeEventListener("mousemove", move);
      window.removeEventListener("mouseup", up);
      document.body.style.cursor = "";
    };
    document.body.style.cursor = "col-resize";
    window.addEventListener("mousemove", move);
    window.addEventListener("mouseup", up);
  };
  // Zero net width (-mx-0.5 on w-1): overlaps the sidebar border instead of leaving a gap.
  return <div onMouseDown={onDown} className="relative w-1 -mx-0.5 shrink-0 cursor-col-resize hover:bg-accent/40 z-10" />;
}
