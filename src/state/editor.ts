import { create } from "zustand";
import type { Editor } from "@tiptap/react";

/** The mounted note editor, for the toolbar. */
export const useEditorStore = create<{ editor: Editor | null; setEditor(e: Editor | null): void }>((set) => ({
  editor: null,
  setEditor: (editor) => set({ editor }),
}));
