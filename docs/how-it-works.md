# How Pinup works

GitHub draws these diagrams when you open this file on github.com.

## The pieces

```mermaid
flowchart LR
  user([You])
  subgraph chrome[Chrome]
    toolbar[Toolbar button]
    rclick["Right-click a picture: add to board"]
    subgraph ext[Pinup extension]
      manifest[manifest.json<br/>permissions + security rules]
      bg[background.js<br/>opens the panel,<br/>right-click menu]
      panel[sidepanel.html + sidepanel.js<br/>the boards app]
      css[sidepanel.css<br/>built from styles.src.css]
      zip[zip.js<br/>makes the .zip]
      print[print.html + print.js<br/>print page]
    end
    store[("chrome.storage.local<br/>makeupBoards = boards<br/>img:id = your picture files")]
    downloads[(Downloads folder)]
  end
  web[(Websites<br/>picture links)]

  user --> toolbar --> bg -->|opens| panel
  user --> rclick --> bg -->|adds picture link| store
  user -->|drag, type, arrange| panel
  panel <-->|load + save| store
  store -.->|change seen| panel
  panel -->|print button| print
  print -->|reads board| store
  panel --> zip --> downloads
  panel -->|download, backup| downloads
  panel -->|shows pictures from| web
  css --> panel
```

## What's saved

```mermaid
flowchart TB
  key["makeupBoards"] --> home["home: my boards<br/>(covers of each board)"]
  key --> boards["boards: list"]
  boards --> b["one board<br/>id, name, created, bg, pages, cover"]
  b --> items["items"]
  items --> img["picture: src, x, y, w, h"]
  items --> text["text: text, x, y, w, fs, color, font"]
  img -->|web picture| link["https://... link"]
  img -->|your file| own["img:id key<br/>(full-quality copy,<br/>name:img:id = file name)"]
```

Never rename `makeupBoards`: that's where everyone's boards live.

## Inside sidepanel.js (top to bottom)

```mermaid
flowchart TB
  data[data: load, save, tidy old boards] --> pics[pictures from your computer]
  pics --> boardsec[boards + my boards grid]
  boardsec --> drop[drag pictures in<br/>only http/https and data:image links]
  drop --> undo[undo / redo]
  undo --> render[draw the board]
  render --> select[select, move, resize, tidy, group, layers]
  select --> send[move/copy, pages, duplicate, cover, background, zoom]
  send --> out[print + download]
  out --> backup[backup + restore<br/>restore checks every field]
  backup --> start[start: load, then open my boards]
```

## Safety rules in the code

- Only `http(s)://`, `data:image/` and Pinup's own `img:` picture links are kept.
- Text from boards (names, words) goes on screen as text, never as HTML.
- A restored backup is rebuilt from checked fields only, and never replaces a picture you have.
- `manifest.json` sets strict page rules: Pinup's pages run only Pinup's own scripts.
- Reading pictures from all websites is optional, and Chrome asks first (only for "download all").
