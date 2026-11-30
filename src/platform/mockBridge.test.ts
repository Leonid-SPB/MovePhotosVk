import { describe, expect, it } from 'vitest';
import { createMockVkBridge } from './mockBridge';

describe('createMockVkBridge', () => {
  it('returns seeded groups, albums, and supports album creation + storage', async () => {
    const bridge = createMockVkBridge(100001);
    await bridge.init();

    const auth = await bridge.getAuthToken(54931713, 'photos,groups');
    expect(auth.accessToken).toBeTruthy();

    const baseParams = { access_token: auth.accessToken, v: '5.199' };

    const groups = (await bridge.callApiMethod('groups.get', {
      ...baseParams,
      filter: 'moder',
    })) as {
      count: number;
      items: Array<{ id: number }>;
    };
    expect(groups.count).toBeGreaterThan(0);

    const created = (await bridge.callApiMethod('photos.createAlbum', {
      ...baseParams,
      title: 'Test Album',
      description: 'Desc',
    })) as { id: number; title: string };
    expect(created.title).toBe('Test Album');

    await bridge.storageSet('mp4_test_key', 'hello');
    const stored = await bridge.storageGet(['mp4_test_key', 'missing_key']);
    expect(stored.mp4_test_key).toBe('hello');
    expect(stored.missing_key).toBe('');
  });
});
