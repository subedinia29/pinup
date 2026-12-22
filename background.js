// Pinup: background worker.
// - the toolbar button opens the side panel
// - right-click a picture on any page → "add to board" → pick a board. The picture's link goes into
//   that board, in the middle of the page.

const KEY = "makeupBoards";
const newId = () => "b" + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
const newBoard = (name = "") => ({ id: newId(), name, created: Date.now(), pageW: 595, pageH: 842, pages: 1, bg: "cream", items: [] });
// my boards is cream, and as big as the panel it's first opened in (the panel sets its size)
const newHome = () => ({ id: "home", name: "my boards", created: Date.now(), pages: 1, bg: "cream", items: [] });

chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: true }).catch(console.error);

async function getData() {
  let data = (await chrome.storage.local.get(KEY))[KEY];
  if (!data) {
    data = { home: newHome(), boards: [] };
    await chrome.storage.local.set({ [KEY]: data });
  }
  return data;
}

// the right-click menu lists your boards; rebuild it only when board names change
let menuFor = null;
async function buildMenu() {
  const { boards } = await getData();
  const sig = JSON.stringify(boards.map((b) => [b.id, b.name]));
  if (sig === menuFor) return;
  menuFor = sig;
  await chrome.contextMenus.removeAll();
  chrome.contextMenus.create({ id: "add", title: "add to board", contexts: ["image"] });
  boards.forEach((b) => chrome.contextMenus.create({ id: "board:" + b.id, parentId: "add", title: b.name || "untitled", contexts: ["image"] }));
  chrome.contextMenus.create({ id: "sep", parentId: "add", type: "separator", contexts: ["image"] });
  chrome.contextMenus.create({ id: "new", parentId: "add", title: "+ new board", contexts: ["image"] });
}
chrome.runtime.onInstalled.addListener(() => { menuFor = null; buildMenu(); });
chrome.runtime.onStartup.addListener(() => { menuFor = null; buildMenu(); });
chrome.storage.onChanged.addListener((changes, area) => { if (area === "local" && changes[KEY]) buildMenu(); });

chrome.contextMenus.onClicked.addListener((info, tab) => {
  const id = String(info.menuItemId);
  if (!(id.startsWith("board:") || id === "new")) return;
  // only keep real picture links (web pictures, or pictures inside the page); never javascript:, file:, blob: and so on
  if (!/^(https?:\/\/|data:image\/)/i.test(info.srcUrl || "")) return;
  // show the panel so you can see it land (has to happen straight away, before anything async)
  if (tab?.windowId != null) chrome.sidePanel.open({ windowId: tab.windowId }).catch(() => {});
  (async () => {
    const data = await getData();
    let b;
    if (id === "new") {
      b = newBoard("new board");
      data.boards.push(b);
    } else b = data.boards.find((x) => x.id === id.slice(6));
    if (!b) return;
    // lands in the middle; the panel fixes its shape once the picture loads
    b.items.push({ type: "image", src: info.srcUrl, x: 198, y: 296, w: 200, h: 250, guess: true });
    await chrome.storage.local.set({ [KEY]: data });
  })();
});
