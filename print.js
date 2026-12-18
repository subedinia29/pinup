// Draws one board full size (scaled to the paper) and opens the print window.
// "Save as PDF" in that window is the way to keep a copy.

const KEY = "makeupBoards";
// board backgrounds: cream (the default, a touch warmer than Pinup itself so the page stands out), four pastels and a cork board
// (anything else, like my boards or older boards, stays plain cream)
const BGS = {
  cream: "#fdf5e6",
  pink: "#f9d5df",
  blue: "#d4e6f7",
  yellow: "#fbf0c4",
  green: "#d6efd8",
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
// sizes and places are numbers; anything else (say from an edited backup) counts as 0, so it can't slip into the page
const n = (v) => (Number.isFinite(+v) ? +v : 0);
let all = {};
const srcOf = (src) => (src && src.startsWith("img:") ? all[src] || "" : src); // pictures from your computer are kept under their own keys
const esc = (t) => String(t).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
function bounds(list) {
  const xs = list.map((it) => it.x), ys = list.map((it) => it.y);
  const x2 = list.map((it) => it.x + it.w), y2 = list.map((it) => it.y + (it.h || 30));
  return { x: Math.min(...xs), y: Math.min(...ys), w: Math.max(...x2) - Math.min(...xs), h: Math.max(...y2) - Math.min(...ys) };
}
// a board on "my boards" prints as its cover: its pictures zoomed out, with its name
function cover(b, size) {
  if (b.cover) return `<div class="cover"><img src="${esc(srcOf(b.cover))}" alt="" style="position:absolute;inset:0;width:100%;height:100%;object-fit:cover"><span class="cover-name">${esc(b.name || "untitled")}</span></div>`;
  const list = b.items.filter((it) => it.type !== "board");
  let inner = "";
  if (list.length) {
    const bb = bounds(list);
    const s = size / Math.max(bb.w, bb.h);
    const ox = (size - bb.w * s) / 2, oy = (size - bb.h * s) / 2;
    inner = list.map((it) =>
      it.type === "image"
        ? `<div style="left:${n(ox + (it.x - bb.x) * s)}px;top:${n(oy + (it.y - bb.y) * s)}px;width:${n(it.w * s)}px;height:${n(it.h * s)}px"><img src="${esc(srcOf(it.src))}" alt=""></div>`
        : `<div class="text${it.font === "cursive" ? " cursive" : ""}" style="left:${n(ox + (it.x - bb.x) * s)}px;top:${n(oy + (it.y - bb.y) * s)}px;width:${n(it.w)}px;${it.fs ? `font-size:${n(it.fs)}px;` : ""}${it.color ? `color:${esc(it.color)};` : ""}transform:scale(${n(s)});transform-origin:0 0">${esc(it.text)}</div>`,
    ).join("");
  }
  return `<div class="cover" style="background:${esc(bgCss(b.bg))}">${inner}<span class="cover-name">${esc(b.name || "untitled")}</span></div>`;
}

(async () => {
  all = await chrome.storage.local.get(null);
  const { home, boards } = all[KEY];
  const id = new URLSearchParams(location.search).get("board");
  const b = id === "home" ? home : boards.find((x) => x.id === id);
  if (!b) return (document.getElementById("note").textContent = "board not found");
  document.title = (b.name || "untitled") + " · print";
  document.getElementById("note").textContent = b.name || "untitled";
  // each page (of a board or of my boards) gets its own sheet
  const W = n(b.pageW) || 595, H = n(b.pageH) || 842, sheets = Math.min(100, Math.max(1, Math.floor(n(b.pages) || 1)));
  const items = b.items.map((it) => {
    const pos = `left:${n(it.x)}px;top:${n(it.y)}px;width:${n(it.w)}px;` + (it.type !== "text" ? `height:${n(it.h)}px;` : "");
    if (it.type === "image") return `<div style="${pos}"><img src="${esc(srcOf(it.src))}" alt=""></div>`;
    if (it.type === "board") { const inner = boards.find((x) => x.id === it.id); return inner ? `<div style="${pos}">${cover(inner, it.w)}</div>` : ""; }
    return `<div class="text${it.font === "cursive" ? " cursive" : ""}" style="${pos}${it.fs ? `font-size:${n(it.fs)}px;` : ""}${it.color ? `color:${esc(it.color)};` : ""}">${esc(it.text)}</div>`;
  }).join("");
  // an svg with a viewBox scales each page to fit the paper; every page shows its own slice of the board
  const total = H * sheets;
  document.getElementById("out").innerHTML = Array.from({ length: sheets }, (_, k) =>
    `<svg viewBox="0 ${k * H} ${W} ${H}" xmlns="http://www.w3.org/2000/svg"><foreignObject width="${W}" height="${total}">` +
    `<div xmlns="http://www.w3.org/1999/xhtml" class="sheet" style="width:${W}px;height:${total}px;background:${esc(bgCss(b.bg))}">${items}</div>` +
    `</foreignObject></svg>`).join("");
  // wide boards print sideways
  const style = document.createElement("style");
  style.textContent = `@page { size: ${W > H ? "landscape" : "portrait"}; }`;
  document.head.appendChild(style);
  // wait for the pictures (and the font), then print
  await document.fonts.ready;
  await Promise.all([...document.images].map((img) => (img.complete ? null : new Promise((r) => { img.onload = img.onerror = r; }))));
  window.print();
})();
document.getElementById("again").addEventListener("click", () => window.print());
