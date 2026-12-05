import { describe, expect, it } from 'vitest';
import { parseLaunchParams } from './launchParams';
import { computeDesktopIframeHeight } from './vkBridge';

describe('parseLaunchParams', () => {
  it('parses valid VK launch parameters safely', () => {
    const params = parseLaunchParams(
      '?vk_user_id=105876&vk_app_id=54931713&vk_platform=desktop_web&vk_language=ru&vk_is_favorite=1',
    );
    expect(params).toEqual({
      vkUserId: 105876,
      vkAppId: 54931713,
      vkPlatform: 'desktop_web',
      vkLanguage: 'ru',
      isFavorite: true,
      isMockForced: false,
      isEmbeddedInVk: true,
    });
  });

  it('rejects malformed/injection values cleanly', () => {
    const params = parseLaunchParams(
      '?vk_user_id=123<script>&vk_platform=evil_host&vk_language=ru<img/>&mock=1',
    );
    expect(params.vkUserId).toBeNull();
    expect(params.vkPlatform).toBe('unknown');
    expect(params.vkLanguage).toBeNull();
    expect(params.isFavorite).toBe(false);
    expect(params.isMockForced).toBe(true);
    expect(params.isEmbeddedInVk).toBe(false);
  });

  it('clamps desktop iframe height sensibly across monitor sizes', () => {
    expect(computeDesktopIframeHeight(1040)).toBe(810);
    expect(computeDesktopIframeHeight(728)).toBe(600);
    expect(computeDesktopIframeHeight(1400)).toBe(920);
    expect(computeDesktopIframeHeight(0)).toBe(800);
  });
});
