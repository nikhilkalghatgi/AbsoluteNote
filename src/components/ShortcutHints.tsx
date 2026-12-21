/** Faint list of typing shortcuts at the editor's top-right, folded behind an "i" button. */
import { useVault } from "../state/vault";

const HINTS: [string, string][] = [
  ["//", "Today's date (dd-mm-yyyy)"],
  ["/status", "Status (right-click to change)"],
  ["/date", "Date"],
  ["/table", "Table"],
  ["/", "All blocks"],
  ["[] ", "Checklist"],
  ["- ", "Bullet list"],
  ["1. ", "Numbered list"],
  ["# ", "Heading (## ###)"],
  ["---", "Divider"],
  ["```", "Code block"],
  ["> ", "Quote"],
  ["[[", "Link to note"],
  ["Tab", "Next cell / indent"],
  ["Alt+Enter", "Next table row"],
  ["Ctrl+B / I", "Bold / italic"],
  ["Ctrl+T", "Toolbar"],
];

export function ShortcutHints() {
  const open = useVault((s) => s.hintsOpen);
  const toggle = useVault((s) => s.toggleHints);
  return (
    <div className="shortcut-hints">
      <button className="shortcut-hints-btn" onClick={toggle} onMouseDown={(e) => e.preventDefault()} title={open ? "Hide shortcuts" : "Show shortcuts"}>
        i
      </button>
      {open && (
        <div className="shortcut-hints-panel">
          {HINTS.map(([k, label]) => (
            <div key={k} className="flex gap-3 justify-between">
              <kbd>{k}</kbd>
              <span>{label}</span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
