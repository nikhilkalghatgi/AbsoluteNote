export function FirstRun({ onPick, error }: { onPick: () => void; error: string | null }) {
  return (
    <div className="h-full flex items-center justify-center">
      <div className="max-w-sm text-center space-y-4">
        <h1 className="text-xl font-semibold">Choose your vault</h1>
        <p className="text-muted">
          Pick the folder that holds your notes. It can be an existing Obsidian vault. You'll only be asked once.
        </p>
        <button className="px-4 py-2 rounded bg-accent hover:bg-accent-hover text-white" onClick={onPick}>
          Choose folder…
        </button>
        {error && <p className="text-danger text-xs">{error}</p>}
      </div>
    </div>
  );
}
