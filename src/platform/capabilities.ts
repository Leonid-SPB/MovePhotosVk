import type { VkPlatform } from './launchParams';

export interface RuntimeCapabilities {
  isMobileWebView: boolean;
  isDesktopWeb: boolean;
  hasOffscreenCanvas: boolean;
  hasWebLocks: boolean;
  hasIndexedDB: boolean;
  supportsBlobDownload: boolean;
}

const MOBILE_WEBVIEW_PLATFORMS = new Set<VkPlatform>([
  'mobile_iphone',
  'mobile_android',
  'mobile_ipad',
  'mobile_iphone_messenger',
  'mobile_android_messenger',
]);

export function detectRuntimeCapabilities(platform: VkPlatform): RuntimeCapabilities {
  const isMobileWebView = MOBILE_WEBVIEW_PLATFORMS.has(platform);
  const isDesktopWeb = platform === 'desktop_web' || platform === 'unknown';
  const hasOffscreenCanvas = typeof OffscreenCanvas !== 'undefined';
  const hasWebLocks = typeof navigator !== 'undefined' && 'locks' in navigator;
  const hasIndexedDB = typeof indexedDB !== 'undefined';
  const supportsBlobDownload =
    !isMobileWebView && typeof Blob !== 'undefined' && typeof URL !== 'undefined';

  return {
    isMobileWebView,
    isDesktopWeb,
    hasOffscreenCanvas,
    hasWebLocks,
    hasIndexedDB,
    supportsBlobDownload,
  };
}
