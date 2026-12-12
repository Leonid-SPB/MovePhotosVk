import { z } from 'zod';
import { APP_CONFIG } from '../config/constants';
import type {
  DuplicateKeepCriterion,
  FilterCriteria,
  UserPreferencesV1,
} from '../domain/types';
import type { VkBridgeAdapter } from '../platform/vkBridge';
import { MAX_SIMILARITY_THRESHOLD } from '../workers/perceptualHash';

export const DEFAULT_SIMILARITY_THRESHOLD = 0.02; // 2%
export const MIN_THUMBNAIL_SCALE = 50;
export const MAX_THUMBNAIL_SCALE = 200;
export const DEFAULT_THUMBNAIL_SCALE = 100;

export function clampThumbnailScale(value: number): number {
  if (!Number.isFinite(value)) return DEFAULT_THUMBNAIL_SCALE;
  return Math.max(MIN_THUMBNAIL_SCALE, Math.min(MAX_THUMBNAIL_SCALE, Math.round(value)));
}

export const DEFAULT_DUPLICATE_KEEP_ORDER: DuplicateKeepCriterion[] = [
  'mostLikes',
  'mostComments',
  'highestRes',
  'oldest',
];

export function normalizeDuplicateKeepOrder(
  order: readonly DuplicateKeepCriterion[] | undefined,
): DuplicateKeepCriterion[] {
  const result: DuplicateKeepCriterion[] = [];
  if (order) {
    for (const item of order) {
      if (DEFAULT_DUPLICATE_KEEP_ORDER.includes(item) && !result.includes(item)) {
        result.push(item);
      }
    }
  }
  for (const fallback of DEFAULT_DUPLICATE_KEEP_ORDER) {
    if (!result.includes(fallback)) {
      result.push(fallback);
    }
  }
  return result;
}

export const DEFAULT_FILTERS: FilterCriteria = {
  textQuery: '',
  dateFrom: null,
  dateTo: null,
  minLikes: null,
  minComments: null,
  duplicateAlbumId: null,
};

export const DEFAULT_PREFERENCES: UserPreferencesV1 = {
  version: 1,
  language: 'auto',
  sortRule: 'byOrder',
  reverseOrder: false,
  savedAlbumReverseOrder: true,
  filters: { ...DEFAULT_FILTERS },
  duplicateSimilarityThreshold: DEFAULT_SIMILARITY_THRESHOLD,
  duplicateKeepRule: 'mostLikes',
  duplicateKeepRuleOrder: [...DEFAULT_DUPLICATE_KEEP_ORDER],
  duplicateKeepDatePreference: 'older',
  duplicateIncludeWallProfile: false,
  thumbnailScale: DEFAULT_THUMBNAIL_SCALE,
  showPhotoDetails: false,
  welcomed: false,
  favoriteReminderDismissed: false,
  dismissedTips: {
    savedAlbumCount: 0,
    duplicatesCount: 0,
  },
};

const FilterCriteriaSchema = z
  .object({
    textQuery: z.string().max(200).catch(''),
    dateFrom: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().catch(null),
    dateTo: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().catch(null),
    minLikes: z.number().int().nonnegative().nullable().catch(null),
    minComments: z.number().int().nonnegative().nullable().catch(null),
    duplicateAlbumId: z.number().int().nullable().catch(null),
  })
  .catch({ ...DEFAULT_FILTERS });

const UserPreferencesV1Schema = z.object({
  version: z.literal(1).catch(1),
  language: z.enum(['auto', 'ru', 'en']).catch('auto'),
  sortRule: z
    .enum(['byOrder', 'byDate', 'byLikes', 'byCommentsCnt', 'byRandom'])
    .catch('byOrder'),
  reverseOrder: z.boolean().catch(false),
  savedAlbumReverseOrder: z.boolean().catch(true),
  filters: FilterCriteriaSchema,
  duplicateSimilarityThreshold: z
    .number()
    .min(0)
    .max(MAX_SIMILARITY_THRESHOLD)
    .catch(DEFAULT_SIMILARITY_THRESHOLD),
  duplicateKeepRule: z
    .enum(['highestRes', 'mostLikes', 'oldest', 'mostComments', 'first'])
    .catch('mostLikes'),
  duplicateKeepRuleOrder: z
    .array(z.enum(['highestRes', 'mostLikes', 'oldest', 'mostComments']))
    .transform((arr) => normalizeDuplicateKeepOrder(arr))
    .catch([...DEFAULT_DUPLICATE_KEEP_ORDER]),
  duplicateKeepDatePreference: z.enum(['older', 'newer']).catch('older'),
  duplicateIncludeWallProfile: z.boolean().catch(false),
  thumbnailScale: z
    .number()
    .min(MIN_THUMBNAIL_SCALE)
    .max(MAX_THUMBNAIL_SCALE)
    .transform((n) => clampThumbnailScale(n))
    .catch(DEFAULT_THUMBNAIL_SCALE),
  showPhotoDetails: z.boolean().catch(false),
  welcomed: z.boolean().catch(false),
  favoriteReminderDismissed: z.boolean().catch(false),
  dismissedTips: z
    .object({
      savedAlbumCount: z.number().int().nonnegative().catch(0),
      duplicatesCount: z.number().int().nonnegative().catch(0),
    })
    .catch({ savedAlbumCount: 0, duplicatesCount: 0 }),
});

const VK_STORAGE_SAFE_MAX_BYTES = 3800;

export function parsePreferencesJson(raw: string | null | undefined): UserPreferencesV1 | null {
  if (!raw || !raw.trim()) {
    return null;
  }
  try {
    const parsedJson: unknown = JSON.parse(raw);
    const result = UserPreferencesV1Schema.safeParse(parsedJson);
    return result.success ? result.data : null;
  } catch {
    return null;
  }
}

export function serializePreferences(prefs: UserPreferencesV1): string {
  const normalized = UserPreferencesV1Schema.parse(prefs);
  let json = JSON.stringify(normalized);
  if (json.length > VK_STORAGE_SAFE_MAX_BYTES) {
    const trimmed: UserPreferencesV1 = {
      ...normalized,
      filters: {
        ...normalized.filters,
        textQuery: normalized.filters.textQuery.slice(0, 80),
      },
    };
    json = JSON.stringify(trimmed);
  }
  return json;
}

export class PreferencesStore {
  private readonly bridge: VkBridgeAdapter;
  private readonly vkKey: string;
  private readonly localKey: string;
  private writeChain: Promise<void> = Promise.resolve();

  constructor(
    bridge: VkBridgeAdapter,
    vkKey: string = APP_CONFIG.PREFS_STORAGE_KEY,
    localKey: string = APP_CONFIG.LOCAL_STORAGE_PREFS_KEY,
  ) {
    this.bridge = bridge;
    this.vkKey = vkKey;
    this.localKey = localKey;
  }

  private readLocal(): UserPreferencesV1 | null {
    try {
      return parsePreferencesJson(localStorage.getItem(this.localKey));
    } catch {
      return null;
    }
  }

  private writeLocal(json: string): void {
    try {
      localStorage.setItem(this.localKey, json);
    } catch {
      // Ignore disabled localStorage / quota errors
    }
  }

  async load(): Promise<UserPreferencesV1> {
    try {
      const map = await this.bridge.storageGet([this.vkKey]);
      const fromVk = parsePreferencesJson(map[this.vkKey]);
      if (fromVk) {
        this.writeLocal(serializePreferences(fromVk));
        return fromVk;
      }
    } catch {
      // Fall back to localStorage on VK Bridge storage failure
    }

    return this.readLocal() ?? {
      ...DEFAULT_PREFERENCES,
      filters: { ...DEFAULT_FILTERS },
      dismissedTips: { ...DEFAULT_PREFERENCES.dismissedTips },
    };
  }

  async save(prefs: UserPreferencesV1): Promise<UserPreferencesV1> {
    const json = serializePreferences(prefs);
    const validated = parsePreferencesJson(json) ?? DEFAULT_PREFERENCES;
    this.writeLocal(json);

    // Serialize async VK Storage writes so rapid edits never land out of order
    const writeTask = this.writeChain
      .catch(() => undefined)
      .then(async () => {
        try {
          await this.bridge.storageSet(this.vkKey, json);
        } catch {
          // Local cache already updated; do not crash UX on transient VK storage failure
        }
      });
    this.writeChain = writeTask;
    await writeTask;

    return validated;
  }

  async patch(
    current: UserPreferencesV1,
    partial: Partial<UserPreferencesV1>,
  ): Promise<UserPreferencesV1> {
    const next: UserPreferencesV1 = {
      ...current,
      ...partial,
      filters: partial.filters
        ? { ...current.filters, ...partial.filters }
        : current.filters,
      dismissedTips: partial.dismissedTips
        ? { ...current.dismissedTips, ...partial.dismissedTips }
        : current.dismissedTips,
    };
    return this.save(next);
  }
}
