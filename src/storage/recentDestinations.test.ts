import { beforeEach, describe, expect, it } from 'vitest';
import type { VkAlbum } from '../domain/types';
import {
  RECENT_DESTINATIONS_STORAGE_KEY,
  readRecentDestinations,
  recordRecentDestination,
  resetRecentDestinationsMemory,
  resolveRecentDestinationAlbums,
} from './recentDestinations';

const sampleAlbums: VkAlbum[] = [
  { id: -7, owner_id: 1, title: 'Wall', description: '', size: 12 },
  { id: 101, owner_id: 1, title: 'Travel', description: '', size: 18 },
  { id: 102, owner_id: 1, title: 'Archive', description: '', size: 5 },
  { id: 103, owner_id: 1, title: 'Cats', description: '', size: 42 },
];

describe('recentDestinations storage', () => {
  beforeEach(() => {
    localStorage.clear();
    resetRecentDestinationsMemory();
  });

  it('records most-recent-first, deduplicates, and caps at 5 per owner', () => {
    recordRecentDestination(100, 1);
    recordRecentDestination(100, 2);
    recordRecentDestination(100, 3);
    recordRecentDestination(100, 4);
    recordRecentDestination(100, 5);
    recordRecentDestination(100, 6);
    expect(readRecentDestinations(100)).toEqual([6, 5, 4, 3, 2]);

    // Promoting an existing ID moves it to front without duplicating
    recordRecentDestination(100, 3);
    expect(readRecentDestinations(100)).toEqual([3, 6, 5, 4, 2]);
  });

  it('isolates recent lists per ownerId and persists in localStorage', () => {
    recordRecentDestination(100, 101);
    recordRecentDestination(-4555, 201);

    expect(readRecentDestinations(100)).toEqual([101]);
    expect(readRecentDestinations(-4555)).toEqual([201]);

    const raw = localStorage.getItem(RECENT_DESTINATIONS_STORAGE_KEY);
    expect(raw).not.toBeNull();
    resetRecentDestinationsMemory();
    expect(readRecentDestinations(100)).toEqual([101]);
    expect(readRecentDestinations(-4555)).toEqual([201]);
  });

  it('resolves existing albums in recency order while excluding deleted albums and the current source album', () => {
    const resolved = resolveRecentDestinationAlbums([999, 103, 101, 102], sampleAlbums, 101);
    expect(resolved.map((a) => a.id)).toEqual([103, 102]);
  });
});
