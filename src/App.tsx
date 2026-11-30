import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AdaptivityProvider,
  AppRoot,
  Banner,
  Button,
  ConfigProvider,
  Div,
  FixedLayout,
  Footer,
  Group,
  ModalRoot,
  Panel,
  PanelHeader,
  PanelHeaderButton,
  Placeholder,
  ScreenSpinner,
  Separator,
  SplitCol,
  SplitLayout,
  Text,
  View,
} from '@vkontakte/vkui';
import type { PlatformType } from '@vkontakte/vkui';
import {
  Icon24GlobeOutline,
  Icon28ErrorCircleOutline,
  Icon28FavoriteOutline,
  Icon28HelpOutline,
} from '@vkontakte/icons';
import {
  CREATE_ALBUM_MODAL_ID,
  CreateAlbumModal,
} from './components/albums/CreateAlbumModal';
import { OwnerAndAlbumBar } from './components/albums/OwnerAndAlbumBar';
import {
  FILTER_SORT_MODAL_ID,
  FilterSortModal,
} from './components/photos/FilterSortModal';
import { PaginationBar } from './components/photos/PaginationBar';
import { PhotoGrid } from './components/photos/PhotoGrid';
import { SelectionToolbar } from './components/photos/SelectionToolbar';
import { APP_CONFIG, VIRTUAL_ALBUM_IDS } from './config/constants';
import { getPrimaryActionMode } from './domain/albums';
import { countActiveFilters } from './domain/photos';
import { detectInitialLanguage } from './i18n/detect';
import { I18nProvider, useI18n } from './i18n';
import { detectRuntimeCapabilities } from './platform/capabilities';
import { parseLaunchParams, type LaunchParams } from './platform/launchParams';
import {
  createVkBridgeAdapter,
  type AppearanceType,
  type VkBridgeAdapter,
} from './platform/vkBridge';
import { createAppRuntime, type AppRuntime } from './services/runtime';
import { useWorkspaceStore } from './store/useWorkspaceStore';

type BootPhase = 'init' | 'auth' | 'ready' | 'error';

interface AuthState {
  accessToken: string;
  hasGroupsScope: boolean;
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
  bootPhase: BootPhase;
  bootError: string | null;
  authState: AuthState | null;
  onRetryBoot: () => void;
}

function AppContent({
  bridge,
  runtime,
  bootPhase,
  bootError,
  authState,
  onRetryBoot,
}: AppContentProps) {
  const { t, toggleLanguage } = useI18n();
  const [favoriteAdded, setFavoriteAdded] = useState(false);
  const [activeModal, setActiveModal] = useState<string | null>(null);
  const visibleIdsRef = useRef<number[]>([]);

  const store = useWorkspaceStore();
  const albums = store.albumsByOwner[store.ownerId] ?? [];
  const isDuplicatesView = store.srcAlbum === VIRTUAL_ALBUM_IDS.DUPLICATES;
  const activeFiltersCount = countActiveFilters(store.filters, isDuplicatesView);
  const actionMode = getPrimaryActionMode(store.srcAlbum, store.dstAlbum);

  const handleVisibleIdsChange = useCallback((ids: number[]) => {
    visibleIdsRef.current = ids;
  }, []);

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

  const handleOpenSupport = useCallback(() => {
    bridge.openLink(APP_CONFIG.SUPPORT_GROUP_URL);
  }, [bridge]);

  const primaryActionLabel =
    actionMode === 'reorder'
      ? t('actionReorder')
      : actionMode === 'export'
        ? t('actionExport')
        : actionMode === 'move'
          ? t('actionMove')
          : t('actionSelectDst');

  const canTriggerPrimaryAction =
    actionMode === 'reorder'
      ? store.totalPhotosCount >= 2
      : actionMode !== 'none' && (store.allSelected || store.selectedIds.length > 0);

  const handlePrimaryAction = () => {
    store.setWarning(t('phase5ActionPending'));
  };

  const isLoading = bootPhase === 'init' || bootPhase === 'auth';

  const modal = (
    <ModalRoot activeModal={activeModal} onClose={() => setActiveModal(null)}>
      <CreateAlbumModal
        id={CREATE_ALBUM_MODAL_ID}
        onClose={() => setActiveModal(null)}
        onSubmit={async (title, description) => {
          if (!runtime) return;
          await store.createAlbum(runtime, title, description);
        }}
      />
      <FilterSortModal
        id={FILTER_SORT_MODAL_ID}
        sortRule={store.sortRule}
        reverseOrder={store.reverseOrder}
        filters={store.filters}
        isDuplicatesView={isDuplicatesView}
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
    </ModalRoot>
  );

  return (
    <SplitLayout modal={modal}>
      <SplitCol className="mp-split-col" autoSpaced>
        <View activePanel="main">
          <Panel id="main">
            <PanelHeader
              before={
                <PanelHeaderButton
                  aria-label={t('languageName')}
                  onClick={toggleLanguage}
                >
                  <span className="mp-header-actions">
                    <Icon24GlobeOutline />
                    <span>{t('languageToggle')}</span>
                  </span>
                </PanelHeaderButton>
              }
            >
              {t('appTitle')}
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

                {store.errorMessage && (
                  <Group>
                    <Banner
                      title={store.errorMessage}
                      actions={
                        <Button mode="secondary" size="s" onClick={store.clearMessages}>
                          {t('close')}
                        </Button>
                      }
                    />
                  </Group>
                )}

                {store.warningMessage && (
                  <Group>
                    <Banner
                      title={store.warningMessage}
                      actions={
                        <Button mode="secondary" size="s" onClick={store.clearMessages}>
                          {t('close')}
                        </Button>
                      }
                    />
                  </Group>
                )}

                <OwnerAndAlbumBar
                  userId={store.userId}
                  ownerId={store.ownerId}
                  groups={store.groups}
                  albums={albums}
                  srcAlbum={store.srcAlbum}
                  dstAlbum={store.dstAlbum}
                  srcPhotosCount={store.totalPhotosCount}
                  dstAlbumCount={store.dstAlbumCount}
                  disabled={store.loadingAlbums}
                  onOwnerChange={(nextOwnerId) => void store.setOwner(runtime, nextOwnerId)}
                  onSrcAlbumChange={(nextSrc) => void store.setSrcAlbum(runtime, nextSrc)}
                  onDstAlbumChange={(nextDst) => void store.setDstAlbum(runtime, nextDst)}
                  onOpenCreateAlbum={() => setActiveModal(CREATE_ALBUM_MODAL_ID)}
                  onRefreshAlbums={() => void store.refreshAlbums(runtime)}
                />

                <Group>
                  <Div>
                    <SelectionToolbar
                      pageTotal={store.pagePhotos.length}
                      totalAlbumCount={store.totalPhotosCount}
                      selectedCount={store.selectedIds.length}
                      allSelected={store.allSelected}
                      isDuplicatesView={isDuplicatesView}
                      activeFiltersCount={activeFiltersCount}
                      hasCustomSort={store.sortRule !== 'byOrder' || store.reverseOrder}
                      disabled={store.loadingPhotos}
                      onToggleAll={store.toggleSelectAll}
                      onTogglePage={store.toggleSelectPage}
                      onToggleVisible={handleToggleVisible}
                      onClearSelection={store.clearSelection}
                      onOpenFilterSort={() => setActiveModal(FILTER_SORT_MODAL_ID)}
                    />
                  </Div>

                  {store.pagesCount > 0 && (
                    <>
                      <Separator />
                      <Div>
                        <PaginationBar
                          currentPage={store.currentPage}
                          pagesCount={store.pagesCount}
                          dirtyPage={store.dirtyPage}
                          disabled={store.loadingPhotos || store.allSelected}
                          onGoToPage={(pageIdx) => void store.goToPage(runtime, pageIdx)}
                          onRefreshPage={() => void store.refreshCurrentPage(runtime)}
                        />
                      </Div>
                    </>
                  )}

                  <Separator />

                  <PhotoGrid
                    photos={store.pagePhotos}
                    selectedIds={store.selectedIds}
                    allSelected={store.allSelected}
                    sortRule={store.sortRule}
                    hasSourceAlbum={store.srcAlbum !== VIRTUAL_ALBUM_IDS.NONE}
                    loading={store.loadingPhotos}
                    loadingProgress={store.loadingProgress}
                    onToggleSelect={store.toggleSelectPhoto}
                    onVisibleIdsChange={handleVisibleIdsChange}
                  />
                </Group>

                <Group>
                  <Div className="mp-footer-actions">
                    <Button
                      mode="secondary"
                      before={<Icon28FavoriteOutline width={20} height={20} />}
                      disabled={favoriteAdded}
                      onClick={() => void handleAddToFavorites()}
                    >
                      {t('actionFavorites')}
                    </Button>
                    <Button
                      mode="tertiary"
                      before={<Icon28HelpOutline width={20} height={20} />}
                      onClick={handleOpenSupport}
                    >
                      {t('actionSupport')}
                    </Button>
                  </Div>
                </Group>

                <Footer>
                  {t('footerCopy')} · v{APP_CONFIG.APP_VERSION}
                </Footer>

                <div className="mp-sticky-bottom-spacer" />

                <FixedLayout vertical="bottom" filled>
                  <div className="mp-sticky-action-bar">
                    <Text weight="2">
                      {t('selectedCounter')}:{' '}
                      {store.allSelected
                        ? `${t('allAlbumSelectedLabel')} (${store.totalPhotosCount})`
                        : `${store.selectedIds.length} / ${store.pagePhotos.length}`}
                    </Text>
                    <Button
                      size="m"
                      disabled={!canTriggerPrimaryAction || store.loadingPhotos}
                      onClick={handlePrimaryAction}
                    >
                      {primaryActionLabel}
                    </Button>
                  </div>
                </FixedLayout>
              </>
            )}
          </Panel>
        </View>
      </SplitCol>
    </SplitLayout>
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

  useEffect(() => {
    return bridge.subscribeConfig((cfg) => {
      if (cfg.appearance) {
        setAppearance(cfg.appearance);
      }
    });
  }, [bridge]);

  useEffect(() => {
    let cancelled = false;
    let createdRuntime: AppRuntime | null = null;

    async function bootstrap() {
      setBootPhase('init');
      setBootError(null);
      try {
        await bridge.init();
        if (cancelled) return;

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
  }, [bridge, bootNonce, capabilities.isMobileWebView, launchParams.vkUserId]);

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
