# Notes App — Setup Guide (Windows)

One-time setup before the first Claude Code session. Takes ~45–60 min, mostly downloads.
No Claude usage needed for any of this.

> **Work laptop?** Do this on your personal machine. Corporate laptops often block installers,
> `winget`, or developer tools.

---

## Step 1 — Open PowerShell

Press `Win` → type **PowerShell** → open it (normal user is fine; installers will ask for admin when needed).

Check `winget` is available:

```powershell
winget --version
```

If it's missing: install **App Installer** from the Microsoft Store, then reopen PowerShell.

---

## Step 2 — Install the tools

Run these one by one. Accept any UAC (admin) prompts.

### 2.1 Git (also required by Claude Code on Windows)

```powershell
winget install --id Git.Git -e
```

### 2.2 Node.js (LTS)

```powershell
winget install --id OpenJS.NodeJS.LTS -e
```

### 2.3 Visual Studio Build Tools (C++ compiler, needed by Rust/Tauri)

```powershell
winget install --id Microsoft.VisualStudio.2022.BuildTools -e --override "--wait --passive --add Microsoft.VisualStudio.Workload.VCTools --includeRecommended"
```

This is the big one (~3–6 GB). Let it finish completely.

### 2.4 Rust

```powershell
winget install --id Rustlang.Rustup -e
```

### 2.5 WebView2

Already built into Windows 10 (updated) and Windows 11. Nothing to do.
If the app later shows a blank window, install "Microsoft Edge WebView2 Runtime (Evergreen)" from Microsoft.

### 2.6 VS Code (optional, for reading/reviewing code)

```powershell
winget install --id Microsoft.VisualStudioCode -e
```

---

## Step 3 — Close and reopen PowerShell

Required so the new tools are on your PATH. Then set Rust to the Windows toolchain:

```powershell
rustup default stable-msvc
```

---

## Step 4 — Verify everything

```powershell
git --version
node -v
npm -v
rustc --version
cargo --version
```

All five must print a version. If one fails, reopen PowerShell; if it still fails, re-run its install.

---

## Step 5 — Install Claude Code

Native installer (recommended):

```powershell
irm https://claude.ai/install.ps1 | iex
```

Fallback if that fails:

```powershell
npm install -g @anthropic-ai/claude-code
```

Reopen PowerShell, then verify:

```powershell
claude --version
```

### Log in with your Pro plan

```powershell
claude
```

- Choose to log in with your **Claude account** (same login as the Claude app) — this uses your Pro plan.
- Do **not** choose Console/API key login (that bills separately).
- Make sure no `ANTHROPIC_API_KEY` environment variable is set, or Claude Code will use API billing instead of Pro:

```powershell
echo $env:ANTHROPIC_API_KEY
```

This should print nothing. If it prints a key, remove it from System → Environment Variables.

Type `/exit` to quit Claude Code for now.

---

## Step 6 — Create the folders

Two separate locations:

| What | Where | Why |
|---|---|---|
| **Code** | `C:\dev\notes-app` | Must NOT be in OneDrive — `node_modules` and build folders have 100k+ files and will choke sync. |
| **Notes (vault)** | `C:\Users\<you>\OneDrive\MyNotes` | Backed up, phone-accessible, shared with Obsidian. |

```powershell
mkdir C:\dev\notes-app
cd C:\dev\notes-app
git init
```

Create the vault workspaces:

```powershell
$vault = "$env:OneDrive\MyNotes"
mkdir "$vault\Scratch", "$vault\Job Descriptions", "$vault\Study", "$vault\.assets"
```

---

## Step 7 — Add the spec file

Copy **`CLAUDE.md`** (the second file) into `C:\dev\notes-app\`.

Claude Code reads it automatically at the start of every session.

```powershell
git add CLAUDE.md
git commit -m "Add project spec"
```

---

## Step 8 — (Meanwhile) Use Obsidian on the same vault

```powershell
winget install --id Obsidian.Obsidian -e
```

1. Open Obsidian → **Open folder as vault** → select `OneDrive\MyNotes`.
2. Settings → **Files and links**:
   - *Use [[Wikilinks]]* → **ON**
   - *Default location for new attachments* → **In the folder specified below** → `.assets`
3. Keep notes in plain Markdown; avoid plugins with custom syntax (Dataview, Excalidraw, Kanban) for important notes.

---

## Step 9 — How to run each build session

Each session = one **Phase** from `CLAUDE.md` (Phase 1, 2, 3 …).

```powershell
cd C:\dev\notes-app
claude
```

Inside Claude Code:

1. **Start:** `Implement Phase 1 from CLAUDE.md.` (change the number each time)
2. **Let it work.** Approve commands when asked.
3. **Test it yourself:** `npm run tauri dev` (Claude Code will also run this).
4. **Report bugs in ONE message**, e.g.:
   ```
   Bugs: 1) rename doesn't update open tab title 2) dragging into collapsed folder fails 3) ...
   ```
5. **When it works:** `Commit this phase.`
6. **Check budget:** `/usage`
7. **Reset context before the next phase:** `/clear`

### Pro-plan rules of thumb

| Do | Avoid |
|---|---|
| Use **Sonnet** (default). Switch with `/model` only when stuck on a hard bug. | Leaving Opus on for routine work |
| One phase per session, then `/clear` | One giant session for many features |
| Batch bug reports | Sending bugs one at a time |
| Short, specific instructions | "Make it better" / open-ended asks |
| `/usage` after each phase | Discovering the limit mid-feature |

If you hit the 5-hour usage limit mid-phase: stop, wait for the reset, then `claude` → `Continue Phase N — check git status and finish it.`

---

## Troubleshooting

| Problem | Fix |
|---|---|
| `link.exe not found` / MSVC errors | Re-run Step 2.3; ensure the **C++ build tools** workload installed. Then `rustup default stable-msvc`. |
| `command not found` after install | Close and reopen PowerShell. |
| Script execution blocked | `Set-ExecutionPolicy -Scope CurrentUser RemoteSigned` |
| `npm run tauri dev` very slow first time | Normal — first Rust build takes 3–10 min. Later builds are fast. |
| Blank app window | Install WebView2 Runtime (Step 2.5). |
| Claude Code asks for an API key | You chose Console login. Run `/logout`, then `/login` with your Claude account. |
