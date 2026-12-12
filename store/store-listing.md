# Pinup: Chrome Web Store listing

Everything to paste into the developer dashboard. The files sit in this folder.

## Package

- Upload: `pinup-1.0.0.zip` (version 1.0.0)

## Store listing tab

- **Name:** Pinup (from the manifest)
- **Summary** (from the manifest, 118 characters): A moodboard beside any website: drag in pictures from the web or your computer, add text, arrange, print and download.
- **Description:**

  Make aesthetic vision boards, right beside any website.

  A list of goals is easy to forget. A board of pictures is something you'll want to look at. Pinup keeps your boards open in Chrome's side panel, so you can collect pictures while you browse.

  Drag pictures straight in from the page you're on, or from your computer, or right-click any picture to add it to a board. Make as many boards as you like: a trip, a dream room, a new year, an outfit or a makeup look.

  • Add words, including a pretty cursive font, then move, resize and layer everything
  • Drag a box to select a few things and line them up in a row, grid or stack
  • Zoom in for detail
  • Pastel pink, blue, yellow or green backgrounds, or a cork board
  • Boards are A4 pages: add more pages and scroll down, and each prints just the way it looks
  • Download one picture, or all of a board's pictures as one .zip
  • Back up every board into one file, and restore it on any computer
  • Boards save as you go and stay on your computer

  No account, no ads, and nothing is sent anywhere.

- **Category:** Productivity (Workflow & Planning), or Tools if you prefer
- **Language:** English
- **Store icon:** `icon-128.png`, which is also inside the zip
- **Screenshots (1280×800):** `screenshot-1.png` to `screenshot-5.png`, in that order. The photos in them are free Unsplash photos (see `photos/CREDITS.md`).
- **Promo video (optional):** upload `video/pinup-demo.mp4` to YouTube (unlisted is fine) and paste its link.
- **Small promo tile (440×280):** `promo-small-440x280.png`

## Privacy tab

- **Single purpose:** Pinup is a moodboard in Chrome's side panel: you collect pictures from websites or your computer onto boards, add text, arrange them, and print or download them.

- **Permission justifications:**
  - **sidePanel:** Pinup's boards are shown in Chrome's side panel, so they stay open beside whatever website you're browsing.
  - **storage:** Saves your boards (names, backgrounds, picture links, text and layout) on your computer so they're there next time.
  - **unlimitedStorage:** Pictures dragged in from your computer are kept at full quality on your computer, which can go past the default storage limit.
  - **contextMenus:** Adds "add to board" when you right-click a picture on a website, so you can send it to one of your boards.
  - **downloads:** Saves a board's pictures into a folder in Downloads when you press download, and saves a backup file of your boards when you ask for one.
  - **Host permission `<all_urls>` (optional, asked only when needed):** When you press "download all", Pinup reads the pictures on your board from the websites they came from so it can pack them into one .zip file. Chrome asks you first, and Pinup reads nothing else.

- **Remote code:** No, I am not using remote code. Everything, including the fonts, is inside the package.

- **Data usage:** tick none of the data types. Pinup doesn't collect or send any user data.
  Then tick all three statements: no selling to third parties, no use unrelated to the item's single purpose, and no use for creditworthiness or lending.

- **Privacy policy URL:** the public link to the "Pinup privacy policy" page. Open it on claude.ai, use Share to make the link public, then paste that link here.

## Distribution tab

- Free, all regions (or choose your own)
