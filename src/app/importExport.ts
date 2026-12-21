import { open, save } from "@tauri-apps/plugin-dialog";
import { invoke } from "@tauri-apps/api/core";
import { useVault } from "../state/vault";
import { useEditorStore } from "../state/editor";
import { flushNow } from "../editor/autosave";
import { storage } from "../storage";

const msg = (e: unknown) => (e instanceof Error ? e.message : String(e));

/** Pick .md/.txt files and copy them into the selected folder as notes. */
export async function importNotes() {
  try {
    const picked = await open({ multiple: true, filters: [{ name: "Markdown / text", extensions: ["md", "markdown", "txt"] }] });
    const paths = Array.isArray(picked) ? picked : picked ? [picked] : [];
    await useVault.getState().importFiles(paths);
  } catch (e) {
    useVault.getState().notify(msg(e));
  }
}

export type ExportFormat = "md" | "txt" | "html";
const FILTER: Record<ExportFormat, string> = { md: "Markdown", txt: "Plain text", html: "HTML" };

const htmlDoc = (title: string, body: string) =>
  `<!DOCTYPE html>\n<html><head><meta charset="utf-8"><title>${title.replace(/</g, "&lt;")}</title>
<style>body{font-family:"Segoe UI",system-ui,sans-serif;max-width:48rem;margin:2rem auto;padding:0 1rem;line-height:1.6}
pre{background:#f6f8fa;padding:.75rem;overflow:auto}code{font-family:Consolas,monospace}
table{border-collapse:collapse}td,th{border:1px solid #ccc;padding:.3rem .6rem}img{max-width:100%}</style></head>
<body>\n${body}\n</body></html>\n`;

/** Export the open note to a file chosen in the save dialog. */
export async function exportNote(fmt: ExportFormat) {
  const s = useVault.getState();
  const path = s.openPath;
  const editor = useEditorStore.getState().editor;
  if (!path || !editor) return s.notify("Open a note to export it.");
  try {
    await flushNow();
    const base = path.slice(path.lastIndexOf("/") + 1).replace(/\.md$/i, "");
    const content =
      fmt === "md" ? await storage.readNote(path) : fmt === "txt" ? editor.getText({ blockSeparator: "\n\n" }) : htmlDoc(base, editor.getHTML());
    const dest = await save({ defaultPath: `${base}.${fmt}`, filters: [{ name: FILTER[fmt], extensions: [fmt] }] });
    if (!dest) return;
    await invoke("export_write", { dest, content });
    s.notify(`Exported to ${dest}`);
  } catch (e) {
    s.notify(msg(e));
  }
}

/** Opens the system print dialog (choose "Microsoft Print to PDF" to get a PDF). */
export function printNote() {
  void flushNow().then(() => window.print());
}

/** "Save as": a copy of the note under a new name/location. Inside the vault it is written through the
 *  storage layer and opened; outside it is exported as a .md file. */
export async function saveNoteAs(path: string) {
  const s = useVault.getState();
  try {
    await flushNow();
    const content = await storage.readNote(path);
    const root = (s.vaultPath ?? "").replace(/[\\/]+$/, "");
    const folder = path.includes("/") && !path.startsWith(".") ? path.slice(0, path.lastIndexOf("/")) : "";
    const base = path.slice(path.lastIndexOf("/") + 1).replace(/\.md$/i, "");
    const dest = await save({
      defaultPath: [root, ...folder.split("/").filter(Boolean), `${base} copy.md`].join("\\"),
      filters: [{ name: "Markdown", extensions: ["md"] }],
    });
    if (!dest) return;
    const norm = (p: string) => p.replace(/\\/g, "/");
    const d = norm(dest);
    const r = norm(root) + "/";
    if (root && d.toLowerCase().startsWith(r.toLowerCase())) {
      const rel = d.slice(r.length);
      await storage.writeNote(rel.toLowerCase().endsWith(".md") ? rel : rel + ".md", content);
      await s.refreshTree();
      await s.open(rel.toLowerCase().endsWith(".md") ? rel : rel + ".md");
    } else {
      await invoke("export_write", { dest: /\.md$/i.test(dest) ? dest : dest + ".md", content });
      s.notify(`Saved a copy to ${dest}`);
    }
  } catch (e) {
    s.notify(msg(e));
  }
}
