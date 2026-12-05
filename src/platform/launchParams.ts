export type VkPlatform =
  | 'desktop_web'
  | 'mobile_web'
  | 'mobile_iphone'
  | 'mobile_android'
  | 'mobile_ipad'
  | 'mobile_iphone_messenger'
  | 'mobile_android_messenger'
  | 'unknown';

export interface LaunchParams {
  vkUserId: number | null;
  vkAppId: number | null;
  vkPlatform: VkPlatform;
  vkLanguage: string | null;
  isFavorite: boolean;
  isMockForced: boolean;
  isEmbeddedInVk: boolean;
}

const KNOWN_PLATFORMS = new Set<string>([
  'desktop_web',
  'mobile_web',
  'mobile_iphone',
  'mobile_android',
  'mobile_ipad',
  'mobile_iphone_messenger',
  'mobile_android_messenger',
]);

function parsePositiveInt(raw: string | null): number | null {
  if (!raw || !/^\d+$/.test(raw.trim())) {
    return null;
  }
  const value = Number.parseInt(raw, 10);
  return Number.isSafeInteger(value) && value > 0 ? value : null;
}

export function parseLaunchParams(search: string = window.location.search): LaunchParams {
  const params = new URLSearchParams(search);
  const vkUserId = parsePositiveInt(params.get('vk_user_id'));
  const vkAppId = parsePositiveInt(params.get('vk_app_id'));
  const rawPlatform = params.get('vk_platform')?.trim() ?? '';
  const vkPlatform: VkPlatform = KNOWN_PLATFORMS.has(rawPlatform)
    ? (rawPlatform as VkPlatform)
    : 'unknown';
  const rawLang = params.get('vk_language')?.trim() ?? '';
  const vkLanguage = /^[a-zA-Z]{2,5}([-_][a-zA-Z]{2,5})?$/.test(rawLang) ? rawLang : null;
  const isFavorite = params.get('vk_is_favorite') === '1';
  const isMockForced = params.get('mock') === '1';
  const isEmbeddedInVk = vkUserId !== null || vkAppId !== null || vkPlatform !== 'unknown';

  return {
    vkUserId,
    vkAppId,
    vkPlatform,
    vkLanguage,
    isFavorite,
    isMockForced,
    isEmbeddedInVk,
  };
}
