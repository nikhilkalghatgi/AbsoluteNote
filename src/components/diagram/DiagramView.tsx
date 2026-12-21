/**
 * Diagram block view: SVG preview in the note; double-click (or Edit) opens a full-window
 * Excalidraw editor. Done saves the scene into the node, Cancel discards.
 */
import { lazy, Suspense, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { NodeViewWrapper, ReactNodeViewRenderer, type ReactNodeViewProps } from "@tiptap/react";
import type { ExcalidrawImperativeAPI } from "@excalidraw/excalidraw/types";
import { diagramFlags, setDiagramView } from "../../editor/diagram";

(window as unknown as { EXCALIDRAW_ASSET_PATH: string }).EXCALIDRAW_ASSET_PATH = "/excalidraw/";

const host = () => import("./ExcalidrawHost");
const Excalidraw = lazy(() => host().then((m) => ({ default: m.Excalidraw })));

type Scene = { elements: readonly unknown[]; appState?: Record<string, unknown>; files?: Record<string, unknown> };

function parse(data: string): Scene | null {
  if (!data) return null;
  try {
    const s = JSON.parse(data);
    return Array.isArray(s?.elements) ? s : null;
  } catch {
    return null;
  }
}

/** Clean, Word-like defaults: no grid, straight lines, normal font, thin strokes. */
const START_STATE = {
  viewBackgroundColor: "#ffffff",
  gridModeEnabled: false,
  currentItemRoughness: 0,
  currentItemFontFamily: 6, // Nunito ("Normal")
  currentItemStrokeWidth: 1,
  currentItemRoundness: "sharp",
};

function DiagramNode({ node, updateAttributes, deleteNode, selected, editor }: ReactNodeViewProps) {
  const data = node.attrs.data as string;
  const [editing, setEditing] = useState(() => {
    if (!diagramFlags.openNew) return false;
    diagramFlags.openNew = false;
    return true;
  });
  const preview = useRef<HTMLDivElement>(null);
  const [bad, setBad] = useState(false);

  // Render the preview SVG (async; Excalidraw chunk loads on first use).
  useEffect(() => {
    const el = preview.current;
    const scene = parse(data);
    setBad(!!data && !scene);
    if (!el) return;
    el.replaceChildren();
    if (!scene || !scene.elements.length) return;
    let gone = false;
    void host().then(async ({ exportToSvg }) => {
      const svg = await exportToSvg({
        elements: scene.elements as never,
        appState: { ...(scene.appState ?? {}), exportBackground: false } as never,
        files: (scene.files ?? {}) as never,
        exportPadding: 12,
      });
      if (gone) return;
      svg.removeAttribute("width");
      svg.removeAttribute("height");
      svg.classList.add("diagram-svg");
      el.replaceChildren(svg);
    });
    return () => {
      gone = true;
    };
  }, [data]);

  const empty = !parse(data)?.elements.length;
  const editable = editor.isEditable;

  return (
    <NodeViewWrapper className={`diagram-block${selected ? " is-selected" : ""}`} data-drag-handle="">
      <div className="diagram-frame" contentEditable={false} onDoubleClick={() => editable && setEditing(true)} title="Double-click to edit">
        {bad ? (
          <div className="diagram-empty">Diagram data is damaged — open to start over</div>
        ) : empty ? (
          <div className="diagram-empty">Empty diagram — double-click to draw</div>
        ) : null}
        <div ref={preview} className="diagram-preview" />
        {editable && (
          <button className="diagram-edit" onMouseDown={(e) => e.preventDefault()} onClick={() => setEditing(true)}>
            Edit
          </button>
        )}
      </div>
      {editing &&
        createPortal(
          <DiagramEditor
            scene={parse(data)}
            onDone={(json) => {
              setEditing(false);
              if (json === null) {
                if (!data) deleteNode(); // a brand-new diagram left empty
                return;
              }
              updateAttributes({ data: json });
            }}
            onCancel={() => {
              setEditing(false);
              if (!data) deleteNode();
            }}
          />,
          document.body,
        )}
    </NodeViewWrapper>
  );
}

function DiagramEditor({ scene, onDone, onCancel }: { scene: Scene | null; onDone: (json: string | null) => void; onCancel: () => void }) {
  const api = useRef<ExcalidrawImperativeAPI | null>(null);

  useEffect(() => {
    document.body.classList.add("diagram-open");
    return () => document.body.classList.remove("diagram-open");
  }, []);

  const done = () => {
    const a = api.current;
    if (!a) return onCancel();
    const elements = a.getSceneElements().filter((e) => !e.isDeleted);
    if (!elements.length) return onDone(null);
    const used = new Set(elements.map((e) => (e as { fileId?: string }).fileId).filter(Boolean));
    const files = Object.fromEntries(Object.entries(a.getFiles()).filter(([id]) => used.has(id)));
    const st = a.getAppState();
    onDone(JSON.stringify({ type: "excalidraw", version: 2, elements, appState: { viewBackgroundColor: st.viewBackgroundColor }, files }));
  };

  return (
    <div className="diagram-modal">
      <div className="diagram-modal-bar">
        <span className="font-semibold">Diagram</span>
        <span className="text-muted text-xs">Shapes, arrows and text from the toolbar · drag arrows onto shapes to connect them</span>
        <span className="flex-1" />
        <button className="px-3 h-7 rounded border border-line hover:bg-hover" onClick={onCancel}>
          Cancel
        </button>
        <button className="px-3 h-7 rounded bg-accent hover:bg-accent-hover text-white" onClick={done}>
          Done
        </button>
      </div>
      <div className="diagram-modal-canvas">
        <Suspense fallback={<div className="p-6 text-muted">Loading editor…</div>}>
          <Excalidraw
            excalidrawAPI={(a) => (api.current = a)}
            theme="light"
            initialData={{
              elements: (scene?.elements ?? []) as never,
              appState: { ...START_STATE, ...(scene?.appState ?? {}), gridModeEnabled: false } as never,
              files: (scene?.files ?? {}) as never,
              scrollToContent: true,
            }}
            UIOptions={{
              canvasActions: { loadScene: false, saveToActiveFile: false, export: false, toggleTheme: false, saveAsImage: true, clearCanvas: true, changeViewBackgroundColor: true },
            }}
          />
        </Suspense>
      </div>
    </div>
  );
}

setDiagramView(ReactNodeViewRenderer(DiagramNode));
