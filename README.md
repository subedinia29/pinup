# Pinup

A free vision board that stays open beside any website, made for visual thinkers. Drag in pictures, add words and arrange them, with no tab switching.

![A Pinup board called "tokyo trip" open in the side panel beside a website](docs/pinup.png)

## Why I built it

I gather pictures before I start almost anything: a trip, a website, a school project. That used to mean copying them into another tab, or saving them to boards I couldn't see while I browsed, and losing focus along the way. Pinup keeps one board in a fixed panel right beside the page.

It has a single goal, so a big part of the work was leaving things out. I chose icons over most text buttons and cut features that distracted from the board.

- **Live on the Chrome Web Store**
- **Private:** no account and no server. Boards stay in your own browser.
- **Built with:** JavaScript, Tailwind CSS and the Chrome Extensions API. I designed it and directed Claude Code to build it.

This folder is the whole extension. [How Pinup works](docs/how-it-works.md) explains the code.

## Try it in Chrome

1. Open Chrome and go to `chrome://extensions`.
2. Turn on **Developer mode** (switch in the top right).
3. Click **Load unpacked** and choose this folder.
4. Click the puzzle-piece icon in Chrome's toolbar and pin **Pinup** so its button stays visible.
5. Click the Pinup button. Your boards open in the side panel.

After you change a file, go back to `chrome://extensions` and press the ↻ reload button on the extension's card.

## Using it

- The panel opens on **my boards**. The first time it's empty: tap **+ create a board**, name it, and you're inside a blank board.
- **+ new board** (top right of my boards) makes another. Every board sits on my boards as its cover. Tap one to go inside, "← back" to come out.
- Tap the × on a board's corner to delete it (it asks first). **arrange** lets you move boards around on my boards.
- A new or empty board opens unlocked, ready to fill.
- **edit board** unlocks a board: drag, resize (corner circle), × to remove, + text, background, undo/redo.
- Every board starts as one portrait A4 page. The **+ add page** button under the last page adds another A4 page below; scroll down to it. Each page has a × on its dashed line to remove it. Print puts each page on its own sheet.
  Tap things to select them, then use the bar at the bottom: row, grid, stack, group, to front/back, move to…, copy to…. On my boards, select boards in arrange to duplicate them. Select one board to give it a cover picture (one of its own pictures or one from your computer). The grid button in arrange lines every board back up at the same size. When text is selected, A− and A+ make it smaller or bigger, the color dot changes its color and the cursive Aa button switches it to Great Vibes (bundled, Open Font License).
- **Drag a picture** from any web page, or a picture file from your computer, onto an open board and it lands where you drop it.
- **+ text** adds words you can type into, move and resize.
- **print** opens the board full size in a new tab with the print window. Choose **Save as PDF** there to keep a copy.
- **download** (arrow next to print) lets you tap one picture to download it into a folder inside Downloads named after the board, or **download all** as one .zip. The first time, Chrome asks to let Pinup read pictures from websites (an optional permission) so it can pack them; pictures it can't get are listed so you can tap them one by one. Tick **ask me where to save** to pick a place.
- **Right-click a picture** → **add to board** → pick a board (or **+ new board**). It lands in the middle of that board.

## Good to know

- Boards are kept in this Chrome on this computer (`chrome.storage.local`). Removing the extension deletes them.
- Boards save as you go, so they're exactly as you left them next time.
- Pictures from your computer are kept as a full-quality copy. Pictures from websites are kept as links, so a picture disappears from your board if the website deletes or moves it. A few sites block their pictures from showing anywhere else.
- Fonts (DM Sans, Fraunces and Great Vibes, all SIL Open Font License) are inside the extension in `fonts/`, so nothing loads from the web.

## Files

| file | what it does |
| --- | --- |
| `manifest.json` | tells Chrome what the extension is and what it may use (side panel, storage, right-click menu) |
| `src/background.js` | opens the side panel from the toolbar button; the right-click "add to board" menu |
| `src/sidepanel.html` / `src/sidepanel.js` | the boards app shown in the side panel |
| `src/sidepanel.css` | the built styles (made from `src/styles.src.css`) |
| `src/print.html` / `src/print.js` | the print page |
| `src/zip.js` | makes the .zip for download all |
| `src/styles.src.css` | the style source: Tailwind plus the app's colours and the board styles |
| `icons/` | the Pinup icons (`pinup.svg` is the source) |
| `fonts/` | DM Sans, Fraunces and Great Vibes, with their licences |
| `package.json` | only needed to rebuild the styles or make a zip |

## Changing styles

`src/sidepanel.css` is already built, so the extension works as it is. If you add or change Tailwind classes:

```bash
npm install
```

```bash
npm run build:css
```

## Making a zip

```bash
npm run zip
```
