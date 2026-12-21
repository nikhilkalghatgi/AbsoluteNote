import { useEffect, useRef, useState, type ReactNode } from "react";
import { useEditorState, type Editor } from "@tiptap/react";
import { useEditorStore } from "../state/editor";
import { useVault } from "../state/vault";
import { CODE_LANGUAGES } from "../editor/extensions";
import { listButton } from "../editor/listKeys";
import { insertDiagram } from "../editor/insertDiagram";
import { FONT_MAX, FONT_MIN } from "../state/vault";
import { MenuButton } from "./MenuButton";
import { FONT_STYLES } from "../app/formatOptions";
import { imageFiles, insertImages } from "../editor/insertImages";
import {
  IconBulletList, IconChecklist, IconChevronUp, IconCode, IconColAdd, IconColDelete,
  IconDiagram, IconImage, IconLineNumbers, IconNumberedList, IconRowAdd, IconRowDelete, IconTable, IconTableDelete,
} from "./icons";

const TEXT_COLORS = [
  { name: "Red", value: "#e03e3e" },
  { name: "Orange", value: "#d9730d" },
  { name: "Yellow", value: "#b58900" },
  { name: "Green", value: "#2f9e44" },
  { name: "Teal", value: "#0c8599" },
  { name: "Blue", value: "#1c7ed6" },
  { name: "Purple", value: "#7048e8" },
  { name: "Gray", value: "#868e96" },
];

function snapshot(e: Editor | null) {
  if (!e) return null;
  return {
    bold: e.isActive("bold"),
    italic: e.isActive("italic"),
    strike: e.isActive("strike"),
    highlight: e.isActive("highlight"),
    h1: e.isActive("heading", { level: 1 }),
    h2: e.isActive("heading", { level: 2 }),
    h3: e.isActive("heading", { level: 3 }),
    bullet: e.isActive("bulletList"),
    ordered: e.isActive("orderedList"),
    task: e.isActive("taskList"),
    code: e.isActive("codeBlock"),
    lang: (e.getAttributes("codeBlock").language as string | null) ?? "",
    table: e.isActive("table"),
    link: e.isActive("link"),
    href: (e.getAttributes("link").href as string | undefined) ?? "",
    color: (e.getAttributes("textStyle").color as string | undefined) ?? null,
  };
}

export function Toolbar() {
  const editor = useEditorStore((s) => s.editor);
  const collapsed = useVault((s) => s.toolbarCollapsed);
  const setCollapsed = useVault((s) => s.setToolbarCollapsed);
  const st = useEditorState({ editor, selector: ({ editor: e }) => snapshot(e) });
  const fileInput = useRef<HTMLInputElement>(null);

  if (collapsed) {
    return (
      <button
        title="Show toolbar (Ctrl+T)"
        onClick={() => setCollapsed(false)}
        className="no-print group shrink-0 mx-auto h-3 w-12 flex items-center justify-center"
      >
        <span className="block h-[3px] w-8 rounded-full bg-line group-hover:bg-muted group-hover:w-10 transition-all" />
      </button>
    );
  }

  const e = editor;
  const run = (fn: (c: ReturnType<Editor["chain"]>) => ReturnType<Editor["chain"]>) => e && fn(e.chain().focus()).run();
  const off = !e;

  return (
    <div className="no-print shrink-0 mx-auto mt-2 w-fit max-w-[calc(100%-1.5rem)] rounded-lg border border-line shadow-sm bg-toolbar flex flex-wrap justify-center items-center gap-0.5 px-1 py-1">
      <Btn title="Hide toolbar (Ctrl+T)" onClick={() => setCollapsed(true)}><IconChevronUp /></Btn>
      <Sep />
      <Btn title="Bold (Ctrl+B)" active={st?.bold} disabled={off} onClick={() => run((c) => c.toggleBold())}><b>B</b></Btn>
      <Btn title="Italic (Ctrl+I)" active={st?.italic} disabled={off} onClick={() => run((c) => c.toggleItalic())}><i>I</i></Btn>
      <Btn title="Strikethrough" active={st?.strike} disabled={off} onClick={() => run((c) => c.toggleStrike())}><s>S</s></Btn>
      <ColorPicker editor={e} current={st?.color ?? null} />
      <Sep />
      {([1, 2, 3] as const).map((level) => (
        <Btn key={level} title={`Heading ${level}`} active={st?.[`h${level}`]} disabled={off} onClick={() => run((c) => c.toggleHeading({ level }))}>
          H{level}
        </Btn>
      ))}
      <Sep />
      <Btn title="Bullet list" active={st?.bullet} disabled={off} onClick={() => e && listButton(e, "bulletList")}><IconBulletList /></Btn>
      <Btn title="Numbered list" active={st?.ordered} disabled={off} onClick={() => e && listButton(e, "orderedList")}><IconNumberedList /></Btn>
      <Btn title="Checklist" active={st?.task} disabled={off} onClick={() => run((c) => c.toggleTaskList())}><IconChecklist /></Btn>
      <Sep />
      <Btn title="Insert table" disabled={off} onClick={() => run((c) => c.insertTable({ rows: 3, cols: 3, withHeaderRow: true }))}><IconTable /></Btn>
      {st?.table && (
        <>
          <Btn title="Add row below" onClick={() => run((c) => c.addRowAfter())}><IconRowAdd /></Btn>
          <Btn title="Delete row" onClick={() => run((c) => c.deleteRow())}><IconRowDelete /></Btn>
          <Btn title="Add column right" onClick={() => run((c) => c.addColumnAfter())}><IconColAdd /></Btn>
          <Btn title="Delete column" onClick={() => run((c) => c.deleteColumn())}><IconColDelete /></Btn>
          <Btn title="Delete table" onClick={() => run((c) => c.deleteTable())}><span className="text-danger"><IconTableDelete /></span></Btn>
        </>
      )}
      <Btn title="Insert image" disabled={off} onClick={() => fileInput.current?.click()}><IconImage /></Btn>
      <input
        ref={fileInput}
        type="file"
        accept="image/*"
        multiple
        hidden
        onChange={(ev) => {
          const files = imageFiles(ev.target.files);
          ev.target.value = "";
          if (e && files.length) void insertImages(e, files, undefined, useVault.getState().notify);
        }}
      />
      <Btn title="Diagram" disabled={off} onClick={() => e && insertDiagram(e)}><IconDiagram /></Btn>
      <Btn title="Code block" active={st?.code} disabled={off} onClick={() => run((c) => c.toggleCodeBlock())}><IconCode /></Btn>
      {st?.code && (
        <select
          title="Code language"
          className="h-6 text-xs border border-line rounded bg-app px-1"
          value={st.lang}
          onChange={(ev) => run((c) => c.updateAttributes("codeBlock", { language: ev.target.value || null }))}
        >
          <option value="">plain</option>
          {[...new Set([...CODE_LANGUAGES, ...(st.lang ? [st.lang] : [])])].map((l) => (
            <option key={l} value={l}>{l}</option>
          ))}
        </select>
      )}
      <Sep />
      <FontStyleMenu />
      <FontSize />
      <LineNumbersBtn />
    </div>
  );
}

/** Note font family: 3 presets (persisted). */
function FontStyleMenu() {
  const style = useVault((s) => s.fontStyle);
  const set = useVault((s) => s.setFontStyle);
  return (
    <MenuButton
      title="Font style"
      className="h-7 px-2 rounded text-fg hover:bg-hover text-[13px]"
      items={[{ label: "Font style", heading: true, onClick: () => {} }, ...FONT_STYLES.map((f) => ({ label: f.label, checked: style === f.id, onClick: () => set(f.id) }))]}
    >
      <span style={{ fontFamily: (FONT_STYLES.find((f) => f.id === style) ?? FONT_STYLES[0]).css }}>Aa</span>
    </MenuButton>
  );
}

/** Note text size stepper (persisted). */
function FontSize() {
  const size = useVault((s) => s.fontSize);
  const set = useVault((s) => s.setFontSize);
  const b = "w-6 h-full hover:bg-hover disabled:opacity-40";
  return (
    <div className="flex items-center h-7 rounded border border-line bg-app text-xs" title="Font size">
      <button className={`${b} rounded-l`} disabled={size <= FONT_MIN} onMouseDown={(e) => e.preventDefault()} onClick={() => set(size - 1)} title="Smaller text">
        <span className="text-[10px]">A</span>
      </button>
      <button className="px-1 h-full min-w-9 tabular-nums hover:bg-hover" onMouseDown={(e) => e.preventDefault()} onClick={() => set(15)} title="Font size (click to reset to 15)">
        {size}px
      </button>
      <button className={`${b} rounded-r`} disabled={size >= FONT_MAX} onMouseDown={(e) => e.preventDefault()} onClick={() => set(size + 1)} title="Larger text">
        <span className="text-[14px] font-semibold">A</span>
      </button>
    </div>
  );
}


/** Line-number gutter toggle (persisted). */
function LineNumbersBtn() {
  const on = useVault((s) => s.lineNumbers);
  return (
    <Btn title={on ? "Hide line numbers" : "Show line numbers"} active={on} onClick={() => useVault.getState().setLineNumbers(!on)}>
      <IconLineNumbers />
    </Btn>
  );
}

function Btn({ title, onClick, active, disabled, children }: { title: string; onClick: () => void; active?: boolean; disabled?: boolean; children: ReactNode }) {
  return (
    <button
      title={title}
      disabled={disabled}
      onMouseDown={(ev) => ev.preventDefault()} // keep the editor's selection
      onClick={onClick}
      className={`min-w-7 h-7 px-1.5 rounded text-[13px] leading-none ${
        active ? "bg-selected text-accent" : "text-fg hover:bg-hover"
      } disabled:opacity-40 disabled:hover:bg-transparent`}
    >
      {children}
    </button>
  );
}

const Sep = () => <div className="w-px h-5 mx-1 bg-line" />;

/** Small anchored popover; closes on outside click / Escape. */
function Popover({ open, onClose, children }: { open: boolean; onClose: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const down = (ev: MouseEvent) => !ref.current?.contains(ev.target as Node) && onClose();
    const key = (ev: KeyboardEvent) => ev.key === "Escape" && onClose();
    window.addEventListener("mousedown", down, true);
    window.addEventListener("keydown", key, true);
    return () => {
      window.removeEventListener("mousedown", down, true);
      window.removeEventListener("keydown", key, true);
    };
  }, [open, onClose]);
  if (!open) return null;
  return (
    <div ref={ref} className="absolute left-0 top-8 z-40 p-2 rounded-md border border-line bg-app shadow-lg">
      {children}
    </div>
  );
}

function ColorPicker({ editor, current }: { editor: Editor | null; current: string | null }) {
  const [open, setOpen] = useState(false);
  const pick = (color: string | null) => {
    if (!editor) return;
    const c = editor.chain().focus();
    (color ? c.setColor(color) : c.unsetColor()).run();
    setOpen(false);
  };
  return (
    <div className="relative">
      <Btn title="Text colour" disabled={!editor} onClick={() => setOpen((o) => !o)}>
        <span className="font-semibold border-b-[3px]" style={{ borderColor: current ?? "var(--text)" }}>A</span>
      </Btn>
      <Popover open={open} onClose={() => setOpen(false)}>
        <div className="grid grid-cols-4 gap-1 w-32">
          {TEXT_COLORS.map((c) => (
            <button
              key={c.value}
              title={c.name}
              onMouseDown={(ev) => ev.preventDefault()}
              onClick={() => pick(c.value)}
              className={`h-6 rounded border ${current === c.value ? "border-fg" : "border-line"}`}
              style={{ background: c.value }}
            />
          ))}
        </div>
        <button
          onMouseDown={(ev) => ev.preventDefault()}
          onClick={() => pick(null)}
          className="mt-2 w-full text-xs text-muted hover:text-fg"
        >
          Default colour
        </button>
      </Popover>
    </div>
  );
}
