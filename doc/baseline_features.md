# MovePhotosVk — Baseline Feature List & Technical Requirements

> **Purpose:** This document captures the complete functional baseline of the existing **MovePhotosVk ("Перенос Фото 3.8")** VK Mini App—extracted from [wikiHelpBkUp.txt](./wikiHelpBkUp.txt), [TODOs.txt](./TODOs.txt), and the current source code—together with the technical and non-functional requirements to guide the upcoming major refactoring.

---

## 1. Product Overview

**MovePhotosVk** is a VK Mini App (`app_id: 54291183`, deployed via `vk-miniapps-deploy` static hosting) that enables VK.ru users and community administrators/editors/moderators to organize photo albums at scale: mass-moving photos between albums, sorting and persisting album photo order, detecting and cleaning up duplicate images, and exporting album photos.

- **Primary language:** Russian (UI strings, help docs, dialogs).
- **Current architecture:** Static HTML (`source/albumManager3.html`, `source/SaveAlbum.html`) + vanilla ES5/jQuery + jQuery UI + VK Bridge (`@vkontakte/vk-bridge`) + custom shell minification script (`scripts/build.sh`).
- **Hosting configuration:** `vk-hosting-config.json` serves `build/albumManager3.html` across `web`, `mobile`, and `mvk` endpoints.

---

## 2. Functional Features & User Scenarios (Current Baseline)

Each feature is assigned a baseline ID (`F-xx`) for traceability into the refactored requirements specification.

### F-01: App Launch, Authentication & Platform Lifecycle
- **Launch context:** Reads `vk_user_id` from URL launch parameters (`albumManager.js`).
- **VK Bridge init:** Initializes VK Mini Apps bridge via `VKWebAppInit`.
- **Authorization:** Requests a user access token via `VKWebAppGetAuthToken` (`scope: "status,photos"`). *(Note: see Technical Audit in Section 6 regarding `groups` scope and permission edge cases.)*
- **Error handling on startup:** Displays fatal error banner and disables UI controls if VK Bridge init, auth token retrieval, initial groups fetch, or initial albums fetch fails.

### F-02: Owner Context Selection (Personal Profile & Communities)
- **Personal context:** Defaults to `"Мои альбомы"` (`owner_id = vk_user_id`).
- **Community context:** Fetches communities where the user has `admin`, `editor`, or `moderator` privileges (`groups.get` with `filter: "moder"`, `extended: 1`, `count: 500`).
  - Filters out `deactivated` communities.
  - Decodes HTML entities, truncates names to 40 characters, and sorts alphabetically (case-insensitive).
- **Same-owner constraint:** Destination owner selector (`Куда`) is read-only and automatically synchronized with the source owner (`Откуда`), because VK API (`photos.move`) only supports moving photos within the same user or within the same community.
- **Session caching:** Loaded album lists are cached in memory per `owner_id` (`albumsCache`).

### F-03: Album Listing, Service Album Rules & Album Creation
- **Source album dropdown (`Откуда`):**
  - Hardcoded virtual entries: `"Альбом не выбран"` (`not selected`) and `"Найденные дубликаты"` (`duplicates`).
  - Fetches albums via `photos.getAlbums` (`need_system: 1`).
  - Places allowed service albums at the top of the list, followed by regular albums sorted alphabetically (40-char truncation).
  - **Service album filtering rules:**
    - Tagged photos album (`-9000`) is always hidden.
    - User Profile photos (`-6`) is hidden for personal accounts (allowed for communities).
    - Saved photos (`-15`) and Wall photos (`-7`) are allowed as sources.
  - Displays total photo count of the selected source album (`Form1_SrcAlbumSize`).
  - Displays an informational tip (up to 3 times via cookie) when selecting `"Сохранённые фотографии"` (`-15`), warning that moved photos cannot be returned to this service album.
- **Destination album dropdown (`Куда`):**
  - Hardcoded entries: `"Альбом не выбран"` (`not selected`) and `"Сохранить"` (`save` — local export).
  - Allows regular albums plus User Wall (`-7`); excludes all other service albums (`id < 0`, e.g., Saved, Profile, Tagged).
  - Live-queries destination album photo count (`photos.get` with `count: 0`) on selection to display size (`Form1_DstAlbumSize`) and enforce the 10,000-photo overflow check.
- **Context-sensitive primary action button (`Form1_goBtn`):**
  - `"Переместить"` — destination is a different album.
  - `"Переупорядочить"` — destination album equals source album.
  - `"Сохранить"` — destination is `"Сохранить"`.
  - `"Отмена"` — active while a long-running task is executing.
- **Create new album (`создать` + `#createAlbumDialog`):**
  - Modal form with required **Title** (non-empty trimmed) and optional **Description**.
  - Calls `photos.createAlbum` with `privacy_view: "only_me"`, `upload_by_admins_only: 1`, `comments_disabled: 1` (passes `group_id` for communities).
  - Displays note explaining that newly created albums are private by default and privacy can be edited in VK.
  - Immediately adds the new album to cache, both source and destination dropdowns, and auto-selects it as the destination album.

### F-04: Photo Browsing, Pagination & Thumbnail Grid
- **Pagination:**
  - Splits large albums into pages of **500 photos** (`PhotosPerPage = 500`), fetched via `photos.get` in chunks of **200** (`GetPhotosChunksSz = 200`).
  - Displays `current/total` page indicator (or `-/-`) with Previous (`<`) and Next (`>`) buttons.
  - Supports **press-and-hold rapid paging** (1400ms initial delay, 350ms repeat interval) with a 700ms debounce before fetching the landed page.
  - Caches loaded pages in memory (`albumData.pages[page]`).
  - **Dirty state & manual refresh (`обновить`):** After moving a subset of photos from a page, remaining thumbnails stay in place and the page is marked `dirty`, enabling the `"обновить"` button; if all photos on the page are moved, the page reloads automatically.
- **Thumbnail grid (`ThumbsViewer`):**
  - Displays thumbnails in a scrollable grid (currently fixed `185×127px`, 4×4 = 16 visible photos in a `690px`-tall desktop container).
  - Batched DOM insertion (25 thumbnails every 40ms) to avoid blocking the UI thread.
  - Progressive throttled image loading queue (100ms base delay, linear slowdown above concurrency threshold, up to 3 retries on image load error).
  - Picks optimal thumbnail size from VK `sizes` array with preference order `['p', 'o', 'm', 's']` (fallback: `logo150.png`).
  - **Per-thumbnail overlays & affordances:**
    - Like count badge (`❤ N`) in top-left corner.
    - Zoom icon (`🔍`) in top-right corner to open lightbox viewer.
    - Hover tooltip showing truncated photo description (up to 100 chars).
    - Red border highlight when selected.

### F-05: Photo Selection Workflows
- **Single toggle:** Click/tap any thumbnail to select or deselect it.
- **Selection counter:** Displays `selected/total` on the current page, or `* / *` when full-album selection is active.
- **`все` (All):**
  - In regular/service albums: toggles **Entire Album Selection** (`allSelected`). Highlights button, visually selects all current-page thumbnails, disables individual selection, pagination, sorting, and duplicate search until toggled off, and switches Move to server-side full-album move (`moveAllPhotos`).
  - In `"Найденные дубликаты"`: smart toggle — selects **all duplicates except the first photo in every duplicate group** (so one copy is kept); clicking again deselects all.
- **`страница` (Page):** Toggles selection of all photos on the current 500-photo page (selects all unless all are already selected, in which case deselects all). Disabled in Duplicates view.
- **`текущие` (Visible):** Toggles selection of only the thumbnails currently visible within the scroll viewport (~16 photos on desktop). Disabled in Duplicates view.
- **In-viewer selection:** Toggle selection for the currently viewed photo inside the lightbox via checkbox button or `Space` hotkey.
- **Planned enhancement (from `TODOs.txt`):** `Shift+Click` range selection.

### F-06: Full-Size Photo Viewer & Slideshow
- Triggered via thumbnail zoom icon (`Highslide JS` in legacy app).
- Loads high-resolution image (`sizes` preference `['y', 'x']`).
- **Viewer chrome & metadata:**
  - Header: `Фото X/Y: ❤ likes, 💬 comments, 📢 reposts`, selection checkbox overlay, and close button.
  - Caption: album title, upload timestamp (`YYYY.MM.DD HH:MM:SS`), link to open original VK photo (`vk.com/photo<owner>_<id>`), and full photo description.
- **Controls & hotkeys:**
  - Next / Previous (`→` / `←` arrows and on-screen buttons).
  - Auto-slideshow Play / Pause (5-second interval).
  - Full-size expand toggle.
  - `Space` to toggle photo selection; `Esc` to close.

### F-07: Client-Side Sorting, Date Grouping & Server-Side Reordering
- **Sorting criteria (`Form1_ThumbSortRule`):**
  1. `по порядку` (`byOrder`) — original VK album order.
  2. `по дате` (`byDate`) — upload/creation timestamp ascending; renders **visual date-divider tiles (`YYYY.MM.DD`)** grouping photos by calendar day.
  3. `по лайкам` (`byLikes`) — likes count descending.
  4. `по комментариям` (`byCommentsCnt`) — comments count descending.
  5. `перемешать` (`byRandom`) — Fisher-Yates random shuffle.
- **Reverse order checkbox (`Обратный порядок`):**
  - Reverses display and reorder direction (passed as `rev` to VK API when unsorted, or reverses cached sorted array).
  - Defaults to checked (`true`) for `"Сохранённые фотографии"` (`-15`) and persists user choice in cookie `RevSortChecked-saved`.
- **Full-album fetch for sorting:** Selecting any non-default sort rule downloads all photos in the album (with progress bar) into memory (`albumPhotosCache`) before sorting and paginating locally.
- **Persist order to VK (`Переупорядочить`):**
  - Available when Source Album == Destination Album.
  - Skips with informational note if sort order is unchanged or album has `< 2` photos.
  - Calls VKScript `execute` (`reorderPhotoList`) invoking `API.photos.reorderPhotos` in batches of **25 photos**, chaining the `after` photo ID across batches.
  - Displays progress bar, supports cancellation (`Отмена`), and reloads the album upon completion.

### F-08: Mass Photo Moving
- **Album capacity validation:** Checks `photosToMove + destinationAlbumSize <= 10,000` (`MaxAlbumPhotos`) before starting; shows warning on overflow.
- **Mode A — Move Selected Photos (`doMovePhotosFast`):**
  - Sends batches of **25 photo IDs** per VKScript `execute` call (`movePhotoList` running `API.photos.move` in a loop).
  - Updates progress bar per moved photo, removes moved thumbnails from DOM immediately, and updates local caches.
  - In Duplicates view, automatically removes any duplicate group that drops below 2 remaining images.
  - **Partial failure handling:** Continues remaining batches if at least 1 photo in a batch succeeded and warns the user at the end; aborts immediately if an entire batch fails (0 moved).
  - Supports cancellation (`Отмена`).
- **Mode B — Move Entire Album (`doMovePhotosAll`):**
  - Triggered when `все` (`allSelected`) is active.
  - Sends VKScript `execute` calls (`moveAllPhotos`) that fetch up to **24 photos** (`photos.get`) and move them (`photos.move`) inside a single `execute` call (respecting VK's 25-method-call `execute` ceiling).
  - Tracks `skipCnt` offset for unmovable photos (`err_cnt`) to avoid infinite retries on failing items.
  - Supports cancellation (`Отмена`) and reloads the source album upon completion.

### F-09: Duplicate Image Search & Cleanup Workflow
- **Search scope:**
  - If a source album is selected: scans only that album.
  - If no source album is selected: scans **all user/group regular albums + Saved (`saved`)** (note: Wall and Profile are currently skipped via `noWallProfile = true`).
- **Multi-stage pipeline:**
  1. **Metadata collection:** Fetches total photo count (for progress bar) and all photo records in chunks of 200 (`noExtended: true` for speed). Filters out broken entries without small image URLs (`s`, `m`, `o`, `p`).
  2. **URL filename deduplication (`findDuplicatesByUrl`):** Extracts filename from thumbnail URL and groups identical filenames.
  3. **Perceptual hash deduplication (`ImgPercHash` / `simi.js`):**
     - Concurrently downloads small thumbnails (`crossOrigin: "Anonymous"`, throttled queue, up to 2 retries, cancellable via `Отмена`).
     - Draws each image onto a `16×16` canvas, desaturates to grayscale, computes average pixel brightness, and builds a 256-bit hex hash (aHash).
     - Groups exact hash matches (`==`). *(Note: `simi.js` implements Hamming distance with threshold `0.13`, but `albumManager.js` currently compares exact hash string equality only.)*
  4. **Merge results:** Unions URL-based and perceptual-hash duplicate groups (merging intersecting groups) so images that failed CORS/network download can still be matched by URL while re-uploaded/re-compressed copies are matched visually.
  5. **Metadata enrichment:** Calls `photos.getById` (chunks of 200) to retrieve extended metadata (likes, comments, reposts, sizes, descriptions) for matched duplicates, sorted by `album_id` within each group.
- **Duplicates presentation & cleanup:**
  - Switches source album to `"Найденные дубликаты"`, rendering duplicate groups in alternating-shaded list rows.
  - Each item displays: thumbnail (selectable & zoomable), album title, likes/comments/reposts counts, upload date, maximum resolution (`WxH`), and description (up to 200 chars).
  - Recommended cleanup workflow: create a temporary album (e.g., `"Дубликаты"`), click `все` (auto-selects all-but-first in each group) or select manually, click `Переместить`, then delete the temporary album via VK's native UI.
  - Displays summary notification with total duplicate groups and images found.

### F-10: Local Album Export / Save (`Сохранить`)
- Triggered when destination is `"Сохранить"` and user clicks `Сохранить`.
- Opens a new popup window (`SaveAlbum.html`) and appends selected photos sequentially (100ms delay per photo) at maximum available resolution (`getVkImgMaxSizeSrc`) with index number, upload date, and description.
- User saves the rendered HTML page and image assets via browser `Ctrl+S`.
- **Current limitations:**
  - Limited to the current 500-photo page (shows notice if `allSelected` on multi-page album).
  - Requires desktop Chrome/Firefox; fails under popup blockers and is **broken in mobile VK WebViews**.

### F-11: Onboarding, Notifications, Feedback & Support
- **Status & alert banners:** Error box (`GlobalErrorBox`, 6s auto-hide or persistent on fatal errors), Warning box (6s auto-hide), Info/Note box (`NoteBox`, persistent during active tasks or 10s/30s auto-hide), all manually dismissible.
- **Progress indicators:** Full-screen spinner (`spin.js`) + linear progress bar (`jQuery UI progressbar`).
- **Onboarding & engagement dialogs (persisted via VK `storage`):**
  - First-run `"Добро Пожаловать!"` dialog (`isWelcomed3`) linking to Help page.
  - Post-task `"Оцените приложение"` dialog (`isRated3`), blinking the footer VK Like widget.
- **Footer & Help:** Author attribution (`vk.com/id105876`), VK Like widget, Help wiki link (`vk.com/pages?oid=-45558877&p=MovePhotosHelp`), and support community (`vk.com/club45558877`).

### F-12: Unused / Legacy Shared Code (Exclude from Migration)
The repository contains utilities inherited from a shared codebase across other VK apps by the same author (e.g., "Photo Rating") that are **not used** by MovePhotosVk and should **not** be migrated unless explicitly added to future scope:
- `vkApiWrapper.js`: `wallPost`, `queryAllRatedPhotos`, `queryFriends`, `queryUser`, `queryGroup`, `movePhoto` (single), `copyPhoto`, `resolveScreenName`, `getUploadServer`, `saveUploadPhotos`, `resizeAppWindow`.
- `vkAppUtils.js`: `filterFriendList`, `imageToBlob`, `queryAlbumsInfo`, `resolveUidGid`, `validateApp`, `isSubscribedToMe`.
- `albumManager.js`: `showSubscribeTooltip` (commented out, references deprecated `VK.Widgets.Subscribe`).
- Files: `source/js/canvas-to-blob.js` (not even loaded in HTML), `source/redirectToProd.html` (old beta deactivation page).

---

## 3. VK Platform & API Integration Inventory

### Active VK Bridge Events
| Bridge Event | Usage | Notes for Refactoring |
|---|---|---|
| `VKWebAppInit` | App initialization | Required on startup |
| `VKWebAppGetAuthToken` | Request `access_token` (`scope: "status,photos"`) | Verify whether `groups` scope is required for private/closed group moderation; handle token refresh on error `5` |
| `VKWebAppCallAPIMethod` | All VK API calls (`v: "5.199"`) | Keep API version centralized and up to date |
| *(Recommended additions)* | `VKWebAppUpdateConfig`, `VKWebAppStorageGet/Set`, `VKWebAppAddToFavorites`, `VKWebAppShare`, `VKWebAppRecommend`, `VKWebAppOpenLink` | Replace cookies, `storage.*` API calls where appropriate, and legacy OpenAPI widgets |

### Active VK API Methods
| VK API Method | Batching / Parameters | Platform Constraints |
|---|---|---|
| `groups.get` | `filter: "moder"`, `extended: 1`, `count: 500` | Paginate if user moderates >500 groups |
| `photos.getAlbums` | `owner_id`, `need_system: 1` | Check bug: `album_ids: -7` currently passed when `ownerId < 0` |
| `photos.get` | Chunks of 200 (`extended`, `photo_sizes`, `rev`); `count: 0` for size check | Max 1000 per call (200 used safely) |
| `photos.getAll` | Chunks of 200 (`no_service_albums: 1`) | Used for cross-album duplicate scan |
| `photos.getById` | Chunks of 200 (`owner_id_photo_id` list) | Used to enrich duplicate search results |
| `photos.createAlbum` | `privacy_view: "only_me"`, `upload_by_admins_only: 1`, `comments_disabled: 1` | Album count limits per user/group |
| `execute` (`movePhotoList`) | Up to 25× `API.photos.move` | Max 25 API calls per `execute`; max 10,000 photos per album; cannot move back into `-15` (Saved) |
| `execute` (`moveAllPhotos`) | 1× `API.photos.get(count: 24)` + up to 24× `API.photos.move` | Same `execute` & album limits |
| `execute` (`reorderPhotoList`) | Up to 25× `API.photos.reorderPhotos` | Chained via `after` photo ID |
| `storage.get` / `storage.set` | Onboarding/rating flags | Can migrate to VK Bridge `VKWebAppStorageGet`/`Set` (up to 1000 keys, 4KB/value) |

---

## 4. Legacy Dependencies Audit & Redesign Recommendations

| Current Dependency | Current Role | Pain Points | Recommended Migration / Redesign |
|---|---|---|---|
| **jQuery & jQuery UI** (`jquery.min.js`, `jquery-ui.min.js`, CSS, icon sprites) | DOM manipulation, deferreds, buttons, dialogs, progress bar | Obsolete, heavy, non-responsive, desktop-only styling, clashes with VK look & feel | Replace with **React + TypeScript + `@vkontakte/vkui`** (see TR-01) |
| **Highslide JS** (`highslide-full.packed.js`, `highslide.config.js`, `highslide.css`, `graphics/`) | Full-size photo lightbox & slideshow with inline selection checkbox | Unmaintained, fixed `800×600` desktop box, poor touch/mobile support, inline string `onclick` handlers | Replace with responsive, touch-first lightbox (e.g., **PhotoSwipe** or **Yet Another React Lightbox** or custom VKUI modal gallery) supporting pinch-zoom, swipe, keyboard (`Space`/`Esc`/arrows), slideshow, metadata drawer, and selection toggle |
| **spin.js** | Full-screen loading spinner | Unnecessary extra JS dependency | Replace with VKUI `<ScreenSpinner />` / `<Spinner />` |
| **simi.js** (`ImgPercHash`) | 16×16 grayscale average perceptual hash for duplicate search | Runs on main thread (UI jank), exact-match-only usage, no Web Worker offloading | Rewrite in TypeScript inside a **Web Worker** using `OffscreenCanvas`/`createImageBitmap` (with main-thread fallback); optionally expose similarity sensitivity (exact vs. Hamming threshold) |
| **load-image.js** & **canvas-to-blob.js** | CORS image loading for hashing (`canvas-to-blob.js` unused) | Legacy polyfills for old browsers | Replace with native `fetch` + `createImageBitmap` / `HTMLImageElement` + `canvas.toBlob` |
| **HackTimer** (`HackTimer.min.js`, `HackTimerWorker.min.js`) | Monkey-patches `setTimeout`/`setInterval` via Web Worker to bypass background-tab throttling | Global monkey-patching is fragile and incompatible with strict CSP / modern bundlers | Move task scheduler & rate-limiter timers into a dedicated **Web Worker** (see TR-07) |
| **RateLimit** (inline in `utils.js`) | Simple 3 req/sec API throttling | No VK error `6` backoff, no pause/resume/cancel, no priority queue | Replace with custom TypeScript token-bucket / sliding-window scheduler with pause/resume/abort and adaptive backoff |
| **js.cookie.js** | Persist tips & Saved-album reverse sort | 3rd-party cookies blocked in modern iframes & mobile WebViews | Replace with **VK Bridge Storage** (`VKWebAppStorageGet`/`Set`) + `localStorage` fallback |
| **VK OpenAPI (`openapi.js?169`)** | Footer Like widget (and unused Subscribe widget) | Deprecated in VK Mini Apps, broken in mobile WebViews | Remove; use VK Bridge native actions (`VKWebAppAddToFavorites`, `VKWebAppRecommend`, `VKWebAppShare`) |
| **VK Bridge via unpkg CDN** | Loaded from `unpkg.com` in HTML despite being in `package.json` | External CDN outage / CSP / version drift risk | Bundle `@vkontakte/vk-bridge` locally via npm + Vite |
| **Custom `scripts/build.sh`** (`gawk` + `uglifyjs`) | Concatenates & minifies scripts | Brittle regex HTML rewriting, no TypeScript, no code splitting, no tests | Replace with **Vite** + TypeScript + `vk-miniapps-deploy` |

---

## 5. Technical & Non-Functional Requirements for Refactored Version

### TR-01: Modern Frontend Stack & Build Architecture
- **Stack selection (evaluation of candidates):**
  - **Recommended: React + TypeScript + `@vkontakte/vkui` + `@vkontakte/vk-bridge` + Vite.**
    - *Why:* Official VK Mini Apps ecosystem; first-party adaptive components matching VK Desktop, m.vk.ru, iOS, and Android natively; automatic dark/light theme & safe-area support; lightweight bundle fast to load inside VK WebViews; direct `vk-miniapps-deploy` static hosting compatibility; trivial Web Worker integration.
  - **Alternative: Flutter Web.**
    - *Trade-offs:* Larger initial payload (CanvasKit/Wasm download latency inside mobile WebViews), non-native VK UI chrome requiring custom re-implementation of VKUI guidelines, extra JS-interop overhead for `@vkontakte/vk-bridge`, and awkward clipboard/scroll/image-save behavior inside VK iframes. Viable only if a standalone native mobile app outside VK Mini Apps is also planned.
- **State management & modularity:** Clean separation between:
  1. **VK Platform Adapter** (VK Bridge, auth, storage, theme/config)
  2. **API Client & Reliability Layer** (rate limiter, retries, validation, `execute` builders)
  3. **Task Engine** (background worker, pause/resume/abort, checkpoints, undo log)
  4. **Domain Services** (albums, photos, sorting/filtering, duplicate hashing, export)
  5. **Adaptive UI Layer** (VKUI views, virtualized photo grid, lightbox)

### TR-02: Adaptive UI (Desktop Web, Mobile Web, iOS/Android WebView)
- Must render and function cleanly across all VK Mini App host environments: `desktop_web`, `mobile_web`, `mobile_iphone`, `mobile_android`, and `mobile_ipad`.
- Subscribe to VK Bridge `VKWebAppUpdateConfig` to dynamically apply VK appearance (`light`/`dark`), safe-area insets (notches/home bars), and viewport dimensions.
- **Responsive layout:**
  - Replace hardcoded desktop dimensions (`1000px` width, `690px` fixed container, HTML tables) with fluid VKUI layouts (`SplitLayout`/`SplitCol` on desktop, single-column `Panel`/`FixedLayout` with bottom action bar on mobile).
  - Responsive CSS Grid / virtualized masonry or square grid (e.g., 2–3 columns on mobile, 4–6+ columns on desktop) with smooth virtual scrolling to handle large albums without DOM bloat.
  - Touch-friendly selection (tap to toggle, optional drag/long-press range selection, `Shift+Click` on desktop) and touch-friendly lightbox (swipe, pinch-to-zoom).
- **Mobile-compatible Album Export (`F-10` redesign):**
  - Replace `window.open("SaveAlbum.html")` + `Ctrl+S` with an adaptive export strategy:
    - Desktop: client-side ZIP generation (streaming/chunked ZIP via e.g. `fflate`) or single downloadable self-contained HTML index + images, with fallback notes for CORS-restricted CDN URLs.
    - Mobile/WebView: respect WebView download/blob limitations (e.g., `VKWebAppDownloadFile` / `VKWebAppShare` / copy links / batch ZIP if supported by host).

### TR-03: VK API Rate Limiting & Throughput Optimization
- Enforce VK API limits strictly (default **3 requests/second** per user token, configurable) via a centralized token-bucket / sliding-window queue.
- Continue using VKScript `execute` batching (up to 25 API calls per `execute`: 25× `photos.move`, 25× `photos.reorderPhotos`, or 1× `photos.get(24)` + 24× `photos.move`) to achieve up to ~75 photo mutations/second within the 3 req/sec limit.
- Support **adaptive rate backoff**: when VK returns error code `6` (*Too many requests per second*) or `29` (*Rate limit reached*), automatically pause the queue and back off exponentially with jitter before resuming.
- Handle VK error code `14` (*Captcha needed*) and error code `5` (*User authorization failed / expired token*) gracefully—pausing active tasks and prompting re-auth via `VKWebAppGetAuthToken` rather than failing the whole job.
- Support request prioritization (interactive UI queries like album switching vs. background bulk jobs).

### TR-04: Network Reliability, Deduplication & Response Validation
- **Timeouts & Retries:**
  - Configurable per-request timeout with exponential backoff + jitter and max retry budget.
  - Distinguish **retryable transient errors** (timeout, network offline, HTTP 5xx, VK error `6`/`10`) from **permanent errors** (access denied `15`/`200`, album overflow `300`, invalid params `100`, user denied auth).
- **Duplicate / Stale Response Elimination:**
  - Every API call gets a unique monotonic `requestId` / `AbortController`.
  - When a request times out and is retried, or when the user switches albums/cancels a task, any late-arriving response from a superseded attempt MUST be discarded immediately (preventing double state updates or race conditions).
  - **Mutation idempotency safeguards:** For mutating retries (`photos.move`, `photos.createAlbum`, `photos.reorderPhotos`), handle the "timed out locally but succeeded on VK server" edge case safely (e.g., treat "photo already in target album" as success during retry; prevent duplicate `photos.createAlbum` retries without checking existing albums first).
- **Strict Response Validation:**
  - Validate every VK API response against runtime schemas (e.g., **Zod** or lightweight typed validators) before consuming:
    - Verify structural integrity (`response` object exists, `items` is an array, `count` is a non-negative integer, `sizes` array contains valid URLs/dimensions, `likes`/`comments`/`reposts` objects default safely if omitted).
    - Verify batch completeness (e.g., `movePhotoList` response array length matches requested `photoIds.length`; `photos.get` returned items are valid photo objects; detect partial/truncated `execute` responses and `execute_errors` payload).
  - On malformed/corrupted response: log diagnostic details, treat as transient error and retry up to limit, then surface a clear actionable error to the user without crashing the UI.
- **Connectivity awareness:** Monitor `navigator.onLine` and `online`/`offline` browser events; automatically suspend running tasks when offline and allow seamless resume once reconnected.

### TR-05: Long-Running Task Engine — Suspend/Resume, Abort & Undo
- **Unified Task State Machine:** All long operations (Move Selected, Move All, Reorder, Duplicate Search, Album Preload, Export) run through a single task manager with states: `idle` → `running` → `paused` → `completed` | `aborted` | `failed`.
- **Progress visibility:** Show deterministic progress bar with numeric percentage, completed/total count, current phase label, estimated remaining time, and error count (addressing `TODOs.txt`).
- **Suspend / Resume:**
  - User can manually **Pause** and **Resume** any long-running task at batch boundaries without losing progress.
  - Task state (remaining photo IDs, processed items, skipped errors, target album, sort order) is checkpointed in memory and optionally persisted to `localStorage`/`IndexedDB` so recovery is possible after brief mobile WebView suspension or accidental reload.
- **Abort:**
  - Clean cancellation via `AbortController` / cancellation token across API queue, image downloads, and Web Worker hashing.
  - Immediately stops scheduling new batches, discards in-flight responses, reconciles UI state with already-completed mutations, and reports exact counts ("Moved 125 of 500 photos before cancellation").
- **Undo Last Several Tasks (when possible):**
  - Maintain a bounded **Undo History Stack** (e.g., last 5–10 reversible operations in the session, persisted where practical).
  - **Reversible operations:**
    - *Move Selected / Move All (from regular albums or User Wall)*: record `[{ photoId, fromAlbumId, toAlbumId, ownerId }]` for every photo successfully moved; Undo moves those photos back to their exact `fromAlbumId` (handles mixed-album moves from Duplicates!).
    - *Reorder Album*: store the pre-reorder array of photo IDs; Undo replays `reorderPhotoList` to restore the prior sequence.
    - *Create Album*: optionally reversible via `photos.deleteAlbum` only if the album is still empty (with user confirmation).
  - **Non-reversible operations (VK Platform Constraint):**
    - Photos moved out of **service albums** that cannot be move targets—specifically `"Сохранённые фотографии"` (`-15`) and Profile (`-6`)—**cannot** be restored via `photos.move`.
    - Undo history MUST tag such tasks (or the service-album subset of a mixed Duplicates move) as **non-undoable** with a clear explanation, and warn users before moving out of `-15`.

### TR-06: Persistent User Preferences (Filter, Sorting & Settings)
- Replace `js.cookie.js` with a `PreferencesService` backed by **VK Bridge Storage** (`VKWebAppStorageGet`/`Set`, syncing across user's devices) with `localStorage` fallback.
- Persist structured, versioned user preferences:
  - **Sorting:** default sort rule, reverse order toggle (global + per-album override such as Saved `-15`).
  - **Filters (new capability to design):** persist active/default filter presets (e.g., date range, minimum likes/comments, description text query, resolution threshold, album filter in Duplicates view).
  - **UI & workflow settings:** grid thumbnail density, dismissed onboarding/tips flags, duplicate search sensitivity/scope preferences.

### TR-07: Background Browser Tab Execution & Mobile Lifecycle
- **Desktop background tab resilience:**
  - Browsers throttle main-thread `setTimeout`/`setInterval` in hidden tabs (≥1000ms or suspended).
  - Replace `HackTimer` monkey-patching with a dedicated **Web Worker** driving task ticks, rate-limiter scheduling, and perceptual image hashing (`OffscreenCanvas` / `ImageBitmap`).
  - Because `VKWebAppCallAPIMethod` communicates via `postMessage` on the main window, the Web Worker acts as the unthrottled orchestrator signaling the main-thread VK Bridge proxy (while perceptual hashing runs completely off-thread in the worker).
  - Use the **Page Visibility API** (`visibilitychange`) and optionally **Web Locks API** (to discourage tab discarding) + optional document title progress (`[42%] Перенос фото`) / completion sound or notification.
- **Mobile WebView constraint:**
  - iOS/Android OSes suspend backgrounded WebViews aggressively regardless of Web Workers.
  - Mitigate by auto-pausing + saving task checkpoints on `pagehide` / `visibilitychange(hidden)` and offering immediate one-tap **Resume** when the user returns to the mini-app.

### TR-08: Security, Privacy & Code Quality
- **Eliminate XSS vulnerabilities:** Remove `Utils.html2Text` (`$("<div>").html(str).text()`) and all raw HTML string concatenation (`caption.replace(...)`, `onclick="..."`). Use framework-managed text escaping and safe DOM/React rendering exclusively.
- **Zero unpinned external CDNs:** Bundle `@vkontakte/vk-bridge` and all UI assets locally into the `vk-miniapps-deploy` build artifact.
- **Automated testing & linting:** TypeScript strict mode, ESLint/Prettier, unit tests (Vitest) covering rate limiter, retry/dedup logic, response validators, undo stack, and perceptual hashing, plus mocked VK Bridge integration tests.

---

## 6. Known Defects & Backlog Items Identified in Audit

### Bugs Found in Current Source Code
1. **Broken VK Bridge error code inspection (`vkApiWrapper.js:116, 172, 195`):** `callVkApi` wraps errors as `{ error_msg, response: error }`, but `queryPhotos` and `queryPhotosByIds` check `"error_code" in error` at the top level—so `AccessDenied (15)` and `AlbumAccessDenied (200)` graceful empty-list fallbacks never trigger.
2. **Unsafe `getVkBridgeErrDescr` (`vkApiWrapper.js:44`):** Assumes `error.error_data` always exists; throws `TypeError` on malformed/network rejection objects.
3. **Group albums fetch parameter (`albumManager.js:461`):** Passes `album_ids: Settings.WallAlbumId` when `ownerId < 0` in `queryAlbumList`; verify against VK API `5.199` whether this suppresses regular group albums or behaves unexpectedly.
4. **ReferenceError in `resizeAppWindow` (`vkApiWrapper.js:582`):** Uses undeclared `self.getVkBridgeErrDescr(error)` inside `.catch`.
5. **Broken/dead external assets:** Hardcoded `https://pp.userapi.com/...` author avatar (`albumManager3.html:221`), legacy `https://vk.com/js/api/openapi.js?169`, and `unpkg.com` script tag.
6. **HTML tag typo in tips (`albumManager.js:531, 540, 579`):** Closing tag written as `</sctrong>` instead of `</strong>`.
7. **XSS risk in `Utils.html2Text` (`utils.js:50`):** Explicitly commented as unsafe on untrusted input yet invoked on VK album titles, group names, and photo descriptions.
8. **Cookies blocked in iframes/WebViews:** Persistent preferences and tip counters silently reset in privacy-hardened browsers and mobile WebViews.

### Backlog Items from `doc/TODOs.txt`
- **To include in refactoring scope:**
  - `Shift+Click` range selection (and touch equivalent on mobile).
  - Progress bar percentage / status label.
  - Mobile-friendly responsive UI.
  - Updated help documentation & optional quick-start guide/video.
  - Modern visual styling & loading indicators.
- **Historically rejected ("No go"):**
  - Arrow background image on album selector form.
  - Donate button to disable ads.

---

## 7. Resolved Design Decisions (Confirmed Baseline for vNext Requirements)

The following decisions were confirmed during the requirements alignment interview and will serve as the locked inputs for the formal Requirements & Architecture Specification:

1. **Technology stack:** **React + TypeScript + `@vkontakte/vkui` + `@vkontakte/vk-bridge` + Vite**, targeting `vk-miniapps-deploy` static hosting (`build/`).
2. **Large-album browsing:** Keep explicit **500-photo pagination** (with Previous/Next, press-and-hold stepping, and direct page jump), preserving `Select Page` semantics alongside `Select All`, `Select Visible`, `Shift+Click`, and touch-friendly selection.
3. **Filtering & persistent preferences:** Include core client-side filters (**description text search**, **date range**, **min likes/comments**, and **album filter inside Duplicates**) alongside sorting and reverse-order preferences, persisted via **VK Bridge Storage** (`VKWebAppStorageGet`/`Set`) with `localStorage` fallback.
4. **Full-size viewer / slideshow:** Custom responsive React lightbox (e.g., PhotoSwipe or Yet Another React Lightbox) preserving full Highslide feature parity: pinch-zoom, swipe, auto-slideshow, likes/comments/reposts/date/album metadata, original VK photo link, and in-viewer selection toggle (checkbox + `Space` hotkey).
5. **Duplicate image search:** Offload perceptual hashing to a **Web Worker**, add an optional **similarity sensitivity slider** (Exact vs. Similar via Hamming distance), configurable **smart-select rules** (keep highest resolution / most likes / oldest / first), and an optional toggle to **include Wall & Profile** albums in global scans.
6. **Local album export (`Сохранить`):** Client-side **ZIP archive export** (images + `index.html` / `metadata.json`) on desktop and capable mobile browsers, with automatic fallback (downloadable HTML gallery or clear unsupported notice + batch-size guidance) inside restricted mobile VK WebViews.
7. **Task engine, checkpoints & Undo:** Persist the **last 10 reversible tasks** (Move & Reorder) and **paused task checkpoints** in local **IndexedDB** so both Resume and Undo survive mobile WebView reloads/suspensions; upfront warning and non-reversible tagging for service-album moves (e.g., Saved `-15`).
8. **Localization & VK engagement:** **Russian + English (`i18n`)** auto-detected from `vk_language` (Russian default), built-in VKUI Help modal, and VK Bridge native actions (`VKWebAppAddToFavorites` / `VKWebAppRecommend`) replacing the legacy OpenAPI Like widget.
9. **Repository layout & rollout:** Keep legacy `source/` untouched for reference during development, build the new application in `src/` outputting to `build/` for `vk-miniapps-deploy`, and produce the **formal Requirements & Architecture Specification** document before scaffolding code.
