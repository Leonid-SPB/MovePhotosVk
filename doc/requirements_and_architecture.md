# MovePhotosVk 4.0 — Software Requirements & Technical Architecture Specification

| Metadata | Value |
|---|---|
| **Application Name** | Перенос Фото 4.0 / Move Photos 4.0 |
| **Platform** | VK Mini Apps (`vk.ru` Desktop Web, `m.vk.ru` Mobile Web, VK iOS / Android / iPad WebViews) |
| **Target VK App ID** | `54291183` ([https://vk.ru/app54291183](https://vk.ru/app54291183), in-place upgrade of 3.8; developed on staging `54931713`) |
| **Legacy Reference App** | Перенос Фото 3.8 (`app_id: 54291183`, archived in `source/`) |
| **Baseline Reference** | [baseline_features.md](./baseline_features.md) |
| **Target Stack** | React 18+, TypeScript (strict), `@vkontakte/vkui`, `@vkontakte/vk-bridge`, Vite, Vitest |
| **Hosting & Deploy** | VK Mini Apps Static Hosting via `@vkontakte/vk-miniapps-deploy` (`build/` → `index.html`) |

---

## 1. Scope, Goals & Non-Goals

### 1.1 Objectives
MovePhotosVk 4.0 is a ground-up refactoring of MovePhotosVk 3.8 that preserves full functional parity for VK photo album organization while solving legacy architectural limitations:
- Migrate off legacy ES5, jQuery, jQuery UI, Highslide JS, `spin.js`, `HackTimer`, `js.cookie.js`, and VK OpenAPI Widgets to a modern **React + TypeScript + VKUI** architecture.
- Deliver a genuinely **adaptive UI** across Desktop Web, Mobile Web, and native VK iOS/Android WebViews with native VK appearance (light/dark themes, safe areas).
- Achieve **production-grade reliability** over unstable internet connections via strict rate limiting, exponential backoff, duplicate/stale response suppression, mutation idempotency, and runtime response schema validation.
- Provide a unified **Task Engine** supporting **Pause/Resume** (with IndexedDB checkpoints surviving reloads/mobile suspension), **Abort**, **Background Browser Tab execution** (Web Worker), and **Undo for the last 10 reversible tasks**.
- Add **client-side photo filtering**, **persistent cross-device user preferences** (VK Bridge Storage), **enhanced Web Worker duplicate search** (similarity slider + smart-select rules), **modern client-side ZIP export with mobile WebView fallback**, and **RU/EN localization (`i18n`)**.

### 1.2 Explicit Non-Goals (Out of Scope)
- **No backend server:** The application remains 100% client-side static assets hosted on VK Mini Apps hosting (`vk-miniapps-deploy`).
- **No migration of unused legacy shared utilities (`F-12`):** `wall.post`, `photos.copy`, `photos.getUploadServer`, `photos.save`, `friends.get`, `users.get`, `groups.getById`, `utils.resolveScreenName`, `queryAllRatedPhotos`, `canvas-to-blob.js`, `redirectToProd.html`, and `showSubscribeTooltip` are excluded.
- **No direct irreversible photo deletion (`photos.delete`):** Duplicate cleanup continues to use the safe workflow (move unwanted duplicates to a temporary album, then delete the album in VK).
- **No custom ads/donate toggle:** Historically rejected in [TODOs.txt](./TODOs.txt).

---

## 2. Functional Requirements (`FR-01` – `FR-11`)

### FR-01: App Launch, Authentication & Platform Lifecycle
- **FR-01.1 (Launch params):** Parse and validate VK launch query parameters (`vk_user_id`, `vk_platform`, `vk_language`, `vk_app_id`) safely without regex/HTML injection.
- **FR-01.2 (VK Bridge init):** Call `VKWebAppInit` on startup and subscribe to `VKWebAppUpdateConfig` for theme (`appearance`), scheme, viewport, and safe-area updates.
- **FR-01.3 (Authorization):** Request user access token via `VKWebAppGetAuthToken` with `app_id: 54291183` and `scope: "photos,groups"`.
  - Drop unused legacy `status` scope.
  - If the user denies optional `groups` scope or VK rejects combined scope, retry with `scope: "photos"` and gracefully disable community selection with an explanatory banner.
- **FR-01.4 (Token expiry recovery):** If VK API returns error code `5` (invalid/expired token) mid-session or mid-task, automatically pause any active task, prompt re-authorization via `VKWebAppGetAuthToken`, and allow resuming without data loss.
- **FR-01.5 (Fatal startup error):** On unrecoverable initialization failure, show an actionable VKUI `<Placeholder>` with error details and a "Retry" button (rather than permanently locking the UI).

### FR-02: Owner Context Selection (Personal & Communities)
- **FR-02.1 (Personal context):** Default owner is the current user (`owner_id = vk_user_id`, localized `"Мои альбомы"` / `"My Albums"`).
- **FR-02.2 (Community context):** Fetch communities via `groups.get` (`filter: "moder"`, `extended: 1`, paginated in chunks of 500 if `count > 500`).
  - Filter out entries with `deactivated` property.
  - Decode HTML entities safely via plain text decoding (no DOM HTML injection), sort alphabetically (locale-aware, case-insensitive), and truncate display labels cleanly via CSS ellipsis (`text-overflow: ellipsis`) rather than destructive string truncation.
- **FR-02.3 (Same-owner enforcement):** Destination owner is locked/synchronized to source owner because `photos.move` only operates within a single `owner_id`. Display a subtle helper note explaining this VK platform constraint.
- **FR-02.4 (Per-owner album cache):** Cache fetched album lists per `owner_id` in memory with an explicit Refresh option to pick up albums created outside the mini-app.

### FR-03: Album Listing, Service Album Rules & Album Creation
- **FR-03.1 (Album retrieval):** Fetch albums via `photos.getAlbums` with `owner_id` and `need_system: 1` (**do not** pass `album_ids: -7` for groups, fixing legacy bug #3).
- **FR-03.2 (Source album list):**
  - Special top entries: `"Not selected"` and virtual `"Found Duplicates"` (`duplicates`).
  - Allowed service albums placed directly below special entries:
    - Personal profile: Saved (`-15`), Wall (`-7`); exclude Profile (`-6`) and Tagged (`-9000`).
    - Community: Wall (`-7`), Profile (`-6`); exclude Tagged (`-9000`).
  - Regular albums sorted alphabetically (locale-aware) with live photo counts shown inline.
- **FR-03.3 (Destination album list):**
  - Special top entries: `"Not selected"` and `"Export / Save"` (`save`).
  - Allowed service albums: User Wall (`-7`) for personal profile; exclude Saved (`-15`), Profile (`-6`), and Tagged (`-9000`).
  - Query live destination photo count (`photos.get` with `count: 0`) upon selection to enforce the 10,000-photo VK album capacity limit.
- **FR-03.4 (Saved album warning):** Selecting `"Saved Photos"` (`-15`) as source displays a clear, dismissible callout (and pre-move confirmation) warning that moved photos **cannot be moved back** into Saved Photos and cannot be undone.
- **FR-03.5 (Create new album):**
  - Modal dialog with required **Title** (non-empty trimmed, max 128 chars) and optional **Description**.
  - Calls `photos.createAlbum` with `privacy_view: "only_me"`, `upload_by_admins_only: 1`, `comments_disabled: 1` (and `group_id: -ownerId` for communities).
  - Notes that the created album defaults to private and privacy can be edited in VK.
  - Adds the created album to cache, both album lists, and auto-selects it as the destination album.
- **FR-03.6 (Context-sensitive primary action):**
  - Destination = different album → **Move** (`Переместить`)
  - Destination = same album as source → **Reorder** (`Переупорядочить`)
  - Destination = Export/Save → **Export** (`Сохранить`)
  - Active task running → **Pause / Resume** and **Abort** (`Отмена`) controls.

### FR-04: Photo Browsing, Explicit 500-Photo Pagination & Thumbnail Grid
- **FR-04.1 (Explicit 500-photo pagination):**
  - Albums are divided into explicit pages of **500 photos** (`PHOTOS_PER_PAGE = 500`).
  - When no client-side filter or non-default sort is active, fetch only the current page on demand via `photos.get` in API chunks of **200** (`GET_PHOTOS_CHUNK_SIZE = 200`), caching pages in memory.
  - When a client-side filter or non-default sort is active, load the full album cache (with progress, Pause/Resume, and Abort) and slice the resulting filtered/sorted array into 500-photo pages.
- **FR-04.2 (Pagination controls):**
  - Display `current / total` page indicator (e.g., `1 / 4`), Previous (`<`) and Next (`>`) buttons, press-and-hold rapid stepping (debounced fetch), and **direct page jump** (select/input page number).
  - Maintain **dirty page state** after partial moves on the current page: keep remaining photos visible, enable an explicit **Refresh Page** button, and auto-reload if all photos on the page were moved away.
- **FR-04.3 (Adaptive responsive thumbnail grid):**
  - Fluid CSS Grid adapting column count to viewport width (2–3 columns on mobile, 4–6+ columns on desktop) with smooth scrolling and native `loading="lazy"` + throttled retry loader (up to 3 retries on image error, fallback placeholder on permanent failure).
  - Thumbnail size selection from VK `sizes` array with preference `['p', 'o', 'm', 's']` (or higher-DPI `'q'`/`'r'` on HiDPI screens when appropriate).
  - Per-thumbnail overlays: likes count badge (`❤ N`), zoom button to open lightbox, selection checkbox/highlight border, and accessible description tooltip (desktop hover).

### FR-05: Photo Selection Workflows
- **FR-05.1 (Single toggle):** Click/tap any thumbnail card to toggle selection.
- **FR-05.2 (Range selection):**
  - Desktop: **`Shift+Click`** selects/deselects the contiguous range between the last clicked thumbnail and the current thumbnail.
  - Touch/Mobile: long-press enters/extends multi-select cleanly without interfering with vertical scroll.
- **FR-05.3 (Bulk selection controls):**
  - **All (`все`):**
    - Regular/service albums: toggles **Entire Album Selection** (`allSelected`) when no filter is active (enabling server-side `moveAllPhotos`), or selects all matching filtered photos across all pages when filters are active. Locks pagination/sort/filter changes while active until toggled off.
    - Duplicates album: invokes the configured **Smart Duplicate Selection** rule (FR-09.4); clicking again when any photo is selected deselects all.
  - **Page (`страница`):** Toggles selection for all photos on the current 500-photo page (selects all unless all are already selected, then deselects all). Disabled in Duplicates view.
  - **Visible (`текущие`):** Uses `IntersectionObserver` / viewport bounds to toggle selection for thumbnails currently visible in the scroll viewport. Disabled in Duplicates view.
- **FR-05.4 (Selection counter):** Displays `selected / pageTotal` (plus `totalSelected` across pages or `All (N)` when entire album is selected) and a quick "Clear selection" action.
- **FR-05.5 (In-lightbox selection):** Selecting/deselecting inside the lightbox immediately synchronizes with the grid and selection counter.

### FR-06: Full-Size Photo Viewer & Slideshow
- **FR-06.1 (Responsive Lightbox):** Replace Highslide JS with a modern touch-and-keyboard React lightbox (`yet-another-react-lightbox` or `photoswipe`) operating over the current page's photos.
- **FR-06.2 (Image quality):** Select highest comfortable display size (`['w', 'z', 'y', 'x']` fallback chain).
- **FR-06.3 (Navigation & gestures):**
  - Touch: horizontal swipe (next/prev), pinch-to-zoom, double-tap zoom, vertical swipe-to-close.
  - Desktop: `←`/`→` arrows, `Esc` to close, `Space` to toggle selection of the current photo, play/pause slideshow button (configurable 5s default interval), zoom controls.
- **FR-06.4 (Metadata & actions bar):**
  - Header: `Photo X / Y`, likes (`❤`), comments (`💬`), reposts (`📢`), prominent **Select for Move** checkbox, Close button.
  - Footer/Drawer: album name, upload timestamp (`YYYY.MM.DD HH:MM:SS`), maximum resolution (`WxH`), photo description, and **"Open original in VK"** link (`https://vk.ru/photo<owner_id>_<id>`, opened safely via `VKWebAppOpenLink` / `target="_blank" rel="noopener noreferrer"`).

### FR-07: Client-Side Filtering, Sorting, Date Grouping & Server-Side Reordering
- **FR-07.1 (Client-side filters):**
  - **Description text search:** case-insensitive substring match against `photo.text` (debounced).
  - **Date range:** optional `fromDate` and `toDate` calendar bounds against `photo.date`.
  - **Engagement thresholds:** optional minimum likes (`minLikes`) and minimum comments (`minComments`).
  - **Album filter (Duplicates view):** filter displayed duplicate groups to those containing at least one photo from a selected album.
  - Active filter badge showing count of active filters and one-click "Reset filters".
- **FR-07.2 (Client-side sorting):**
  - `byOrder` (original VK album order via cached `idx`)
  - `byDate` (upload timestamp ascending; renders **visual date-divider headers `YYYY.MM.DD`** grouping photos by day)
  - `byLikes` (likes descending)
  - `byCommentsCnt` (comments descending)
  - `byRandom` (Fisher-Yates shuffle with "Reshuffle" button)
  - **Reverse order toggle (`Обратный порядок`):** reverses any sort rule; defaults to `true` for Saved (`-15`) unless overridden by user preference.
- **FR-07.3 (Server-side reordering — `Переупорядочить`):**
  - Enabled when `srcAlbumId === dstAlbumId` (regular albums only; disabled when filters are hiding a subset of photos unless explicitly confirmed, or automatically scoped to full album order).
  - Skips with informational notice if order is unchanged or album has `< 2` photos.
  - Captures pre-reorder photo ID sequence for Undo (FR-08.4 / TR-05), then executes VKScript `reorderPhotoList` in batches of **25** `API.photos.reorderPhotos` calls chaining `after`.
  - Supports Pause/Resume and Abort; reloads album upon completion.

### FR-08: Mass Photo Moving & Undo Integration
- **FR-08.1 (Capacity validation):** Before starting, verify `photosToMoveCount + dstAlbumCount <= 10000` (`MAX_ALBUM_PHOTOS`). Block with clear overflow error if exceeded.
- **FR-08.2 (Move Selected — `movePhotoList`):**
  - Batches up to **25 photo IDs** per `execute` call (`API.photos.move`).
  - Records exact `{ photoId, fromAlbumId, toAlbumId }` for every successfully moved item for Undo.
  - Removes moved thumbnails from the UI immediately (and cleans up duplicate groups that fall below 2 remaining photos).
  - Partial failure handling: continues remaining batches on partial item failure and presents a structured failure summary at completion; pauses/aborts if an entire batch fails after retries.
- **FR-08.3 (Move Entire Album — `moveAllPhotos`):**
  - When `allSelected` is active on an unfiltered album:
    - If source is a **reversible album** (not `-15` / `-6`), prefer fetching photo IDs first (or capturing IDs inside `moveAllPhotos` return value: `{ moved_ids: [...], err_cnt, ph_cnt }`) so **Move All is also 100% Undoable**! *(Key architectural improvement over legacy `moveAllPhotos`, which only returned counts and couldn't support Undo!)*
    - Keeps the 24-photo `execute` batch (`1× photos.get(count: 24) + 24× photos.move`) and `skipCnt` offset for unmovable items.
- **FR-08.4 (Undo execution):**
  - Each user batch operation (e.g., moving 35 selected photos, moving all 800+ photos in an album, or reordering an entire album) is recorded as **one single Undo entry** in the **Undo / Task History** drawer (last **10** entries).
  - Undo runs as a first-class persistent, reliable batch task (`undo_move` / `undo_reorder`) through `ReliableVkApiClient` + `TaskEngine`, writing per-batch IndexedDB checkpoints and trimming already-restored items so interrupted Undo operations can be paused, resumed across reloads/mobile suspensions, or retried without repeating completed work.
  - Non-reversible tasks (moves out of Saved `-15` or Profile `-6`) are explicitly marked with a lock badge and tooltip explaining VK's restriction.
  - Mixed-album moves from Duplicates where *some* photos came from Saved `-15` and *others* came from regular albums support **partial Undo** (restoring all reversible photos and explicitly reporting how many Saved-album photos cannot be returned).

### FR-09: Duplicate Image Search & Smart Cleanup
- **FR-09.1 (Scan scope):**
  - Selected source album → scan only that album.
  - No source album selected → scan all regular albums + Saved (`-15`), with an optional user toggle **"Include Wall & Profile albums"** (off by default, matching legacy behavior).
- **FR-09.2 (Multi-stage Web Worker pipeline):**
  1. Collect photo metadata in chunks of 200 (`noExtended: true` for speed); filter out invalid records lacking thumbnail URLs.
  2. **URL filename grouping:** group identical CDN filenames as exact duplicates.
  3. **Web Worker Perceptual Hashing:** fetch small thumbnails (`['s', 'm', 'o', 'p']`) with `crossOrigin: "anonymous"`, throttled concurrency, and up to 2 retries; compute `16×16` grayscale 256-bit perceptual hash off the main thread (`OffscreenCanvas`/`createImageBitmap` with main-thread fallback).
  4. **Configurable similarity clustering:**
     - **Exact mode** (Hamming distance `0`, O(N log N) hash sort — default, fastest).
     - **Similar mode** (user-adjustable similarity slider mapping to normalized Hamming distance threshold, e.g. `0%`–`15%`, clustered via BK-tree or chunked worker comparison so UI stays responsive).
  5. **Union-Find merge:** merge URL-matched and perceptual-hash clusters cleanly (fixing legacy one-pass intersection merge which could miss transitive unions).
  6. **Metadata enrichment:** fetch extended photo objects via `photos.getById` (chunks of 200) for all matched duplicate IDs.
- **FR-09.3 (Duplicates view):**
  - Renders groups in alternating shaded cards/sections with per-photo metadata: album badge, likes, comments, reposts, upload date, max resolution (`WxH`), and description.
  - Supports album filter (FR-07.1) to narrow down duplicates touching a specific album.
- **FR-09.4 (Smart Auto-Select rules):**
  - Clicking `все` (or choosing from the smart-select menu) selects all photos in each group **except one kept copy**, chosen by user-configurable rule:
    1. **Keep highest resolution** (tie-break: most likes, then oldest) — recommended default
    2. **Keep most likes** (tie-break: highest resolution)
    3. **Keep oldest** (earliest `date`)
    4. **Keep first in group** (legacy behavior)

### FR-10: Adaptive Local Album Export (`Сохранить`)
- **FR-10.1 (Capability detection & primary ZIP mode):**
  - On desktop browsers and capable mobile browsers, download selected photos (max available resolution via `getMaxSizeUrl`) with throttled concurrency, pause/resume/abort, and progress reporting, packaging them client-side via `fflate` into `<album_name>.zip` containing:
    - `photos/0001_<photo_id>.jpg`, ...
    - `index.html` (offline-viewable gallery with dates & descriptions)
    - `metadata.json` (structured photo metadata)
- **FR-10.2 (CORS & Mobile WebView fallback):**
  - If individual image fetches fail due to CORS restrictions or if running inside a restricted mobile VK WebView where Blob ZIP downloads fail/exceed memory budgets (e.g., >100 photos on mobile):
    - Automatically offer **Download HTML Gallery** (lightweight standalone HTML referencing VK photo URLs + metadata) or display a clear capability notice recommending smaller batches or Desktop Web for full ZIP export.
  - Never rely on `window.open("SaveAlbum.html")` + `Ctrl+S`.

### FR-11: Localization (`i18n`), Built-In Help & VK Native Actions
- **FR-11.1 (Bilingual RU/EN):**
  - Auto-detect language from VK launch parameter `vk_language` (`ru` / `uk` / `be` / `kz` → Russian; other locales → English, with manual override toggle in Settings persisted in preferences).
- **FR-11.2 (Built-in VKUI Help & Onboarding):**
  - First-run welcome modal (persisted in VK Bridge Storage) introducing core flows.
  - In-app **Help Modal / Sheet** covering Move, Community Albums, Sorting/Reordering, Duplicate Search, Export, and Undo limitations (replacing external broken wiki dependency while keeping link to official support community `https://vk.ru/club45558877`).
- **FR-11.3 (VK Bridge native actions):**
  - Remove legacy `openapi.js` Like widget.
  - Offer native VK Bridge actions in menu/footer: **Add to Favorites** (`VKWebAppAddToFavorites`), **Recommend App** (`VKWebAppRecommend`), and **Share** (`VKWebAppShare` linking to `https://vk.ru/app54291183`).

---

## 3. Non-Functional & Technical Requirements (`NFR-01` – `NFR-08`)

| ID | Requirement | Target / Enforcement |
|---|---|---|
| **NFR-01** | **VK API Rate Limiting** | Strict **≤ 3 requests/second** per user token via token-bucket scheduler; `execute` batches capped at 25 API calls; automatic exponential backoff with jitter on VK error `6` (Too many requests) and `29` (Rate limit reached). |
| **NFR-02** | **Network Reliability & Deduplication** | Per-request timeout (initial 4s, multiplier 2×, capped at 30s, max 4 retries); monotonic `attemptId` + `AbortController` guarantees late/duplicate responses are discarded; offline/online event listeners auto-pause and allow resume; idempotent handling of mutating retries. |
| **NFR-03** | **Strict Response Validation** | 100% of VK API responses validated at runtime with **Zod** schemas before entering app state; batch completeness verified (`movePhotoList` response length == requested `photoIds.length`, `execute_errors` inspected); malformed/truncated payloads trigger transient retry rather than corrupting state. |
| **NFR-04** | **Task Resilience (Pause/Resume/Abort/Undo)** | Unified task state machine; checkpoints written to **IndexedDB** after every batch and on `visibilitychange`/`pagehide`; last **10** reversible tasks persisted in IndexedDB; clean abort reconciles UI with already-completed mutations. |
| **NFR-05** | **Background Browser Tab Execution** | Dedicated **Web Worker** generates unthrottled scheduler ticks and executes perceptual hashing so long tasks keep full speed in hidden desktop tabs; Web Locks API prevents tab discard where supported; document title displays live `%` progress. |
| **NFR-06** | **Adaptive UI & Performance** | Seamless rendering across `desktop_web`, `mobile_web`, `mobile_iphone`, `mobile_android`, `mobile_ipad`; light/dark VKUI appearance sync; initial JS bundle < 350 KB gzipped; 500-photo page render < 100ms with zero main-thread hashing stalls. |
| **NFR-07** | **Persistent Preferences** | Schema-versioned preferences stored in **VK Bridge Storage** (`VKWebAppStorageGet`/`Set`, respecting 4KB/key limit) with synchronous `localStorage` fallback for offline/dev modes. |
| **NFR-08** | **Security, Domain & Code Quality** | Zero `dangerouslySetInnerHTML`, zero raw HTML concatenation, zero external CDN `<script>` tags; always use `vk.ru` (never `vk.com`) for all VK links in code and docs; TypeScript `strict: true`; ESLint clean; automated unit/integration test coverage for all core services. |

---

## 4. System Architecture

### 4.1 High-Level Component Diagram

```mermaid
flowchart TD
    UI["Adaptive VKUI Layer (Desktop / Mobile / WebView)"]
    Lightbox["Responsive Lightbox & Slideshow"]
    Store["Zustand State Stores"]
    Prefs["Preferences Service (VK Bridge Storage + localStorage)"]
    TaskMgr["Task Engine (Pause / Resume / Abort / Undo)"]
    IDB["IndexedDB (Checkpoints + Last 10 Undo Records)"]
    Worker["Web Worker (Unthrottled Ticks + Perceptual Hashing)"]
    ApiClient["Reliable VK API Client (Rate Limiter + Retry + Dedup + Zod)"]
    Bridge["VK Bridge Adapter (@vkontakte/vk-bridge)"]
    VK["VK API v5.199 & VK CDN"]

    UI --> Store
    UI --> Lightbox
    UI --> TaskMgr
    Store --> Prefs
    Prefs --> Bridge
    TaskMgr --> IDB
    TaskMgr <--> Worker
    TaskMgr --> ApiClient
    Store --> ApiClient
    ApiClient --> Bridge
    Bridge --> VK
    Worker -->|"CORS Thumbnail Fetch"| VK
```

### 4.2 Target Repository Structure (`src/` alongside untouched `source/`)

```text
MovePhotosVk/
├── doc/
│   ├── baseline_features.md
│   ├── requirements_and_architecture.md   # This specification
│   ├── user_guide_ru.md
│   ├── user_guide_en.md
│   ├── publishing/                        # VK Mini App icons, Lottie loader, snippet & design specs
│   └── TODOs.txt
├── source/                                # Legacy v3.8 untouched for reference
├── public/                                # Static app icons / fallback assets
├── index.html                             # Vite entry point (builds to build/index.html)
├── vite.config.ts                         # Vite build -> build/, Web Worker bundling, Vitest config
├── tsconfig.json                          # strict: true, ES2022 + DOM + WebWorker
├── vk-hosting-config.json                 # Updated to app_id: 54291183, index.html
├── package.json                           # Upgraded @vkontakte/vk-miniapps-deploy & vk-bridge
├── package-lock.json                      # Regenerated cleanly in Phase 1
└── src/
    ├── main.tsx                           # VKWebAppInit, ConfigProvider, AdaptivityProvider, AppRoot
    ├── App.tsx                            # Root SplitLayout / Views / Modals / Task Banner
    ├── config/
    │   └── constants.ts                   # APP_ID=54291183, API_VERSION='5.199', limits, service album IDs
    ├── i18n/
    │   ├── index.ts                       # Typed t() helper + vk_language detection
    │   ├── ru.ts
    │   └── en.ts
    ├── platform/
    │   ├── vkBridge.ts                    # Typed VK Bridge wrapper + Mock Bridge for local dev
    │   ├── launchParams.ts                # Safe parser for vk_user_id, vk_platform, vk_language
    │   └── capabilities.ts                # Desktop/Mobile/WebView, OffscreenCanvas, Blob download checks
    ├── api/
    │   ├── rateLimiter.ts                 # Token-bucket queue (3 req/s) + priority lanes + Worker tick
    │   ├── vkClient.ts                    # Timeout, exponential backoff+jitter, attemptId dedup, error map
    │   ├── validators.ts                  # Zod schemas + execute_errors & batch-length verification
    │   ├── vkScripts.ts                   # Typed VKScript builders (movePhotoList, moveAllPhotos, reorder)
    │   └── endpoints.ts                   # photos.getAlbums, photos.get, photos.getAll, photos.getById, etc.
    ├── workers/
    │   ├── background.worker.ts           # Unthrottled interval ticks + 16x16 perceptual hashing + clustering
    │   ├── protocol.ts                    # Typed Worker request/response messages
    │   └── workerClient.ts                # Promise/event RPC bridge + main-thread fallback
    ├── storage/
    │   ├── preferencesStore.ts            # VKWebAppStorageGet/Set + localStorage fallback
    │   └── taskDb.ts                      # IndexedDB ('movephotos-vk-db') for checkpoints & undo stack
    ├── domain/
    │   ├── types.ts                       # Core domain interfaces
    │   ├── albums.ts                      # Service album filtering, sorting, overflow checks
    │   ├── photos.ts                      # Size selection, filtering, sorting, date grouping, pagination
    │   ├── duplicates.ts                  # URL matching, Union-Find cluster merge, smart-select rules
    │   └── exportService.ts               # fflate ZIP generator + standalone HTML fallback
    ├── tasks/
    │   ├── taskEngine.ts                  # State machine, AbortController, offline/visibility auto-pause
    │   ├── runners/
    │   │   ├── moveSelectedRunner.ts
    │   │   ├── moveAllRunner.ts
    │   │   ├── reorderRunner.ts
    │   │   ├── duplicateScanRunner.ts
    │   │   ├── preloadAlbumRunner.ts
    │   │   └── exportRunner.ts
    │   └── undoService.ts                 # Reverses Move & Reorder records via taskEngine
    ├── store/
    │   ├── useAppStore.ts                 # Owner, albums, active page, photo caches, dirty flag
    │   ├── useSelectionStore.ts           # Selected IDs, allSelected, Shift+Click anchor
    │   ├── useFilterSortStore.ts          # Active filters, sort rule, reverse order (synced to prefs)
    │   └── useTaskStore.ts                # Active task progress, checkpoints, undo history
    └── components/
        ├── layout/                        # AppHeader, DesktopSidebar / MobileBottomBar, TaskProgressBar
        ├── albums/                        # OwnerSelect, AlbumSelectors, CreateAlbumModal
        ├── photos/                        # PaginationBar, SelectionToolbar, FilterSortSheet, PhotoGrid, PhotoCard, DateDivider
        ├── duplicates/                    # DuplicateGroupList, DuplicateSettingsModal
        ├── lightbox/                      # PhotoLightbox (with inline selection + slideshow + metadata)
        ├── tasks/                         # TaskHistoryUndoModal, ResumeCheckpointBanner
        └── help/                          # WelcomeModal, HelpModal, SettingsModal
```

---

## 5. Core Data Models & Storage Schemas

### 5.1 Domain & API Types (`src/domain/types.ts`)

```ts
export const SERVICE_ALBUM_IDS = {
  PROFILE: -6,
  WALL: -7,
  SAVED: -15,
  TAGGED: -9000,
} as const;

export const VIRTUAL_ALBUM_IDS = {
  NONE: 'not_selected',
  DUPLICATES: 'duplicates',
  EXPORT: 'export',
} as const;

export type SortRule = 'byOrder' | 'byDate' | 'byLikes' | 'byCommentsCnt' | 'byRandom';
export type DuplicateKeepRule = 'highestRes' | 'mostLikes' | 'oldest' | 'first';

export interface VkPhotoSize {
  type: string;
  url: string;
  width: number;
  height: number;
}

export interface VkPhoto {
  id: number;
  album_id: number;
  owner_id: number;
  date: number; // Unix seconds
  text: string;
  sizes: VkPhotoSize[];
  likes: { count: number };
  comments: { count: number };
  reposts: { count: number };
  /** Original index within album for restoring 'byOrder' */
  originalIndex?: number;
}

export interface FilterCriteria {
  textQuery: string;
  dateFrom: string | null; // YYYY-MM-DD
  dateTo: string | null;   // YYYY-MM-DD
  minLikes: number | null;
  minComments: number | null;
  duplicateAlbumId: number | null;
}
```

### 5.2 Persistent User Preferences (`VKWebAppStorageGet` / `Set`)

Stored under key `mp4_prefs_v1` (JSON string, strictly < 2 KB to stay well under VK Storage's 4 KB/key limit):

```ts
export interface UserPreferencesV1 {
  version: 1;
  language: 'auto' | 'ru' | 'en';
  sortRule: SortRule;
  reverseOrder: boolean;
  savedAlbumReverseOrder: boolean; // defaults to true
  filters: FilterCriteria;
  duplicateSimilarityThreshold: number; // 0 (exact) .. 0.15
  duplicateKeepRule: DuplicateKeepRule;
  duplicateIncludeWallProfile: boolean;
  welcomed: boolean;
  dismissedTips: {
    savedAlbumCount: number;
    duplicatesCount: number;
  };
}
```

### 5.3 IndexedDB Schema (`src/storage/taskDb.ts`)

Database: `movephotos-vk-db` (version 1) via `idb`:

1. **Object Store `checkpoints`** (keyPath: `id`)
   - Stores active/paused resumable tasks (supports surviving mobile WebView suspension or browser reload).
   ```ts
   export interface TaskCheckpoint {
     id: string;
     type: 'move_selected' | 'move_all' | 'reorder' | 'duplicate_scan' | 'export';
     status: 'running' | 'paused' | 'failed';
     ownerId: number;
     createdAt: number;
     updatedAt: number;
     totalItems: number;
     processedItems: number;
     failedItemIds: number[];
     /** Type-specific resumable payload (e.g., remaining photoIds, dstAlbumId, skipCnt, lastAfterId) */
     payload: Record<string, unknown>;
     /** Partial undo log accumulated so far so Abort/Pause preserves undoability */
     accumulatedUndoItems?: Array<{ photoId: number; fromAlbumId: number; toAlbumId: number }>;
   }
   ```
2. **Object Store `undoHistory`** (keyPath: `id`, index: `by_createdAt`)
   - Capped at **10 most recent entries** (FIFO eviction on insert).
   ```ts
   export interface UndoRecord {
     id: string;
     createdAt: number;
     ownerId: number;
     type: 'move' | 'reorder';
     reversible: boolean;
     partialReversible?: boolean;
     nonReversibleCount?: number;
     nonReversibleReason?: 'service_album_source';
     summary: {
       totalMovedOrReordered: number;
       srcAlbumTitle: string;
       dstAlbumTitle?: string;
     };
     movedItems?: Array<{ photoId: number; fromAlbumId: number; toAlbumId: number }>;
     previousOrder?: { albumId: number; photoIds: number[] };
   }
   ```

---

## 6. VK API Reliability, Rate Limiting & Validation Design

### 6.1 Rate Limiter (`src/api/rateLimiter.ts`)
- **Algorithm:** Token-bucket / sliding-window queue enforcing **max 3 requests per 1000ms** (configurable), with minimum inter-dispatch spacing (~340ms) to avoid burst rejections.
- **Two priority lanes:**
  - `high`: interactive user actions (album switch, create album, page load).
  - `normal`: bulk background batches (`movePhotoList`, `reorderPhotoList`, `duplicateScan`).
- **Worker-driven scheduling:** Wait timers are requested from `background.worker.ts` (falling back to `setTimeout` if workers are unavailable) so desktop background tabs maintain full 3 req/sec throughput without `HackTimer` monkey-patching.
- **Global pause gate:** Supports pausing all `normal`-lane dispatches during VK Error `6` backoff, offline periods, or auth-token refresh.

### 6.2 Timeout, Deduplication & Error Classification (`src/api/vkClient.ts`)

```mermaid
sequenceDiagram
    participant Caller as Task / UI Caller
    participant Queue as Rate Limiter (3 req/s + Worker Tick)
    participant Client as Reliable VK API Client
    participant Bridge as VK Bridge
    participant Zod as Schema & Completeness Validator

    Caller->>Queue: enqueue(method, params, signal)
    Queue->>Client: dispatch(attemptId = 1)
    Client->>Bridge: VKWebAppCallAPIMethod
    Note over Client: Attempt 1 times out after 4000ms
    Client->>Queue: schedule retry (attemptId = 2, backoff * 2 + jitter)
    Bridge-->>Client: Late response for attemptId = 1
    Note over Client: Dropped (attemptId 1 != activeAttemptId 2)
    Queue->>Client: dispatch(attemptId = 2)
    Bridge-->>Client: Response payload
    Client->>Zod: safeParse(schema) + batch completeness check
    alt Valid & Complete
        Zod-->>Caller: resolve(typedData)
    else Malformed / Truncated / Retryable VK Error
        Zod-->>Queue: retry up to maxRetries (4)
    else Permanent or Auth/Captcha Error
        Zod-->>Caller: typed VkApiError (or trigger pause + re-auth)
    end
```

**Error Classification Matrix:**
| Error Condition | Classification | Behavior |
|---|---|---|
| Network offline / timeout / `VKWebAppCallAPIMethod` transport failure | Transient | Exponential backoff (`4s → 8s → 16s → 30s` + ±20% jitter), up to 4 retries; discard superseded attempt responses |
| VK Error `6` (Too many requests/sec) or `29` (Rate limit) | Rate-limited | Globally pause rate limiter (`1.2s` → `2.5s` → `5s` + jitter) and retry |
| VK Error `10` (Internal server error) or malformed/truncated Zod response | Transient | Retry up to 4 times; log diagnostic details |
| VK Error `5` (User auth failed / expired token) | Auth Required | Auto-pause running task, invoke `VKWebAppGetAuthToken`, resume on success |
| VK Error `14` (Captcha needed) | User Action | Pause task, surface VK captcha/retry prompt |
| VK Error `15` (Access denied) / `200` (Album access denied) | Permanent (Scoped) | For `photos.get`/`photos.getById`, return empty list cleanly (fixing legacy bug #1!); for mutations, mark item failed |
| VK Error `300` (Album full — 10,000 limit) | Permanent | Abort remaining move batches and show clear overflow message |

### 6.3 Mutation Idempotency & Enhanced VKScript Batches (`src/api/vkScripts.ts`)
- **`movePhotoList` (25 photos/call):** Returns per-photo status objects/codes (not just booleans) so retries can distinguish "moved" vs. "already in target album" vs. hard error, and Zod validates `response.length === photoIds.length`.
- **`moveAllPhotos` (24 photos/call):** Enhanced VKScript returns `{ ph_cnt, moved_ids, err_cnt }` instead of only counts, enabling **Undo support even for Move All**!
- **`reorderPhotoList` (25 photos/call):** Chains `after` photo ID across batches; validates `{ count }` matches batch length and inspects `execute_errors`.
- **`createAlbum` retry guard:** On timeout during `photos.createAlbum`, query `photos.getAlbums` before retrying to verify the album wasn't already created on VK's side (preventing duplicate empty albums).

---

## 7. Task Engine & Background Execution Design

```mermaid
stateDiagram-v2
    [*] --> Idle
    Idle --> Running : startTask()
    Running --> Paused : userPause() / offline / pagehide
    Paused --> Running : userResume() / online
    Running --> Aborted : userAbort()
    Paused --> Aborted : userAbort()
    Running --> Failed : fatalError / retriesExhausted
    Running --> Completed : allBatchesDone
    Completed --> Idle : saveUndoRecord & clearCheckpoint
    Aborted --> Idle : reconcilePartialState & savePartialUndo
    Failed --> Idle : retainCheckpointForRetry
```

- **Web Worker (`src/workers/background.worker.ts`):**
  1. **Unthrottled Timer Service:** Accepts `START_TICK(id, delayMs)` / `CANCEL_TICK(id)` messages and replies with `TICK_FIRED(id)`. Drives both `RateLimiter` and task loops without desktop background-tab timer clamping.
  2. **Perceptual Image Hashing:** Fetches thumbnail URLs (`fetch` with `mode: 'cors'`), decodes via `createImageBitmap`, draws to `16×16` `OffscreenCanvas`, computes 256-bit grayscale average hash (aHash) in hex + `Uint32Array[8]` for ultra-fast Hamming popcount comparisons. Falls back transparently to main-thread `HTMLCanvasElement` if `OffscreenCanvas` is unavailable.
  3. **Similarity Clustering:** Runs exact hash sort (`threshold === 0`) or chunked pairwise/BK-tree Hamming clustering (`threshold > 0`) off the main thread, reporting incremental progress to the UI.
- **Browser Lifecycle Hooks:**
  - `navigator.locks.request('movephotos-active-task', ...)` (when supported) signals Chromium not to discard the background tab while a task is running.
  - `document.title` updates to `[42%] Перенос Фото 4.0` during active tasks in hidden desktop tabs and restores on completion.
  - `visibilitychange` (`hidden` on mobile) and `pagehide` immediately flush the latest `TaskCheckpoint` to IndexedDB; on next app launch, if an unfinished checkpoint exists in IndexedDB, a top VKUI `<Banner>` offers one-tap **Resume** or **Discard**.

---

## 8. Adaptive UI Design (VKUI)

- **Root Providers:** `<ConfigProvider>` (synced with `VKWebAppUpdateConfig` appearance/platform) → `<AdaptivityProvider>` → `<AppRoot>` → `<SplitLayout>`.
- **Desktop Layout (`viewWidth >= TABLET`):**
  - Top compact header with App Title, Owner Selector (`My Albums` / Communities), Undo History button (with badge), Settings, and Help buttons.
  - Main workspace card: Source & Destination Album selectors side-by-side (`Откуда` / `Куда` + Create Album + live counts), Primary Action Bar + Progress Bar (percentage, `X / Y`, Pause/Resume, Abort), Pagination Bar (Prev/Next/Page Jump/Refresh), Selection Toolbar (`All`, `Page`, `Visible`, `Clear`), and collapsible Filter & Sort toolbar.
  - Responsive 4–6 column photo grid with sticky Date Dividers in `byDate` mode.
- **Mobile & WebView Layout (`viewWidth < TABLET`):**
  - Clean single-column VKUI `<Panel>` with `<PanelHeader>` (compact actions: Filter/Sort icon with active badge, Undo History, Menu/Help).
  - Compact stacked Owner + Source/Destination selectors (using VKUI `<Select>` / `<ActionSheet>`).
  - 2–3 column touch-friendly photo grid with safe-area bottom padding.
  - Sticky `<FixedLayout vertical="bottom">` action bar showing selection count, primary action button (`Move` / `Reorder` / `Export`), and live task progress controls (`Pause` / `Abort`) when running.
  - Filter & Sort, Duplicate Search Options, Create Album, Undo History, and Help presented as native-feeling VKUI `<ModalPage>` / `<ModalCard>` sheets.

---

## 9. Dependencies & Tooling Selection

| Package | Role | Replaces |
|---|---|---|
| `react`, `react-dom`, `typescript` | Core SPA framework & type safety | Vanilla ES5 + jQuery |
| `@vkontakte/vkui`, `@vkontakte/icons` | Native adaptive VK UI components, themes, modals, spinners | jQuery UI + `spin.js` + custom CSS |
| `@vkontakte/vk-bridge` (upgraded) | VK Mini Apps bridge (bundled locally, no CDN) | `unpkg.com` script + `openapi.js` |
| `@vkontakte/vk-miniapps-deploy` (upgraded) | Static deployment to `app_id: 54291183` | Legacy `^1.0.1` + `scripts/build.sh` |
| `zustand` | Lightweight, modular state management | Global `AMApi` mutable singleton |
| `zod` | Runtime VK API response & batch validation | Unchecked property access |
| `idb` | Promise-based IndexedDB wrapper (checkpoints & undo) | *(New capability)* |
| `fflate` | Fast, tiny client-side ZIP streaming/creation | `SaveAlbum.html` popup + `Ctrl+S` |
| `yet-another-react-lightbox` (with Zoom & Slideshow plugins) | Responsive touch + keyboard photo lightbox | Highslide JS + `graphics/` |
| `vite`, `@vitejs/plugin-react`, `vitest`, `@testing-library/react`, `eslint` | Modern bundler, test runner, linter | `scripts/build.sh` (`gawk` + `uglifyjs`) |

---

## 10. Phased Implementation Roadmap & Baseline Traceability

### 10.1 Implementation Phases
1. **Phase 1 — Scaffolding & Deployment Upgrade:**
   - Initialize Vite + React + TypeScript + VKUI + Vitest + ESLint in `src/` (keeping `source/` intact).
   - Upgrade `@vkontakte/vk-miniapps-deploy` and `@vkontakte/vk-bridge`, regenerate `package-lock.json`, and configure `vk-hosting-config.json` for **"Перенос Фото 4.0"** (`app_id: 54291183`, `index.html`).
   - Add RU/EN `i18n` setup and a local-dev Mock VK Bridge harness.
2. **Phase 2 — VK Platform Adapter & Reliable API Layer:**
   - Implement `RateLimiter`, `vkClient` (timeout/retry/dedup/error classification), Zod `validators`, `vkScripts`, and typed `endpoints`.
   - Unit test all reliability, rate-limiting, deduplication, and validation paths.
3. **Phase 3 — Storage, Web Worker & Task Engine:**
   - Implement `preferencesStore` (VK Bridge Storage + `localStorage`), `taskDb` (IndexedDB checkpoints & 10-item Undo stack), `background.worker.ts` (unthrottled ticks + perceptual hashing), and `taskEngine` (Pause/Resume/Abort/offline/visibility hooks).
   - Unit test state transitions, checkpoint persistence, and Undo FIFO/service-album rules.
4. **Phase 4 — Adaptive Browsing, Pagination, Selection, Filtering & Sorting UI:**
   - Build Owner/Album selectors, Create Album modal, 500-photo pagination bar (with page jump & press-and-hold), responsive photo grid, all selection workflows (`Shift+Click`, `All`/`Page`/`Visible`), client-side filter & sort sheet, and `byDate` dividers.
5. **Phase 5 — Lightbox, Mass Move, Server Reorder & Undo UI:**
   - Integrate responsive lightbox (inline selection + `Space` + slideshow + metadata), Move Selected, Move All (with Undo capture), Server-Side Reorder, Task Progress Bar, Resume Banner, and Undo History drawer.
6. **Phase 6 — Duplicate Search & Adaptive Export:**
   - Wire Web Worker perceptual hashing, similarity slider, Union-Find cluster merge, Smart Auto-Select rules, Duplicates grouped UI, and `fflate` ZIP Export + HTML/WebView fallback.
7. **Phase 7 — Polish, QA & Production Deploy to VK App 4.0:**
   - Built-in Welcome & Help modals, VK Bridge native Favorite/Recommend/Share actions, full cross-platform QA (`desktop_web`, `mobile_web`, iOS/Android VK WebViews), network chaos testing, and production deploy to **https://vk.ru/app54291183**.

### 10.2 Baseline Traceability Matrix

| Baseline ID | Requirement ID(s) | Status in v4.0 Design |
|---|---|---|
| `F-01` Launch & Auth | `FR-01` | Parity + `photos,groups` scope + token-expiry recovery |
| `F-02` Owner Context | `FR-02` | Parity + paginated >500 groups + XSS-safe decoding |
| `F-03` Albums & Create | `FR-03` | Parity + fixes group `album_ids` bug #3 |
| `F-04` Browsing & Pagination | `FR-04` | Parity (explicit 500-photo pages) + direct page jump + responsive grid |
| `F-05` Selection | `FR-05` | Parity + `Shift+Click` + mobile touch selection |
| `F-06` Lightbox / Slideshow | `FR-06` | Full Highslide parity in modern touch+keyboard React lightbox |
| `F-07` Sorting & Reorder | `FR-07` | Parity + client-side filters (text, date, likes, comments, dup-album) |
| `F-08` Mass Photo Move | `FR-08` | Parity + Undo support for Move Selected & Move All |
| `F-09` Duplicate Search | `FR-09` | Web Worker hashing + similarity slider + smart-select rules + Wall/Profile toggle |
| `F-10` Local Save / Export | `FR-10` | Redesigned as client-side ZIP + mobile WebView HTML fallback |
| `F-11` Help & Onboarding | `FR-11` | Built-in RU/EN VKUI Help + VK Bridge native actions (no OpenAPI) |
| `F-12` Dead Legacy Code | Section 1.2 | Explicitly excluded |
| `TR-01` Modern Stack | Sections 4, 9 | React + TypeScript + VKUI + Vite |
| `TR-02` Adaptive UI | `NFR-06`, Section 8 | Desktop, Mobile Web, iOS/Android WebViews |
| `TR-03` Rate Limits | `NFR-01`, Section 6.1 | Token-bucket ≤ 3 req/s + `execute` batching + Error `6` backoff |
| `TR-04` Network Reliability | `NFR-02`, `NFR-03`, Section 6.2–6.3 | Timeouts, backoff, attemptId dedup, idempotency, Zod validation |
| `TR-05` Pause/Resume/Abort/Undo | `NFR-04`, Sections 5.3, 7 | IndexedDB checkpoints + last 10 reversible Undo entries |
| `TR-06` Persistent Preferences | `NFR-07`, Section 5.2 | VK Bridge Storage + `localStorage` fallback |
| `TR-07` Background Tab | `NFR-05`, Section 7 | Web Worker ticker/hashing + Web Locks + mobile checkpoint resume |
| `TR-08` Security & Quality | `NFR-08`, Section 11 | Zero XSS/CDN, strict TS, Vitest + ESLint |
| Legacy Audit Bugs #1–#8 | `FR-01`, `FR-03`, `NFR-02`, `NFR-03`, `NFR-07`, `NFR-08` | All 8 audit defects explicitly resolved |

---

## 11. Verification & QA Strategy

### 11.1 Automated Verification Commands (Phases 1–7)
- `npm run typecheck` — `tsc --noEmit` across `src/` and worker targets.
- `npm run lint` — ESLint with React, TypeScript, and security rules.
- `npm test` — `vitest run` covering rate limiter, retry/dedup, Zod validators, task state machine, IndexedDB checkpoints, Undo stack, perceptual hashing, Hamming clustering, filtering/sorting, and pagination.
- `npm run build` — production Vite build to `build/` verified against `vk-hosting-config.json`.

### 11.2 Manual QA Matrix (Target: `https://vk.ru/app54291183`)
1. **Environments:** VK Desktop Web, Mobile Web (`m.vk.ru`), VK Android WebView, VK iOS WebView (both light & dark themes, RU & EN locales).
2. **Unstable network:** Slow 3G throttling, mid-task Offline → Online switch, simulated timed-out/malformed responses verifying zero duplicate moves and automatic recovery.
3. **Background & suspension:** Run 500+ photo move and duplicate scan in a background desktop tab for 2+ minutes verifying full throughput; reload mid-task to verify IndexedDB Resume banner and Undo restoration.
4. **VK edge cases:** Personal albums, moderated community albums, Saved (`-15`) non-reversible move warning, 10,000-photo overflow check, album reorder + undo reorder, desktop ZIP export and mobile WebView fallback.
