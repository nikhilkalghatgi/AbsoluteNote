import { useVault } from "../state/vault";
import { NoteEditor } from "./NoteEditor";
import { Toolbar } from "./Toolbar";
import { FindBar } from "./FindBar";
import { HighlightsPanel } from "./HighlightsPanel";

export function EditorArea() {
  const openPath = useVault((s) => s.openPath);
  const lineNumbers = useVault((s) => s.lineNumbers);
  return (
    <main className={`relative flex-1 min-w-0 flex flex-col ${openPath && lineNumbers ? "gutter-pane" : ""}`}>
      {openPath ? (
        <>
          <Toolbar />
          <NoteEditor path={openPath} />
          <FindBar />
          <HighlightsPanel />
        </>
      ) : (
        <div className="flex-1 flex items-center justify-center text-muted">Select a note · Ctrl+P to open · Ctrl+N for a new untitled note</div>
      )}
    </main>
  );
}
