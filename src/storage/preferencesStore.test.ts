import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createMockVkBridge } from '../platform/mockBridge';
import type { VkBridgeAdapter } from '../platform/vkBridge';
import {
  DEFAULT_PREFERENCES,
  parsePreferencesJson,
  PreferencesStore,
} from './preferencesStore';

describe('PreferencesStore', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it('loads defaults when storage is empty and persists patched preferences', async () => {
    const bridge = createMockVkBridge(100001);
    const store = new PreferencesStore(bridge);

    const initial = await store.load();
    expect(initial).toEqual(DEFAULT_PREFERENCES);

    const updated = await store.patch(initial, {
      sortRule: 'byLikes',
      reverseOrder: true,
      filters: { ...initial.filters, textQuery: 'summer', minLikes: 5 },
      duplicateSimilarityThreshold: 0.08,
    });

    const reloaded = await store.load();
    expect(reloaded).toEqual(updated);
    expect(reloaded.sortRule).toBe('byLikes');
    expect(reloaded.filters.textQuery).toBe('summer');
    expect(reloaded.filters.minLikes).toBe(5);
  });

  it('falls back to localStorage when VK Bridge storage fails', async () => {
    const base = createMockVkBridge(100001);
    const failingBridge: VkBridgeAdapter = {
      ...base,
      storageGet: vi.fn().mockRejectedValue(new Error('VK storage offline')),
      storageSet: vi.fn().mockRejectedValue(new Error('VK storage offline')),
    };

    const store = new PreferencesStore(failingBridge);
    await store.patch(DEFAULT_PREFERENCES, { language: 'en', sortRule: 'byDate' });

    const loaded = await store.load();
    expect(loaded.language).toBe('en');
    expect(loaded.sortRule).toBe('byDate');
  });

  it('recovers gracefully from malformed or out-of-range fields', () => {
    const parsed = parsePreferencesJson(
      JSON.stringify({
        version: 1,
        sortRule: 'invalid_rule',
        duplicateSimilarityThreshold: 99,
        thumbnailScale: 500,
        showPhotoDetails: 'yes',
        filters: { dateFrom: 'not-a-date', minLikes: -5, textQuery: 'cats' },
      }),
    );

    expect(parsed).not.toBeNull();
    expect(parsed?.sortRule).toBe('byOrder');
    expect(parsed?.duplicateSimilarityThreshold).toBe(0.02);
    expect(parsed?.thumbnailScale).toBe(100);
    expect(parsed?.showPhotoDetails).toBe(false);
    expect(parsed?.filters.dateFrom).toBeNull();
    expect(parsed?.filters.minLikes).toBeNull();
    expect(parsed?.filters.textQuery).toBe('cats');
  });

  it('persists thumbnailScale and showPhotoDetails display preferences', async () => {
    const bridge = createMockVkBridge(100001);
    const store = new PreferencesStore(bridge);

    await store.patch(DEFAULT_PREFERENCES, {
      thumbnailScale: 160,
      showPhotoDetails: true,
    });

    const reloaded = await store.load();
    expect(reloaded.thumbnailScale).toBe(160);
    expect(reloaded.showPhotoDetails).toBe(true);
  });

  it('persists duplicate keep rule order and date preference in order even under rapid sequential saves', async () => {
    const base = createMockVkBridge(100001);
    const writes: string[] = [];
    let callCount = 0;

    // Make the first VK storageSet slower than the second to verify serialized write ordering
    const slowFirstBridge: VkBridgeAdapter = {
      ...base,
      storageSet: vi.fn(async (key, value) => {
        const idx = ++callCount;
        if (idx === 1) {
          await new Promise((r) => setTimeout(r, 25));
        }
        writes.push(value);
        await base.storageSet(key, value);
      }),
    };

    const store = new PreferencesStore(slowFirstBridge);
    const first = {
      ...DEFAULT_PREFERENCES,
      duplicateKeepRuleOrder: ['highestRes', 'mostLikes', 'mostComments', 'oldest'] as const,
      duplicateKeepDatePreference: 'older' as const,
    };
    const second = {
      ...DEFAULT_PREFERENCES,
      duplicateKeepRuleOrder: ['oldest', 'highestRes', 'mostLikes', 'mostComments'] as const,
      duplicateKeepDatePreference: 'newer' as const,
      duplicateSimilarityThreshold: 0.03,
      duplicateIncludeWallProfile: true,
    };

    await Promise.all([
      store.save({ ...first, duplicateKeepRuleOrder: [...first.duplicateKeepRuleOrder] }),
      store.save({ ...second, duplicateKeepRuleOrder: [...second.duplicateKeepRuleOrder] }),
    ]);

    expect(writes.length).toBe(2);
    const reloaded = await store.load();
    expect(reloaded.duplicateKeepRuleOrder).toEqual([
      'oldest',
      'highestRes',
      'mostLikes',
      'mostComments',
    ]);
    expect(reloaded.duplicateKeepDatePreference).toBe('newer');
    expect(reloaded.duplicateSimilarityThreshold).toBe(0.03);
    expect(reloaded.duplicateIncludeWallProfile).toBe(true);
  });
});
