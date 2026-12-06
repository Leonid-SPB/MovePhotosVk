import { describe, expect, it, vi } from 'vitest';
import { VkApiEndpoints } from '../../api/endpoints';
import { RateLimiter } from '../../api/rateLimiter';
import { ReliableVkApiClient } from '../../api/vkClient';
import type { VkPhoto } from '../../domain/types';
import { createMockVkBridge } from '../../platform/mockBridge';
import type { VkBridgeAdapter } from '../../platform/vkBridge';
import { createMemoryTaskDb } from '../../storage/taskDb';
import { BackgroundWorkerClient } from '../../workers/workerClient';
import { TaskEngine } from '../taskEngine';
import {
  runDuplicateReclusterTask,
  runDuplicateScanTask,
} from './duplicateScanRunner';
import { runExportTask } from './exportRunner';

const sampleExportPhotos: VkPhoto[] = [
  {
    id: 7001,
    album_id: 101,
    owner_id: 100001,
    date: 1700000000,
    text: 'Sunset',
    sizes: [{ type: 'y', url: 'https://cdn.vk.ru/7001.jpg', width: 800, height: 600 }],
    likes: { count: 3 },
    comments: { count: 1 },
    reposts: { count: 0 },
  },
];

describe('Phase 6 runners (duplicateScan & export)', () => {
  it('runDuplicateScanTask detects duplicates via URL/hash clustering and enriches metadata', async () => {
    const base = createMockVkBridge(100001);
    const dupPhotos: VkPhoto[] = [
      {
        id: 8001,
        album_id: 101,
        owner_id: 100001,
        date: 1700000100,
        text: 'Original',
        sizes: [{ type: 's', url: 'https://cdn.vk.ru/dup_same_img.jpg?size=130', width: 75, height: 75 }],
        likes: { count: 10 },
        comments: { count: 1 },
        reposts: { count: 0 },
      },
      {
        id: 8002,
        album_id: 102,
        owner_id: 100001,
        date: 1700000200,
        text: 'Copy',
        sizes: [{ type: 's', url: 'https://cdn.vk.ru/dup_same_img.jpg?size=200', width: 75, height: 75 }],
        likes: { count: 0 },
        comments: { count: 0 },
        reposts: { count: 0 },
      },
      {
        id: 8003,
        album_id: 101,
        owner_id: 100001,
        date: 1700000300,
        text: 'Unique',
        sizes: [{ type: 's', url: 'https://cdn.vk.ru/other_unique.jpg', width: 75, height: 75 }],
        likes: { count: 2 },
        comments: { count: 0 },
        reposts: { count: 0 },
      },
    ];

    const bridge: VkBridgeAdapter = {
      ...base,
      callApiMethod: vi.fn(async (method, params) => {
        if (method === 'photos.get') {
          if (Number(params.count) === 0) return { count: dupPhotos.length, items: [] };
          return { count: dupPhotos.length, items: dupPhotos };
        }
        if (method === 'photos.getById') {
          return dupPhotos.slice(0, 2);
        }
        return base.callApiMethod(method, params);
      }),
    };

    const client = new ReliableVkApiClient({
      bridge,
      accessToken: 'tok',
      rateLimiter: new RateLimiter({ maxCallsPerWindow: 100, windowMs: 1000, minSpacingMs: 0 }),
    });
    const endpoints = new VkApiEndpoints(client);
    const taskDb = createMemoryTaskDb(10);
    const taskEngine = new TaskEngine({ taskDb });
    const worker = new BackgroundWorkerClient();
    vi.spyOn(worker, 'hashImages').mockResolvedValue({
      results: dupPhotos.map((p) => ({ id: p.id, hashHex: null })),
      failedIds: [],
      aborted: false,
    });

    const outcome = await runDuplicateScanTask({
      ownerId: 100001,
      srcAlbumId: 101,
      includeWallProfile: false,
      similarityThreshold: 0,
      endpoints,
      worker,
      taskEngine,
      labels: {
        collecting: 'Collecting',
        hashing: 'Hashing',
        clustering: 'Clustering',
        enriching: 'Enriching',
      },
    });

    expect(outcome.snapshot.status).toBe('completed');
    expect(outcome.groups.length).toBe(1);
    expect(outcome.groups[0]?.photos.map((p) => p.id)).toEqual([8001, 8002]);
    expect(outcome.scanCache).not.toBeNull();

    // Re-clustering from scanCache must NOT call hashImages again
    const hashSpy = vi.spyOn(worker, 'hashImages');
    hashSpy.mockClear();
    const reclustered = await runDuplicateReclusterTask({
      cache: outcome.scanCache!,
      similarityThreshold: 0.02,
      endpoints,
      worker,
      taskEngine,
      labels: {
        clustering: 'Clustering',
        enriching: 'Enriching',
      },
    });
    expect(reclustered.snapshot.status).toBe('completed');
    expect(reclustered.groups.length).toBe(1);
    expect(hashSpy).not.toHaveBeenCalled();
  });

  it('runExportTask produces ZIP on capable desktop browsers and falls back to HTML on restricted WebViews', async () => {
    const taskDb = createMemoryTaskDb(10);
    const taskEngine = new TaskEngine({ taskDb });

    // 1. Desktop ZIP mode
    const downloaded: Array<{ filename: string; type: string; size: number }> = [];
    const mockFetch = vi.fn().mockResolvedValue(
      new Response(new Uint8Array([1, 2, 3, 4]), {
        status: 200,
        headers: { 'content-type': 'image/jpeg' },
      }),
    );

    const zipRes = await runExportTask({
      ownerId: 100001,
      albumTitle: 'Vacation',
      photos: sampleExportPhotos,
      supportsZipDownload: true,
      taskEngine,
      label: 'Exporting',
      fetchFn: mockFetch as unknown as typeof fetch,
      downloadFn: (blob, filename) => {
        downloaded.push({ filename, type: blob.type, size: blob.size });
        return true;
      },
    });

    expect(zipRes.snapshot.status).toBe('completed');
    expect(zipRes.modeUsed).toBe('zip');
    expect(zipRes.downloadedCount).toBe(1);
    expect(downloaded[0]?.filename).toBe('Vacation_export.zip');
    expect(downloaded[0]?.type).toBe('application/zip');

    // 2. Restricted mobile WebView HTML fallback
    const htmlRes = await runExportTask({
      ownerId: 100001,
      albumTitle: 'Vacation',
      photos: sampleExportPhotos,
      supportsZipDownload: false,
      taskEngine,
      label: 'Exporting',
      downloadFn: (blob, filename) => {
        downloaded.push({ filename, type: blob.type, size: blob.size });
        return true;
      },
    });

    expect(htmlRes.snapshot.status).toBe('completed');
    expect(htmlRes.modeUsed).toBe('html_fallback');
    expect(downloaded[1]?.filename).toBe('Vacation_gallery.html');
  });
});
