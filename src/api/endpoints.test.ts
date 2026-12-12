import { describe, expect, it, vi } from 'vitest';
import { createMockVkBridge } from '../platform/mockBridge';
import type { VkBridgeAdapter } from '../platform/vkBridge';
import { VkApiEndpoints } from './endpoints';
import { RateLimiter } from './rateLimiter';
import { ReliableVkApiClient } from './vkClient';

function makeFastEndpoints(bridge: VkBridgeAdapter) {
  const client = new ReliableVkApiClient({
    bridge,
    accessToken: 'mock_token',
    rateLimiter: new RateLimiter({ maxCallsPerWindow: 100, windowMs: 1000, minSpacingMs: 0 }),
  });
  return new VkApiEndpoints(client);
}

describe('VkApiEndpoints', () => {
  it('fetches moderated groups, filters deactivated, and decodes HTML entities safely', async () => {
    const bridge = createMockVkBridge(100001);
    const endpoints = makeFastEndpoints(bridge);

    const groups = await endpoints.getUserGroups(100001);
    expect(groups.length).toBe(2);
    expect(groups.some((g) => g.name === 'Photography Club & Demo')).toBe(true);
  });

  it('fetches community albums with need_system=1 and album_ids=-7 to include community wall photos', async () => {
    const base = createMockVkBridge(100001);
    const callSpy = vi.spyOn(base, 'callApiMethod');
    const endpoints = makeFastEndpoints(base);

    const communityAlbums = await endpoints.getAlbums(-45558877);
    expect(communityAlbums.length).toBe(2);
    expect(communityAlbums.some((a) => a.id === -7)).toBe(true);

    const communityCall = callSpy.mock.calls.find(
      ([method, params]) => method === 'photos.getAlbums' && params.owner_id === -45558877,
    );
    expect(communityCall?.[1]).toMatchObject({ owner_id: -45558877, need_system: 1, album_ids: -7 });

    await endpoints.getAlbums(100001);
    const userCall = callSpy.mock.calls.find(
      ([method, params]) => method === 'photos.getAlbums' && params.owner_id === 100001,
    );
    expect(userCall?.[1]).toMatchObject({ owner_id: 100001, need_system: 1 });
    expect(userCall?.[1]).not.toHaveProperty('album_ids');
  });

  it('gracefully returns empty result when photos.get returns access_denied (200)', async () => {
    const base = createMockVkBridge(100001);
    const bridge: VkBridgeAdapter = {
      ...base,
      callApiMethod: vi.fn().mockRejectedValue({
        error_data: { error_reason: { error_code: 200, error_msg: 'Access denied' } },
      }),
    };
    const endpoints = makeFastEndpoints(bridge);

    const result = await endpoints.getAlbumPhotosRange(100001, 999, 0, 500, false);
    expect(result).toEqual({ count: 0, items: [] });
  });

  it('prevents duplicate album creation when createAlbum times out after succeeding on server', async () => {
    const base = createMockVkBridge(100001);
    let createAttempts = 0;

    const bridge: VkBridgeAdapter = {
      ...base,
      callApiMethod: async (method, params) => {
        if (method === 'photos.createAlbum') {
          createAttempts++;
          // Simulate VK actually creating the album, then the client timing out
          await base.callApiMethod(method, params);
          throw new Error('network timeout');
        }
        return base.callApiMethod(method, params);
      },
    };

    const endpoints = makeFastEndpoints(bridge);
    const album = await endpoints.createAlbum(100001, 'Vacation 2026', 'Summer');

    expect(album.title).toBe('Vacation 2026');
    expect(createAttempts).toBe(1); // Found existing album instead of creating a duplicate!
  });

  it('executes movePhotoList, moveAllPhotosBatch, and reorderPhotoList against MockBridge', async () => {
    const bridge = createMockVkBridge(100001);
    const endpoints = makeFastEndpoints(bridge);

    const moved = await endpoints.movePhotoList(100001, 102, [1200, 1201]);
    expect(moved).toEqual([
      { id: 1200, ok: true, errorCode: undefined },
      { id: 1201, ok: true, errorCode: undefined },
    ]);

    const reordered = await endpoints.reorderPhotoList(100001, 1202, [1204, 1203]);
    expect(reordered).toEqual({ count: 2, lastId: 1203 });

    const movedAll = await endpoints.moveAllPhotosBatch(100001, 101, 102, 0);
    expect(movedAll.phCnt).toBe(16);
    expect(movedAll.movedIds.length).toBe(16);
    expect(movedAll.errCnt).toBe(0);
  });
});
