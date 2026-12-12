# Move Photos 4.0 — VK Mini App for Photo Management

![Move Photos 4.0 Logo](doc/publishing/icon_150.png)

Modern VK Mini App built with React 19, TypeScript, VKUI, and VK Bridge for organizing personal and community photo albums on VK (`vk.ru`).

### Features
* **Mass Move Photos:** Move selected photos or entire albums (including from **Saved Photos** and **Wall**), pick or switch destinations directly from the persistent bottom bar (with album search, recent destinations, overflow warnings, and inline private album creation), and browse large albums in 500-photo pages with anchored top controls and two-way scroll bookmarking.
* **Community Albums:** Manage albums for any VK community where you are an administrator, editor, or moderator.
* **Filter, Sort & Server Reorder:** Filter by description, date range, likes, or comments; sort by date, likes, comments, random shuffle, or reverse order; persist the new order back to VK by selecting the same regular album in **From** and **To**.
* **Duplicate Image Search:** Perceptual 2D `dHash` clustering (`0%–8%`, default `2%`) across a single album or all albums, instant threshold re-clustering from cached hashes, and a drag-and-drop **Smart Select Keep Rules** builder (with Older/Newer date toggle and automatic persistence).
* **Export Albums:** Download selected photos as a ZIP archive (max-quality images + `index.html` + `metadata.json`) on desktop, with an automatic standalone HTML gallery fallback in restricted mobile WebViews.
* **Resumable Tasks & Batch Undo:** Pause, resume, or abort long operations with IndexedDB checkpoints, and undo the last 10 batch Move or Reorder operations in one click.
* **Bilingual UI:** Russian and English interface with built-in Help modal and fullscreen Lightbox (`Space` to toggle selection, zoom, slideshow, original photo link).

### Links
* **VK Mini App (4.0):** https://vk.ru/app54291183
* **Legacy App (3.x, 650K installs):** https://vk.ru/movephotos3
* **User Guide:** [Русский](doc/user_guide_ru.md) · [English](doc/user_guide_en.md)

### Development
```bash
npm install
npm run dev        # Local development with Mock VK Bridge
npm run typecheck  # TypeScript strict checks
npm run lint       # ESLint
npm test           # Vitest unit & integration tests
npm run build        # Production build to build/
npm run deploy       # Deploy to VK hosting (dev version only by default)
npm run deploy:prod  # Deploy to VK hosting (both dev and production)
```

### Preview

![Move Photos 4.0](doc/publishing/snippet_1120x630.png)

### MIT License
