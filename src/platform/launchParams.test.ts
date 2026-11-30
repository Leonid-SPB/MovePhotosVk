import { describe, expect, it } from 'vitest';
import { parseLaunchParams } from './launchParams';

describe('parseLaunchParams', () => {
  it('parses valid VK launch parameters safely', () => {
    const params = parseLaunchParams(
      '?vk_user_id=105876&vk_app_id=54931713&vk_platform=desktop_web&vk_language=ru',
    );
    expect(params).toEqual({
      vkUserId: 105876,
      vkAppId: 54931713,
      vkPlatform: 'desktop_web',
      vkLanguage: 'ru',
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
    expect(params.isMockForced).toBe(true);
    expect(params.isEmbeddedInVk).toBe(false);
  });
});
