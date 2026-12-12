export const APP_CONFIG = {
  APP_ID: 54291183,
  APP_VERSION: '4.0.12',
  APP_URL: 'https://vk.ru/app54291183',
  SUPPORT_GROUP_URL: 'https://vk.ru/club45558877',
  AUTHOR_URL: 'https://vk.ru/id105876',

  VK_API_VERSION: '5.199',
  VK_AUTH_SCOPE_FULL: 'photos,groups',
  VK_AUTH_SCOPE_MINIMAL: 'photos',

  API_MAX_CALLS_PER_SEC: 3,
  API_CALL_TIMEOUT_MS: 4000,
  API_CALL_MAX_TIMEOUT_MS: 30000,
  API_CALL_MAX_RETRIES: 4,
  API_TIMEOUT_MULTIPLIER: 2,

  PHOTOS_PER_PAGE: 500,
  GET_PHOTOS_CHUNK_SIZE: 200,
  EXECUTE_MOVE_BATCH_SIZE: 25,
  EXECUTE_MOVE_ALL_BATCH_SIZE: 24,
  EXECUTE_REORDER_BATCH_SIZE: 25,
  MAX_ALBUM_PHOTOS: 10000,
  UNDO_HISTORY_LIMIT: 10,

  PREFS_STORAGE_KEY: 'mp4_prefs_v1',
  LOCAL_STORAGE_PREFS_KEY: 'movephotos_vk_prefs_v1',
  IDB_NAME: 'movephotos-vk-db',
  IDB_VERSION: 1,
} as const;

export const SERVICE_ALBUM_IDS = {
  PROFILE: -6,
  WALL: -7,
  SAVED: -15,
  TAGGED: -9000,
} as const;

export const VIRTUAL_ALBUM_IDS = {
  NONE: 'not_selected',
  DUPLICATES: 'duplicates',
  EXPORT: 'export',
} as const;
