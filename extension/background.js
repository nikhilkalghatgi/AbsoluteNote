// AbsoluteNote Clipper: toolbar button + right-click menu -> native host (the AbsoluteNote exe) -> vault/Saved/<Site>/.
importScripts("site.js");

const HOST = "com.absolutenote.clipper";
const PAGE_FILES = ["vendor/Readability.js", "vendor/turndown.js", "vendor/turndown-plugin-gfm.js", "site.js", "extract.js"];

chrome.runtime.onInstalled.addListener(() => {
  chrome.contextMenus.removeAll(() => {
    chrome.contextMenus.create({ id: "page", title: "Save page to AbsoluteNote", contexts: ["page", "image", "video"] });
    chrome.contextMenus.create({ id: "selection", title: "Save selection to AbsoluteNote", contexts: ["selection"] });
    chrome.contextMenus.create({ id: "link", title: "Save link to AbsoluteNote", contexts: ["link"] });
  });
});

chrome.action.onClicked.addListener((tab) => void clipTab(tab, "page"));
chrome.contextMenus.onClicked.addListener((info, tab) => {
  if (info.menuItemId === "link") void saveLink(info, tab);
  else void clipTab(tab, info.menuItemId);
});

async function clipTab(tab, mode) {
  let msg;
  try {
    await chrome.scripting.executeScript({ target: { tabId: tab.id }, files: PAGE_FILES });
    const [{ result }] = await chrome.scripting.executeScript({
      target: { tabId: tab.id },
      func: (m) => absoluteNoteExtract(m),
      args: [mode],
    });
    msg = result;
  } catch {
    // Pages scripts cannot run on (chrome://, Web Store, PDF viewer): keep at least the link.
    const site = anSiteName(tab.url);
    msg = { action: "save", site, title: tab.title || tab.url, url: tab.url, markdown: anNote({ title: tab.title || tab.url, url: tab.url, site }) };
  }
  await send(msg);
}

async function saveLink(info, tab) {
  const url = info.linkUrl;
  let text = info.selectionText || "";
  if (!text && tab?.id) {
    try {
      const [{ result }] = await chrome.scripting.executeScript({
        target: { tabId: tab.id },
        func: (href) => [...document.links].find((a) => a.href === href)?.innerText?.trim() || "",
        args: [url],
      });
      text = result;
    } catch {
      /* restricted page */
    }
  }
  const site = anSiteName(url);
  const title = (text || url.replace(/^https?:\/\//, "")).replace(/\s+/g, " ").slice(0, 120);
  const from = tab?.url ? `\n\nSaved from [${tab.title || tab.url}](${tab.url})` : "";
  await send({ action: "save", site, title, url, markdown: anNote({ title, url, site, body: `[${url}](${url})${from}` }) });
}

async function send(msg) {
  try {
    const res = await chrome.runtime.sendNativeMessage(HOST, msg);
    if (!res?.ok) throw new Error(res?.error || "No reply from AbsoluteNote");
    flash("✓", "#2e7d32");
    notify("Saved to AbsoluteNote", res.path.replace(/\.md$/, "").replace(/\//g, " › "));
  } catch (e) {
    const m = String(e?.message || e);
    flash("!", "#c62828");
    notify(
      "AbsoluteNote: not saved",
      /native messaging host not found|not found/i.test(m)
        ? "Open AbsoluteNote once (installed version) so the clipper can connect, then try again."
        : m,
    );
  }
}

function flash(text, color) {
  chrome.action.setBadgeBackgroundColor({ color });
  chrome.action.setBadgeText({ text });
  setTimeout(() => chrome.action.setBadgeText({ text: "" }), 2500);
}

function notify(title, message) {
  chrome.notifications.create({ type: "basic", iconUrl: "icons/128.png", title, message });
}
