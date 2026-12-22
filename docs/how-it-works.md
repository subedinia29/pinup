# How Pinup works

Pinup is a Chrome extension that keeps picture boards open in the side panel, beside any website. It's plain JavaScript with no framework and no server: everything runs, and stays, in your browser.

## The pieces

```mermaid
flowchart LR
  user([You])
  subgraph chrome[Chrome]
    toolbar[Toolbar button]
    rclick["Right-click a picture:<br/>add to board"]
    subgraph ext[Pinup]
      bg["background.js<br/>opens the panel,<br/>right-click menu"]
      panel["sidepanel.html + sidepanel.js<br/>the boards app"]
      zip["zip.js<br/>packs pictures into a .zip"]
      print["print.html + print.js<br/>print page"]
    end
    store[("chrome.storage.local")]
    downloads[(Downloads folder)]
  end
  web[(Websites)]

  user --> toolbar --> bg -->|opens| panel
  user --> rclick --> bg -->|adds the picture's link| store
  user -->|drag, type, arrange| panel
  panel <-->|load and save| store
  store -.->|changes made elsewhere| panel
  panel -->|print| print
  store -->|board| print
  panel -->|download all| zip --> downloads
  panel -->|one picture, or a backup| downloads
  web -->|shows linked pictures| panel
```

The code is in `src/`. `manifest.json` ties the parts together: it names each one, the permissions and the security rules. `sidepanel.css` is built from `styles.src.css` with Tailwind.

## What's saved

```mermaid
flowchart TB
  key["makeupBoards"] --> home["home: the my boards screen"]
  key --> boards["boards: every board"]
  home --> cover["board cover: board id, x, y, w, h"]
  boards --> b["board: id, name, created,<br/>bg, pages, cover, items"]
  b --> img["picture: src, x, y, w, h"]
  b --> text["text: text, x, y, w, h,<br/>fs (size), color, font"]
  img -->|from a website| link["its https:// link"]
  img -->|from your computer| own["img:id<br/>full-quality copy"]
  own --- name["name:img:id<br/>the file's name"]
```

- Each picture from your computer has its own storage key, so saving a board stays quick. Copies no board uses are removed when the panel opens, once they're a day old.
- `makeupBoards` is the storage key from Pinup's first version. Renaming it would make existing boards disappear, so it stays.

## How a board is drawn

1. A board is one or more A4 pages, 595 × 842 points each. Positions are saved in those units, never in screen pixels.
2. The panel scales the page to fit its width and height, and refits whenever the panel changes size.
3. The print page draws the same items in an SVG for each page, so paper matches the screen.
4. Every change saves straight away. Undo and redo keep up to 100 snapshots of the open board.

## Security rules

- Only `http(s)://`, `data:image/` and Pinup's own `img:` picture links are kept.
- Board names and text are shown as text, never as HTML.
- A restored backup is rebuilt from checked fields. It never replaces a board or picture you already have.
- Pinup's pages can only run the scripts that ship with it (the content security policy in `manifest.json`).
- Reading pictures from websites is an optional permission. Chrome asks the first time you use "download all".
