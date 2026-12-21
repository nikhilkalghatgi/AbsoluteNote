/** The mounted editor registers its flush function here so the rest of the app can force a save. */
let flusher: (() => Promise<void>) | null = null;

export function setFlusher(fn: (() => Promise<void>) | null) {
  flusher = fn;
}

export function flushNow(): Promise<void> {
  return flusher ? flusher() : Promise.resolve();
}
