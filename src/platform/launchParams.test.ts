import { describe, expect, it } from 'vitest';
import { parseLaunchParams } from './launchParams';
import {
  computeDesktopIframeHeight,
  computeDesktopIframeSize,
  computeDesktopIframeWidth,
} from './vkBridge';

describe('parseLaunchParams', () => {
  it('parses valid VK launch parameters safely', () => {
    const params = parseLaunchParams(
      '?vk_user_id=105876&vk_app_id=54291183&vk_platform=desktop_web&vk_language=ru&vk_is_favorite=1',
    );
    expect(params).toEqual({
      vkUserId: 105876,
      vkAppId: 54291183,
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

  it('computes desktop iframe size dynamically across small, 1080p, 1440p, and 4K viewports', () => {
    // Fallback to screen.availHeight when viewportHeight is unavailable
    expect(computeDesktopIframeHeight(1040)).toBe(810);
    expect(computeDesktopIframeHeight(680)).toBe(500);
    expect(computeDesktopIframeHeight(1400)).toBe(1170);
    expect(computeDesktopIframeHeight(0)).toBe(800);

    // Prefer live parent viewportHeight over screen.availHeight
    expect(computeDesktopIframeHeight(1280, 1111)).toBe(959);
    expect(computeDesktopIframeHeight(1280, 1400)).toBe(1248);
    expect(computeDesktopIframeHeight(1280, 600)).toBe(500);
    expect(computeDesktopIframeHeight(1280, 5000)).toBe(3600);

    // Width adapts to viewportWidth (VK clamps to [630, 1000] on desktop_web)
    expect(computeDesktopIframeWidth(1777)).toBe(1577);
    expect(computeDesktopIframeWidth(1000)).toBe(800);
    expect(computeDesktopIframeWidth(750)).toBe(630);
    expect(computeDesktopIframeWidth()).toBe(1000);

    expect(
      computeDesktopIframeSize({
        viewportWidth: 1600,
        viewportHeight: 1000,
        screenAvailWidth: 2560,
        screenAvailHeight: 1440,
      }),
    ).toEqual({ width: 1400, height: 848 });
  });
});
