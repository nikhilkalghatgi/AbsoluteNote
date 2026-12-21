/** Lazy chunk: Excalidraw + its CSS load only when a diagram is shown or edited. */
import "@excalidraw/excalidraw/index.css";
import { Excalidraw, exportToSvg } from "@excalidraw/excalidraw";

// Fonts are bundled locally (public/excalidraw/fonts), never fetched from a CDN.
(window as unknown as { EXCALIDRAW_ASSET_PATH: string }).EXCALIDRAW_ASSET_PATH = "/excalidraw/";

export { Excalidraw, exportToSvg };
