import vkBridge from '@vkontakte/vk-bridge';
import type { VKBridgeEvent, AnyReceiveMethodName } from '@vkontakte/vk-bridge';
import type { LaunchParams } from './launchParams';
import { createMockVkBridge } from './mockBridge';

export type AppearanceType = 'light' | 'dark';

export interface VkConfigUpdate {
  appearance?: AppearanceType;
  viewportWidth?: number;
  viewportHeight?: number;
  availWidth?: number;
  availHeight?: number;
}

export interface AuthTokenResult {
  accessToken: string;
  scope: string;
}

export type VkApiCallParams = Record<'access_token' | 'v', string> &
  Record<string, string | number>;

export type BridgeSupportedMethod =
  | 'VKWebAppRecommend'
  | 'VKWebAppAddToFavorites'
  | 'VKWebAppShare'
  | 'VKWebAppResizeWindow';

const DESKTOP_IFRAME_MIN_WIDTH = 630;
const DESKTOP_IFRAME_MAX_WIDTH = 2400;
const DESKTOP_DEFAULT_WIDTH = 1000;
const DESKTOP_SIDEBAR_OVERHEAD_PX = 200;

const DESKTOP_IFRAME_MIN_HEIGHT = 500;
const DESKTOP_IFRAME_MAX_HEIGHT = 3600;
const DESKTOP_VIEWPORT_CHROME_OVERHEAD_PX = 152;
const DESKTOP_SCREEN_CHROME_OVERHEAD_PX = 230;

export interface DesktopIframeSizeInput {
  viewportWidth?: number;
  viewportHeight?: number;
  screenAvailWidth?: number;
  screenAvailHeight?: number;
}

export interface DesktopIframeSize {
  width: number;
  height: number;
}

export function computeDesktopIframeHeight(
  screenAvailHeight: number,
  viewportHeight?: number,
): number {
  if (typeof viewportHeight === 'number' && Number.isFinite(viewportHeight) && viewportHeight > 0) {
    const ideal = Math.round(viewportHeight - DESKTOP_VIEWPORT_CHROME_OVERHEAD_PX);
    return Math.max(DESKTOP_IFRAME_MIN_HEIGHT, Math.min(DESKTOP_IFRAME_MAX_HEIGHT, ideal));
  }
  if (!Number.isFinite(screenAvailHeight) || screenAvailHeight <= 0) {
    return 800;
  }
  const ideal = Math.round(screenAvailHeight - DESKTOP_SCREEN_CHROME_OVERHEAD_PX);
  return Math.max(DESKTOP_IFRAME_MIN_HEIGHT, Math.min(DESKTOP_IFRAME_MAX_HEIGHT, ideal));
}

export function computeDesktopIframeWidth(
  viewportWidth?: number,
  screenAvailWidth?: number,
): number {
  if (typeof viewportWidth === 'number' && Number.isFinite(viewportWidth) && viewportWidth > 0) {
    const ideal = Math.round(viewportWidth - DESKTOP_SIDEBAR_OVERHEAD_PX);
    return Math.max(DESKTOP_IFRAME_MIN_WIDTH, Math.min(DESKTOP_IFRAME_MAX_WIDTH, ideal));
  }
  if (
    typeof screenAvailWidth === 'number' &&
    Number.isFinite(screenAvailWidth) &&
    screenAvailWidth > 0
  ) {
    const ideal = Math.round(screenAvailWidth - DESKTOP_SIDEBAR_OVERHEAD_PX);
    return Math.max(DESKTOP_IFRAME_MIN_WIDTH, Math.min(DESKTOP_IFRAME_MAX_WIDTH, ideal));
  }
  return DESKTOP_DEFAULT_WIDTH;
}

export function computeDesktopIframeSize(input: DesktopIframeSizeInput): DesktopIframeSize {
  return {
    width: computeDesktopIframeWidth(input.viewportWidth, input.screenAvailWidth),
    height: computeDesktopIframeHeight(input.screenAvailHeight ?? 0, input.viewportHeight),
  };
}

export interface VkBridgeAdapter {
  readonly isMock: boolean;
  init(): Promise<void>;
  getAuthToken(appId: number, scope: string): Promise<AuthTokenResult>;
  callApiMethod(method: string, params: VkApiCallParams): Promise<unknown>;
  storageGet(keys: string[]): Promise<Record<string, string>>;
  storageSet(key: string, value: string): Promise<void>;
  getConfig(): Promise<VkConfigUpdate | null>;
  subscribeConfig(listener: (cfg: VkConfigUpdate) => void): () => void;
  supports(method: BridgeSupportedMethod): Promise<boolean>;
  resizeWindow(width: number, height: number): Promise<void>;
  addToFavorites(): Promise<boolean>;
  recommend(): Promise<boolean>;
  share(link: string): Promise<boolean>;
  openLink(url: string): void;
}

function createRealVkBridge(): VkBridgeAdapter {
  return {
    isMock: false,

    async init(): Promise<void> {
      const res = await vkBridge.send('VKWebAppInit');
      if (!res.result) {
        throw new Error('VKWebAppInit returned false');
      }
    },

    async getAuthToken(appId: number, scope: string): Promise<AuthTokenResult> {
      const res = await vkBridge.send('VKWebAppGetAuthToken', {
        app_id: appId,
        scope,
      });
      if (!res.access_token) {
        throw new Error('VKWebAppGetAuthToken returned empty access_token');
      }
      return {
        accessToken: res.access_token,
        scope: res.scope ?? scope,
      };
    },

    async callApiMethod(method: string, params: VkApiCallParams): Promise<unknown> {
      const res = await vkBridge.send('VKWebAppCallAPIMethod', {
        method,
        params,
      });
      return res.response;
    },

    async storageGet(keys: string[]): Promise<Record<string, string>> {
      const res = await vkBridge.send('VKWebAppStorageGet', { keys });
      const map: Record<string, string> = {};
      for (const key of keys) {
        map[key] = '';
      }
      for (const entry of res.keys) {
        map[entry.key] = entry.value;
      }
      return map;
    },

    async storageSet(key: string, value: string): Promise<void> {
      await vkBridge.send('VKWebAppStorageSet', { key, value });
    },

    async getConfig(): Promise<VkConfigUpdate | null> {
      try {
        const data = (await vkBridge.send('VKWebAppGetConfig')) as {
          appearance?: AppearanceType;
          viewport_width?: number;
          viewport_height?: number;
          avail_width?: number;
          avail_height?: number;
        };
        return {
          appearance: data.appearance,
          viewportWidth: data.viewport_width,
          viewportHeight: data.viewport_height,
          availWidth: data.avail_width,
          availHeight: data.avail_height,
        };
      } catch {
        return null;
      }
    },

    subscribeConfig(listener: (cfg: VkConfigUpdate) => void): () => void {
      const handler = (event: VKBridgeEvent<AnyReceiveMethodName>) => {
        if (event.detail.type === 'VKWebAppUpdateConfig') {
          const data = event.detail.data as {
            appearance?: AppearanceType;
            viewport_width?: number;
            viewport_height?: number;
            avail_width?: number;
            avail_height?: number;
          };
          listener({
            appearance: data.appearance,
            viewportWidth: data.viewport_width,
            viewportHeight: data.viewport_height,
            availWidth: data.avail_width,
            availHeight: data.avail_height,
          });
        }
      };
      vkBridge.subscribe(handler);
      return () => {
        vkBridge.unsubscribe(handler);
      };
    },

    async supports(method: BridgeSupportedMethod): Promise<boolean> {
      try {
        return await vkBridge.supportsAsync(method);
      } catch {
        return false;
      }
    },

    async resizeWindow(width: number, height: number): Promise<void> {
      try {
        const supported = await vkBridge.supportsAsync('VKWebAppResizeWindow');
        if (!supported) return;
        await vkBridge.send('VKWebAppResizeWindow', { width, height });
      } catch {
        // Ignore resize failures on platforms/hosts that lock iframe dimensions
      }
    },

    async addToFavorites(): Promise<boolean> {
      const res = await vkBridge.send('VKWebAppAddToFavorites');
      return Boolean(res.result);
    },

    async recommend(): Promise<boolean> {
      const res = await vkBridge.send('VKWebAppRecommend');
      return Boolean(res.result);
    },

    async share(link: string): Promise<boolean> {
      const res = await vkBridge.send('VKWebAppShare', { link });
      return Array.isArray(res) ? res.length > 0 : Boolean(res);
    },

    openLink(url: string): void {
      window.open(url, '_blank', 'noopener,noreferrer');
    },
  };
}

export function createVkBridgeAdapter(launchParams: LaunchParams): VkBridgeAdapter {
  const useMock =
    launchParams.isMockForced ||
    (import.meta.env.DEV && !launchParams.isEmbeddedInVk);

  if (useMock) {
    return createMockVkBridge(launchParams.vkUserId ?? 100001);
  }
  return createRealVkBridge();
}
