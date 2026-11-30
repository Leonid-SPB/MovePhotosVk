import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AdaptivityProvider,
  AppRoot,
  Banner,
  Button,
  ConfigProvider,
  Div,
  Footer,
  Group,
  Header,
  Panel,
  PanelHeader,
  PanelHeaderButton,
  Placeholder,
  ScreenSpinner,
  SimpleCell,
  SplitCol,
  SplitLayout,
  View,
} from '@vkontakte/vkui';
import type { PlatformType } from '@vkontakte/vkui';
import {
  Icon24GlobeOutline,
  Icon28ErrorCircleOutline,
  Icon28FavoriteOutline,
  Icon28HelpOutline,
  Icon28PictureOutline,
} from '@vkontakte/icons';
import { APP_CONFIG } from './config/constants';
import { detectInitialLanguage } from './i18n/detect';
import { I18nProvider, useI18n } from './i18n';
import { detectRuntimeCapabilities } from './platform/capabilities';
import { parseLaunchParams, type LaunchParams } from './platform/launchParams';
import {
  createVkBridgeAdapter,
  type AppearanceType,
  type VkBridgeAdapter,
} from './platform/vkBridge';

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
  launchParams: LaunchParams;
  appearance: AppearanceType;
  bootPhase: BootPhase;
  bootError: string | null;
  authState: AuthState | null;
  onRetryBoot: () => void;
}

function AppContent({
  bridge,
  launchParams,
  appearance,
  bootPhase,
  bootError,
  authState,
  onRetryBoot,
}: AppContentProps) {
  const { t, toggleLanguage } = useI18n();
  const [favoriteAdded, setFavoriteAdded] = useState(false);

  const handleAddToFavorites = useCallback(async () => {
    try {
      const added = await bridge.addToFavorites();
      if (added) {
        setFavoriteAdded(true);
      }
    } catch {
      // User dismissed or host rejected
    }
  }, [bridge]);

  const handleOpenSupport = useCallback(() => {
    bridge.openLink(APP_CONFIG.SUPPORT_GROUP_URL);
  }, [bridge]);

  const isLoading = bootPhase === 'init' || bootPhase === 'auth';

  return (
    <SplitLayout>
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

            {bootPhase === 'ready' && (
              <>
                {bridge.isMock && (
                  <Group>
                    <Banner
                      title={t('mockModeTitle')}
                      subtitle={t('mockModeDesc')}
                    />
                  </Group>
                )}

                {authState && !authState.hasGroupsScope && (
                  <Group>
                    <Banner title={t('authGroupsFallback')} />
                  </Group>
                )}

                <Group header={<Header>{t('workspaceHeader')}</Header>}>
                  <Placeholder
                    icon={<Icon28PictureOutline width={56} height={56} />}
                    title={t('workspacePlaceholderTitle')}
                  >
                    {t('workspacePlaceholderDesc')}
                  </Placeholder>
                </Group>

                <Group header={<Header>{t('statusHeader')}</Header>}>
                  <SimpleCell indicator={String(APP_CONFIG.APP_ID)}>
                    {t('statusAppId')}
                  </SimpleCell>
                  <SimpleCell indicator={String(launchParams.vkUserId ?? 'Mock (100001)')}>
                    {t('statusUserId')}
                  </SimpleCell>
                  <SimpleCell indicator={launchParams.vkPlatform}>
                    {t('statusPlatform')}
                  </SimpleCell>
                  <SimpleCell
                    indicator={
                      appearance === 'dark' ? t('statusThemeDark') : t('statusThemeLight')
                    }
                  >
                    {t('statusTheme')}
                  </SimpleCell>
                  <SimpleCell
                    indicator={
                      authState?.hasGroupsScope
                        ? t('statusScopeFull')
                        : t('statusScopePersonalOnly')
                    }
                  >
                    {t('statusScope')}
                  </SimpleCell>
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
    };
  }, [bridge, bootNonce]);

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
              launchParams={launchParams}
              appearance={appearance}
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
