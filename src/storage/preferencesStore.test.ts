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
        filters: { dateFrom: 'not-a-date', minLikes: -5, textQuery: 'cats' },
      }),
    );

    expect(parsed).not.toBeNull();
    expect(parsed?.sortRule).toBe('byOrder');
    expect(parsed?.duplicateSimilarityThreshold).toBe(0.02);
    expect(parsed?.filters.dateFrom).toBeNull();
    expect(parsed?.filters.minLikes).toBeNull();
    expect(parsed?.filters.textQuery).toBe('cats');
  });
});
