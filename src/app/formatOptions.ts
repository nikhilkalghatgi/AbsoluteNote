/** Note appearance options (toolbar, settings and the editor's right-click Format menu). */
export type FontStyle = "default" | "notepad" | "obsidian";

export const FONT_STYLES: { id: FontStyle; label: string; css: string }[] = [
  { id: "default", label: "Default (Segoe UI)", css: '"Segoe UI", system-ui, sans-serif' },
  { id: "notepad", label: "Notepad++ (Courier New)", css: '"Courier New", Courier, monospace' },
  // Obsidian's default text font is Inter; falls back to Segoe UI where Inter isn't installed.
  { id: "obsidian", label: "Obsidian (Inter)", css: 'Inter, "Inter Variable", "Segoe UI Variable Text", "Segoe UI", system-ui, sans-serif' },
];

export const LINE_HEIGHTS = [1.0, 1.15, 1.3, 1.4, 1.6, 1.8, 2.0];
export const DEFAULT_LINE_HEIGHT = 1.4;
export const FONT_SIZES = [12, 13, 14, 15, 16, 18, 20, 24];
