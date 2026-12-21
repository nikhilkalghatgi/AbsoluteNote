import { useEffect, useRef, useState } from "react";
import { EditorContent, useEditor, type Editor } from "@tiptap/react";
import { NodeSelection, TextSelection } from "@tiptap/pm/state";
import { storage, type VaultPath } from "../storage";
import { isNotepad, useVault } from "../state/vault";
import { joinNote, splitFrontmatter } from "../editor/frontmatter";
import { setFlusher } from "../editor/autosave";
import { buildExtensions } from "../editor/extensions";
import { setCurrentNote } from "../editor/assets";
import { imageFiles, insertImages } from "../editor/insertImages";
import { useEditorStore } from "../state/editor";
import { TableControls } from "./TableControls";
import { ShortcutHints } from "./ShortcutHints";
import "./diagram/DiagramView"; // registers the diagram block view

const DEBOUNCE_MS = 500;
const msg = (e: unknown) => (e instanceof Error ? e.message : String(e));
const pad = (n: number) => String(n).padStart(2, "0");
const stamp = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}${pad(d.getMinutes())}`;

/** Loads the note from disk, then mounts the editor (remounted per path). */
export function NoteEditor({ path }: { path: VaultPath }) {
  const [loaded, setLoaded] = useState<{ path: VaultPath; raw?: string; error?: string } | null>(null);

  useEffect(() => {
    let stale = false;
    setLoaded(null);
    storage
      .readNote(path)
      .then((raw) => !stale && setLoaded({ path, raw }))
      .catch((e) => !stale && setLoaded({ path, error: msg(e) }));
    return () => {
      stale = true;
    };
  }, [path]);

  if (!loaded || loaded.path !== path) return null;
  if (loaded.raw === undefined) return <div className="p-6 text-danger">{loaded.error}</div>;
  return <EditorInner key={path} path={path} raw={loaded.raw} />;
}

function EditorInner({ path, raw }: { path: VaultPath; raw: string }) {
  const lineNumbers = useVault((s) => s.lineNumbers);
  const initial = useRef(splitFrontmatter(raw)).current;
  const fm = useRef(initial.fm);
  const eol = useRef(initial.eol); // keep the file's CRLF/LF
  const saved = useRef(raw); // last text known to be on disk
  const written = useRef<string[]>([]); // our recent writes, to recognise watcher echoes
  const dirty = useRef(false);
  const timer = useRef<number | undefined>(undefined);
  const chain = useRef<Promise<void>>(Promise.resolve());
  const scroller = useRef<HTMLDivElement>(null);
  const editorRef = useRef<Editor | null>(null);
  const handlers = useRef({ update: () => {}, track: () => {}, blur: () => {} });
  const reconcileRef = useRef<() => Promise<void>>(async () => {});

  const serialize = () => joinNote(fm.current, editorRef.current!.getMarkdown(), eol.current);

  const save = (): Promise<void> => {
    clearTimeout(timer.current);
    const ed = editorRef.current;
    if (!dirty.current || !ed || ed.isDestroyed) return chain.current;
    const text = serialize();
    const prev = saved.current;
    dirty.current = false;
    useVault.getState().setDirty(path, false);
    saved.current = text; // set before writing so the watcher echo of our own write is ignored
    written.current = [...written.current.slice(-4), text];
    chain.current = chain.current
      .then(async () => {
        // Compare-and-swap: never overwrite a change made on disk since we last saw the file
        // (the watcher event for it may still be in flight).
        let disk: string | null = null;
        try {
          disk = await storage.readNote(path);
        } catch {
          /* missing: writing recreates it */
        }
        if (disk !== null && disk !== prev && !written.current.includes(disk)) {
          saved.current = prev;
          dirty.current = true;
          useVault.getState().setDirty(path, true);
          written.current = written.current.filter((t) => t !== text);
          queueMicrotask(() => void reconcileRef.current()); // runs after this chain step settles
          return;
        }
        await storage.writeNote(path, text);
      })
      .catch((e) => {
        dirty.current = true;
        useVault.getState().setDirty(path, true);
        saved.current = prev;
        useVault.getState().notify(`Save failed: ${msg(e)}`);
      });
    return chain.current;
  };

  const track = () => {
    const ed = editorRef.current;
    if (!ed || ed.isDestroyed) return;
    const { from, to } = ed.state.selection;
    useVault.getState().setView({ path, from, to, scrollTop: scroller.current?.scrollTop ?? 0 });
  };

  /** Replace the document with disk content (silent reload). */
  const loadFromDisk = (disk: string) => {
    const ed = editorRef.current;
    if (!ed || ed.isDestroyed) return;
    const { fm: f, body, eol: e } = splitFrontmatter(disk);
    fm.current = f;
    eol.current = e;
    saved.current = disk;
    const { from, to } = ed.state.selection;
    ed.commands.setContent(body, { contentType: "markdown", emitUpdate: false });
    const max = ed.state.doc.content.size;
    ed.commands.setTextSelection({ from: Math.min(from, max), to: Math.min(to, max) });
  };

  /** Disk may differ from what we last saw: reload silently, or keep both if we have unsaved edits. */
  reconcileRef.current = async () => {
    await chain.current; // let any in-flight write of ours land first
    let disk: string;
    try {
      disk = await storage.readNote(path);
    } catch {
      return; // deleted/renamed: the tree refresh handles it
    }
    if (disk === saved.current || written.current.includes(disk)) return; // echo of our own write(s)
    if (dirty.current) {
      const dir = path.includes("/") ? path.slice(0, path.lastIndexOf("/")) : "";
      const stem = path.slice(path.lastIndexOf("/") + 1).replace(/\.md$/i, "");
      try {
        const copy = await storage.createNote(dir, `${stem} (conflict ${stamp(new Date())})`);
        await storage.writeNote(copy, serialize());
        useVault.getState().notify(`"${stem}" changed outside the app. Your edits were saved as "${copy.slice(copy.lastIndexOf("/") + 1)}".`);
      } catch (e) {
        useVault.getState().notify(`Conflict copy failed: ${msg(e)}`);
        return; // keep our unsaved edits rather than lose them
      }
      dirty.current = false;
      useVault.getState().setDirty(path, false);
      clearTimeout(timer.current);
    }
    loadFromDisk(disk);
  };

  handlers.current = {
    update: () => {
      dirty.current = true;
      useVault.getState().setDirty(path, true);
      clearTimeout(timer.current);
      timer.current = window.setTimeout(save, DEBOUNCE_MS);
    },
    track,
    blur: () => void save(),
  };

  const editor = useEditor({
    extensions: buildExtensions(),
    editorProps: {
      // Our own right-click menu (EditorMenu) instead of the webview's.
      handleDOMEvents: {
        contextmenu: (view, event) => {
          event.preventDefault();
          const target = event.target as HTMLElement;
          const lozenge = target.closest?.("[data-status]");
          if (lozenge) {
            const hit = view.posAtCoords({ left: event.clientX, top: event.clientY });
            const d = view.posAtDOM(lozenge, 0);
            const statusPos = [hit?.inside, hit?.pos, hit && hit.pos - 1, d, d - 1].find(
              (p) => p != null && p >= 0 && view.state.doc.nodeAt(p)?.type.name === "status",
            );
            if (statusPos != null) view.dispatch(view.state.tr.setSelection(NodeSelection.create(view.state.doc, statusPos)));
            useVault.getState().setEditorMenu({ x: event.clientX, y: event.clientY, statusPos: statusPos ?? undefined });
            return true;
          }
          // Right-click in a table cell: put the caret there so row/column actions target it.
          if (target.closest?.("td, th") && view.state.selection.empty) {
            const hit = view.posAtCoords({ left: event.clientX, top: event.clientY });
            if (hit) view.dispatch(view.state.tr.setSelection(TextSelection.near(view.state.doc.resolve(hit.pos))));
          }
          useVault.getState().setEditorMenu({ x: event.clientX, y: event.clientY });
          return true;
        },
      },
      // Images pasted / dropped from the OS go to assets/ through the storage adapter.
      handlePaste: (_view, event) => {
        const files = imageFiles(event.clipboardData?.files);
        if (!files.length || !editorRef.current) return false;
        event.preventDefault();
        void insertImages(editorRef.current, files, undefined, useVault.getState().notify);
        return true;
      },
      handleDrop: (view, event, _slice, moved) => {
        const files = imageFiles(event.dataTransfer?.files);
        if (moved || !files.length || !editorRef.current) return false;
        event.preventDefault();
        const pos = view.posAtCoords({ left: event.clientX, top: event.clientY })?.pos;
        void insertImages(editorRef.current, files, pos, useVault.getState().notify);
        return true;
      },
    },
    content: initial.body,
    contentType: "markdown",
    onUpdate: () => handlers.current.update(),
    onSelectionUpdate: () => handlers.current.track(),
    onBlur: () => handlers.current.blur(),
  });
  editorRef.current = editor;

  // Expose to the toolbar; note-relative image links resolve against this note.
  useEffect(() => {
    setCurrentNote(path);
    useEditorStore.getState().setEditor(editor);
    return () => {
      if (useEditorStore.getState().editor === editor) useEditorStore.getState().setEditor(null);
    };
  }, [editor, path]);

  // Save triggers: forced flush (note switch / close), window blur, hidden, unmount.
  useEffect(() => {
    setFlusher(save);
    const onHide = () => void save();
    window.addEventListener("blur", onHide);
    document.addEventListener("visibilitychange", onHide);
    return () => {
      window.removeEventListener("blur", onHide);
      document.removeEventListener("visibilitychange", onHide);
      void save();
      setFlusher(null);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Restore cursor + scroll from the saved session.
  useEffect(() => {
    if (!editor) return;
    const v = useVault.getState().views[path];
    if (useVault.getState().focusNext === path) {
      // new note: caret at the end, ready to type (rAF: after the click that created it settles)
      useVault.setState({ focusNext: null });
      requestAnimationFrame(() => !editor.isDestroyed && editor.commands.focus("end"));
      return;
    }
    if (!v || useVault.getState().reveal?.path === path) return; // a search hit wins
    const max = editor.state.doc.content.size;
    editor.commands.setTextSelection({ from: Math.min(v.from, max), to: Math.min(v.to, max) });
    editor.commands.focus(null, { scrollIntoView: false }); // show the restored caret
    requestAnimationFrame(() => {
      if (scroller.current) scroller.current.scrollTop = v.scrollTop;
    });
  }, [editor, path]);

  // Search hit → select the first occurrence of the term in this note.
  useEffect(() => {
    if (!editor) return;
    const apply = () => {
      const r = useVault.getState().reveal;
      if (!r || r.path !== path || editor.isDestroyed) return;
      useVault.getState().setReveal(null);
      const needle = r.term.toLowerCase();
      if (!needle) return;
      const hit: { from: number; to: number }[] = [];
      editor.state.doc.descendants((node, pos) => {
        if (hit.length) return false;
        const i = node.isText ? node.text!.toLowerCase().indexOf(needle) : -1;
        if (i >= 0) hit.push({ from: pos + i, to: pos + i + needle.length });
        return true;
      });
      if (!hit.length) return;
      editor.commands.setTextSelection(hit[0]);
      editor.commands.focus(null, { scrollIntoView: false });
      requestAnimationFrame(() => !editor.isDestroyed && editor.commands.scrollIntoView());
    };
    apply();
    return useVault.subscribe((st, prev) => {
      if (st.reveal !== prev.reveal) apply();
    });
  }, [editor, path]);

  // External edits (Obsidian / OneDrive / Explorer).
  useEffect(
    () =>
      storage.onExternalChange((paths) => {
        if (paths.includes(path)) void reconcileRef.current();
      }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [path],
  );

  return (
    <div className="relative flex-1 min-h-0 flex flex-col">
      <div ref={scroller} className="relative flex-1 min-h-0 overflow-auto" onScroll={track}>
        <EditorContent editor={editor} className={`note-prose${lineNumbers ? " show-lines" : ""}${isNotepad(path) ? " notepad-note" : ""}`} />
        <TableControls editor={editor} scroller={scroller} />
      </div>
      <ShortcutHints />
    </div>
  );
}
