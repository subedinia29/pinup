// Pinup: the side panel.
// Boards are kept in chrome.storage.local. Pictures from websites are kept as links;
// pictures dragged in from your computer are kept as a copy (one storage key each, "img:<id>").

// ---------- data ----------
const KEY = "makeupBoards";
const newId = () => "b" + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
// each board: a name, an A4 page, a background, and the things placed on it
const A4 = { w: 595, h: 842 }; // every board is one portrait A4 page (in points), so it prints the way it looks
const newBoard = (name = "") => ({ id: newId(), name, created: Date.now(), pageW: A4.w, pageH: A4.h, pages: 1, bg: "cream", items: [] });
// boards made before A4: shrink what's on them to fit one A4 page
function toA4(b) {
  const oldW = (b.pageW || A4.w) * (b.pages || 1), oldH = b.pageH || A4.h;
  const s = Math.min(1, A4.w / oldW, A4.h / oldH);
  b.items.forEach((it) => {
    it.x = Math.round(it.x * s); it.y = Math.round(it.y * s); it.w = Math.round(it.w * s);
    if (it.h) it.h = Math.round(it.h * s);
  });
  Object.assign(b, { pageW: A4.w, pageH: A4.h, pages: 1 });
}
// "home" is your boards board: every board sits on it, and you tap one to go inside
let home, boards;
// chrome.storage hands data back with its keys sorted, so compare with keys sorted too
const stable = (v) => JSON.stringify(v, (k, x) => (x && typeof x === "object" && !Array.isArray(x) ? Object.fromEntries(Object.entries(x).sort(([a], [b]) => (a < b ? -1 : 1))) : x));
let lastSaved = "";
const mySaves = new Set(); // so the panel doesn't react to its own saves
function save() {
  const json = stable({ home, boards });
  if (json === lastSaved) return;
  lastSaved = json;
  mySaves.add(json);
  if (mySaves.size > 50) mySaves.delete(mySaves.values().next().value);
  chrome.storage.local.set({ [KEY]: JSON.parse(json) }).then(() => saveNote(false), (err) => {
    console.warn("couldn't save", err);
    lastSaved = ""; // try again with the next change
    saveNote(true);
  });
}
// if saving ever fails (say the disk is full), say so instead of failing quietly
function saveNote(show) {
  let n = document.getElementById("save-note");
  if (!show) return n?.remove();
  if (n) return;
  n = document.createElement("p");
  n.id = "save-note";
  n.setAttribute("role", "alert");
  n.textContent = "couldn't save your last change. Pinup will try again.";
  n.style.cssText = "position:fixed;left:12px;right:12px;bottom:12px;z-index:50;margin:0;padding:10px 14px;border-radius:999px;background:#2b1d1f;color:#fbf4f1;font-size:13px;text-align:center";
  document.body.appendChild(n);
}
// my boards used to grow sideways a screen at a time; now it grows downward like a board
function homeDownward() {
  if (home.down) return;
  const pw = home.pageW, ph = home.pageH;
  if (pw && ph) home.items.forEach((it) => {
    const page = Math.floor(it.x / pw);
    if (page > 0) { it.x -= page * pw; it.y += page * ph; home.pages = Math.max(home.pages || 1, page + 1); }
  });
  home.down = true;
}
async function load() {
  const data = (await chrome.storage.local.get(KEY))[KEY];
  if (data) ({ home, boards } = data);
  else {
    // no starter board: you start on an empty home and make your own
    // my boards is cream, and as big as the panel it's first opened in (openBoard sets its size)
    home = { id: "home", name: "my boards", created: Date.now(), pages: 1, bg: "cream", items: [] };
    boards = [];
  }
  // my boards was sometimes made like a board (pink, one A4 page), so it only filled half the panel:
  // make it cream and panel-sized again, and line its covers up fresh
  if (home.bg === "pink" && home.pageW === A4.w && home.pageH === A4.h) {
    home.bg = "cream";
    delete home.pageW; delete home.pageH; home.pages = 1;
    home.items = home.items.filter((it) => it.type !== "board");
  }
  // my boards could also be sized while the panel was still opening (a sliver wide), which made its covers tiny:
  // size it again from the panel, and line its covers up fresh
  if (home.pageW && home.pageW < PANEL_MIN) {
    delete home.pageW; delete home.pageH; home.pages = 1;
    home.items = home.items.filter((it) => it.type !== "board");
  }
  boards.forEach((b) => (b.id ||= newId()));
  // backgrounds that were taken away (yellow, green) become cream
  boards.forEach((b) => { if (!Object.hasOwn(BGS, b.bg)) b.bg = "cream"; });
  homeDownward();
  // pictures left in the old "unplaced" pile go onto their board, in the middle
  [home, ...boards].forEach((b) => {
    (b.unplaced || []).forEach((u, n) => b.items.push(guessedImage(u.src, n)));
    delete b.unplaced;
  });
  await loadLocalImgs();
}

// ---------- pictures from your computer ----------
// kept as their own storage keys so the boards themselves stay small
const localImgs = new Map(); // "img:<id>" -> data url
const fileNames = new Map(); // "img:<id>" -> the file's own name, for downloading
const srcOf = (src) => (src && src.startsWith("img:") ? localImgs.get(src) || "" : src);
const esc = (t) => String(t).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
const imgTag = (src, alt = "", cls = "") => `<img src="${esc(srcOf(src))}" alt="${esc(alt)}"${cls ? ` class="${esc(cls)}"` : ""}>`;
// the only kinds of picture link Pinup keeps: web pictures (http/https), pictures inside the page (data:image/...),
// and its own copies of your files ("img:<id>"). Anything else (javascript:, file:, chrome:, blob:...) is turned away.
const webSrc = (s) => typeof s === "string" && /^(https?:\/\/|data:image\/)/i.test(s);
const okSrc = (s) => webSrc(s) || (typeof s === "string" && /^img:[a-z0-9]+$/i.test(s));
async function loadLocalImgs() {
  const all = await chrome.storage.local.get(null);
  // tidy away copies no board uses any more. Check against the boards as saved right now (another
  // window may have just saved one), and never touch a copy kept in the last day: another window
  // may have kept it a moment ago and not saved its board yet.
  const used = new Set();
  const saved = all[KEY] || { home, boards };
  const recent = (k) => Date.now() - parseInt(k.slice(5, -4), 36) < 864e5;
  [saved.home, ...saved.boards, home, ...boards].forEach((b) => {
    b.items.forEach((it) => it.src?.startsWith("img:") && used.add(it.src));
    if (b.cover?.startsWith("img:")) used.add(b.cover);
  });
  const unused = [];
  Object.entries(all).forEach(([k, v]) => {
    if (k.startsWith("img:")) used.has(k) || recent(k) ? localImgs.set(k, v) : unused.push(k, "name:" + k);
    if (k.startsWith("name:img:")) fileNames.set(k.slice(5), v);
  });
  if (unused.length) chrome.storage.local.remove(unused);
}
// keep a picture file exactly as it is (full quality), so it can be downloaded again later
async function keepFile(file) {
  const bmp = await createImageBitmap(file);
  const url = await new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(r.result); r.onerror = rej; r.readAsDataURL(file); });
  const key = "img:" + newId();
  localImgs.set(key, url);
  await chrome.storage.local.set({ [key]: url, ["name:" + key]: file.name });
  return { src: key, ratio: bmp.height / bmp.width };
}
// when a board was made: saved on new boards; older boards have the time inside their id ("b" + time + 4 letters)
function createdOn(b) {
  const t = b.created || parseInt(b.id.slice(1, -4), 36);
  if (!t || t < 1.5e12 || t > Date.now() + 864e5) return "a while ago";
  return new Date(t).toLocaleDateString(undefined, { day: "numeric", month: "long", year: "numeric" });
}
const findBoard = (id) => boards.find((b) => b.id === id);
let current = null; // the open board
let items = [];

const $ = (id) => document.getElementById(id);

// ---------- icons: buttons are small pictures, with their name as a hover tip and for screen readers ----------
const CREAM = "#fbf4f1";
const ICONS = {
  back: '<path d="M15 18l-6-6 6-6"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  print: '<path d="M7 9V4h10v5"/><rect x="7" y="14" width="10" height="6" rx="1"/><path d="M7 17H5a1 1 0 0 1-1-1v-5a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2v5a1 1 0 0 1-1 1h-2"/>',
  edit: '<path d="M4 20h4L19 9l-4-4L4 16z"/><path d="M13 7l4 4"/>',
  done: '<path d="M5 12l5 5 9-10"/>',
  undo: '<path d="M9 14L4 9l5-5"/><path d="M4 9h10a6 6 0 0 1 0 12h-3"/>',
  redo: '<path d="M15 14l5-5-5-5"/><path d="M20 9H10a6 6 0 0 0 0 12h3"/>',
  text: '<path d="M5 7V5h14v2M12 5v14M9 19h6"/>',
  row: '<rect x="2.5" y="8" width="5" height="8" rx="1"/><rect x="9.5" y="8" width="5" height="8" rx="1"/><rect x="16.5" y="8" width="5" height="8" rx="1"/>',
  grid: '<rect x="4" y="4" width="7" height="7" rx="1"/><rect x="13" y="4" width="7" height="7" rx="1"/><rect x="4" y="13" width="7" height="7" rx="1"/><rect x="13" y="13" width="7" height="7" rx="1"/>',
  stack: `<rect x="3" y="3" width="11" height="11" rx="1" fill="${CREAM}"/><rect x="7" y="7" width="11" height="11" rx="1" fill="${CREAM}"/><rect x="10" y="10" width="11" height="11" rx="1" fill="${CREAM}"/>`,
  group: '<rect x="3" y="3" width="18" height="18" rx="2" stroke-dasharray="3 3"/><rect x="7" y="7" width="5" height="5"/><rect x="12" y="12" width="5" height="5"/>',
  front: `<rect x="3" y="3" width="12" height="12" rx="1"/><rect x="9" y="9" width="12" height="12" rx="1" fill="currentColor"/>`,
  "back-layer": `<rect x="9" y="9" width="12" height="12" rx="1" fill="currentColor"/><rect x="3" y="3" width="12" height="12" rx="1" fill="${CREAM}"/>`,
  move: '<path d="M4 12h12M12 7l5 5-5 5"/><path d="M20 4v16"/>',
  backup: '<rect x="3" y="4" width="18" height="5" rx="1"/><path d="M5 9v10a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1V9"/><path d="M12 12v5M9.5 14.5L12 17l2.5-2.5"/>',
  download: '<path d="M12 4v11M7 10l5 5 5-5"/><path d="M5 20h14"/>',
  duplicate: '<rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 8V5a1 1 0 0 0-1-1H5a1 1 0 0 0-1 1v10a1 1 0 0 0 1 1h3"/><path d="M14 11v6M11 14h6"/>',
  cover: '<rect x="3" y="4" width="18" height="16" rx="2"/><circle cx="9" cy="10" r="2"/><path d="M21 16l-5-5-9 9"/>',
  copy: '<rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 8V5a1 1 0 0 0-1-1H5a1 1 0 0 0-1 1v10a1 1 0 0 0 1 1h3"/>',
};
const svg = (name) => `<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICONS[name]}</svg>`;
function setIcon(el, name, label = el.title) {
  el.innerHTML = svg(name);
  el.title = label;
  el.setAttribute("aria-label", label);
}
document.querySelectorAll("[data-icon]").forEach((el) => setIcon(el, el.dataset.icon));
const board = $("board"), zoomer = $("zoomer"), canvas = $("canvas");
const nameOf = (b) => b.name || "untitled";

// board backgrounds: cream (the default, a touch warmer than Pinup itself so the page stands out), pink, blue and a cork board
// (anything else, like my boards or older boards, stays plain cream)
const BGS = {
  cream: "#fdf5e6",
  pink: "#f9d5df",
  blue: "#d4e6f7",
  // cork: speckled noise drawn by a tiny svg, on a warm brown
  cork:
    `url("data:image/svg+xml,${encodeURIComponent(
      "<svg xmlns='http://www.w3.org/2000/svg' width='200' height='200'>" +
        "<filter id='d'><feTurbulence type='fractalNoise' baseFrequency='0.75' numOctaves='3' seed='3'/>" +
        "<feColorMatrix values='0 0 0 0 0.42 0 0 0 0 0.25 0 0 0 0 0.11 0 0 0 2.6 -1.2'/></filter>" +
        "<filter id='l'><feTurbulence type='fractalNoise' baseFrequency='0.6' numOctaves='2' seed='9'/>" +
        "<feColorMatrix values='0 0 0 0 0.93 0 0 0 0 0.79 0 0 0 0 0.6 0 0 0 2.4 -1.3'/></filter>" +
        "<rect width='200' height='200' filter='url(#d)'/><rect width='200' height='200' filter='url(#l)'/></svg>",
    )}") 0 0 / 200px 200px, #c69766`,
};
const bgCss = (key) => (Object.hasOwn(BGS, key) ? BGS[key] : "#fbf4f1");

// ---------- panels ----------
function show() {
  document.querySelectorAll("[data-panel]").forEach((p) => (p.hidden = p.dataset.panel !== "space"));
}

// ---------- boards ----------
// the edges of a group of things
function bounds(list) {
  const xs = list.map((it) => it.x), ys = list.map((it) => it.y);
  const x2 = list.map((it) => it.x + it.w), y2 = list.map((it) => it.y + (it.h || 30));
  return { x: Math.min(...xs), y: Math.min(...ys), w: Math.max(...x2) - Math.min(...xs), h: Math.max(...y2) - Math.min(...ys) };
}

// a board's cover: the whole board zoomed out, just far enough to fit everything placed on it
function buildCover(b, size) {
  const box = document.createElement("div");
  box.className = "cover";
  box.style.background = bgCss(b.bg);
  const list = b.items.filter((it) => it.type !== "board");
  if (b.cover) box.insertAdjacentHTML("beforeend", imgTag(b.cover, "", "cover-pic")); // a chosen cover picture
  else if (list.length) {
    const bb = bounds(list);
    const s = size / Math.max(bb.w, bb.h);
    const mini = document.createElement("div");
    mini.className = "mini absolute top-0 left-0 origin-top-left";
    mini.style.cssText += `width:${bb.w}px;height:${bb.h}px;transform:translate(${(size - bb.w * s) / 2}px,${(size - bb.h * s) / 2}px) scale(${s})`;
    list.forEach((it) => {
      const d = document.createElement("div");
      d.style.cssText = `position:absolute;left:${it.x - bb.x}px;top:${it.y - bb.y}px;width:${it.w}px;${it.h && it.type === "image" ? `height:${it.h}px` : ""}`;
      if (it.type === "image") d.innerHTML = imgTag(it.src);
      else { d.className = "text text-left"; d.textContent = it.text; if (it.fs) d.style.fontSize = it.fs + "px"; if (it.color) d.style.color = it.color; if (it.font === "cursive") d.classList.add("cursive"); }
      mini.appendChild(d);
    });
    box.appendChild(mini);
  }
  const name = document.createElement("span");
  name.className = "cover-name";
  name.textContent = nameOf(b);
  box.appendChild(name);
  return box;
}

// the first empty spot on my boards for another board (adding a page when it's full)
// my boards is always two columns of covers: each cover is half the width, less the gaps
const HOME_GAP = 16;
const coverSize = () => Math.floor(((home.pageW || 400) - HOME_GAP * 3) / 2);
// spot n in the grid: down the left column until the page is full, then down the right column, then the next page
function gridSpot(n, size = coverSize()) {
  const gap = HOME_GAP, ph = home.pageH || 400;
  const rows = Math.max(1, Math.floor((ph - gap) / (size + gap)));
  const page = Math.floor(n / (rows * 2)), k = n % (rows * 2);
  return { x: gap + Math.floor(k / rows) * (size + gap), y: page * ph + gap + (k % rows) * (size + gap), page };
}
function freeSpot(size = coverSize()) {
  const taken = home.items;
  for (let n = 0; n < 4000; n++) {
    const { x, y, page } = gridSpot(n, size);
    if (!taken.some((o) => x < o.x + o.w + 8 && x + size + 8 > o.x && y < o.y + (o.h || 30) + 8 && y + size + 8 > o.y)) {
      home.pages = Math.max(home.pages || 1, page + 1);
      return { x, y };
    }
  }
  return { x: HOME_GAP, y: HOME_GAP };
}

// every board has a spot on my boards: covers stay where you arranged them, new boards go in the first empty spot
function syncHome() {
  home.items = home.items.filter((it) => it.type !== "board" || findBoard(it.id));
  boards.forEach((b) => {
    if (!home.items.some((it) => it.type === "board" && it.id === b.id)) home.items.push({ type: "board", id: b.id, ...freeSpot(), w: coverSize(), h: coverSize() });
  });
  if (current === home) items = home.items;
  save();
}

// + new board: name it, then go inside a blank board
function askNewBoard() {
  $("new-name").value = "";
  $("new-sheet").hidden = false;
  $("new-name").focus();
}
$("add-board").addEventListener("click", askNewBoard);
$("create-first").addEventListener("click", askNewBoard);
$("new-sheet").addEventListener("click", (e) => { if (e.target === $("new-sheet")) $("new-sheet").hidden = true; });
$("new-form").addEventListener("submit", (e) => {
  e.preventDefault();
  $("new-sheet").hidden = true;
  const b = newBoard($("new-name").value.trim() || "untitled");
  boards.push(b);
  syncHome();
  openBoard(b, true);
});
// esc closes whichever sheet is open
document.addEventListener("keydown", (e) => {
  if (e.key === "Escape") document.querySelectorAll("#new-sheet, #send-sheet, #bg-sheet, #dl-sheet, #cover-sheet, #backup-sheet").forEach((s) => (s.hidden = true));
});

let editing = false;
function setEditing(on) {
  editing = on;
  $("space").classList.toggle("editing", on);
  $("name").readOnly = !on;
  canvas.querySelectorAll(".text").forEach((t) => (t.contentEditable = on ? "true" : "false"));
  if (!on) { document.activeElement.blur(); clearSelection(); }
}
$("edit").addEventListener("click", () => setEditing(true));
$("done").addEventListener("click", () => setEditing(false));

function openBoard(b, edit = false) {
  const isHome = b === home;
  current = b;
  items = current.items;
  $("back").hidden = isHome;
  $("add-board").hidden = !isHome;
  $("backup").hidden = !isHome;
  $("print").hidden = isHome;
  $("download").hidden = isHome;
  $("add-page").hidden = isHome;
  $("line-up").hidden = !isHome;
  if (isHome) { $("edit").textContent = "arrange"; $("edit").title = ""; $("edit").removeAttribute("aria-label"); } // a word on my boards
  else setIcon($("edit"), "edit", "edit board");
  $("edit").classList.toggle("px-3", isHome); $("edit").classList.toggle("text-sm", isHome);
  $("space").classList.toggle("home", isHome);
  current.bg ||= "cream";
  past = []; future = []; updateUndo();
  selected.clear();
  $("name").value = current.name;
  $("created").hidden = isHome;
  if (!isHome) $("created").textContent = "created " + createdOn(current);
  show();
  sizeBoard();
  // my boards is as big as the screen it was first opened on; a board is always one A4 page
  if (isHome) sizeHome();
  if (!isHome && (current.pageW !== A4.w || current.pageH !== A4.h)) { toA4(current); save(); }
  if (!isHome) current.pages ||= 1;
  zoom = fitted = fitZoom();
  if (isHome) syncHome();
  render(); centre();
  setEditing(edit || (!isHome && !items.length)); // an empty board opens ready to fill
}

$("name").addEventListener("input", () => { current.name = $("name").value; save(); });
// the board box fills the rest of the screen (a board's box stops at the bottom of its A4 page)
function sizeBoard() {
  let h = Math.max(300, innerHeight - board.getBoundingClientRect().top - 16);
  if (current !== home && (current.pages || 1) === 1) h = Math.min(h, Math.ceil(board.clientWidth * (A4.h / A4.w)) + 2 + ADD_PAGE_SPACE);
  board.style.height = h + "px";
}
$("back").addEventListener("click", () => openBoard(home));
// my boards takes the size of the panel the first time it's opened. Chrome can show the panel before it has its
// real size (just a sliver wide), so wait until it's a proper size; until then it just fits the box
const PANEL_MIN = 200;
function sizeHome() {
  if (home.pageW || board.clientWidth < PANEL_MIN) return;
  Object.assign(home, { pageW: board.clientWidth, pageH: board.clientHeight, pages: 1 });
  home.items = home.items.filter((it) => it.type !== "board"); // covers go back in at the new size (syncHome)
  if (current === home) items = home.items;
  save();
}
// when the panel changes size, fit the board to it again. Chrome often opens the panel with no width at all
// for a moment: fitted then was 0, which drew everything at size 0, so boards looked erased.
// So refit whenever it changes (it's opening, or you drag its edge),
// staying as zoomed in as you were
addEventListener("resize", () => {
  if (!current) return;
  // (if the panel had no width yet, there was nothing to fit: just fit it now)
  const closer = fitted > 0 && zoom > 0 && Number.isFinite(zoom / fitted) ? zoom / fitted : 1;
  sizeBoard();
  if (current === home && !home.pageW) { sizeHome(); if (home.pageW) return openBoard(home, editing); }
  zoom = (fitted = fitZoom()) * closer;
  render();
});

// ---------- drag a picture from any web page onto the board ----------
// a web page hands over the picture's link (as html with an <img>, or as a plain link)
function droppedSrc(dt) {
  const html = dt.getData("text/html");
  const m = html && html.match(/<img[^>]+src=["']([^"']+)["']/i);
  const fromHtml = m && m[1].replace(/&amp;/g, "&").trim();
  if (webSrc(fromHtml)) return fromHtml;
  const uri = dt.getData("text/uri-list").split("\n").map((l) => l.trim()).find((l) => l && !l.startsWith("#"));
  return webSrc(uri) ? uri : null;
}
board.addEventListener("dragover", (e) => {
  const t = e.dataTransfer.types;
  if (current === home) return; // pictures go on a board, not on "my boards"
  if (!t.includes("text/html") && !t.includes("text/uri-list") && !t.includes("Files")) return;
  e.preventDefault();
  board.classList.add("drop-here");
});
board.addEventListener("dragleave", () => board.classList.remove("drop-here"));
board.addEventListener("drop", async (e) => {
  board.classList.remove("drop-here");
  if (!current || current === home) return;
  const files = [...e.dataTransfer.files].filter((f) => f.type.startsWith("image/"));
  const src = files.length ? null : droppedSrc(e.dataTransfer);
  if (!files.length && !src) return;
  e.preventDefault();
  const onto = current;
  const r = canvas.getBoundingClientRect();
  const px = (e.clientX - r.left) / zoom, py = (e.clientY - r.top) / zoom; // where it was dropped, in board pixels
  // a link from a website, or copies of picture files from your computer (side by side)
  const found = [];
  if (src) {
    let ratio = 1.25;
    try { const img = await loadImg(src); ratio = img.naturalHeight / img.naturalWidth || ratio; } catch { /* keep a guess if it won't load */ }
    found.push({ src, ratio });
  } else for (const f of files) { try { found.push(await keepFile(f)); } catch { /* not a picture we can read */ } }
  if (!found.length || current !== onto) return;
  record();
  let x = px;
  found.forEach(({ src, ratio }, n) => {
    const w = Math.min(Math.round(200 / closeness()), Math.floor((pageH() - 20) / ratio));
    if (n === 0) x -= (w * found.length) / 2;
    items.push({ type: "image", src, x: Math.round(x), y: Math.round(py - (w * ratio) / 2), w, h: Math.round(w * ratio) });
    x += w + 12;
  });
  save(); render();
});
// a picture added by right-click lands in the middle with a guessed shape; once it loads, give it its real shape
function guessedImage(src, n = 0) {
  return { type: "image", src, x: Math.round((A4.w - 200) / 2) + n * 16, y: Math.round((A4.h - 250) / 2) + n * 16, w: 200, h: 250, guess: true };
}
function fixGuess(it) {
  loadImg(srcOf(it.src)).then((img) => {
    if (!it.guess) return;
    const cy = it.y + it.h / 2;
    it.h = Math.round(it.w * (img.naturalHeight / img.naturalWidth || 1.25));
    it.y = Math.round(cy - it.h / 2);
    delete it.guess;
    save(); render();
  }, () => { delete it.guess; save(); });
}
const loadImg = (src) => new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = src; });

// ---------- undo / redo ----------
let past = [], future = [];
const snap = () => JSON.stringify({ items: current.items, bg: current.bg, pages: current.pages });
function record(s = snap()) {
  past.push(s);
  if (past.length > 100) past.shift();
  future = [];
  updateUndo();
}
function restore(s) {
  Object.assign(current, JSON.parse(s));
  items = current.items;
  selected.clear();
  save(); sizeBoard(); render(); updateUndo();
}
function updateUndo() {
  $("undo").disabled = !past.length;
  $("redo").disabled = !future.length;
}
$("undo").addEventListener("click", () => { if (past.length) { future.push(snap()); restore(past.pop()); } });
$("redo").addEventListener("click", () => { if (future.length) { past.push(snap()); restore(future.pop()); } });

// ---------- the board ----------
// a board is one A4 page; my boards is a screen big, times however many pages its covers fill.
// both are scaled to fit wherever they're shown, so nothing gets squashed in split view
const pageW = () => current.pageW || board.clientWidth || 1;
const pageH = () => current.pageH || board.clientHeight || 1;
const ADD_PAGE_SPACE = 56; // room under a board's last page for its "+ add page" button
const fitZoom = () => Math.min(board.clientWidth / pageW(), (board.clientHeight - (current === home ? 0 : ADD_PAGE_SPACE)) / pageH());
// my boards grows sideways (pages of covers); a board grows downwards (A4 pages you add)
const W = () => pageW();
const H = () => pageH() * (current.pages || 1);
let zoom = 1;
let fitted = 1; // the zoom that fits the page in the panel, as last worked out
function sizeCanvas() {
  canvas.style.width = W() + "px";
  canvas.style.height = H() + "px";
  canvas.style.transform = `scale(${zoom})`;
  canvas.style.background = current === home ? "#fbf4f1" : bgCss(current.bg); // my boards stays the panel's own cream
  zoomer.style.width = W() * zoom + "px";
  zoomer.style.height = H() * zoom + "px";
  zoomer.style.margin = "0 auto"; // the page sits in the middle of the panel
}

// keep a thing inside the board's edges (shrinking it if it's too big)
function fit(it) {
  const h = it.h || 30;
  if (it.w > W()) { if (it.type !== "text") it.h = Math.round(it.h * (W() / it.w)); it.w = W(); }
  if (it.type !== "text" && it.h > pageH()) { it.w = Math.round(it.w * (pageH() / it.h)); it.h = pageH(); }
  it.x = Math.round(Math.min(Math.max(0, it.x), W() - it.w));
  it.y = Math.round(Math.min(Math.max(0, it.y), H() - (it.h || h)));
}

// start looking at the things placed
function centre() {
  const bb = items.length ? bounds(items) : { x: 0, w: 0 };
  board.scrollLeft = (bb.x + bb.w / 2) * zoom - board.clientWidth / 2;
}


function render() {
  sizeCanvas();
  canvas.innerHTML = "";
  // a board's pages: a dashed line where each new page starts, with its number (and × to remove it while editing)
  if (current !== home) for (let k = 1; k < (current.pages || 1); k++) {
    const line = document.createElement("div");
    line.className = "page-break";
    line.style.top = k * pageH() + "px";
    line.innerHTML = `<span>page ${k + 1}<button class="page-remove" data-page="${k}" title="remove page ${k + 1}" aria-label="remove page ${k + 1}">×</button></span>`;
    canvas.appendChild(line);
  }
  $("empty-home").hidden = !(current === home && !boards.length);
  $("empty-board").hidden = current === home || items.length > 0;
  items.forEach((it, i) => {
    if (it.type === "board" && !findBoard(it.id)) return; // a board that's been deleted
    fit(it);
    const el = document.createElement("div");
    el.className = "item";
    el.classList.toggle("selected", selected.has(it));
    el.dataset.i = i;
    el.style.left = it.x + "px";
    el.style.top = it.y + "px";
    el.style.width = it.w + "px";
    if (it.type === "board") {
      const b = findBoard(it.id);
      el.classList.add("board-item");
      el.style.height = it.h + "px";
      el.setAttribute("aria-label", "open " + nameOf(b));
      el.appendChild(buildCover(b, it.w));
    } else if (it.type === "image") {
      if (it.guess) fixGuess(it);
      el.style.height = it.h + "px";
      el.innerHTML = imgTag(it.src, "board image");
    } else {
      const t = document.createElement("div");
      t.className = "text";
      if (it.fs) t.style.fontSize = it.fs + "px";
      if (it.color) t.style.color = it.color;
      if (it.font === "cursive") t.classList.add("cursive");
      t.contentEditable = editing ? "true" : "false";
      t.textContent = it.text;
      t.addEventListener("focus", () => (typingFrom = snap()));
      t.addEventListener("input", () => {
        if (typingFrom) { record(typingFrom); typingFrom = null; } // one undo step per typing session
        it.text = t.textContent; it.h = el.offsetHeight; save();
      });
      el.appendChild(t);
    }
    const x = document.createElement("button");
    x.className = "remove";
    x.textContent = "×";
    x.setAttribute("aria-label", it.type === "image" ? "take off the board" : it.type === "board" ? "delete board" : "delete text");
    el.appendChild(x);
    const h = document.createElement("span");
    h.className = "handle";
    h.setAttribute("aria-label", "resize");
    el.appendChild(h);
    canvas.appendChild(el);
    if (it.type === "text") { it.h = el.offsetHeight; fit(it); el.style.top = it.y + "px"; } // remember text height for the cover
  });
  save();
  renderSelectBar();
}
let typingFrom = null;

// where the middle of the current view is, in board pixels
const viewMiddle = () => ({ x: (board.scrollLeft + board.clientWidth / 2) / zoom, y: Math.min(H() - pageH() / 2, (board.scrollTop + board.clientHeight / 2) / zoom) });

$("add-text").addEventListener("click", () => {
  record();
  const m = viewMiddle();
  const k = closeness();
  const it = { type: "text", text: "text", x: Math.round(m.x - 40 / k), y: Math.round(m.y - 15 / k), w: Math.round(160 / k), ...(k > 1.01 ? { fs: Math.round((16 / k) * 10) / 10 } : {}) };
  items.push(it);
  selected.clear(); selected.add(it);
  save(); render();
  const t = canvas.lastChild.querySelector(".text");
  typingFrom = null; // already recorded
  t.focus();
  document.getSelection().selectAllChildren(t);
});

// ---------- selecting ----------
// tap something to select it (tap more to add them), tap it again to unselect.
// tap a selected text again to type in it. tap empty space to unselect everything.
const selected = new Set();
const groupOf = (it) => (it.group ? items.filter((o) => o.group === it.group) : [it]);
function clearSelection() { selected.clear(); canvas.querySelectorAll(".item.selected").forEach((el) => el.classList.remove("selected")); renderSelectBar(); }
function markSelected() {
  canvas.querySelectorAll(".item").forEach((el) => el.classList.toggle("selected", selected.has(items[el.dataset.i])));
  renderSelectBar();
}
// with more than one thing selected, a box goes round them all; its corner circle shrinks or grows them together
function drawSelBox() {
  let box = canvas.querySelector(".sel-box");
  if (selected.size < 2 || !editing) return box?.remove();
  if (!box) {
    box = document.createElement("div");
    box.className = "sel-box";
    box.innerHTML = `<span class="sel-handle" aria-label="resize everything selected"></span>`;
    canvas.appendChild(box);
  }
  const bb = bounds([...selected]);
  Object.assign(box.style, { left: bb.x + "px", top: bb.y + "px", width: bb.w + "px", height: bb.h + "px" });
}
const elOf = (it) => canvas.querySelector(`.item[data-i="${items.indexOf(it)}"]`);
const fsOf = (it) => it.fs || 16; // text size
function renderSelectBar() {
  drawSelBox();
  // on my boards the selection is whole boards: they can be duplicated, not moved or copied into another board
  document.querySelectorAll("[data-send]").forEach((b) => (b.hidden = current === home));
  $("duplicate").hidden = current !== home;
  $("set-cover").hidden = current !== home;
  $("set-cover").disabled = [...selected].filter((it) => it.type === "board").length !== 1;
  $("select-bar").hidden = !selected.size;
  liftZoom();
  const sel = [...selected];
  const allOneGroup = sel.length > 1 && sel[0].group && sel.every((it) => it.group === sel[0].group);
  $("group").title = allOneGroup ? "ungroup" : "group";
  $("group").setAttribute("aria-label", $("group").title);
  $("group").setAttribute("aria-pressed", String(!!allOneGroup));
  $("group").disabled = sel.length < 2;
  document.querySelectorAll("[data-tidy]").forEach((b) => (b.disabled = sel.length < 2));
  // text color: only when some text is selected; shows the first text's color
  const texts = sel.filter((it) => it.type === "text");
  $("text-color").hidden = !texts.length;
  $("text-font").hidden = !texts.length;
  $("text-smaller").hidden = $("text-bigger").hidden = !texts.length;
  $("text-font").setAttribute("aria-pressed", String(texts.length > 0 && texts.every((it) => it.font === "cursive")));
  if (texts.length) {
    const c = texts[0].color || "#2b1d1f";
    $("text-color-dot").style.background = c;
    $("text-color-input").value = c;
  }
}
// the bar along the bottom covers the corner of the board: lift the zoom buttons above it while it shows
function liftZoom() {
  const bar = $("select-bar"), btns = $("zoom-btns");
  btns.style.transform = "";
  if (bar.hidden || !editing) return;
  const overlap = btns.getBoundingClientRect().bottom - bar.getBoundingClientRect().top + 8;
  if (overlap > 0) btns.style.transform = `translateY(${-overlap}px)`;
}
addEventListener("resize", liftZoom);
// smaller / bigger text: steps of about 20%, between 6px and 400px
document.querySelectorAll("[data-size]").forEach((btn) => btn.addEventListener("click", () => {
  const texts = [...selected].filter((it) => it.type === "text");
  if (!texts.length) return;
  record();
  const k = +btn.dataset.size > 0 ? 1.2 : 1 / 1.2;
  texts.forEach((it) => {
    it.fs = Math.min(400, Math.max(6, Math.round(fsOf(it) * k * 10) / 10));
    const el = elOf(it);
    const t = el?.querySelector(".text");
    if (t) {
      t.style.fontSize = it.fs + "px";
      // widen the box with the text so words don't wrap one per line
      it.w = Math.max(it.w, Math.min(W() - it.x, Math.round(it.w * k)));
      if (k > 1) el.style.width = it.w + "px";
      it.h = t.offsetHeight;
    }
  });
  save(); drawSelBox();
}));
// cursive on/off for the selected text (Great Vibes, bundled in fonts/)
$("text-font").addEventListener("click", () => {
  const texts = [...selected].filter((it) => it.type === "text");
  if (!texts.length) return;
  record();
  const on = !texts.every((it) => it.font === "cursive");
  texts.forEach((it) => {
    if (on) it.font = "cursive"; else delete it.font;
    const el = elOf(it)?.querySelector(".text");
    if (el) { el.classList.toggle("cursive", on); it.h = el.offsetHeight; }
  });
  save(); renderSelectBar();
});
// pick a color: the selected text changes as you drag around the picker, one undo step per pick
let colorPicking = false;
$("text-color-input").addEventListener("input", (e) => {
  if (!colorPicking) { record(); colorPicking = true; }
  const c = e.target.value;
  [...selected].filter((it) => it.type === "text").forEach((it) => {
    it.color = c;
    const el = elOf(it)?.querySelector(".text");
    if (el) el.style.color = c;
  });
  $("text-color-dot").style.background = c;
});
$("text-color-input").addEventListener("change", () => { colorPicking = false; save(); });
let skipClick = false; // a box-select ends with a click on the board; don't let it unselect
canvas.addEventListener("click", (e) => {
  if (skipClick) return (skipClick = false);
  if (e.target === canvas && editing) return clearSelection();
  const el = e.target.closest(".board-item");
  if (el && !editing && !e.target.matches(".remove")) openBoard(findBoard(items[el.dataset.i].id));
});

// ---------- moving and resizing ----------
let drag = null;
let box = null; // box-select: drag on empty board to select everything the box touches
let scaling = null; // resizing everything selected from the selection box's corner
canvas.addEventListener("pointerdown", (e) => {
  if (editing && e.target.matches(".sel-handle")) {
    const sel = [...selected];
    scaling = { before: snap(), sx: e.clientX, bb: bounds(sel), start: sel.map((it) => ({ it, x: it.x, y: it.y, w: it.w, h: it.h, fs: fsOf(it), el: elOf(it) })) };
    canvas.setPointerCapture(e.pointerId);
    e.preventDefault();
    return;
  }
  if (editing && e.target === canvas && e.button === 0) {
    document.activeElement.blur();
    const r = canvas.getBoundingClientRect();
    const x = (e.clientX - r.left) / zoom, y = (e.clientY - r.top) / zoom;
    const el = document.createElement("div");
    el.className = "marquee";
    canvas.appendChild(el);
    box = { x, y, el, add: e.shiftKey ? new Set(selected) : new Set(), moved: false };
    canvas.setPointerCapture(e.pointerId);
    e.preventDefault();
    return;
  }
  const el = e.target.closest(".item");
  if (!el) return;
  const it = items[+el.dataset.i];
  if (e.target.matches(".remove") && it.type === "board") {
    // deleting a whole board asks first, and can't be undone
    e.preventDefault();
    const b = findBoard(it.id);
    if (!confirm(`delete "${nameOf(b)}" and everything on it? this can't be undone.`)) return;
    boards.splice(boards.indexOf(b), 1);
    selected.delete(it);
    past = []; future = []; updateUndo();
    syncHome(); render();
    return;
  }
  if (!editing) return;
  if (e.target.matches(".remove")) {
    // × takes it off the board (undo brings it back)
    record();
    items.splice(items.indexOf(it), 1);
    selected.delete(it);
    save(); render();
    e.preventDefault();
    return;
  }
  if (e.target.matches(".text") && document.activeElement === e.target) return; // already typing
  // dragging a selected thing moves everything selected; otherwise it moves its group
  const moving = selected.has(it) ? [...selected] : groupOf(it);
  drag = {
    el, it, before: snap(), resize: e.target.matches(".handle"), sx: e.clientX, sy: e.clientY, w: it.w, h: it.h, moved: false,
    moving: moving.map((m) => ({ m, x: m.x, y: m.y, el: canvas.querySelector(`.item[data-i="${items.indexOf(m)}"]`) })),
    bb: bounds(moving),
  };
  el.setPointerCapture(e.pointerId);
  e.preventDefault();
});
canvas.addEventListener("pointermove", (e) => {
  if (box) {
    const r = canvas.getBoundingClientRect();
    const x = (e.clientX - r.left) / zoom, y = (e.clientY - r.top) / zoom;
    const L = Math.min(x, box.x), T = Math.min(y, box.y), R = Math.max(x, box.x), B = Math.max(y, box.y);
    if (R - L + B - T > 4) box.moved = true;
    Object.assign(box.el.style, { left: L + "px", top: T + "px", width: R - L + "px", height: B - T + "px" });
    selected.clear();
    box.add.forEach((it) => selected.add(it));
    items.forEach((it) => {
      if (it.type === "board") return;
      if (it.x < R && it.x + it.w > L && it.y < B && it.y + (it.h || 30) > T) groupOf(it).forEach((m) => selected.add(m));
    });
    markSelected();
    return;
  }
  if (scaling) {
    // scale about the box's top-left corner, keeping everything on the page
    const { bb } = scaling;
    let s = (bb.w + (e.clientX - scaling.sx) / zoom) / bb.w;
    s = Math.max(20 / Math.min(...scaling.start.map((o) => o.w)), Math.min(s, (W() - bb.x) / bb.w, (H() - bb.y) / bb.h));
    scaling.start.forEach(({ it, x, y, w, h, fs, el }) => {
      it.x = Math.round(bb.x + (x - bb.x) * s); it.y = Math.round(bb.y + (y - bb.y) * s); it.w = Math.round(w * s);
      if (it.type === "text") it.fs = Math.max(6, Math.round(fs * s * 10) / 10);
      else it.h = Math.round(h * s);
      if (!el) return;
      Object.assign(el.style, { left: it.x + "px", top: it.y + "px", width: it.w + "px" });
      if (it.type === "text") { el.style.fontSize = it.fs + "px"; it.h = el.offsetHeight; } else el.style.height = it.h + "px";
    });
    drawSelBox();
    return;
  }
  if (!drag) return;
  let dx = (e.clientX - drag.sx) / zoom, dy = (e.clientY - drag.sy) / zoom;
  if (Math.abs(dx) + Math.abs(dy) > 4) drag.moved = true;
  const { el, it } = drag;
  if (drag.resize) {
    // grow until it touches the board's edge
    let w = Math.max(40, Math.round(drag.w + dx));
    w = Math.min(w, W() - it.x);
    if (it.type !== "text") w = Math.min(w, Math.floor((H() - it.y) * (drag.w / drag.h)));
    it.w = w;
    el.style.width = it.w + "px";
    if (it.type !== "text") { it.h = Math.round(it.w * (drag.h / drag.w)); el.style.height = it.h + "px"; }
    else it.h = el.offsetHeight;
  } else {
    // keep the whole moving set inside the board
    const bb = drag.bb;
    dx = Math.min(Math.max(dx, -bb.x), W() - (bb.x + bb.w));
    dy = Math.min(Math.max(dy, -bb.y), H() - (bb.y + bb.h));
    drag.moving.forEach(({ m, x, y, el }) => {
      m.x = Math.round(x + dx); m.y = Math.round(y + dy);
      if (el) { el.style.left = m.x + "px"; el.style.top = m.y + "px"; }
    });
    drawSelBox();
  }
});
canvas.addEventListener("pointerup", () => {
  if (box) {
    box.el.remove();
    skipClick = box.moved;
    box = null;
    return;
  }
  if (scaling) {
    record(scaling.before);
    scaling = null;
    save(); render();
    return;
  }
  if (!drag) return;
  const { el, it, moved, resize, before } = drag;
  drag = null;
  if (moved || resize) { record(before); save(); return; }
  // a tap
  const g = groupOf(it);
  if (it.type === "text" && selected.has(it) && selected.size === 1) {
    const t = el.querySelector(".text");
    t.focus();
    document.getSelection().collapse(t, t.childNodes.length); // cursor at the end
    return;
  }
  if (selected.has(it)) g.forEach((m) => selected.delete(m));
  else g.forEach((m) => selected.add(m));
  markSelected();
});

// ---------- tidy up: row, grid, stack ----------
const GAP = 12;
document.querySelectorAll("[data-tidy]").forEach((b) =>
  b.addEventListener("click", () => {
    const sel = [...selected];
    if (sel.length < 2) return;
    record();
    const bb = bounds(sel);
    if (b.dataset.tidy === "row") {
      let x = bb.x;
      sel.sort((a, c) => a.x - c.x).forEach((it) => { it.x = x; it.y = bb.y; x += it.w + GAP; });
    } else if (b.dataset.tidy === "grid") {
      const cols = Math.ceil(Math.sqrt(sel.length));
      const cellW = Math.max(...sel.map((it) => it.w));
      sel.sort((a, c) => a.y - c.y || a.x - c.x);
      let y = bb.y;
      for (let r = 0; r * cols < sel.length; r++) {
        const row = sel.slice(r * cols, r * cols + cols);
        row.forEach((it, c) => { it.x = bb.x + c * (cellW + GAP); it.y = y; });
        y += Math.max(...row.map((it) => it.h || 30)) + GAP;
      }
    } else {
      sel.forEach((it, n) => { it.x = bb.x + n * 16; it.y = bb.y + n * 16; });
    }
    // if it doesn't fit on the board, shrink the whole arrangement until it does
    const nb = bounds(sel);
    const s = Math.min(1, W() / nb.w, H() / nb.h);
    const x0 = Math.max(0, Math.min(nb.x, W() - nb.w * s));
    const y0 = Math.max(0, Math.min(nb.y, H() - nb.h * s));
    sel.forEach((it) => {
      it.x = Math.round(x0 + (it.x - nb.x) * s);
      it.y = Math.round(y0 + (it.y - nb.y) * s);
      it.w = Math.round(it.w * s);
      if (it.type !== "text") it.h = Math.round(it.h * s);
    });
    save(); render();
  }),
);

// ---------- group / ungroup ----------
$("group").addEventListener("click", () => {
  const sel = [...selected];
  if (sel.length < 2) return;
  record();
  const allOneGroup = sel[0].group && sel.every((it) => it.group === sel[0].group);
  const id = allOneGroup ? null : "g" + Date.now();
  sel.forEach((it) => { if (id) it.group = id; else delete it.group; });
  save(); renderSelectBar();
});

// ---------- layers: to front / to back ----------
function layer(toFront) {
  if (!selected.size) return;
  record();
  const sel = items.filter((it) => selected.has(it)); // keep their order among themselves
  const rest = items.filter((it) => !selected.has(it));
  items.length = 0;
  items.push(...(toFront ? [...rest, ...sel] : [...sel, ...rest]));
  save(); render();
}
$("front").addEventListener("click", () => layer(true));
$("to-back").addEventListener("click", () => layer(false));

// ---------- move to / copy to another board ----------
let sendMode = null;
document.querySelectorAll("[data-send]").forEach((b) =>
  b.addEventListener("click", () => {
    sendMode = b.dataset.send;
    $("send-title").textContent = sendMode === "move" ? "move to" : "copy to";
    const others = boards.map((bd, i) => [bd, i]).filter(([bd]) => bd !== current);
    $("send-boards").innerHTML = others.length
      ? others.map(([bd, i]) => `<li><button data-send-to="${i}" class="min-h-11 w-full text-left">${esc(nameOf(bd))}</button></li>`).join("")
      : `<li class="py-2 text-sm">no other boards yet</li>`;
    $("send-sheet").hidden = false;
  }),
);
$("send-sheet").addEventListener("click", (e) => {
  if (e.target === $("send-sheet")) return ($("send-sheet").hidden = true);
  const b = e.target.closest("[data-send-to]");
  if (!b) return;
  const target = boards[b.dataset.sendTo];
  const sel = items.filter((it) => selected.has(it) && it.type !== "board");
  // copies get their own group ids so they don't join groups already there
  const newIds = {};
  const copies = sel.map((it) => {
    const c = JSON.parse(JSON.stringify(it));
    if (c.group) c.group = newIds[c.group] ||= "g" + Date.now() + Math.random().toString(36).slice(2, 6);
    return c;
  });
  target.items.push(...copies);
  if (sendMode === "move") {
    record();
    const keep = items.filter((it) => !sel.includes(it));
    items.length = 0;
    items.push(...keep);
    selected.clear();
    render();
  }
  save();
  $("send-sheet").hidden = true;
});

// ---------- pages: add an A4 page below; remove one (and what's only on it) ----------
$("add-page").addEventListener("click", () => {
  record();
  current.pages = (current.pages || 1) + 1;
  save(); sizeBoard(); render();
  board.scrollTo({ top: (current.pages - 1) * pageH() * zoom, behavior: "smooth" });
});
canvas.addEventListener("pointerdown", (e) => {
  const b = e.target.closest(".page-remove");
  if (!b || !editing) return;
  e.stopImmediatePropagation(); e.preventDefault();
  const k = +b.dataset.page, top = k * pageH(), bottom = top + pageH();
  const onIt = items.filter((it) => it.y >= top && it.y + (it.h || 30) <= bottom);
  if (onIt.length && !confirm(`remove page ${k + 1} and the ${onIt.length} thing${onIt.length > 1 ? "s" : ""} on it?`)) return;
  record();
  const keep = items.filter((it) => !onIt.includes(it));
  keep.forEach((it) => { if (it.y >= top) it.y = Math.max(0, it.y - pageH()); }); // what was below moves up a page
  items.length = 0; items.push(...keep);
  current.pages--;
  selected.clear();
  save(); sizeBoard(); render();
}, true);

// ---------- duplicate boards (on my boards) ----------
$("duplicate").addEventListener("click", () => {
  const picked = [...selected].filter((it) => it.type === "board").map((it) => findBoard(it.id)).filter(Boolean);
  if (!picked.length) return;
  selected.clear();
  picked.forEach((b) => {
    const copy = JSON.parse(JSON.stringify(b)); // pictures from your computer are shared by both boards, not copied twice
    Object.assign(copy, { id: newId(), name: nameOf(b) + " copy", created: Date.now() });
    boards.push(copy);
  });
  past = []; future = []; updateUndo(); // a new board can't be undone from my boards; delete it with its ×
  syncHome(); render();
});

// ---------- my boards: line every board up in a same-size grid, oldest board first ----------
$("line-up").addEventListener("click", () => {
  const covers = home.items.filter((it) => it.type === "board").sort((a, b) => boards.findIndex((x) => x.id === a.id) - boards.findIndex((x) => x.id === b.id));
  if (!covers.length) return;
  record();
  // always two columns, filling the width: left column down the page first, then the right
  const gap = HOME_GAP, ph = home.pageH || 400, size = coverSize();
  covers.forEach((it, n) => { const { x, y } = gridSpot(n, size); Object.assign(it, { x, y, w: size, h: size }); });
  // other things on my boards (notes, pictures) move below the grid so nothing overlaps
  const bottom = Math.max(...covers.map((it) => it.y + size + gap));
  const others = home.items.filter((it) => it.type !== "board");
  if (others.length) {
    const top = Math.min(...others.map((it) => it.y));
    if (top < bottom) others.forEach((it) => (it.y += bottom - top));
  }
  const lowest = Math.max(bottom, ...home.items.map((it) => it.y + (it.h || 30) + gap));
  home.pages = Math.max(1, Math.ceil(lowest / ph));
  board.scrollTo({ top: 0, left: 0 });
  selected.clear();
  save(); render();
});

// ---------- a board's cover picture: one of its own pictures, one from your computer, or none ----------
let coverFor = null;
$("set-cover").addEventListener("click", () => {
  const it = [...selected].find((s) => s.type === "board");
  coverFor = it && findBoard(it.id);
  if (!coverFor) return;
  const list = coverFor.items.filter((x) => x.type === "image");
  $("cover-grid").innerHTML = list.map((x, n) => `<button data-cover="${n}" title="use this picture" class="dl-pic${x.src === coverFor.cover ? " is-cover" : ""}">${imgTag(x.src, "picture " + (n + 1))}</button>`).join("");
  $("cover-none-yet").hidden = !!list.length;
  $("cover-clear").hidden = !coverFor.cover;
  $("cover-sheet").hidden = false;
});
function setCover(src) {
  if (src) coverFor.cover = src; else delete coverFor.cover;
  $("cover-sheet").hidden = true;
  save(); render();
}
$("cover-sheet").addEventListener("click", (e) => {
  if (e.target === $("cover-sheet")) return ($("cover-sheet").hidden = true);
  const b = e.target.closest("[data-cover]");
  if (b) setCover(coverFor.items.filter((x) => x.type === "image")[+b.dataset.cover].src);
});
$("cover-clear").addEventListener("click", () => setCover(null));
$("cover-file").addEventListener("change", async (e) => {
  const f = e.target.files[0];
  e.target.value = "";
  if (!f || !f.type.startsWith("image/")) return;
  try { setCover((await keepFile(f)).src); } catch (err) { console.warn("couldn't use that picture", err); }
});

// ---------- background ----------
$("bgs").innerHTML = Object.keys(BGS)
  .map((k) => `<button data-bg="${k}" class="flex flex-col items-center gap-1 text-sm"><span class="block size-14 rounded-xl border border-line" style="background:${esc(bgCss(k))}"></span>${k}</button>`)
  .join("");
$("open-bg").addEventListener("click", () => ($("bg-sheet").hidden = false));
$("bg-sheet").addEventListener("click", (e) => {
  if (e.target === $("bg-sheet")) return ($("bg-sheet").hidden = true);
  const b = e.target.closest("[data-bg]");
  if (!b) return;
  record();
  current.bg = b.dataset.bg;
  save(); sizeCanvas();
  $("bg-sheet").hidden = true;
});

// ---------- zoom: pinch with two fingers (or on a trackpad), or the − / + buttons ----------
// from the whole page in view up to 4 times closer; scroll around when zoomed in
function setZoom(z, cx = board.clientWidth / 2, cy = board.clientHeight / 2) {
  const fz = fitZoom();
  const min = Math.min(fz, board.clientWidth / W()); // far enough out to see every page
  z = Math.min(fz * 4, Math.max(min, z));
  const px = (board.scrollLeft + cx) / zoom, py = (board.scrollTop + cy) / zoom; // keep the spot between your fingers still
  zoom = z;
  sizeCanvas();
  board.scrollLeft = px * zoom - cx;
  board.scrollTop = py * zoom - cy;
}
// how far zoomed in you are (1 = whole page in view). New pictures and text come in at the same size
// on screen however close you are, so a picture dropped while zoomed in isn't huge
const closeness = () => Math.max(1, zoom / fitZoom());
$("zoom-in").addEventListener("click", () => setZoom(zoom * 1.25));
$("zoom-out").addEventListener("click", () => setZoom(zoom / 1.25));
let pinch = null;
const dist = (t) => Math.hypot(t[0].clientX - t[1].clientX, t[0].clientY - t[1].clientY);
board.addEventListener("touchstart", (e) => {
  if (e.touches.length === 2) {
    drag = null;
    const r = board.getBoundingClientRect();
    pinch = { d: dist(e.touches), z: zoom, cx: (e.touches[0].clientX + e.touches[1].clientX) / 2 - r.left, cy: (e.touches[0].clientY + e.touches[1].clientY) / 2 - r.top };
  }
}, { passive: true });
board.addEventListener("touchmove", (e) => {
  if (!pinch || e.touches.length !== 2) return;
  e.preventDefault();
  setZoom(pinch.z * (dist(e.touches) / pinch.d), pinch.cx, pinch.cy);
}, { passive: false });
board.addEventListener("touchend", (e) => { if (e.touches.length < 2) pinch = null; });
board.addEventListener("wheel", (e) => {
  if (!e.ctrlKey) return; // trackpad pinch arrives as ctrl + wheel
  e.preventDefault();
  const r = board.getBoundingClientRect();
  setZoom(zoom * Math.exp(-e.deltaY / 100), e.clientX - r.left, e.clientY - r.top);
}, { passive: false });

// ---------- print: opens the board full size in a new tab, ready to print (or save as PDF) ----------
$("print").addEventListener("click", () => {
  chrome.tabs.create({ url: chrome.runtime.getURL("print.html?board=" + encodeURIComponent(current.id)) });
});

// ---------- download pictures: one into a folder in Downloads, or all of them as one .zip ----------
// pictures from websites download from their link (as big as the website gave them);
// pictures from your computer download as the very file you dragged in
const cleanName = (t) => String(t).replace(/[\\/:*?"<>|~\u0000-\u001f]/g, " ").replace(/\s+/g, " ").replace(/^[\s.]+|[\s.]+$/g, "").slice(0, 80);
const EXT = { "image/jpeg": "jpg", "image/png": "png", "image/gif": "gif", "image/webp": "webp", "image/avif": "avif", "image/svg+xml": "svg", "image/bmp": "bmp" };
function fileNameFor(src, n) {
  const fallback = `${cleanName(nameOf(current)) || "board"} ${n + 1}`;
  if (src.startsWith("img:")) {
    const own = fileNames.get(src);
    if (own) return cleanName(own);
    src = srcOf(src);
  }
  if (src.startsWith("data:")) return `${fallback}.${EXT[src.slice(5, src.indexOf(";"))] || "png"}`;
  let base = "";
  try { base = decodeURIComponent(new URL(src).pathname.split("/").pop()); } catch { /* not a normal link */ }
  base = cleanName(base);
  if (!base) return fallback + ".jpg";
  return /\.(jpe?g|png|gif|webp|avif|svg|bmp)$/i.test(base) ? base : base + ".jpg";
}
const pics = () => current.items.filter((it) => it.type === "image");
function openDownloads() {
  $("dl-folder").value = cleanName(nameOf(current));
  $("dl-ask").checked = localStorage.getItem("dlAsk") === "1";
  $("dl-grid").innerHTML = pics().map((it, n) => `<button data-dl="${n}" title="download this one" class="dl-pic">${imgTag(it.src, "picture " + (n + 1))}</button>`).join("");
  $("dl-all").textContent = `download all (${pics().length}) as one .zip`;
  $("dl-note").hidden = true;
  $("dl-all").disabled = !pics().length;
  $("dl-none").hidden = !!pics().length;
  $("dl-sheet").hidden = false;
}
// file names for a list of pictures, numbering any that would clash
function namesFor(list) {
  const used = new Set();
  return list.map(([it, n]) => {
    let name = fileNameFor(it.src, n);
    for (let k = 2; used.has(name.toLowerCase()); k++) name = name.replace(/( \(\d+\))?(\.\w+)?$/, (m, _, ext = "") => ` (${k})${ext}`);
    used.add(name.toLowerCase());
    return name;
  });
}
const dlSettings = () => {
  const ask = $("dl-ask").checked;
  localStorage.setItem("dlAsk", ask ? "1" : "0");
  return { folder: cleanName($("dl-folder").value), ask };
};
async function downloadOne(it, n) {
  const { folder, ask } = dlSettings();
  const [name] = namesFor([[it, n]]);
  try {
    await chrome.downloads.download({ url: srcOf(it.src), filename: (folder ? folder + "/" : "") + name, saveAs: ask, conflictAction: "uniquify" });
  } catch (err) { console.warn("couldn't download", it.src, err); }
  $("dl-sheet").hidden = true;
}
// download all: fetch every picture, pack them into one .zip, save that (so Chrome asks once at most).
// reading pictures from websites needs Chrome's ok, asked for the first time only
async function downloadAll() {
  const { folder, ask } = dlSettings();
  const list = pics().map((it, n) => [it, n]);
  const names = namesFor(list);
  const btn = $("dl-all"), note = $("dl-note");
  btn.disabled = true;
  const files = [], failed = [];
  for (let i = 0; i < list.length; i++) {
    btn.textContent = `packing ${i + 1} of ${list.length}…`;
    const src = srcOf(list[i][0].src);
    try {
      const res = await fetch(src, { credentials: "omit" });
      if (!res.ok) throw new Error(res.status);
      files.push({ name: names[i], bytes: new Uint8Array(await res.arrayBuffer()) });
    } catch (err) { console.warn("couldn't get", src, err); failed.push(names[i]); }
  }
  if (files.length) {
    const url = URL.createObjectURL(makeZip(files));
    try {
      await chrome.downloads.download({ url, filename: (folder || cleanName(nameOf(current)) || "pinup") + ".zip", saveAs: ask, conflictAction: "uniquify" });
    } catch (err) { console.warn("couldn't save the zip", err); }
    setTimeout(() => URL.revokeObjectURL(url), 60000);
  }
  btn.disabled = false;
  btn.textContent = `download all (${list.length}) as one .zip`;
  if (failed.length) {
    note.textContent = files.length
      ? `${failed.length} picture${failed.length > 1 ? "s" : ""} couldn't be added (the website wouldn't share ${failed.length > 1 ? "them" : "it"}). Tap ${failed.length > 1 ? "them" : "it"} above to download on ${failed.length > 1 ? "their" : "its"} own.`
      : "Chrome didn't let Pinup read these pictures. Tap each one above to download it on its own.";
    note.hidden = false;
  } else $("dl-sheet").hidden = true;
}
$("download").addEventListener("click", openDownloads);
$("dl-sheet").addEventListener("click", (e) => {
  if (e.target === $("dl-sheet")) return ($("dl-sheet").hidden = true);
  const b = e.target.closest("[data-dl]");
  if (b) downloadOne(pics()[+b.dataset.dl], +b.dataset.dl);
});
$("dl-all").addEventListener("click", () => {
  const needsWeb = pics().some((it) => !srcOf(it.src).startsWith("data:"));
  if (!needsWeb) return downloadAll();
  // ask straight away, while it's still the click (Chrome only shows the question then).
  // even without the ok, pictures from sites that share them still go in
  chrome.permissions.request({ origins: ["<all_urls>"] }).catch(() => false).then(() => downloadAll());
});

// ---------- backup: every board and picture in one file, and bringing them back ----------
const BACKUP_APP = "Pinup";
function backupNote(text) { $("backup-note").textContent = text; $("backup-note").hidden = !text; }
$("backup").addEventListener("click", () => { backupNote(""); $("backup-sheet").hidden = false; });
$("backup-sheet").addEventListener("click", (e) => { if (e.target === $("backup-sheet")) $("backup-sheet").hidden = true; });
$("backup-save").addEventListener("click", async () => {
  const all = await chrome.storage.local.get(null);
  const data = all[KEY] || { home, boards };
  const images = {}, names = {};
  Object.entries(all).forEach(([k, v]) => {
    if (k.startsWith("img:")) images[k] = v;
    if (k.startsWith("name:img:")) names[k.slice(5)] = v;
  });
  const file = { app: BACKUP_APP, kind: "backup", version: 1, saved: new Date().toISOString(), data, images, names };
  const url = URL.createObjectURL(new Blob([JSON.stringify(file)], { type: "application/json" }));
  const day = new Date().toISOString().slice(0, 10);
  try {
    await chrome.downloads.download({ url, filename: `pinup backup ${day}.json`, saveAs: true, conflictAction: "uniquify" });
    backupNote(`backed up ${data.boards.length} board${data.boards.length === 1 ? "" : "s"}`);
  } catch (err) { console.warn("couldn't save the backup", err); backupNote("couldn't save the backup"); }
  setTimeout(() => URL.revokeObjectURL(url), 60000);
});
// restoring adds boards back; it never removes or changes a board you already have.
// a backup file could have been edited by anyone, so only the parts Pinup itself writes are taken from it,
// each checked for the right kind of value; everything else in the file is left behind.
const okItem = (it) => it && typeof it === "object" && ["image", "text"].includes(it.type) && [it.x, it.y, it.w].every(Number.isFinite);
const okId = (id) => typeof id === "string" && /^[A-Za-z0-9_-]{1,64}$/.test(id) && id !== "home";
function okBoard(b) { return b && typeof b === "object" && okId(b.id) && Array.isArray(b.items) && b.items.every(okItem); }
const numOr = (v, d) => (Number.isFinite(v) ? v : d);
const textOf = (v, max) => (typeof v === "string" ? v.slice(0, max) : "");
function cleanItem(it) {
  const out = { type: it.type, x: it.x, y: it.y, w: Math.max(1, it.w) };
  if (Number.isFinite(it.h) && it.h > 0) out.h = it.h;
  if (typeof it.group === "string") out.group = it.group.slice(0, 64);
  if (it.type === "image") {
    if (!okSrc(it.src)) return null;
    out.src = it.src;
    out.h ||= out.w;
    if (it.guess === true) out.guess = true;
  } else {
    out.text = textOf(it.text, 20000);
    if (Number.isFinite(it.fs)) out.fs = Math.min(400, Math.max(6, it.fs));
    if (typeof it.color === "string" && /^#[0-9a-f]{3,8}$/i.test(it.color)) out.color = it.color;
    if (it.font === "cursive") out.font = "cursive";
  }
  return out;
}
function cleanBoard(b) {
  const size = (v, d) => (Number.isFinite(v) && v >= 100 && v <= 10000 ? v : d);
  const out = {
    id: b.id,
    name: textOf(b.name, 200),
    pageW: size(b.pageW, A4.w),
    pageH: size(b.pageH, A4.h),
    pages: Math.min(100, Math.max(1, Math.floor(numOr(b.pages, 1)))),
    bg: typeof b.bg === "string" && Object.hasOwn(BGS, b.bg) ? b.bg : "cream",
    items: b.items.map(cleanItem).filter(Boolean),
  };
  if (Number.isFinite(b.created)) out.created = b.created;
  if (okSrc(b.cover)) out.cover = b.cover;
  return out;
}
$("backup-file").addEventListener("change", async (e) => {
  const f = e.target.files[0];
  e.target.value = "";
  if (!f) return;
  let file;
  try { file = JSON.parse(await f.text()); } catch { return backupNote("that isn't a Pinup backup"); }
  if (file?.app !== BACKUP_APP || file.kind !== "backup" || !Array.isArray(file.data?.boards) || !file.data.boards.every(okBoard)) return backupNote("that isn't a Pinup backup");
  const have = new Set(boards.map((b) => b.id));
  const add = file.data.boards.filter((b) => !have.has(b.id) && have.add(b.id)).map(cleanBoard); // (have.add also skips repeats inside the file)
  if (!add.length) return backupNote("you already have every board in that backup");
  // the pictures those boards use from your computer
  const pics = {};
  add.forEach((b) => [...b.items.map((it) => it.src), b.cover].forEach((k) => {
    if (typeof k === "string" && /^img:[a-z0-9]+$/i.test(k) && Object.hasOwn(file.images || {}, k) && typeof file.images[k] === "string" && file.images[k].startsWith("data:image/")) {
      pics[k] = file.images[k];
      if (typeof file.names?.[k] === "string") pics["name:" + k] = file.names[k].slice(0, 200);
    }
  }));
  // never write over a picture you already have (the backup's copy would replace it on your other boards too)
  const kept = await chrome.storage.local.get(Object.keys(pics).filter((k) => k.startsWith("img:")));
  Object.keys(kept).forEach((k) => { delete pics[k]; delete pics["name:" + k]; });
  try { await chrome.storage.local.set(pics); } catch (err) { console.warn("couldn't restore pictures", err); return backupNote("couldn't restore that backup"); }
  Object.entries(pics).forEach(([k, v]) => (k.startsWith("img:") ? localImgs.set(k, v) : fileNames.set(k.slice(5), v)));
  add.forEach((b) => boards.push(b));
  syncHome();
  save();
  if (current === home) render();
  backupNote(`brought back ${add.length} board${add.length === 1 ? "" : "s"}`);
});

// ---------- start ----------
// if boards change somewhere else (right-click "add to board"), show the change
chrome.storage.onChanged.addListener((changes, area) => {
  if (area !== "local") return;
  // a picture from your computer kept by another window
  Object.entries(changes).forEach(([k, c]) => k.startsWith("img:") && c.newValue && localImgs.set(k, c.newValue));
  if (!changes[KEY]) return;
  const next = changes[KEY].newValue;
  const json = next && stable(next);
  if (!next || mySaves.has(json)) return mySaves.delete(json);
  lastSaved = json;
  ({ home, boards } = next);
  homeDownward();
  const id = current?.id;
  current = id === "home" ? home : findBoard(id) || home;
  items = current.items;
  selected.clear();
  render();
});

load().then(() => openBoard(home));
