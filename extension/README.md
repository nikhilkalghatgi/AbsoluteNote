# AbsoluteNote Clipper (Chrome / Edge)

Saves pages into the AbsoluteNote vault under `Saved/<Site>/` — works even when the app is closed.

## Install (once)

1. Install AbsoluteNote and **start it once** (this registers the clipper with Chrome and Edge).
2. Open `chrome://extensions` (or `edge://extensions`), turn on **Developer mode**.
3. **Load unpacked** → select this `extension` folder.

## Use

- Click the toolbar icon → saves the current page.
- Right-click → **Save page / Save selection / Save link to AbsoluteNote**.
- A ✓ badge and a notification confirm the save; `!` means it failed (the notification says why).

Notes are named `<Company/Instructor/Channel/Author> - <Title>`, e.g. `Saved/Naukri/Acme Corp - Senior C++ Engineer.md`.
Saving the same page again updates that note. Images in the page are downloaded into the vault's `assets/`
folder, so the saved note never loads anything from the web (images that can't be fetched become plain links).

## Troubleshooting

- **"Specified native messaging host not found"**: start the installed app once more, then reload the extension.
- **"No vault set"**: open the app and pick a vault folder.
- `chrome://` pages and the Web Store can't be read by extensions; only a link note is saved there.
- Keep this folder where it is: Chrome loads the extension from it.

Bundled: Readability.js (Apache-2.0, Mozilla), Turndown + GFM plugin (MIT).
