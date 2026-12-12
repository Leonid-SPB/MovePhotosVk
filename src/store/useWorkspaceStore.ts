import { create } from 'zustand';
import { APP_CONFIG, SERVICE_ALBUM_IDS, VIRTUAL_ALBUM_IDS } from '../config/constants';
import {
  type DestAlbumSelection,
  type SourceAlbumSelection,
} from '../domain/albums';
import {
  filterDuplicateGroupsByAlbum,
  flattenDuplicateGroups,
  paginateDuplicateGroups,
  pruneOrphanDuplicateGroups,
  selectDuplicatesByRule,
  type DuplicateGroup,
} from '../domain/duplicates';
import {
  applyPhotoFilters,
  applyPhotoSorting,
  computePagesCount,
  hasActiveFilters,
  slicePhotoPage,
} from '../domain/photos';
import type {
  DuplicateDatePreference,
  DuplicateKeepCriterion,
  FilterCriteria,
  SortRule,
  UserPreferencesV1,
  VkAlbum,
  VkGroup,
  VkPhoto,
} from '../domain/types';
import type { AppRuntime } from '../services/runtime';
import {
  clampThumbnailScale,
  DEFAULT_FILTERS,
  DEFAULT_PREFERENCES,
} from '../storage/preferencesStore';
import type { DuplicateScanCache } from '../tasks/runners/duplicateScanRunner';

export interface LoadingProgress {
  loaded: number;
  total: number;
}

interface WorkspaceState {
  initialized: boolean;
  userId: number;
  ownerId: number;
  groups: VkGroup[];
  albumsByOwner: Record<number, VkAlbum[]>;
  srcAlbum: SourceAlbumSelection;
  dstAlbum: DestAlbumSelection;
  dstAlbumCount: number;

  totalPhotosCount: number;
  pagesCount: number;
  currentPage: number;
  pagePhotos: VkPhoto[];
  pagesCache: Record<number, VkPhoto[]>;
  fullAlbumCache: VkPhoto[] | null;
  duplicateGroups: DuplicateGroup[];
  duplicatesPhotos: VkPhoto[];
  lastDuplicateScanCache: DuplicateScanCache | null;
  dirtyPage: boolean;

  loadingAlbums: boolean;
  loadingPhotos: boolean;
  loadingProgress: LoadingProgress | null;
  errorMessage: string | null;
  warningMessage: string | null;

  selectedIds: number[];
  allSelected: boolean;
  lastClickedIndex: number | null;

  preferences: UserPreferencesV1;
  sortRule: SortRule;
  reverseOrder: boolean;
  shuffleSeed: number;
  filters: FilterCriteria;

  // Actions
  initialize: (runtime: AppRuntime, userId: number, hasGroupsScope: boolean) => Promise<void>;
  setOwner: (runtime: AppRuntime, ownerId: number) => Promise<void>;
  setSrcAlbum: (runtime: AppRuntime, srcAlbum: SourceAlbumSelection) => Promise<void>;
  setDstAlbum: (runtime: AppRuntime, dstAlbum: DestAlbumSelection) => Promise<void>;
  refreshAlbums: (runtime: AppRuntime) => Promise<void>;
  createAlbum: (runtime: AppRuntime, title: string, description: string) => Promise<VkAlbum>;

  goToPage: (runtime: AppRuntime, pageIndex: number) => Promise<void>;
  refreshCurrentPage: (runtime: AppRuntime) => Promise<void>;
  cancelPhotoLoad: () => void;
  markPageDirty: () => void;
  removeMovedPhotos: (movedIds: number[], dstAlbumId: number) => void;
  prepareReorderLists: (
    runtime: AppRuntime,
  ) => Promise<{ previousPhotoIds: number[]; orderedPhotoIds: number[] }>;

  toggleSelectPhoto: (photoId: number, index: number, shiftKey?: boolean) => void;
  toggleSelectAll: () => void;
  toggleSelectPage: () => void;
  toggleSelectVisible: (visibleIds: number[]) => void;
  invertSelection: () => void;
  clearSelection: () => void;

  setDuplicateResults: (groups: DuplicateGroup[], scanCache?: DuplicateScanCache | null) => void;
  updateDuplicatePreferences: (
    runtime: AppRuntime,
    settings: Partial<{
      similarityThreshold: number;
      keepRuleOrder: DuplicateKeepCriterion[];
      keepDatePreference: DuplicateDatePreference;
      includeWallProfile: boolean;
    }>,
  ) => Promise<void>;
  updateDisplayPreferences: (
    runtime: AppRuntime,
    settings: Partial<{
      thumbnailScale: number;
      showPhotoDetails: boolean;
    }>,
    options?: { debounceMs?: number },
  ) => Promise<void>;
  resetOrderToAlbumDefault: (runtime: AppRuntime) => Promise<void>;
  markWelcomed: (runtime: AppRuntime) => Promise<void>;
  dismissFavoriteReminder: (runtime: AppRuntime) => Promise<void>;
  setLanguagePreference: (runtime: AppRuntime, lang: 'ru' | 'en') => Promise<void>;

  setSortRule: (runtime: AppRuntime, rule: SortRule) => Promise<void>;
  setReverseOrder: (runtime: AppRuntime, reverse: boolean) => Promise<void>;
  reshuffle: (runtime: AppRuntime) => Promise<void>;
  setFilters: (runtime: AppRuntime, nextFilters: FilterCriteria) => Promise<void>;
  resetFilters: (runtime: AppRuntime) => Promise<void>;

  clearMessages: () => void;
  setWarning: (msg: string | null) => void;
  setError: (msg: string | null) => void;
  resetStore: () => void;
}

let activePhotoLoadController: AbortController | null = null;
let displayPrefsSaveTimer: ReturnType<typeof setTimeout> | null = null;

function clearDisplayPrefsSaveTimer(): void {
  if (displayPrefsSaveTimer !== null) {
    clearTimeout(displayPrefsSaveTimer);
    displayPrefsSaveTimer = null;
  }
}

function cancelActivePhotoLoad(): AbortController {
  activePhotoLoadController?.abort();
  const next = new AbortController();
  activePhotoLoadController = next;
  return next;
}

function isAbortError(err: unknown): boolean {
  return (
    err instanceof Error &&
    (err.name === 'AbortError' || err.message.toLowerCase().includes('aborted'))
  );
}

function recomputeLocalView(
  sourcePhotos: VkPhoto[],
  sortRule: SortRule,
  reverseOrder: boolean,
  shuffleSeed: number,
  filters: FilterCriteria,
  isDuplicatesView: boolean,
  pageIndex: number,
): {
  totalPhotosCount: number;
  pagesCount: number;
  currentPage: number;
  pagePhotos: VkPhoto[];
} {
  const filtered = applyPhotoFilters(sourcePhotos, filters, isDuplicatesView);
  const sorted = isDuplicatesView
    ? filtered
    : applyPhotoSorting(filtered, sortRule, reverseOrder, shuffleSeed);
  const pagesCount = computePagesCount(sorted.length, APP_CONFIG.PHOTOS_PER_PAGE);
  const clampedPage = pagesCount > 0 ? Math.min(Math.max(0, pageIndex), pagesCount - 1) : 0;
  const pagePhotos = slicePhotoPage(sorted, clampedPage, APP_CONFIG.PHOTOS_PER_PAGE);

  return {
    totalPhotosCount: sorted.length,
    pagesCount,
    currentPage: clampedPage,
    pagePhotos,
  };
}

const INITIAL_STATE = {
  initialized: false,
  userId: 0,
  ownerId: 0,
  groups: [] as VkGroup[],
  albumsByOwner: {} as Record<number, VkAlbum[]>,
  srcAlbum: VIRTUAL_ALBUM_IDS.NONE as SourceAlbumSelection,
  dstAlbum: VIRTUAL_ALBUM_IDS.NONE as DestAlbumSelection,
  dstAlbumCount: 0,

  totalPhotosCount: 0,
  pagesCount: 0,
  currentPage: 0,
  pagePhotos: [] as VkPhoto[],
  pagesCache: {} as Record<number, VkPhoto[]>,
  fullAlbumCache: null as VkPhoto[] | null,
  duplicateGroups: [] as DuplicateGroup[],
  duplicatesPhotos: [] as VkPhoto[],
  lastDuplicateScanCache: null as DuplicateScanCache | null,
  dirtyPage: false,

  loadingAlbums: false,
  loadingPhotos: false,
  loadingProgress: null as LoadingProgress | null,
  errorMessage: null as string | null,
  warningMessage: null as string | null,

  selectedIds: [] as number[],
  allSelected: false,
  lastClickedIndex: null as number | null,

  preferences: { ...DEFAULT_PREFERENCES, filters: { ...DEFAULT_FILTERS } },
  sortRule: DEFAULT_PREFERENCES.sortRule as SortRule,
  reverseOrder: DEFAULT_PREFERENCES.reverseOrder,
  shuffleSeed: 1,
  filters: { ...DEFAULT_FILTERS },
};

export const useWorkspaceStore = create<WorkspaceState>((set, get) => {
  async function ensureFullAlbumLoaded(
    runtime: AppRuntime,
    ownerId: number,
    albumId: number,
    signal: AbortSignal,
  ): Promise<VkPhoto[]> {
    const existing = get().fullAlbumCache;
    if (existing !== null) {
      return existing;
    }

    set({ loadingPhotos: true, loadingProgress: { loaded: 0, total: 0 }, errorMessage: null });
    const count = await runtime.endpoints.getAlbumPhotoCount(ownerId, albumId, { signal });
    set({ loadingProgress: { loaded: 0, total: count } });

    if (count === 0) {
      set({ fullAlbumCache: [], loadingPhotos: false, loadingProgress: null });
      return [];
    }

    let loaded = 0;
    const res = await runtime.endpoints.getAlbumPhotosRange(ownerId, albumId, 0, count, false, {
      signal,
      onProgress: (delta, total) => {
        loaded += delta;
        set({ loadingProgress: { loaded, total } });
      },
    });

    const indexed = res.items.map((photo, idx) => ({ ...photo, originalIndex: idx }));
    set({ fullAlbumCache: indexed, loadingPhotos: false, loadingProgress: null });
    return indexed;
  }

  async function loadCurrentAlbumPage(runtime: AppRuntime, pageIndex: number): Promise<void> {
    const state = get();
    const { ownerId, srcAlbum, sortRule, reverseOrder, shuffleSeed, filters } = state;

    if (srcAlbum === VIRTUAL_ALBUM_IDS.NONE) {
      set({
        totalPhotosCount: 0,
        pagesCount: 0,
        currentPage: 0,
        pagePhotos: [],
        loadingPhotos: false,
        loadingProgress: null,
      });
      return;
    }

    if (srcAlbum === VIRTUAL_ALBUM_IDS.DUPLICATES) {
      const visibleGroups = filterDuplicateGroupsByAlbum(
        state.duplicateGroups,
        filters.duplicateAlbumId,
      );
      const dupPages = paginateDuplicateGroups(visibleGroups);
      const pagesCount = dupPages.length;
      const clampedPage = pagesCount > 0 ? Math.min(Math.max(0, pageIndex), pagesCount - 1) : 0;
      const currentDupPage = dupPages[clampedPage];
      const totalPhotosCount = flattenDuplicateGroups(visibleGroups).length;
      set({
        totalPhotosCount,
        pagesCount,
        currentPage: clampedPage,
        pagePhotos: currentDupPage?.photos ?? [],
        loadingPhotos: false,
        loadingProgress: null,
        dirtyPage: false,
      });
      return;
    }

    const controller = cancelActivePhotoLoad();
    const needsFullCache =
      sortRule !== 'byOrder' || hasActiveFilters(filters, false) || state.fullAlbumCache !== null;

    try {
      if (needsFullCache) {
        const allPhotos = await ensureFullAlbumLoaded(
          runtime,
          ownerId,
          srcAlbum,
          controller.signal,
        );
        if (controller.signal.aborted) return;
        const view = recomputeLocalView(
          allPhotos,
          sortRule,
          reverseOrder,
          shuffleSeed,
          filters,
          false,
          pageIndex,
        );
        set({ ...view, dirtyPage: false });
        return;
      }

      // Fast paginated mode (500 photos/page on demand)
      const cachedPage = state.pagesCache[pageIndex];
      if (cachedPage) {
        set({
          currentPage: pageIndex,
          pagePhotos: cachedPage,
          loadingPhotos: false,
          loadingProgress: null,
        });
        return;
      }

      set({ loadingPhotos: true, loadingProgress: null, errorMessage: null });
      const offset = pageIndex * APP_CONFIG.PHOTOS_PER_PAGE;
      const res = await runtime.endpoints.getAlbumPhotosRange(
        ownerId,
        srcAlbum,
        offset,
        APP_CONFIG.PHOTOS_PER_PAGE,
        reverseOrder,
        {
          signal: controller.signal,
          onProgress: (delta, total) => {
            const prev = get().loadingProgress?.loaded ?? 0;
            set({
              loadingProgress: {
                loaded: prev + delta,
                total: Math.min(APP_CONFIG.PHOTOS_PER_PAGE, Math.max(0, total - offset)),
              },
            });
          },
        },
      );

      if (controller.signal.aborted) return;

      const pagesCount = computePagesCount(res.count, APP_CONFIG.PHOTOS_PER_PAGE);
      const updatedCache = { ...get().pagesCache, [pageIndex]: res.items };

      set({
        totalPhotosCount: res.count,
        pagesCount,
        currentPage: pageIndex,
        pagePhotos: res.items,
        pagesCache: updatedCache,
        dirtyPage: false,
        loadingPhotos: false,
        loadingProgress: null,
      });
    } catch (err) {
      if (isAbortError(err)) return;
      set({
        loadingPhotos: false,
        loadingProgress: null,
        errorMessage: err instanceof Error ? err.message : String(err),
      });
    }
  }

  function applyPreferencesPatch(
    runtime: AppRuntime,
    partial: Partial<UserPreferencesV1>,
  ): Promise<UserPreferencesV1> {
    clearDisplayPrefsSaveTimer();
    const current = get().preferences;
    const next: UserPreferencesV1 = {
      ...current,
      ...partial,
      filters: partial.filters
        ? { ...current.filters, ...partial.filters }
        : current.filters,
      dismissedTips: partial.dismissedTips
        ? { ...current.dismissedTips, ...partial.dismissedTips }
        : current.dismissedTips,
    };
    // Update Zustand synchronously so rapid sequential edits never clobber each other
    set({ preferences: next });
    return runtime.preferencesStore.save(next);
  }

  return {
    ...INITIAL_STATE,

    async initialize(runtime, userId, hasGroupsScope) {
      set({ loadingAlbums: true, errorMessage: null, userId, ownerId: userId });

      try {
        const [prefs, albums, groups] = await Promise.all([
          runtime.preferencesStore.load(),
          runtime.endpoints.getAlbums(userId),
          hasGroupsScope
            ? runtime.endpoints.getUserGroups(userId).catch(() => [] as VkGroup[])
            : Promise.resolve([] as VkGroup[]),
        ]);

        set({
          initialized: true,
          userId,
          ownerId: userId,
          groups,
          albumsByOwner: { [userId]: albums },
          preferences: prefs,
          sortRule: prefs.sortRule,
          reverseOrder: prefs.reverseOrder,
          filters: { ...prefs.filters },
          loadingAlbums: false,
        });
      } catch (err) {
        set({
          loadingAlbums: false,
          errorMessage: err instanceof Error ? err.message : String(err),
        });
      }
    },

    async setOwner(runtime, ownerId) {
      cancelActivePhotoLoad();
      set({
        ownerId,
        srcAlbum: VIRTUAL_ALBUM_IDS.NONE,
        dstAlbum: VIRTUAL_ALBUM_IDS.NONE,
        dstAlbumCount: 0,
        totalPhotosCount: 0,
        pagesCount: 0,
        currentPage: 0,
        pagePhotos: [],
        pagesCache: {},
        fullAlbumCache: null,
        duplicateGroups: [],
        duplicatesPhotos: [],
        lastDuplicateScanCache: null,
        dirtyPage: false,
        selectedIds: [],
        allSelected: false,
        lastClickedIndex: null,
        errorMessage: null,
        warningMessage: null,
      });

      if (ownerId in get().albumsByOwner) {
        return;
      }

      set({ loadingAlbums: true });
      try {
        const albums = await runtime.endpoints.getAlbums(ownerId);
        set((s) => ({
          albumsByOwner: { ...s.albumsByOwner, [ownerId]: albums },
          loadingAlbums: false,
        }));
      } catch (err) {
        set({
          loadingAlbums: false,
          errorMessage: err instanceof Error ? err.message : String(err),
        });
      }
    },

    async refreshAlbums(runtime) {
      const ownerId = get().ownerId;
      set({ loadingAlbums: true, errorMessage: null });
      try {
        const albums = await runtime.endpoints.getAlbums(ownerId);
        set((s) => ({
          albumsByOwner: { ...s.albumsByOwner, [ownerId]: albums },
          loadingAlbums: false,
        }));
      } catch (err) {
        set({
          loadingAlbums: false,
          errorMessage: err instanceof Error ? err.message : String(err),
        });
      }
    },

    async setSrcAlbum(runtime, srcAlbum) {
      cancelActivePhotoLoad();
      const state = get();
      const prefs = state.preferences;

      // Coalesce switching to Found Duplicates into a single synchronous state update
      if (srcAlbum === VIRTUAL_ALBUM_IDS.DUPLICATES) {
        const visibleGroups = filterDuplicateGroupsByAlbum(
          state.duplicateGroups,
          state.filters.duplicateAlbumId,
        );
        const dupPages = paginateDuplicateGroups(visibleGroups);
        const visibleTotal = flattenDuplicateGroups(visibleGroups).length;
        set({
          srcAlbum,
          reverseOrder: prefs.reverseOrder,
          totalPhotosCount: visibleTotal,
          pagesCount: dupPages.length,
          currentPage: 0,
          pagePhotos: dupPages[0]?.photos ?? [],
          pagesCache: {},
          fullAlbumCache: null,
          dirtyPage: false,
          loadingPhotos: false,
          loadingProgress: null,
          selectedIds: [],
          allSelected: false,
          lastClickedIndex: null,
          errorMessage: null,
          warningMessage: null,
        });
        return;
      }

      const nextReverse =
        srcAlbum === SERVICE_ALBUM_IDS.SAVED
          ? prefs.savedAlbumReverseOrder
          : prefs.reverseOrder;

      set({
        srcAlbum,
        reverseOrder: nextReverse,
        totalPhotosCount: 0,
        pagesCount: 0,
        currentPage: 0,
        pagePhotos: [],
        pagesCache: {},
        fullAlbumCache: null,
        dirtyPage: false,
        selectedIds: [],
        allSelected: false,
        lastClickedIndex: null,
        errorMessage: null,
        warningMessage: null,
      });

      await loadCurrentAlbumPage(runtime, 0);
    },

    async setDstAlbum(runtime, dstAlbum) {
      set({ dstAlbum, warningMessage: null });
      if (dstAlbum === VIRTUAL_ALBUM_IDS.NONE || dstAlbum === VIRTUAL_ALBUM_IDS.EXPORT) {
        set({ dstAlbumCount: 0 });
        return;
      }

      if (typeof dstAlbum === 'number' && dstAlbum === get().srcAlbum) {
        set({ dstAlbumCount: get().totalPhotosCount });
        return;
      }

      try {
        const count = await runtime.endpoints.getAlbumPhotoCount(get().ownerId, dstAlbum);
        if (get().dstAlbum === dstAlbum) {
          set({ dstAlbumCount: count });
        }
      } catch {
        set({ dstAlbumCount: 0 });
      }
    },

    async createAlbum(runtime, title, description) {
      const ownerId = get().ownerId;
      const album = await runtime.endpoints.createAlbum(ownerId, title, description);
      set((s) => {
        const existing = s.albumsByOwner[ownerId] ?? [];
        return {
          albumsByOwner: {
            ...s.albumsByOwner,
            [ownerId]: [...existing, album],
          },
          dstAlbum: album.id,
          dstAlbumCount: 0,
        };
      });
      return album;
    },

    async goToPage(runtime, pageIndex) {
      const { pagesCount, allSelected } = get();
      if (allSelected || pagesCount <= 0) return;
      const clamped = Math.min(Math.max(0, pageIndex), pagesCount - 1);
      // Persist selected photo IDs across pages; only reset page-local Shift+Click anchor
      set({ lastClickedIndex: null });
      await loadCurrentAlbumPage(runtime, clamped);
    },

    async refreshCurrentPage(runtime) {
      const page = get().currentPage;
      set((s) => {
        const nextCache = { ...s.pagesCache };
        delete nextCache[page];
        return {
          pagesCache: nextCache,
          fullAlbumCache: null,
          dirtyPage: false,
          lastClickedIndex: null,
        };
      });
      await loadCurrentAlbumPage(runtime, page);
    },

    markPageDirty() {
      set({ dirtyPage: true });
    },

    cancelPhotoLoad() {
      activePhotoLoadController?.abort();
      activePhotoLoadController = null;
      set({
        loadingPhotos: false,
        loadingProgress: null,
      });
    },

    removeMovedPhotos(movedIds, dstAlbumId) {
      if (movedIds.length === 0) return;
      const movedSet = new Set(movedIds);
      set((s) => {
        const nextPagePhotos = s.pagePhotos.filter((p) => !movedSet.has(p.id));
        const nextTotal = Math.max(0, s.totalPhotosCount - movedSet.size);
        const nextFull = s.fullAlbumCache
          ? s.fullAlbumCache.filter((p) => !movedSet.has(p.id))
          : null;
        const nextDupGroups = pruneOrphanDuplicateGroups(s.duplicateGroups, movedSet);
        const nextDups = flattenDuplicateGroups(nextDupGroups);
        const nextScanCache = s.lastDuplicateScanCache
          ? {
              ...s.lastDuplicateScanCache,
              candidates:
                s.lastDuplicateScanCache.srcAlbumId !== null
                  ? s.lastDuplicateScanCache.candidates.filter((c) => !movedSet.has(c.id))
                  : s.lastDuplicateScanCache.candidates,
            }
          : null;
        const isDupView = s.srcAlbum === VIRTUAL_ALBUM_IDS.DUPLICATES;
        const visibleDupGroups = isDupView
          ? filterDuplicateGroupsByAlbum(nextDupGroups, s.filters.duplicateAlbumId)
          : [];
        const dupPages = isDupView ? paginateDuplicateGroups(visibleDupGroups) : [];
        const nextDupPagesCount = dupPages.length;
        const clampedDupPage =
          nextDupPagesCount > 0 ? Math.min(s.currentPage, nextDupPagesCount - 1) : 0;
        const finalPagePhotos = isDupView
          ? (dupPages[clampedDupPage]?.photos ?? [])
          : nextPagePhotos;
        const finalTotal = isDupView
          ? flattenDuplicateGroups(visibleDupGroups).length
          : nextTotal;
        const finalPagesCount = isDupView
          ? nextDupPagesCount
          : computePagesCount(finalTotal, APP_CONFIG.PHOTOS_PER_PAGE);
        const clampedRegularPage =
          finalPagesCount > 0 ? Math.min(s.currentPage, finalPagesCount - 1) : 0;
        const finalCurrentPage = isDupView ? clampedDupPage : clampedRegularPage;
        const nextPagesCache: Record<number, VkPhoto[]> = {
          [finalCurrentPage]: finalPagePhotos,
        };
        const nextDstCount =
          s.dstAlbum === dstAlbumId ? s.dstAlbumCount + movedIds.length : s.dstAlbumCount;

        return {
          pagePhotos: finalPagePhotos,
          pagesCache: nextPagesCache,
          fullAlbumCache: nextFull,
          duplicateGroups: nextDupGroups,
          duplicatesPhotos: nextDups,
          lastDuplicateScanCache: nextScanCache,
          totalPhotosCount: finalTotal,
          pagesCount: finalPagesCount,
          currentPage: finalCurrentPage,
          dstAlbumCount: nextDstCount,
          selectedIds: s.selectedIds.filter((id) => !movedSet.has(id)),
          dirtyPage: finalPagePhotos.length > 0,
        };
      });
    },

    async prepareReorderLists(runtime) {
      const state = get();
      if (typeof state.srcAlbum !== 'number') {
        return { previousPhotoIds: [], orderedPhotoIds: [] };
      }
      const controller = cancelActivePhotoLoad();
      const allPhotos = await ensureFullAlbumLoaded(
        runtime,
        state.ownerId,
        state.srcAlbum,
        controller.signal,
      );
      const previousPhotoIds = [...allPhotos]
        .sort((a, b) => (a.originalIndex ?? 0) - (b.originalIndex ?? 0))
        .map((p) => p.id);
      const orderedPhotoIds = applyPhotoSorting(
        allPhotos,
        state.sortRule,
        state.reverseOrder,
        state.shuffleSeed,
      ).map((p) => p.id);
      return { previousPhotoIds, orderedPhotoIds };
    },

    toggleSelectPhoto(photoId, index, shiftKey = false) {
      const { allSelected, selectedIds, lastClickedIndex, pagePhotos } = get();
      if (allSelected) return;

      const next = new Set(selectedIds);

      if (shiftKey && lastClickedIndex !== null && lastClickedIndex !== index) {
        const start = Math.min(lastClickedIndex, index);
        const end = Math.max(lastClickedIndex, index);
        const shouldSelect = !next.has(photoId);
        for (let i = start; i <= end; i++) {
          const item = pagePhotos[i];
          if (!item) continue;
          if (shouldSelect) {
            next.add(item.id);
          } else {
            next.delete(item.id);
          }
        }
      } else if (next.has(photoId)) {
        next.delete(photoId);
      } else {
        next.add(photoId);
      }

      set({
        selectedIds: Array.from(next),
        lastClickedIndex: index,
      });
    },

    toggleSelectAll() {
      const state = get();
      if (state.srcAlbum === VIRTUAL_ALBUM_IDS.DUPLICATES) {
        if (state.selectedIds.length > 0) {
          set({ allSelected: false, selectedIds: [], lastClickedIndex: null });
        } else {
          const visibleGroups = filterDuplicateGroupsByAlbum(
            state.duplicateGroups,
            state.filters.duplicateAlbumId,
          );
          const smartIds = selectDuplicatesByRule(
            visibleGroups,
            state.preferences.duplicateKeepRuleOrder,
            state.preferences.duplicateKeepDatePreference,
          );
          set({ allSelected: false, selectedIds: smartIds, lastClickedIndex: null });
        }
        return;
      }

      if (state.allSelected) {
        set({ allSelected: false, selectedIds: [], lastClickedIndex: null });
      } else {
        set({
          allSelected: true,
          selectedIds: state.pagePhotos.map((p) => p.id),
          lastClickedIndex: null,
        });
      }
    },

    toggleSelectPage() {
      const { pagePhotos, selectedIds, allSelected } = get();
      if (pagePhotos.length === 0) return;

      if (allSelected) {
        set({
          allSelected: false,
          selectedIds: [],
          lastClickedIndex: null,
        });
        return;
      }

      const selectedSet = new Set(selectedIds);
      const allPageSelected = pagePhotos.every((p) => selectedSet.has(p.id));

      for (const p of pagePhotos) {
        if (allPageSelected) {
          selectedSet.delete(p.id);
        } else {
          selectedSet.add(p.id);
        }
      }

      set({
        allSelected: false,
        selectedIds: Array.from(selectedSet),
        lastClickedIndex: null,
      });
    },

    toggleSelectVisible(visibleIds) {
      if (visibleIds.length === 0) return;
      const selectedSet = new Set(get().selectedIds);
      const allVisibleSelected = visibleIds.every((id) => selectedSet.has(id));

      for (const id of visibleIds) {
        if (allVisibleSelected) {
          selectedSet.delete(id);
        } else {
          selectedSet.add(id);
        }
      }

      set({
        allSelected: false,
        selectedIds: Array.from(selectedSet),
      });
    },

    invertSelection() {
      const { pagePhotos, selectedIds, allSelected } = get();
      if (pagePhotos.length === 0) return;

      if (allSelected) {
        set({
          allSelected: false,
          selectedIds: [],
          lastClickedIndex: null,
        });
        return;
      }

      const selectedSet = new Set(selectedIds);
      for (const p of pagePhotos) {
        if (selectedSet.has(p.id)) {
          selectedSet.delete(p.id);
        } else {
          selectedSet.add(p.id);
        }
      }

      set({
        allSelected: false,
        selectedIds: Array.from(selectedSet),
        lastClickedIndex: null,
      });
    },

    clearSelection() {
      set({ allSelected: false, selectedIds: [], lastClickedIndex: null });
    },

    setDuplicateResults(groups, scanCache) {
      const flat = flattenDuplicateGroups(groups);
      set((s) => {
        const visibleGroups = filterDuplicateGroupsByAlbum(groups, s.filters.duplicateAlbumId);
        const dupPages = paginateDuplicateGroups(visibleGroups);
        const visibleTotal = flattenDuplicateGroups(visibleGroups).length;
        return {
          srcAlbum: VIRTUAL_ALBUM_IDS.DUPLICATES,
          duplicateGroups: groups,
          duplicatesPhotos: flat,
          lastDuplicateScanCache: scanCache !== undefined ? scanCache : s.lastDuplicateScanCache,
          totalPhotosCount: visibleTotal,
          pagesCount: dupPages.length,
          currentPage: 0,
          pagePhotos: dupPages[0]?.photos ?? [],
          pagesCache: {},
          fullAlbumCache: null,
          dirtyPage: false,
          selectedIds: [],
          allSelected: false,
          lastClickedIndex: null,
        };
      });
    },

    async updateDuplicatePreferences(runtime, settings) {
      const partial: Partial<UserPreferencesV1> = {};
      if (settings.similarityThreshold !== undefined) {
        partial.duplicateSimilarityThreshold = settings.similarityThreshold;
      }
      if (settings.keepRuleOrder !== undefined) {
        partial.duplicateKeepRuleOrder = [...settings.keepRuleOrder];
        partial.duplicateKeepRule = settings.keepRuleOrder[0] ?? 'mostLikes';
      }
      if (settings.keepDatePreference !== undefined) {
        partial.duplicateKeepDatePreference = settings.keepDatePreference;
      }
      if (settings.includeWallProfile !== undefined) {
        partial.duplicateIncludeWallProfile = settings.includeWallProfile;
      }
      await applyPreferencesPatch(runtime, partial);
    },

    async updateDisplayPreferences(runtime, settings, options) {
      const partial: Partial<UserPreferencesV1> = {};
      if (settings.thumbnailScale !== undefined) {
        partial.thumbnailScale = clampThumbnailScale(settings.thumbnailScale);
      }
      if (settings.showPhotoDetails !== undefined) {
        partial.showPhotoDetails = settings.showPhotoDetails;
      }
      if (Object.keys(partial).length === 0) return;

      const debounceMs = options?.debounceMs ?? 0;
      if (debounceMs > 0) {
        const current = get().preferences;
        const next: UserPreferencesV1 = { ...current, ...partial };
        set({ preferences: next });
        clearDisplayPrefsSaveTimer();
        displayPrefsSaveTimer = setTimeout(() => {
          displayPrefsSaveTimer = null;
          void runtime.preferencesStore.save(get().preferences);
        }, debounceMs);
        return;
      }

      await applyPreferencesPatch(runtime, partial);
    },

    async resetOrderToAlbumDefault(runtime) {
      const isSaved = get().srcAlbum === SERVICE_ALBUM_IDS.SAVED;
      await applyPreferencesPatch(
        runtime,
        isSaved
          ? { sortRule: 'byOrder', savedAlbumReverseOrder: false }
          : { sortRule: 'byOrder', reverseOrder: false },
      );
      set({
        sortRule: 'byOrder',
        reverseOrder: false,
        pagesCache: {},
        fullAlbumCache: null,
        dirtyPage: false,
        selectedIds: [],
        allSelected: false,
        lastClickedIndex: null,
      });
      if (get().srcAlbum !== VIRTUAL_ALBUM_IDS.NONE) {
        await loadCurrentAlbumPage(runtime, 0);
      }
    },

    async markWelcomed(runtime) {
      if (get().preferences.welcomed) return;
      await applyPreferencesPatch(runtime, { welcomed: true });
    },

    async dismissFavoriteReminder(runtime) {
      await applyPreferencesPatch(runtime, { favoriteReminderDismissed: true });
    },

    async setLanguagePreference(runtime, lang) {
      await applyPreferencesPatch(runtime, { language: lang });
    },

    async setSortRule(runtime, rule) {
      set({
        sortRule: rule,
        selectedIds: [],
        allSelected: false,
        lastClickedIndex: null,
      });
      await applyPreferencesPatch(runtime, { sortRule: rule });
      if (get().srcAlbum !== VIRTUAL_ALBUM_IDS.NONE) {
        await loadCurrentAlbumPage(runtime, 0);
      }
    },

    async setReverseOrder(runtime, reverse) {
      const isSaved = get().srcAlbum === SERVICE_ALBUM_IDS.SAVED;
      set({
        reverseOrder: reverse,
        pagesCache: {},
        selectedIds: [],
        allSelected: false,
        lastClickedIndex: null,
      });
      await applyPreferencesPatch(
        runtime,
        isSaved ? { savedAlbumReverseOrder: reverse } : { reverseOrder: reverse },
      );
      if (get().srcAlbum !== VIRTUAL_ALBUM_IDS.NONE) {
        await loadCurrentAlbumPage(runtime, 0);
      }
    },

    async reshuffle(runtime) {
      set((s) => ({
        sortRule: 'byRandom',
        shuffleSeed: s.shuffleSeed + 1,
        selectedIds: [],
        allSelected: false,
      }));
      if (get().srcAlbum !== VIRTUAL_ALBUM_IDS.NONE) {
        await loadCurrentAlbumPage(runtime, 0);
      }
    },

    async setFilters(runtime, nextFilters) {
      set({
        filters: { ...nextFilters },
        selectedIds: [],
        allSelected: false,
        lastClickedIndex: null,
      });
      await applyPreferencesPatch(runtime, { filters: nextFilters });
      if (get().srcAlbum !== VIRTUAL_ALBUM_IDS.NONE) {
        await loadCurrentAlbumPage(runtime, 0);
      }
    },

    async resetFilters(runtime) {
      await get().setFilters(runtime, { ...DEFAULT_FILTERS });
    },

    clearMessages() {
      set({ errorMessage: null, warningMessage: null });
    },

    setWarning(msg) {
      set({ warningMessage: msg });
    },

    setError(msg) {
      set({ errorMessage: msg });
    },

    resetStore() {
      cancelActivePhotoLoad();
      clearDisplayPrefsSaveTimer();
      set({ ...INITIAL_STATE, filters: { ...DEFAULT_FILTERS } });
    },
  };
});
