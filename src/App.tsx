import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AdaptivityProvider,
  Alert,
  AppRoot,
  Banner,
  Button,
  ButtonGroup,
  ConfigProvider,
  Counter,
  Div,
  FixedLayout,
  Footnote,
  Group,
  ModalRoot,
  Panel,
  PanelHeader,
  PanelHeaderButton,
  Placeholder,
  Popover,
  ScreenSpinner,
  Separator,
  SplitCol,
  SplitLayout,
  Text,
  View,
} from '@vkontakte/vkui';
import type { PlatformType } from '@vkontakte/vkui';
import {
  Icon16Cancel,
  Icon16Dropdown,
  Icon20ArrowDownOutline,
  Icon20ArrowUpOutline,
  Icon20CopyOutline,
  Icon20FilterOutline,
  Icon20LikeOutline,
  Icon20ShareOutline,
  Icon24GlobeOutline,
  Icon24HelpOutline,
  Icon24HistoryBackwardOutline,
  Icon24SlidersVerticalOutline,
  Icon28ErrorCircleOutline,
  Icon28FavoriteOutline,
  Icon28HelpOutline,
} from '@vkontakte/icons';
import {
  CREATE_ALBUM_MODAL_ID,
  CreateAlbumModal,
} from './components/albums/CreateAlbumModal';
import {
  DESTINATION_PICKER_MODAL_ID,
  DestinationPickerModal,
} from './components/albums/DestinationPickerModal';
import { OwnerAndAlbumBar } from './components/albums/OwnerAndAlbumBar';
import { DuplicateGroupList } from './components/duplicates/DuplicateGroupList';
import {
  DUPLICATE_SETTINGS_MODAL_ID,
  DuplicateSettingsModal,
  type DuplicateScanSettings,
} from './components/duplicates/DuplicateSettingsModal';
import { HELP_MODAL_ID, HelpModal } from './components/help/HelpModal';
import { WELCOME_MODAL_ID, WelcomeModal } from './components/help/WelcomeModal';
import { PhotoLightbox } from './components/lightbox/PhotoLightbox';
import {
  FILTER_SORT_MODAL_ID,
  FilterSortModal,
} from './components/photos/FilterSortModal';
import { PaginationBar } from './components/photos/PaginationBar';
import { PhotoGrid } from './components/photos/PhotoGrid';
import { SelectionToolbar } from './components/photos/SelectionToolbar';
import {
  VIEW_SETTINGS_MODAL_ID,
  ViewSettingsContent,
  ViewSettingsModal,
} from './components/photos/ViewSettings';
import { ResumeCheckpointBanner } from './components/tasks/ResumeCheckpointBanner';
import { TaskProgressCard } from './components/tasks/TaskProgressCard';
import {
  UNDO_HISTORY_MODAL_ID,
  UndoHistoryModal,
} from './components/tasks/UndoHistoryModal';
import { APP_CONFIG, VIRTUAL_ALBUM_IDS } from './config/constants';
import { checkAlbumOverflow, getPrimaryActionMode } from './domain/albums';
import {
  filterDuplicateGroupsByAlbum,
  flattenDuplicateGroups,
  paginateDuplicateGroups,
} from './domain/duplicates';
import { applyPhotoFilters, countActiveFilters, hasActiveFilters } from './domain/photos';
import type { TaskCheckpoint, UndoRecord, VkPhoto } from './domain/types';
import { detectInitialLanguage } from './i18n/detect';
import { I18nProvider, useI18n } from './i18n';
import {
  detectRuntimeCapabilities,
  type RuntimeCapabilities,
} from './platform/capabilities';
import { parseLaunchParams, type LaunchParams } from './platform/launchParams';
import {
  computeDesktopIframeSize,
  createVkBridgeAdapter,
  type AppearanceType,
  type DesktopIframeSize,
  type VkBridgeAdapter,
  type VkConfigUpdate,
} from './platform/vkBridge';
import { createAppRuntime, type AppRuntime } from './services/runtime';
import {
  readRecentDestinations,
  recordRecentDestination,
} from './storage/recentDestinations';
import { useWorkspaceStore } from './store/useWorkspaceStore';
import {
  runDuplicateReclusterTask,
  runDuplicateScanTask,
} from './tasks/runners/duplicateScanRunner';
import { runExportTask } from './tasks/runners/exportRunner';
import {
  resumeMoveAllCheckpoint,
  runMoveAllTask,
} from './tasks/runners/moveAllRunner';
import {
  resumeMoveSelectedCheckpoint,
  runMoveSelectedTask,
} from './tasks/runners/moveSelectedRunner';
import {
  resumeReorderCheckpoint,
  runReorderTask,
} from './tasks/runners/reorderRunner';
import type { TaskSnapshot } from './tasks/taskEngine';
import { executeUndoRecord, resumeUndoCheckpoint } from './tasks/undoService';

type BootPhase = 'init' | 'auth' | 'ready' | 'error';

interface AuthState {
  accessToken: string;
  hasGroupsScope: boolean;
}

const MOBILE_RANGE_HINT_STORAGE_KEY = 'movephotos_vk_mobile_range_hint_dismissed_v1';

function readMobileRangeHintDismissed(): boolean {
  try {
    return localStorage.getItem(MOBILE_RANGE_HINT_STORAGE_KEY) === '1';
  } catch {
    return false;
  }
}

function writeMobileRangeHintDismissed(): void {
  try {
    localStorage.setItem(MOBILE_RANGE_HINT_STORAGE_KEY, '1');
  } catch {
    // Ignore restricted storage
  }
}

const IDLE_TASK_SNAPSHOT: TaskSnapshot = {
  id: null,
  type: null,
  status: 'idle',
  label: '',
  processed: 0,
  total: 0,
  percent: 0,
  failedCount: 0,
  errorMessage: null,
  pauseReason: null,
  etaSeconds: null,
};

function isUserCancelledBridgeError(err: unknown): boolean {
  if (!err || typeof err !== 'object') {
    return false;
  }
  const obj = err as {
    error_code?: number;
    error_reason?: string;
    message?: string;
    error_data?: { error_code?: number; error_reason?: string };
  };
  const code = obj.error_data?.error_code ?? obj.error_code;
  if (code === 4) {
    return true;
  }
  const reason = `${obj.error_data?.error_reason ?? ''} ${obj.error_reason ?? ''} ${obj.message ?? ''}`;
  return /user denied|cancel/i.test(reason);
}

function resolveVkuiPlatform(vkPlatform: LaunchParams['vkPlatform']): PlatformType {
  if (vkPlatform === 'desktop_web' || vkPlatform === 'unknown') {
    return 'vkcom';
  }
  if (
    vkPlatform === 'mobile_iphone' ||
    vkPlatform === 'mobile_ipad' ||
    vkPlatform === 'mobile_iphone_messenger'
  ) {
    return 'ios';
  }
  return 'android';
}

interface AppContentProps {
  bridge: VkBridgeAdapter;
  runtime: AppRuntime | null;
  capabilities: RuntimeCapabilities;
  initialIsFavorite: boolean;
  bootPhase: BootPhase;
  bootError: string | null;
  authState: AuthState | null;
  onRetryBoot: () => void;
}

function AppContent({
  bridge,
  runtime,
  capabilities,
  initialIsFavorite,
  bootPhase,
  bootError,
  authState,
  onRetryBoot,
}: AppContentProps) {
  const { language, setLanguage, t } = useI18n();
  const [favoriteAdded, setFavoriteAdded] = useState(initialIsFavorite);
  const [canRecommend, setCanRecommend] = useState(false);
  const [welcomeShownThisSession, setWelcomeShownThisSession] = useState(false);
  const [bookmarkReminderHidden, setBookmarkReminderHidden] = useState(false);
  const [dismissedServiceWarnings, setDismissedServiceWarnings] = useState<Set<string>>(
    () => new Set(),
  );
  const [mobileRangeHintDismissed, setMobileRangeHintDismissed] = useState<boolean>(() =>
    readMobileRangeHintDismissed(),
  );
  const [isNarrowViewport, setIsNarrowViewport] = useState<boolean>(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
      return false;
    }
    return window.matchMedia('(max-width: 767px)').matches;
  });
  const [confirmAlert, setConfirmAlert] = useState<{
    title: string;
    description: string;
    confirmLabel: string;
    onConfirm: () => void;
  } | null>(null);
  const [activeModal, setActiveModal] = useState<string | null>(null);
  const [viewPopoverOpen, setViewPopoverOpen] = useState(false);
  const [lightboxState, setLightboxState] = useState<{ open: boolean; index: number }>({
    open: false,
    index: 0,
  });
  const [taskSnapshot, setTaskSnapshot] = useState<TaskSnapshot>(IDLE_TASK_SNAPSHOT);
  const [taskSummary, setTaskSummary] = useState<string | null>(null);
  const [checkpoints, setCheckpoints] = useState<TaskCheckpoint[]>([]);
  const [undoRecords, setUndoRecords] = useState<UndoRecord[]>([]);
  const visibleIdsRef = useRef<number[]>([]);
  const welcomeTriggeredRef = useRef(false);
  const albumBarRef = useRef<HTMLDivElement | null>(null);
  const galleryTopAnchorRef = useRef<HTMLDivElement | null>(null);
  const stickyControlsRef = useRef<HTMLDivElement | null>(null);
  const galleryBodyRef = useRef<HTMLDivElement | null>(null);
  const bottomDockRef = useRef<HTMLDivElement | null>(null);
  const scrollJumpGraceUntilRef = useRef(0);
  const [showScrollTop, setShowScrollTop] = useState(false);
  const [savedScrollY, setSavedScrollY] = useState<number | null>(null);
  const [bottomDockHeight, setBottomDockHeight] = useState<number>(66);
  const [stickyControlsHeight, setStickyControlsHeight] = useState<number>(96);
  const [lockedGalleryHeight, setLockedGalleryHeight] = useState<number | null>(null);
  const [recentDestinations, setRecentDestinations] = useState<number[]>([]);

  const store = useWorkspaceStore();

  useEffect(() => {
    if (store.ownerId) {
      setRecentDestinations(readRecentDestinations(store.ownerId));
    } else {
      setRecentDestinations([]);
    }
  }, [store.ownerId]);

  // Sync persisted user language preference and show first-run Welcome modal on real VK host
  useEffect(() => {
    if (bootPhase !== 'ready' || !runtime) return;
    if (store.preferences.language === 'ru' || store.preferences.language === 'en') {
      setLanguage(store.preferences.language);
    }
    if (!bridge.isMock && !store.preferences.welcomed && !welcomeTriggeredRef.current) {
      welcomeTriggeredRef.current = true;
      setWelcomeShownThisSession(true);
      setActiveModal(WELCOME_MODAL_ID);
    }
  }, [bootPhase, runtime, bridge.isMock, store.preferences.language, store.preferences.welcomed, setLanguage]);

  // Enable native Recommend action only on VK mobile clients that support VKWebAppRecommend
  useEffect(() => {
    if (bootPhase !== 'ready' || !capabilities.isMobileWebView) {
      setCanRecommend(false);
      return;
    }
    let cancelled = false;
    void bridge.supports('VKWebAppRecommend').then((supported) => {
      if (!cancelled) {
        setCanRecommend(supported);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [bootPhase, capabilities.isMobileWebView, bridge]);

  const handleToggleLanguage = useCallback(() => {
    const nextLang = language === 'ru' ? 'en' : 'ru';
    setLanguage(nextLang);
    if (runtime) {
      void store.setLanguagePreference(runtime, nextLang);
    }
  }, [language, setLanguage, runtime, store]);
  const albums = useMemo(
    () => store.albumsByOwner[store.ownerId] ?? [],
    [store.albumsByOwner, store.ownerId],
  );
  const srcAlbumObj = useMemo(
    () =>
      typeof store.srcAlbum === 'number'
        ? albums.find((a) => a.id === store.srcAlbum)
        : undefined,
    [albums, store.srcAlbum],
  );
  const effectiveReorderAlbumCount = Math.max(store.totalPhotosCount, srcAlbumObj?.size ?? 0);
  const albumTitleMap = useMemo(() => {
    const map: Record<number, string> = {};
    for (const a of albums) {
      map[a.id] = a.title;
    }
    return map;
  }, [albums]);

  const isDuplicatesView = store.srcAlbum === VIRTUAL_ALBUM_IDS.DUPLICATES;
  const visibleDuplicateGroups = useMemo(
    () =>
      isDuplicatesView
        ? filterDuplicateGroupsByAlbum(store.duplicateGroups, store.filters.duplicateAlbumId)
        : [],
    [isDuplicatesView, store.duplicateGroups, store.filters.duplicateAlbumId],
  );
  const duplicatePages = useMemo(
    () => (isDuplicatesView ? paginateDuplicateGroups(visibleDuplicateGroups) : []),
    [isDuplicatesView, visibleDuplicateGroups],
  );
  const currentDuplicatePage = duplicatePages[store.currentPage] ?? duplicatePages[0] ?? null;
  const lightboxPhotos = useMemo(
    () => (isDuplicatesView ? flattenDuplicateGroups(visibleDuplicateGroups) : store.pagePhotos),
    [isDuplicatesView, visibleDuplicateGroups, store.pagePhotos],
  );
  const isMobileLayout = !capabilities.isDesktopWeb || isNarrowViewport;

  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
      return;
    }
    const mq = window.matchMedia('(max-width: 767px)');
    const onChange = (e: MediaQueryListEvent) => setIsNarrowViewport(e.matches);
    setIsNarrowViewport(mq.matches);
    if (typeof mq.addEventListener === 'function') {
      mq.addEventListener('change', onChange);
      return () => mq.removeEventListener('change', onChange);
    }
    return undefined;
  }, []);

  const activeFiltersCount = countActiveFilters(store.filters, isDuplicatesView);
  const hasCustomSort = store.sortRule !== 'byOrder' || store.reverseOrder;
  const filterBadgeCount = activeFiltersCount + (hasCustomSort ? 1 : 0);
  const actionMode = getPrimaryActionMode(store.srcAlbum, store.dstAlbum);
  const isTaskBusy = taskSnapshot.status === 'running' || taskSnapshot.status === 'paused';

  const refreshTaskStorage = useCallback(async () => {
    if (!runtime) return;
    const [cps, undos] = await Promise.all([
      runtime.taskDb.listCheckpoints(store.ownerId),
      runtime.taskDb.listUndoRecords(store.ownerId),
    ]);
    setCheckpoints(cps);
    setUndoRecords(undos);
  }, [runtime, store.ownerId]);

  useEffect(() => {
    if (!runtime) return;
    return runtime.taskEngine.subscribe((snap) => {
      setTaskSnapshot(snap);
    });
  }, [runtime]);

  useEffect(() => {
    if (!runtime || bootPhase !== 'ready') return;
    void refreshTaskStorage();
  }, [runtime, bootPhase, store.ownerId, taskSnapshot.status, refreshTaskStorage]);

  // Show the quick scroll-up button once the album-selection bar scrolls above the viewport,
  // and clear the "Return" bookmark if the user manually scrolls down again.
  useEffect(() => {
    if (bootPhase !== 'ready') {
      setShowScrollTop(false);
      setSavedScrollY(null);
      return;
    }

    const updateFromScroll = () => {
      const y = typeof window !== 'undefined' ? window.scrollY : 0;
      const el = albumBarRef.current;
      const pastAlbumBar = el ? el.getBoundingClientRect().bottom < 0 || y > 240 : y > 240;
      setShowScrollTop(pastAlbumBar);
      if (pastAlbumBar && Date.now() > scrollJumpGraceUntilRef.current) {
        setSavedScrollY(null);
      }
    };

    let observer: IntersectionObserver | null = null;
    if (typeof IntersectionObserver !== 'undefined' && albumBarRef.current) {
      observer = new IntersectionObserver(
        (entries) => {
          const entry = entries[0];
          if (!entry) return;
          const pastAlbumBar = !entry.isIntersecting && entry.boundingClientRect.top < 0;
          setShowScrollTop(pastAlbumBar);
          if (pastAlbumBar && Date.now() > scrollJumpGraceUntilRef.current) {
            setSavedScrollY(null);
          }
        },
        { threshold: 0 },
      );
      observer.observe(albumBarRef.current);
    }

    window.addEventListener('scroll', updateFromScroll, { passive: true });
    return () => {
      observer?.disconnect();
      window.removeEventListener('scroll', updateFromScroll);
    };
  }, [bootPhase]);

  // Clear saved scroll bookmark whenever the gallery view context changes
  useEffect(() => {
    setSavedScrollY(null);
  }, [
    store.ownerId,
    store.srcAlbum,
    store.currentPage,
    store.sortRule,
    store.reverseOrder,
    store.filters,
  ]);

  // Keep bottom spacer, scroll button offset, and visible-selection observer synced to the actual bottom dock height
  useEffect(() => {
    if (bootPhase !== 'ready') return;
    const el = bottomDockRef.current;
    if (!el) return;

    const syncHeight = () => {
      const measured = Math.ceil(el.getBoundingClientRect().height || el.offsetHeight || 66);
      if (measured > 0) {
        setBottomDockHeight(measured);
      }
    };
    syncHeight();

    if (typeof ResizeObserver === 'undefined') {
      return undefined;
    }
    const ro = new ResizeObserver(syncHeight);
    ro.observe(el);
    return () => ro.disconnect();
  }, [
    bootPhase,
    isMobileLayout,
    store.srcAlbum,
    store.dstAlbum,
    taskSnapshot.status,
    store.errorMessage,
    store.warningMessage,
  ]);

  // Track sticky top controls height so viewport-fill gallery min-height and sticky loader stay accurate
  useEffect(() => {
    if (bootPhase !== 'ready') return;
    const el = stickyControlsRef.current;
    if (!el) return;

    const syncHeight = () => {
      const measured = Math.ceil(el.getBoundingClientRect().height || el.offsetHeight || 96);
      if (measured > 0) {
        setStickyControlsHeight(measured);
      }
    };
    syncHeight();

    if (typeof ResizeObserver === 'undefined') {
      return undefined;
    }
    const ro = new ResizeObserver(syncHeight);
    ro.observe(el);
    return () => ro.disconnect();
  }, [bootPhase, isMobileLayout, isDuplicatesView, mobileRangeHintDismissed]);

  // Release temporary gallery height lock once page refresh finishes loading
  useEffect(() => {
    if (!store.loadingPhotos) {
      setLockedGalleryHeight(null);
    }
  }, [store.loadingPhotos]);

  const handleGoToPage = useCallback(
    (pageIdx: number) => {
      if (!runtime) return;
      const anchor = galleryTopAnchorRef.current;
      if (anchor && typeof window !== 'undefined' && typeof window.scrollTo === 'function') {
        const galleryTop = Math.ceil(anchor.getBoundingClientRect().top + window.scrollY);
        if (window.scrollY > galleryTop) {
          window.scrollTo({ top: galleryTop, behavior: 'auto' });
        }
      }
      void store.goToPage(runtime, pageIdx);
    },
    [runtime, store],
  );

  const handleRefreshPage = useCallback(() => {
    if (!runtime) return;
    const bodyEl = galleryBodyRef.current;
    if (bodyEl) {
      const currentHeight = Math.ceil(bodyEl.getBoundingClientRect().height || bodyEl.offsetHeight);
      if (currentHeight > 0) {
        setLockedGalleryHeight(currentHeight);
      }
    }
    void store.refreshCurrentPage(runtime);
  }, [runtime, store]);

  const handleDismissMobileRangeHint = useCallback(() => {
    setMobileRangeHintDismissed(true);
    writeMobileRangeHintDismissed();
  }, []);

  const handleScrollToTop = useCallback(() => {
    const currentY = typeof window !== 'undefined' ? window.scrollY : 0;
    if (currentY > 100) {
      setSavedScrollY(currentY);
      scrollJumpGraceUntilRef.current = Date.now() + 900;
    }
    const el = albumBarRef.current;
    if (el && typeof el.scrollIntoView === 'function') {
      el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
    if (typeof window !== 'undefined' && typeof window.scrollTo === 'function') {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  }, []);

  const handleScrollBack = useCallback(() => {
    if (savedScrollY === null) return;
    const targetY = savedScrollY;
    setSavedScrollY(null);
    scrollJumpGraceUntilRef.current = Date.now() + 900;
    if (typeof window !== 'undefined' && typeof window.scrollTo === 'function') {
      window.scrollTo({ top: targetY, behavior: 'smooth' });
    }
  }, [savedScrollY]);

  const handleVisibleIdsChange = useCallback((ids: number[]) => {
    visibleIdsRef.current = ids;
  }, []);

  const handleZoomPhoto = useCallback((_photo: VkPhoto, idx: number) => {
    setLightboxState({ open: true, index: idx });
  }, []);

  const handleOwnerChange = useCallback(
    (nextOwnerId: number) => {
      if (!runtime) return;
      void store.setOwner(runtime, nextOwnerId);
    },
    [runtime, store],
  );

  const handleSrcAlbumChange = useCallback(
    (nextSrc: typeof store.srcAlbum) => {
      if (!runtime) return;
      void store.setSrcAlbum(runtime, nextSrc);
    },
    [runtime, store],
  );

  const handleDstAlbumChange = useCallback(
    (nextDst: typeof store.dstAlbum) => {
      if (!runtime) return;
      void store.setDstAlbum(runtime, nextDst);
    },
    [runtime, store],
  );

  const handleOpenCreateAlbum = useCallback(() => {
    setActiveModal(CREATE_ALBUM_MODAL_ID);
  }, []);

  const handleRefreshAlbums = useCallback(() => {
    if (!runtime) return;
    void store.refreshAlbums(runtime);
  }, [runtime, store]);

  const handleToggleVisible = useCallback(() => {
    const ids =
      visibleIdsRef.current.length > 0
        ? visibleIdsRef.current
        : store.pagePhotos.slice(0, 16).map((p) => p.id);
    store.toggleSelectVisible(ids);
  }, [store]);

  const handleAddToFavorites = useCallback(async () => {
    try {
      const added = await bridge.addToFavorites();
      if (added) setFavoriteAdded(true);
    } catch {
      // User dismissed
    }
  }, [bridge]);

  const handleRecommend = useCallback(async () => {
    try {
      const ok = await bridge.recommend();
      if (ok) return;
    } catch (err) {
      if (isUserCancelledBridgeError(err)) return;
    }

    // Fallback to VKWebAppShare if VKWebAppRecommend is unavailable (e.g., before catalog approval)
    try {
      const shared = await bridge.share(APP_CONFIG.APP_URL);
      if (shared) return;
    } catch (err) {
      if (isUserCancelledBridgeError(err)) return;
    }

    store.setWarning(t('recommendUnavailableNote'));
  }, [bridge, store, t]);

  const handleShare = useCallback(async () => {
    try {
      await bridge.share(APP_CONFIG.APP_URL);
    } catch {
      // User dismissed
    }
  }, [bridge]);

  const handleOpenSupport = useCallback(() => {
    bridge.openLink(APP_CONFIG.SUPPORT_GROUP_URL);
  }, [bridge]);

  const getAlbumLabel = useCallback(
    (albumId: number | string): string => {
      if (albumId === VIRTUAL_ALBUM_IDS.DUPLICATES) return t('duplicatesAlbum');
      if (typeof albumId === 'number') {
        return albumTitleMap[albumId] ?? `#${albumId}`;
      }
      return String(albumId);
    },
    [albumTitleMap, t],
  );

  const executeExportAction = useCallback(
    async (exportPhotos: VkPhoto[]) => {
      if (!runtime || exportPhotos.length === 0) return;

      const srcAlbumDescription =
        typeof store.srcAlbum === 'number'
          ? (albums.find((a) => a.id === store.srcAlbum)?.description ?? '')
          : '';

      const outcome = await runExportTask({
        ownerId: store.ownerId,
        albumTitle: getAlbumLabel(store.srcAlbum),
        albumDescription: srcAlbumDescription,
        photos: exportPhotos,
        supportsZipDownload: capabilities.supportsBlobDownload,
        taskEngine: runtime.taskEngine,
        label: t('exportZipLabel'),
      });

      if (outcome.modeUsed === 'html_fallback') {
        store.setWarning(t('exportHtmlFallbackNote'));
      } else if (outcome.modeUsed === 'unsupported') {
        store.setWarning(t('exportUnsupportedNote'));
      }
      store.clearSelection();
    },
    [runtime, store, albums, getAlbumLabel, capabilities.supportsBlobDownload, t],
  );

  const executeReorderAction = useCallback(async () => {
    if (!runtime || typeof store.srcAlbum !== 'number' || store.srcAlbum <= 0) return;

    const { previousPhotoIds, orderedPhotoIds } = await store.prepareReorderLists(runtime);
    const alreadyInOrder =
      orderedPhotoIds.length === previousPhotoIds.length &&
      orderedPhotoIds.every((id, idx) => id === previousPhotoIds[idx]);
    if (orderedPhotoIds.length < 2 || alreadyInOrder) {
      store.setWarning(t('reorderUnchangedNote'));
      return;
    }

    const outcome = await runReorderTask({
      ownerId: store.ownerId,
      albumId: store.srcAlbum,
      albumTitle: getAlbumLabel(store.srcAlbum),
      orderedPhotoIds,
      previousPhotoIds,
      endpoints: runtime.endpoints,
      taskEngine: runtime.taskEngine,
      label: t('taskTypeReorder'),
    });

    if (outcome.snapshot.status === 'completed') {
      await store.resetOrderToAlbumDefault(runtime);
    } else {
      if (outcome.snapshot.status === 'aborted') {
        store.setWarning(
          `${t('reorderAbortedSummary')}: ${outcome.reorderedCount} / ${orderedPhotoIds.length}`,
        );
      }
      await store.refreshCurrentPage(runtime);
    }
    await refreshTaskStorage();
  }, [runtime, store, t, getAlbumLabel, refreshTaskStorage]);

  const hasSelectedPhotos = store.allSelected || store.selectedIds.length > 0;
  const selectedPhotoCount = store.allSelected
    ? store.totalPhotosCount
    : store.selectedIds.length;
  const isChooseDstAction =
    actionMode === 'none' &&
    hasSelectedPhotos &&
    store.srcAlbum !== VIRTUAL_ALBUM_IDS.NONE;

  const handlePrimaryAction = useCallback(async () => {
    if (!runtime || isTaskBusy) return;
    if (isChooseDstAction) {
      setActiveModal(DESTINATION_PICKER_MODAL_ID);
      return;
    }
    store.clearMessages();
    setTaskSummary(null);

    if (actionMode === 'export') {
      const selectedSet = new Set(store.selectedIds);
      let exportPool: VkPhoto[];
      if (isDuplicatesView) {
        exportPool = lightboxPhotos;
      } else if (store.fullAlbumCache) {
        exportPool = applyPhotoFilters(store.fullAlbumCache, store.filters, false);
      } else {
        const byId = new Map<number, VkPhoto>();
        const pageIndices = Object.keys(store.pagesCache)
          .map(Number)
          .sort((a, b) => a - b);
        for (const pageIdx of pageIndices) {
          for (const p of store.pagesCache[pageIdx] ?? []) {
            byId.set(p.id, p);
          }
        }
        for (const p of store.pagePhotos) {
          byId.set(p.id, p);
        }
        exportPool = Array.from(byId.values());
      }
      const exportPhotos = exportPool.filter((p) => store.allSelected || selectedSet.has(p.id));
      if (exportPhotos.length === 0) return;

      if (
        exportPhotos.length > 100 &&
        (capabilities.isMobileWebView || !capabilities.supportsBlobDownload)
      ) {
        setConfirmAlert({
          title: t('exportLargeMobileTitle'),
          description: `${t('exportLargeMobileDesc')} (${exportPhotos.length})`,
          confirmLabel: t('exportContinueBtn'),
          onConfirm: () => {
            void executeExportAction(exportPhotos);
          },
        });
        return;
      }

      await executeExportAction(exportPhotos);
      return;
    }

    if (actionMode === 'reorder' && typeof store.srcAlbum === 'number' && store.srcAlbum > 0) {
      const unchanged = store.sortRule === 'byOrder' && !store.reverseOrder;
      if (unchanged || effectiveReorderAlbumCount < 2) {
        store.setWarning(t('reorderUnchangedNote'));
        return;
      }

      if (hasActiveFilters(store.filters, false)) {
        setConfirmAlert({
          title: t('reorderFilteredTitle'),
          description: t('reorderFilteredDesc'),
          confirmLabel: t('actionReorder'),
          onConfirm: () => {
            void executeReorderAction();
          },
        });
        return;
      }

      await executeReorderAction();
      return;
    }

    if (actionMode === 'move' && typeof store.dstAlbum === 'number') {
      const dstAlbumId = store.dstAlbum;
      const srcTitle = getAlbumLabel(store.srcAlbum);
      const dstTitle = getAlbumLabel(dstAlbumId);

      // Full-album server-side move (unfiltered album with "All" selected)
      if (
        store.allSelected &&
        typeof store.srcAlbum === 'number' &&
        !hasActiveFilters(store.filters, false)
      ) {
        const overflow = checkAlbumOverflow(store.totalPhotosCount, store.dstAlbumCount);
        if (overflow.overflow) {
          store.setWarning(t('overflowError'));
          return;
        }

        const totalPlanned = store.totalPhotosCount;
        const outcome = await runMoveAllTask({
          ownerId: store.ownerId,
          srcAlbumId: store.srcAlbum,
          targetAlbumId: dstAlbumId,
          srcAlbumTitle: srcTitle,
          dstAlbumTitle: dstTitle,
          totalPhotos: totalPlanned,
          endpoints: runtime.endpoints,
          taskEngine: runtime.taskEngine,
          label: t('taskTypeMoveAll'),
          onBatchMoved: (ids) => store.removeMovedPhotos(ids, dstAlbumId),
        });

        if (outcome.snapshot.status === 'aborted') {
          store.setWarning(
            `${t('moveAbortedSummary')}: ${outcome.movedCount} / ${totalPlanned}`,
          );
        } else if (outcome.snapshot.status === 'completed' && outcome.failedCount > 0) {
          store.setWarning(
            `${t('movePartialFailSummary')}: ${outcome.movedCount} (${t('taskErrorsLabel')}: ${outcome.failedCount})`,
          );
        }

        if (outcome.movedCount > 0) {
          setRecentDestinations(recordRecentDestination(store.ownerId, dstAlbumId));
        }

        store.clearSelection();
        await store.refreshAlbums(runtime);
        await store.refreshCurrentPage(runtime);
        await refreshTaskStorage();
        return;
      }

      // Move selected photos across all pages (single/multi/page/visible/filtered/duplicates)
      const selectedSet = new Set(store.selectedIds);
      let itemsToMove: Array<{ photoId: number; fromAlbumId: number }>;
      if (isDuplicatesView) {
        itemsToMove = store.duplicatesPhotos
          .filter((p) => store.allSelected || selectedSet.has(p.id))
          .map((p) => ({ photoId: p.id, fromAlbumId: p.album_id }));
      } else if (store.allSelected && store.fullAlbumCache) {
        const filteredAll = applyPhotoFilters(store.fullAlbumCache, store.filters, false);
        itemsToMove = filteredAll.map((p) => ({ photoId: p.id, fromAlbumId: p.album_id }));
      } else if (typeof store.srcAlbum === 'number') {
        const fallbackAlbumId = store.srcAlbum;
        const knownAlbumById = new Map<number, number>();
        if (store.fullAlbumCache) {
          for (const p of store.fullAlbumCache) knownAlbumById.set(p.id, p.album_id);
        }
        for (const cachedPage of Object.values(store.pagesCache)) {
          for (const p of cachedPage) knownAlbumById.set(p.id, p.album_id);
        }
        for (const p of store.pagePhotos) {
          knownAlbumById.set(p.id, p.album_id);
        }
        itemsToMove = store.selectedIds.map((photoId) => ({
          photoId,
          fromAlbumId: knownAlbumById.get(photoId) ?? fallbackAlbumId,
        }));
      } else {
        itemsToMove = [];
      }

      if (itemsToMove.length === 0) return;

      const overflow = checkAlbumOverflow(itemsToMove.length, store.dstAlbumCount);
      if (overflow.overflow) {
        store.setWarning(t('overflowError'));
        return;
      }

      const startedPage = store.currentPage;
      const outcome = await runMoveSelectedTask({
        ownerId: store.ownerId,
        targetAlbumId: dstAlbumId,
        srcAlbumTitle: srcTitle,
        dstAlbumTitle: dstTitle,
        items: itemsToMove,
        endpoints: runtime.endpoints,
        taskEngine: runtime.taskEngine,
        label: t('taskTypeMoveSelected'),
        onBatchMoved: (ids) => store.removeMovedPhotos(ids, dstAlbumId),
      });

      if (outcome.snapshot.status === 'aborted') {
        store.setWarning(
          `${t('moveAbortedSummary')}: ${outcome.movedCount} / ${itemsToMove.length}`,
        );
      } else if (outcome.snapshot.status === 'completed' && outcome.failedCount > 0) {
        store.setWarning(
          `${t('movePartialFailSummary')}: ${outcome.movedCount} (${t('taskErrorsLabel')}: ${outcome.failedCount})`,
        );
      }

      if (outcome.movedCount > 0) {
        setRecentDestinations(recordRecentDestination(store.ownerId, dstAlbumId));
      }

      await store.refreshAlbums(runtime);
      const afterMove = useWorkspaceStore.getState();
      if (afterMove.pagePhotos.length === 0 || afterMove.currentPage !== startedPage) {
        await store.refreshCurrentPage(runtime);
      }
      await refreshTaskStorage();
    }
  }, [
    runtime,
    isTaskBusy,
    isChooseDstAction,
    store,
    actionMode,
    t,
    getAlbumLabel,
    refreshTaskStorage,
    capabilities.isMobileWebView,
    capabilities.supportsBlobDownload,
    isDuplicatesView,
    lightboxPhotos,
    executeExportAction,
    executeReorderAction,
    effectiveReorderAlbumCount,
  ]);

  const effectiveDupScopeAlbumId =
    typeof store.srcAlbum === 'number'
      ? store.srcAlbum
      : isDuplicatesView &&
          store.lastDuplicateScanCache &&
          store.lastDuplicateScanCache.ownerId === store.ownerId
        ? store.lastDuplicateScanCache.srcAlbumId
        : null;

  const matchingScanCache =
    store.lastDuplicateScanCache &&
    store.lastDuplicateScanCache.ownerId === store.ownerId &&
    store.lastDuplicateScanCache.srcAlbumId === effectiveDupScopeAlbumId
      ? store.lastDuplicateScanCache
      : null;

  const handleStartDuplicateScan = useCallback(
    async (settings: DuplicateScanSettings, forceRescan: boolean = false) => {
      if (!runtime || isTaskBusy) return;
      store.clearMessages();
      setTaskSummary(null);
      await store.updateDuplicatePreferences(runtime, settings);

      const canReuseCache =
        !forceRescan &&
        matchingScanCache !== null &&
        (effectiveDupScopeAlbumId !== null ||
          matchingScanCache.includeWallProfile === settings.includeWallProfile);

      const outcome = canReuseCache
        ? await runDuplicateReclusterTask({
            cache: matchingScanCache,
            similarityThreshold: settings.similarityThreshold,
            endpoints: runtime.endpoints,
            worker: runtime.worker,
            taskEngine: runtime.taskEngine,
            labels: {
              clustering: t('dupPhaseClustering'),
              enriching: t('dupPhaseEnriching'),
            },
          })
        : await runDuplicateScanTask({
            ownerId: store.ownerId,
            srcAlbumId: effectiveDupScopeAlbumId,
            includeWallProfile: settings.includeWallProfile,
            similarityThreshold: settings.similarityThreshold,
            endpoints: runtime.endpoints,
            worker: runtime.worker,
            taskEngine: runtime.taskEngine,
            labels: {
              collecting: t('dupPhaseCollecting'),
              hashing: t('dupPhaseHashing'),
              clustering: t('dupPhaseClustering'),
              enriching: t('dupPhaseEnriching'),
            },
          });

      if (outcome.snapshot.status === 'completed') {
        store.setDuplicateResults(outcome.groups, outcome.scanCache);
        setTaskSummary(
          `${t('dupSummaryFound')}: ${outcome.groups.length} (${flattenDuplicateGroups(outcome.groups).length} ${t('dupSummaryPhotosUnit')})`,
        );
      }
    },
    [runtime, isTaskBusy, store, t, matchingScanCache, effectiveDupScopeAlbumId],
  );

  const handleUndoRecord = useCallback(
    async (record: UndoRecord) => {
      if (!runtime || isTaskBusy) return;
      store.clearMessages();
      const label =
        record.type === 'move' ? t('taskTypeUndoMove') : t('taskTypeUndoReorder');
      const outcome = await executeUndoRecord(
        record,
        runtime.endpoints,
        runtime.taskEngine,
        runtime.taskDb,
        label,
      );
      await store.refreshAlbums(runtime);
      if (record.type === 'reorder' && outcome.snapshot.status === 'completed') {
        await store.resetOrderToAlbumDefault(runtime);
      } else if (store.srcAlbum !== VIRTUAL_ALBUM_IDS.NONE) {
        await store.refreshCurrentPage(runtime);
      }
      await refreshTaskStorage();
    },
    [runtime, isTaskBusy, store, t, refreshTaskStorage],
  );

  const handleResumeCheckpoint = useCallback(
    async (checkpoint: TaskCheckpoint) => {
      if (!runtime || isTaskBusy) return;
      store.clearMessages();
      let resetAlbumOrder = false;
      if (checkpoint.type === 'move_selected') {
        await resumeMoveSelectedCheckpoint(
          checkpoint,
          runtime.endpoints,
          runtime.taskEngine,
          t('taskTypeMoveSelected'),
        );
      } else if (checkpoint.type === 'move_all') {
        await resumeMoveAllCheckpoint(
          checkpoint,
          runtime.endpoints,
          runtime.taskEngine,
          t('taskTypeMoveAll'),
        );
      } else if (checkpoint.type === 'reorder') {
        const outcome = await resumeReorderCheckpoint(
          checkpoint,
          runtime.endpoints,
          runtime.taskEngine,
          t('taskTypeReorder'),
        );
        resetAlbumOrder = outcome.snapshot.status === 'completed';
      } else if (checkpoint.type === 'undo_move' || checkpoint.type === 'undo_reorder') {
        const outcome = await resumeUndoCheckpoint(
          checkpoint,
          runtime.endpoints,
          runtime.taskEngine,
          runtime.taskDb,
          checkpoint.type === 'undo_move' ? t('taskTypeUndoMove') : t('taskTypeUndoReorder'),
        );
        resetAlbumOrder =
          checkpoint.type === 'undo_reorder' && outcome.snapshot.status === 'completed';
      }
      await store.refreshAlbums(runtime);
      if (resetAlbumOrder) {
        await store.resetOrderToAlbumDefault(runtime);
      } else if (store.srcAlbum !== VIRTUAL_ALBUM_IDS.NONE) {
        await store.refreshCurrentPage(runtime);
      }
      await refreshTaskStorage();
    },
    [runtime, isTaskBusy, store, t, refreshTaskStorage],
  );

  const handleClearUndoHistory = useCallback(async () => {
    if (!runtime || isTaskBusy) return;
    await runtime.taskDb.clearUndoRecords(store.ownerId);
    await refreshTaskStorage();
  }, [runtime, isTaskBusy, store.ownerId, refreshTaskStorage]);

  const handleDiscardCheckpoint = useCallback(
    async (checkpointId: string) => {
      if (!runtime) return;
      await runtime.taskDb.deleteCheckpoint(checkpointId);
      await refreshTaskStorage();
    },
    [runtime, refreshTaskStorage],
  );

  const primaryActionLabel =
    actionMode === 'reorder'
      ? t('actionReorder')
      : actionMode === 'export'
        ? t('actionExport')
        : actionMode === 'move'
          ? t('actionMove')
          : isChooseDstAction
            ? t('actionChooseDst')
            : isMobileLayout
              ? t('actionSelectDstShort')
              : t('actionSelectDst');

  const primaryActionTooltip =
    actionMode === 'reorder'
      ? t('tooltipActionReorder')
      : actionMode === 'export'
        ? t('tooltipActionExport')
        : actionMode === 'move'
          ? t('tooltipActionMove')
          : isChooseDstAction
            ? t('tooltipActionChooseDst')
            : t('tooltipActionSelectDst');

  const canTriggerPrimaryAction =
    !isTaskBusy &&
    (isChooseDstAction
      ? !store.loadingAlbums
      : actionMode === 'reorder'
        ? effectiveReorderAlbumCount >= 2
        : actionMode !== 'none' && hasSelectedPhotos);

  const dstTriggerValue =
    store.dstAlbum === VIRTUAL_ALBUM_IDS.NONE
      ? t('dstPickerUnselected')
      : store.dstAlbum === VIRTUAL_ALBUM_IDS.EXPORT
        ? t('saveLocallyOption')
        : `${getAlbumLabel(store.dstAlbum)} (${store.dstAlbumCount})`;

  const showBottomDstTrigger =
    !isMobileLayout ||
    store.srcAlbum !== VIRTUAL_ALBUM_IDS.NONE ||
    store.dstAlbum !== VIRTUAL_ALBUM_IDS.NONE;

  const hasGalleryItems = isDuplicatesView
    ? visibleDuplicateGroups.length > 0
    : store.pagePhotos.length > 0;

  const duplicateModalSettings = useMemo<DuplicateScanSettings>(
    () => ({
      similarityThreshold: store.preferences.duplicateSimilarityThreshold,
      keepRuleOrder: store.preferences.duplicateKeepRuleOrder,
      keepDatePreference: store.preferences.duplicateKeepDatePreference,
      includeWallProfile: matchingScanCache
        ? matchingScanCache.includeWallProfile
        : store.preferences.duplicateIncludeWallProfile,
    }),
    [
      store.preferences.duplicateSimilarityThreshold,
      store.preferences.duplicateKeepRuleOrder,
      store.preferences.duplicateKeepDatePreference,
      store.preferences.duplicateIncludeWallProfile,
      matchingScanCache,
    ],
  );

  const handleDuplicateRulesChange = useCallback(
    (next: {
      keepRuleOrder: DuplicateScanSettings['keepRuleOrder'];
      keepDatePreference: DuplicateScanSettings['keepDatePreference'];
    }) => {
      if (!runtime) return;
      void store.updateDuplicatePreferences(runtime, next);
    },
    [runtime, store],
  );

  const thumbnailScale = store.preferences.thumbnailScale;
  const showPhotoDetails = store.preferences.showPhotoDetails;
  const hasCustomViewSettings = thumbnailScale !== 100 || showPhotoDetails;

  const handleThumbnailScaleChange = useCallback(
    (scale: number, immediate = false) => {
      if (!runtime) return;
      void store.updateDisplayPreferences(
        runtime,
        { thumbnailScale: scale },
        { debounceMs: immediate ? 0 : 250 },
      );
    },
    [runtime, store],
  );

  const handleShowPhotoDetailsChange = useCallback(
    (show: boolean) => {
      if (!runtime) return;
      void store.updateDisplayPreferences(runtime, { showPhotoDetails: show });
    },
    [runtime, store],
  );

  const isLoading = bootPhase === 'init' || bootPhase === 'auth';

  const modal = (
    <ModalRoot activeModal={activeModal} onClose={() => setActiveModal(null)}>
      <CreateAlbumModal
        id={CREATE_ALBUM_MODAL_ID}
        onClose={() => setActiveModal(null)}
        onSubmit={async (title, description) => {
          if (!runtime) return;
          const created = await store.createAlbum(runtime, title, description);
          setRecentDestinations(recordRecentDestination(store.ownerId, created.id));
        }}
      />
      <DestinationPickerModal
        id={DESTINATION_PICKER_MODAL_ID}
        ownerId={store.ownerId}
        albums={albums}
        srcAlbum={store.srcAlbum}
        dstAlbum={store.dstAlbum}
        recentAlbumIds={recentDestinations}
        selectedCount={selectedPhotoCount}
        disabled={store.loadingAlbums || isTaskBusy}
        onSelect={handleDstAlbumChange}
        onCreateAlbum={handleOpenCreateAlbum}
        onClose={() => setActiveModal(null)}
      />
      <FilterSortModal
        id={FILTER_SORT_MODAL_ID}
        sortRule={store.sortRule}
        reverseOrder={store.reverseOrder}
        filters={store.filters}
        isDuplicatesView={isDuplicatesView}
        compact={isMobileLayout}
        albums={albums}
        onClose={() => setActiveModal(null)}
        onApply={(next) => {
          if (!runtime) return;
          void (async () => {
            if (next.sortRule !== store.sortRule) {
              await store.setSortRule(runtime, next.sortRule);
            }
            if (next.reverseOrder !== store.reverseOrder) {
              await store.setReverseOrder(runtime, next.reverseOrder);
            }
            await store.setFilters(runtime, next.filters);
          })();
        }}
        onReshuffle={() => {
          if (!runtime) return;
          void store.reshuffle(runtime);
        }}
      />
      <DuplicateSettingsModal
        id={DUPLICATE_SETTINGS_MODAL_ID}
        scopeAlbumTitle={
          effectiveDupScopeAlbumId !== null ? getAlbumLabel(effectiveDupScopeAlbumId) : null
        }
        hasCachedScan={matchingScanCache !== null}
        cachedIncludeWallProfile={matchingScanCache?.includeWallProfile ?? false}
        settings={duplicateModalSettings}
        busy={isTaskBusy}
        onClose={() => setActiveModal(null)}
        onRulesChange={handleDuplicateRulesChange}
        onStartScan={(settings, forceRescan) =>
          void handleStartDuplicateScan(settings, forceRescan)
        }
      />
      <UndoHistoryModal
        id={UNDO_HISTORY_MODAL_ID}
        records={undoRecords}
        busy={isTaskBusy}
        onClose={() => setActiveModal(null)}
        onUndo={(record) => void handleUndoRecord(record)}
        onClearHistory={() => void handleClearUndoHistory()}
      />
      <WelcomeModal
        id={WELCOME_MODAL_ID}
        favoriteAdded={favoriteAdded}
        onAddToFavorites={() => void handleAddToFavorites()}
        onClose={() => {
          setActiveModal(null);
          if (runtime) void store.markWelcomed(runtime);
        }}
        onOpenHelp={() => {
          if (runtime) void store.markWelcomed(runtime);
          setActiveModal(HELP_MODAL_ID);
        }}
      />
      <HelpModal
        id={HELP_MODAL_ID}
        onClose={() => setActiveModal(null)}
        onOpenLink={(url) => bridge.openLink(url)}
      />
      <ViewSettingsModal
        id={VIEW_SETTINGS_MODAL_ID}
        thumbnailScale={thumbnailScale}
        showPhotoDetails={showPhotoDetails}
        onChangeScale={handleThumbnailScaleChange}
        onChangeShowDetails={handleShowPhotoDetailsChange}
        onClose={() => setActiveModal(null)}
      />
    </ModalRoot>
  );

  const viewSettingsHeaderButton =
    bootPhase === 'ready' ? (
      isMobileLayout ? (
        <PanelHeaderButton
          aria-label={t('viewSettingsBtn')}
          title={t('tooltipViewSettings')}
          className={hasCustomViewSettings ? 'mp-header-btn--active' : undefined}
          onClick={() => setActiveModal(VIEW_SETTINGS_MODAL_ID)}
        >
          <span className="mp-header-actions mp-header-view-icon">
            <Icon24SlidersVerticalOutline />
            {hasCustomViewSettings && <span className="mp-header-active-dot" aria-hidden="true" />}
          </span>
        </PanelHeaderButton>
      ) : (
        <Popover
          trigger="click"
          placement="bottom-end"
          shown={viewPopoverOpen}
          onShownChange={setViewPopoverOpen}
          className="mp-view-settings-popover"
          content={
            <ViewSettingsContent
              thumbnailScale={thumbnailScale}
              showPhotoDetails={showPhotoDetails}
              onChangeScale={handleThumbnailScaleChange}
              onChangeShowDetails={handleShowPhotoDetailsChange}
            />
          }
        >
          <PanelHeaderButton
            aria-label={t('viewSettingsBtn')}
            title={t('tooltipViewSettings')}
            className={hasCustomViewSettings ? 'mp-header-btn--active' : undefined}
          >
            <span className="mp-header-actions mp-header-view-icon">
              <Icon24SlidersVerticalOutline />
              {hasCustomViewSettings && <span className="mp-header-active-dot" aria-hidden="true" />}
            </span>
          </PanelHeaderButton>
        </Popover>
      )
    ) : null;

  const undoHeaderButton =
    bootPhase === 'ready' ? (
      <PanelHeaderButton
        aria-label={t('undoHistoryBtn')}
        title={t('tooltipUndoHistory')}
        onClick={() => setActiveModal(UNDO_HISTORY_MODAL_ID)}
      >
        <span className="mp-header-actions">
          <Icon24HistoryBackwardOutline />
          {undoRecords.length > 0 && (
            <Counter size="s" mode="primary">
              {undoRecords.length}
            </Counter>
          )}
        </span>
      </PanelHeaderButton>
    ) : null;

  const languageHeaderButton = (
    <PanelHeaderButton
      aria-label={t('languageName')}
      title={t('tooltipToggleLanguage')}
      onClick={handleToggleLanguage}
    >
      <span className="mp-header-actions mp-header-lang-inner">
        <Icon24GlobeOutline />
        <span>{t('languageToggle')}</span>
      </span>
    </PanelHeaderButton>
  );

  const helpHeaderButton =
    bootPhase === 'ready' ? (
      <PanelHeaderButton
        aria-label={t('helpBtn')}
        title={t('tooltipHelp')}
        onClick={() => setActiveModal(HELP_MODAL_ID)}
      >
        <Icon24HelpOutline />
      </PanelHeaderButton>
    ) : null;

  return (
    <>
      <SplitLayout modal={modal}>
      <SplitCol className="mp-split-col" autoSpaced>
        <View activePanel="main">
          <Panel id="main">
            <PanelHeader
              className="mp-panel-header"
              fixed={false}
              before={
                undoHeaderButton || (isMobileLayout && viewSettingsHeaderButton) ? (
                  <div className="mp-header-actions">
                    {undoHeaderButton}
                    {isMobileLayout && viewSettingsHeaderButton}
                  </div>
                ) : undefined
              }
              after={
                <div className="mp-header-actions">
                  {!isMobileLayout && viewSettingsHeaderButton}
                  {languageHeaderButton}
                  {helpHeaderButton}
                </div>
              }
            >
              <span className="mp-app-title">{t('appTitle')}</span>
            </PanelHeader>

            {isLoading && (
              <Group>
                <Div style={{ display: 'flex', justifyContent: 'center', padding: '48px 0' }}>
                  <ScreenSpinner state="loading" />
                </Div>
              </Group>
            )}

            {bootPhase === 'error' && (
              <Group>
                <Placeholder
                  icon={<Icon28ErrorCircleOutline width={56} height={56} />}
                  title={t('initErrorTitle')}
                  action={
                    <Button size="m" onClick={onRetryBoot}>
                      {t('retry')}
                    </Button>
                  }
                >
                  {bootError ?? t('initErrorDesc')}
                </Placeholder>
              </Group>
            )}

            {bootPhase === 'ready' && runtime && (
              <>
                {bridge.isMock && (
                  <Group>
                    <Banner title={t('mockModeTitle')} subtitle={t('mockModeDesc')} />
                  </Group>
                )}

                {authState && !authState.hasGroupsScope && (
                  <Group>
                    <Banner title={t('authGroupsFallback')} />
                  </Group>
                )}

                {store.preferences.welcomed &&
                  !favoriteAdded &&
                  !store.preferences.favoriteReminderDismissed &&
                  !welcomeShownThisSession &&
                  !bookmarkReminderHidden && (
                    <Group>
                      <Banner
                        title={t('bookmarkReminderTitle')}
                        subtitle={t('bookmarkReminderDesc')}
                        after="dismiss"
                        dismissLabel={t('close')}
                        onDismiss={() => setBookmarkReminderHidden(true)}
                        actions={
                          <ButtonGroup mode="horizontal" gap="s">
                            <Button
                              size="s"
                              before={<Icon28FavoriteOutline width={18} height={18} />}
                              onClick={() => void handleAddToFavorites()}
                            >
                              {t('actionFavorites')}
                            </Button>
                            <Button
                              size="s"
                              mode="secondary"
                              onClick={() => void store.dismissFavoriteReminder(runtime)}
                            >
                              {t('bookmarkReminderDismiss')}
                            </Button>
                          </ButtonGroup>
                        }
                      />
                    </Group>
                  )}

                {!isTaskBusy && checkpoints.length > 0 && (
                  <ResumeCheckpointBanner
                    checkpoints={checkpoints}
                    disabled={isTaskBusy}
                    onResume={(cp) => void handleResumeCheckpoint(cp)}
                    onDiscard={(id) => void handleDiscardCheckpoint(id)}
                  />
                )}

                <div ref={albumBarRef} className="mp-shrink-0">
                  <OwnerAndAlbumBar
                    userId={store.userId}
                    ownerId={store.ownerId}
                    groups={store.groups}
                    albums={albums}
                    srcAlbum={store.srcAlbum}
                    dstAlbum={store.dstAlbum}
                    srcPhotosCount={store.totalPhotosCount}
                    dstAlbumCount={store.dstAlbumCount}
                    disabled={store.loadingAlbums || isTaskBusy}
                    showInitialLoading={store.loadingAlbums && albums.length === 0}
                    dismissedServiceWarnings={dismissedServiceWarnings}
                    onDismissServiceWarning={(key) =>
                      setDismissedServiceWarnings((prev) => {
                        const next = new Set(prev);
                        next.add(key);
                        return next;
                      })
                    }
                    onOwnerChange={handleOwnerChange}
                    onSrcAlbumChange={handleSrcAlbumChange}
                    onDstAlbumChange={handleDstAlbumChange}
                    onOpenCreateAlbum={handleOpenCreateAlbum}
                    onRefreshAlbums={handleRefreshAlbums}
                  />
                </div>

                {isMobileLayout && (
                  <Group className="mp-tools-group" separator="hide">
                    <Div className="mp-sticky-row-pad">
                      <div className="mp-tools-bar">
                        <Button
                          size="s"
                          mode="secondary"
                          title={t('tooltipDupSearch')}
                          before={<Icon20CopyOutline />}
                          disabled={isTaskBusy || store.allSelected}
                          onClick={() => setActiveModal(DUPLICATE_SETTINGS_MODAL_ID)}
                        >
                          {t('dupSearchBtnShort')}
                        </Button>
                        <Button
                          size="s"
                          mode={filterBadgeCount > 0 ? 'primary' : 'secondary'}
                          title={t('tooltipFilterSort')}
                          before={<Icon20FilterOutline />}
                          after={
                            filterBadgeCount > 0 ? (
                              <Counter size="s" mode="contrast">
                                {filterBadgeCount}
                              </Counter>
                            ) : undefined
                          }
                          disabled={store.loadingPhotos || isTaskBusy || store.allSelected}
                          onClick={() => setActiveModal(FILTER_SORT_MODAL_ID)}
                        >
                          {t('filterSortBtnShort')}
                        </Button>
                      </div>
                    </Div>
                  </Group>
                )}

                <Group className="mp-gallery-group" separator="hide">
                  <div ref={galleryTopAnchorRef} className="mp-gallery-top-anchor" aria-hidden="true" />
                  <div ref={stickyControlsRef} className="mp-sticky-controls">
                    <Div className="mp-sticky-row-pad">
                      <div className="mp-toolbar-row">
                        <PaginationBar
                          currentPage={store.currentPage}
                          pagesCount={store.pagesCount}
                          dirtyPage={store.dirtyPage}
                          disabled={store.loadingPhotos || store.allSelected || isTaskBusy}
                          canRefresh={
                            !isDuplicatesView && store.srcAlbum !== VIRTUAL_ALBUM_IDS.NONE
                          }
                          compact={isMobileLayout}
                          onGoToPage={handleGoToPage}
                          onRefreshPage={handleRefreshPage}
                        />
                        {!isMobileLayout && (
                          <Button
                            size="s"
                            mode="secondary"
                            title={t('tooltipDupSearch')}
                            before={<Icon20CopyOutline />}
                            disabled={isTaskBusy || store.allSelected}
                            onClick={() => setActiveModal(DUPLICATE_SETTINGS_MODAL_ID)}
                          >
                            {t('dupSearchBtn')}
                          </Button>
                        )}
                      </div>
                    </Div>

                    <Separator />
                    <Div className="mp-sticky-row-pad">
                      <SelectionToolbar
                        pageTotal={store.pagePhotos.length}
                        allSelected={store.allSelected}
                        isDuplicatesView={isDuplicatesView}
                        activeFiltersCount={activeFiltersCount}
                        hasCustomSort={hasCustomSort}
                        compact={isMobileLayout}
                        disabled={store.loadingPhotos || isTaskBusy}
                        onToggleAll={store.toggleSelectAll}
                        onTogglePage={store.toggleSelectPage}
                        onToggleVisible={handleToggleVisible}
                        onInvertSelection={store.invertSelection}
                        onOpenFilterSort={
                          !isMobileLayout ? () => setActiveModal(FILTER_SORT_MODAL_ID) : undefined
                        }
                      />
                    </Div>

                    {!mobileRangeHintDismissed && !isDuplicatesView && (
                      <div className="mp-mobile-range-hint" role="note">
                        <Footnote className="mp-mobile-range-hint-text">
                          {t('mobileRangeHint')}
                        </Footnote>
                        <button
                          type="button"
                          className="mp-mobile-range-hint-close"
                          aria-label={t('dismissRangeHint')}
                          title={t('dismissRangeHint')}
                          onClick={handleDismissMobileRangeHint}
                        >
                          <Icon16Cancel />
                        </button>
                      </div>
                    )}
                  </div>

                  <div
                    ref={galleryBodyRef}
                    className={
                      store.pagesCount > 1
                        ? 'mp-gallery-body mp-gallery-body--viewport-fill'
                        : 'mp-gallery-body'
                    }
                    style={{
                      ['--mp-sticky-controls-height' as string]: `${stickyControlsHeight}px`,
                      ['--mp-bottom-bar-height' as string]: `${bottomDockHeight + 8}px`,
                      ...(lockedGalleryHeight !== null
                        ? { minHeight: `${lockedGalleryHeight}px` }
                        : {}),
                    }}
                  >
                    {isDuplicatesView ? (
                      <DuplicateGroupList
                        groups={currentDuplicatePage?.groups ?? []}
                        groupIndexOffset={currentDuplicatePage?.groupIndexOffset ?? 0}
                        photoIndexOffset={currentDuplicatePage?.photoIndexOffset ?? 0}
                        selectedIds={store.selectedIds}
                        albumTitleMap={albumTitleMap}
                        thumbnailScale={thumbnailScale}
                        onToggleSelect={store.toggleSelectPhoto}
                        onZoom={handleZoomPhoto}
                      />
                    ) : (
                      <PhotoGrid
                        photos={store.pagePhotos}
                        selectedIds={store.selectedIds}
                        allSelected={store.allSelected}
                        sortRule={store.sortRule}
                        hasSourceAlbum={store.srcAlbum !== VIRTUAL_ALBUM_IDS.NONE}
                        loading={store.loadingPhotos}
                        loadingProgress={store.loadingProgress}
                        thumbnailScale={thumbnailScale}
                        showPhotoDetails={showPhotoDetails}
                        stickyLoader={store.pagesCount > 1 || lockedGalleryHeight !== null}
                        bottomInset={bottomDockHeight}
                        onCancelLoad={store.cancelPhotoLoad}
                        onToggleSelect={store.toggleSelectPhoto}
                        onZoom={handleZoomPhoto}
                        onVisibleIdsChange={handleVisibleIdsChange}
                      />
                    )}
                  </div>
                  {hasGalleryItems && (showScrollTop || savedScrollY !== null) && (
                    <div
                      className="mp-scroll-top-dock"
                      style={{
                        bottom: `calc(${bottomDockHeight + 8}px + var(--vkui_internal--safe_area_inset_bottom, env(safe-area-inset-bottom, 0px)))`,
                      }}
                    >
                      {showScrollTop ? (
                        <Button
                          size="s"
                          mode="secondary"
                          className="mp-scroll-top-btn"
                          aria-label={t('tooltipScrollTop')}
                          title={t('tooltipScrollTop')}
                          before={<Icon20ArrowUpOutline />}
                          onClick={handleScrollToTop}
                        >
                          {t('scrollTopBtn')}
                        </Button>
                      ) : (
                        <Button
                          size="s"
                          mode="secondary"
                          className="mp-scroll-top-btn"
                          aria-label={t('tooltipScrollBack')}
                          title={t('tooltipScrollBack')}
                          before={<Icon20ArrowDownOutline />}
                          onClick={handleScrollBack}
                        >
                          {t('scrollBackBtn')}
                        </Button>
                      )}
                    </div>
                  )}
                </Group>

                <PhotoLightbox
                  open={lightboxState.open}
                  index={lightboxState.index}
                  photos={lightboxPhotos}
                  selectedIds={store.selectedIds}
                  allSelected={store.allSelected}
                  albumTitleMap={albumTitleMap}
                  onClose={() => setLightboxState((s) => ({ ...s, open: false }))}
                  onToggleSelect={(photoId, idx) => store.toggleSelectPhoto(photoId, idx, false)}
                  onOpenOriginalLink={(url) => bridge.openLink(url)}
                />

                <Group className="mp-footer-group" separator="hide">
                  <Div className="mp-footer-card">
                    <div className="mp-footer-actions">
                      <Button
                        mode="secondary"
                        title={t('tooltipFavorites')}
                        before={<Icon28FavoriteOutline width={20} height={20} />}
                        disabled={favoriteAdded}
                        onClick={() => void handleAddToFavorites()}
                      >
                        {favoriteAdded ? t('actionFavoritesAdded') : t('actionFavorites')}
                      </Button>
                      {canRecommend && (
                        <Button
                          mode="secondary"
                          title={t('tooltipRecommend')}
                          before={<Icon20LikeOutline />}
                          onClick={() => void handleRecommend()}
                        >
                          {t('actionRecommend')}
                        </Button>
                      )}
                      <Button
                        mode="secondary"
                        title={t('tooltipShare')}
                        before={<Icon20ShareOutline />}
                        onClick={() => void handleShare()}
                      >
                        {t('actionShare')}
                      </Button>
                      <Button
                        mode="outline"
                        title={t('tooltipSupport')}
                        before={<Icon28HelpOutline width={20} height={20} />}
                        onClick={handleOpenSupport}
                      >
                        {t('actionSupport')}
                      </Button>
                    </div>
                    <Footnote className="mp-footer-version">
                      {t('footerCopy')} · v{APP_CONFIG.APP_VERSION}
                    </Footnote>
                  </Div>
                </Group>

                <div
                  className="mp-sticky-bottom-spacer"
                  style={{
                    height: `calc(${bottomDockHeight + 8}px + var(--vkui_internal--safe_area_inset_bottom, env(safe-area-inset-bottom, 0px)))`,
                  }}
                />

                <FixedLayout vertical="bottom" className="mp-fixed-action-layout">
                  <div ref={bottomDockRef} className="mp-bottom-dock-stack">
                    {store.errorMessage && (
                      <div className="mp-bottom-dock-card mp-bottom-dock-banner mp-bottom-dock-banner--error" role="alert">
                        <Text className="mp-bottom-dock-banner-text">{store.errorMessage}</Text>
                        <Button mode="secondary" size="s" onClick={store.clearMessages}>
                          {t('close')}
                        </Button>
                      </div>
                    )}

                    {store.warningMessage && (
                      <div className="mp-bottom-dock-card mp-bottom-dock-banner" role="status">
                        <Text className="mp-bottom-dock-banner-text">{store.warningMessage}</Text>
                        <Button mode="secondary" size="s" onClick={store.clearMessages}>
                          {t('close')}
                        </Button>
                      </div>
                    )}

                    <TaskProgressCard
                      docked
                      snapshot={taskSnapshot}
                      summaryMessage={
                        taskSnapshot.status === 'completed' ? taskSummary : null
                      }
                      onPause={() => runtime.taskEngine.pause('manual')}
                      onResume={() => runtime.taskEngine.resume()}
                      onAbort={() => runtime.taskEngine.abort()}
                      onDismiss={() => {
                        setTaskSummary(null);
                        runtime.taskEngine.reset();
                      }}
                    />

                    <div
                      className={
                        isMobileLayout && showBottomDstTrigger
                          ? 'mp-sticky-action-bar mp-sticky-action-bar--stacked'
                          : 'mp-sticky-action-bar'
                      }
                    >
                      {isMobileLayout && showBottomDstTrigger && (
                        <button
                          type="button"
                          className={
                            store.dstAlbum === VIRTUAL_ALBUM_IDS.NONE
                              ? 'mp-bottom-dst-trigger mp-bottom-dst-trigger--mobile mp-bottom-dst-trigger--empty'
                              : 'mp-bottom-dst-trigger mp-bottom-dst-trigger--mobile'
                          }
                          aria-label={t('dstPickerTriggerAria')}
                          title={t('tooltipDstAlbum')}
                          disabled={store.loadingAlbums || isTaskBusy}
                          onClick={() => setActiveModal(DESTINATION_PICKER_MODAL_ID)}
                        >
                          <span className="mp-bottom-dst-label">{t('dstAlbumLabel')}:</span>
                          <span className="mp-bottom-dst-value">{dstTriggerValue}</span>
                          <Icon16Dropdown className="mp-bottom-dst-caret" />
                        </button>
                      )}

                      <div className="mp-sticky-action-main">
                        <Text
                          weight="2"
                          className="mp-sticky-action-counter"
                          title={t('tooltipSelectedCounter')}
                        >
                          {t('selectedCounter')}:{' '}
                          {store.allSelected
                            ? `${t('allAlbumSelectedLabel')} (${store.totalPhotosCount})`
                            : isMobileLayout
                              ? `${store.selectedIds.length}/${store.totalPhotosCount}`
                              : `${store.selectedIds.length} / ${store.totalPhotosCount}`}
                        </Text>

                        {!isMobileLayout && showBottomDstTrigger && (
                          <button
                            type="button"
                            className={
                              store.dstAlbum === VIRTUAL_ALBUM_IDS.NONE
                                ? 'mp-bottom-dst-trigger mp-bottom-dst-trigger--empty'
                                : 'mp-bottom-dst-trigger'
                            }
                            aria-label={t('dstPickerTriggerAria')}
                            title={t('tooltipDstAlbum')}
                            disabled={store.loadingAlbums || isTaskBusy}
                            onClick={() => setActiveModal(DESTINATION_PICKER_MODAL_ID)}
                          >
                            <span className="mp-bottom-dst-label">{t('dstAlbumLabel')}:</span>
                            <span className="mp-bottom-dst-value">{dstTriggerValue}</span>
                            <Icon16Dropdown className="mp-bottom-dst-caret" />
                          </button>
                        )}

                        <Button
                          size="m"
                          className={
                            actionMode === 'none' && !isChooseDstAction
                              ? 'mp-primary-action-btn mp-primary-action-btn--hint'
                              : 'mp-primary-action-btn'
                          }
                          title={primaryActionTooltip}
                          disabled={!canTriggerPrimaryAction || store.loadingPhotos}
                          onClick={() => void handlePrimaryAction()}
                        >
                          {primaryActionLabel}
                        </Button>
                      </div>
                    </div>
                  </div>
                </FixedLayout>
              </>
            )}
          </Panel>
        </View>
      </SplitCol>
      </SplitLayout>
      {confirmAlert && (
        <Alert
          title={confirmAlert.title}
          description={confirmAlert.description}
          dismissLabel={t('close')}
          actions={[
            {
              title: t('cancel'),
              mode: 'cancel',
              autoCloseDisabled: true,
              action: () => setConfirmAlert(null),
            },
            {
              title: confirmAlert.confirmLabel,
              mode: 'default',
              autoCloseDisabled: true,
              action: () => {
                const fn = confirmAlert.onConfirm;
                setConfirmAlert(null);
                fn();
              },
            },
          ]}
          onClose={() => setConfirmAlert(null)}
          onClosed={() => setConfirmAlert(null)}
        />
      )}
    </>
  );
}

export interface AppProps {
  bridgeOverride?: VkBridgeAdapter;
  launchParamsOverride?: LaunchParams;
}

export function App({ bridgeOverride, launchParamsOverride }: AppProps = {}) {
  const launchParams = useMemo(
    () => launchParamsOverride ?? parseLaunchParams(),
    [launchParamsOverride],
  );
  const bridge = useMemo(
    () => bridgeOverride ?? createVkBridgeAdapter(launchParams),
    [bridgeOverride, launchParams],
  );
  const capabilities = useMemo(
    () => detectRuntimeCapabilities(launchParams.vkPlatform),
    [launchParams.vkPlatform],
  );
  const vkuiPlatform = useMemo(
    () => resolveVkuiPlatform(launchParams.vkPlatform),
    [launchParams.vkPlatform],
  );
  const initialLanguage = useMemo(
    () => detectInitialLanguage(launchParams.vkLanguage),
    [launchParams.vkLanguage],
  );

  const [appearance, setAppearance] = useState<AppearanceType>('light');
  const [bootPhase, setBootPhase] = useState<BootPhase>('init');
  const [bootError, setBootError] = useState<string | null>(null);
  const [authState, setAuthState] = useState<AuthState | null>(null);
  const [runtime, setRuntime] = useState<AppRuntime | null>(null);
  const [bootNonce, setBootNonce] = useState(0);
  const lastDesktopSizeRef = useRef<DesktopIframeSize | null>(null);
  const resizeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const applyDesktopIframeSize = useCallback(
    (cfg?: VkConfigUpdate | null, immediate = false) => {
      if (bridge.isMock || launchParams.vkPlatform !== 'desktop_web') return;
      const next = computeDesktopIframeSize({
        viewportWidth: cfg?.viewportWidth ?? cfg?.availWidth,
        viewportHeight: cfg?.viewportHeight ?? cfg?.availHeight,
        screenAvailWidth: typeof window !== 'undefined' && window.screen ? window.screen.availWidth : undefined,
        screenAvailHeight: typeof window !== 'undefined' && window.screen ? window.screen.availHeight : undefined,
      });
      const prev = lastDesktopSizeRef.current;
      if (
        prev &&
        Math.abs(prev.width - next.width) < 4 &&
        Math.abs(prev.height - next.height) < 4
      ) {
        return;
      }

      const runResize = () => {
        lastDesktopSizeRef.current = next;
        void bridge.resizeWindow(next.width, next.height);
      };

      if (resizeTimerRef.current) {
        clearTimeout(resizeTimerRef.current);
        resizeTimerRef.current = null;
      }

      if (immediate) {
        runResize();
      } else {
        resizeTimerRef.current = setTimeout(() => {
          resizeTimerRef.current = null;
          runResize();
        }, 100);
      }
    },
    [bridge, launchParams.vkPlatform],
  );

  useEffect(() => {
    const unsubscribe = bridge.subscribeConfig((cfg) => {
      if (cfg.appearance) {
        setAppearance(cfg.appearance);
      }
      if (
        cfg.viewportWidth !== undefined ||
        cfg.viewportHeight !== undefined ||
        cfg.availWidth !== undefined ||
        cfg.availHeight !== undefined
      ) {
        applyDesktopIframeSize(cfg, false);
      }
    });
    return () => {
      unsubscribe();
      if (resizeTimerRef.current) {
        clearTimeout(resizeTimerRef.current);
        resizeTimerRef.current = null;
      }
    };
  }, [bridge, applyDesktopIframeSize]);

  useEffect(() => {
    let cancelled = false;
    let createdRuntime: AppRuntime | null = null;

    async function bootstrap() {
      setBootPhase('init');
      setBootError(null);
      try {
        await bridge.init();
        if (cancelled) return;

        if (!bridge.isMock && launchParams.vkPlatform === 'desktop_web') {
          const initialCfg = await bridge.getConfig();
          if (cancelled) return;
          if (initialCfg?.appearance) {
            setAppearance(initialCfg.appearance);
          }
          applyDesktopIframeSize(initialCfg, true);
        }

        setBootPhase('auth');
        let tokenResult;
        let hasGroupsScope = true;
        try {
          tokenResult = await bridge.getAuthToken(
            APP_CONFIG.APP_ID,
            APP_CONFIG.VK_AUTH_SCOPE_FULL,
          );
          hasGroupsScope = tokenResult.scope.split(',').includes('groups');
        } catch {
          tokenResult = await bridge.getAuthToken(
            APP_CONFIG.APP_ID,
            APP_CONFIG.VK_AUTH_SCOPE_MINIMAL,
          );
          hasGroupsScope = false;
        }
        if (cancelled) return;

        const nextRuntime = createAppRuntime({
          bridge,
          accessToken: tokenResult.accessToken,
          isMobileWebView: capabilities.isMobileWebView,
          onAuthRequired: async () => {
            try {
              const refreshed = await bridge.getAuthToken(
                APP_CONFIG.APP_ID,
                hasGroupsScope ? APP_CONFIG.VK_AUTH_SCOPE_FULL : APP_CONFIG.VK_AUTH_SCOPE_MINIMAL,
              );
              return refreshed.accessToken;
            } catch {
              return null;
            }
          },
        });
        createdRuntime = nextRuntime;

        const effectiveUserId = launchParams.vkUserId ?? 100001;
        await useWorkspaceStore
          .getState()
          .initialize(nextRuntime, effectiveUserId, hasGroupsScope);
        if (cancelled) {
          nextRuntime.dispose();
          return;
        }

        setRuntime(nextRuntime);
        setAuthState({
          accessToken: tokenResult.accessToken,
          hasGroupsScope,
        });
        setBootPhase('ready');
      } catch (err) {
        if (cancelled) return;
        const message = err instanceof Error ? err.message : String(err);
        setBootError(message);
        setBootPhase('error');
      }
    }

    void bootstrap();
    return () => {
      cancelled = true;
      createdRuntime?.dispose();
    };
  }, [
    applyDesktopIframeSize,
    bridge,
    bootNonce,
    capabilities.isMobileWebView,
    launchParams.vkPlatform,
    launchParams.vkUserId,
  ]);

  const handleRetryBoot = useCallback(() => {
    setBootNonce((n) => n + 1);
  }, []);

  return (
    <ConfigProvider
      colorScheme={appearance}
      platform={vkuiPlatform}
      isWebView={capabilities.isMobileWebView}
    >
      <AdaptivityProvider>
        <AppRoot>
          <I18nProvider initialLanguage={initialLanguage}>
            <AppContent
              bridge={bridge}
              runtime={runtime}
              capabilities={capabilities}
              initialIsFavorite={launchParams.isFavorite}
              bootPhase={bootPhase}
              bootError={bootError}
              authState={authState}
              onRetryBoot={handleRetryBoot}
            />
          </I18nProvider>
        </AppRoot>
      </AdaptivityProvider>
    </ConfigProvider>
  );
}

export default App;
