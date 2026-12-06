import { SERVICE_ALBUM_IDS } from '../../config/constants';
import type { VkApiEndpoints } from '../../api/endpoints';
import type { DuplicateGroup } from '../../domain/duplicates';
import { getSmallHashUrl } from '../../domain/photos';
import type { VkPhoto } from '../../domain/types';
import type { DuplicateCandidate } from '../../workers/perceptualHash';
import type { BackgroundWorkerClient } from '../../workers/workerClient';
import type { TaskEngine, TaskSnapshot } from '../taskEngine';

export interface DuplicateScanCache {
  ownerId: number;
  srcAlbumId: number | null;
  includeWallProfile: boolean;
  candidates: DuplicateCandidate[];
  rawPhotosById: Record<number, VkPhoto>;
  enrichedPhotosById: Record<number, VkPhoto>;
}

export interface DuplicateScanOptions {
  ownerId: number;
  /** Numeric album ID to scan a single album, or null to scan all albums */
  srcAlbumId: number | null;
  includeWallProfile: boolean;
  similarityThreshold: number;
  endpoints: VkApiEndpoints;
  worker: BackgroundWorkerClient;
  taskEngine: TaskEngine;
  labels: {
    collecting: string;
    hashing: string;
    clustering: string;
    enriching: string;
  };
}

export interface DuplicateReclusterOptions {
  cache: DuplicateScanCache;
  similarityThreshold: number;
  endpoints: VkApiEndpoints;
  worker: BackgroundWorkerClient;
  taskEngine: TaskEngine;
  labels: {
    clustering: string;
    enriching: string;
  };
}

export interface DuplicateScanOutcome {
  snapshot: TaskSnapshot;
  groups: DuplicateGroup[];
  totalScanned: number;
  failedHashCount: number;
  scanCache: DuplicateScanCache | null;
}

const MAX_SCAN_PHOTOS = 1_000_000;

export async function runDuplicateScanTask(
  options: DuplicateScanOptions,
): Promise<DuplicateScanOutcome> {
  let groups: DuplicateGroup[] = [];
  let totalScanned = 0;
  let failedHashCount = 0;
  let scanCache: DuplicateScanCache | null = null;

  const snapshot = await options.taskEngine.runTask({
    type: 'duplicate_scan',
    ownerId: options.ownerId,
    label: options.labels.collecting,
    total: 100,
    run: async (ctx) => {
      // Stage 1: Collect lightweight photo metadata
      const rawPhotos: VkPhoto[] = [];
      let fetchedCount = 0;

      if (options.srcAlbumId !== null) {
        const albumCount = await options.endpoints.getAlbumPhotoCount(
          options.ownerId,
          options.srcAlbumId,
          { signal: ctx.signal },
        );
        ctx.reportProgress({
          processed: 0,
          total: Math.max(1, albumCount),
          label: options.labels.collecting,
        });

        await ctx.waitIfPaused();
        const res = await options.endpoints.getAlbumPhotosRange(
          options.ownerId,
          options.srcAlbumId,
          0,
          MAX_SCAN_PHOTOS,
          false,
          {
            noExtended: true,
            signal: ctx.signal,
            onProgress: (delta, total) => {
              fetchedCount += delta;
              ctx.reportProgress({
                processed: fetchedCount,
                total: Math.max(1, total),
                label: options.labels.collecting,
              });
            },
          },
        );
        rawPhotos.push(...res.items);
      } else {
        // Scan all regular albums + Saved (+ optional Wall & Profile)
        const allRes = await options.endpoints.getAllPhotosRange(
          options.ownerId,
          0,
          MAX_SCAN_PHOTOS,
          {
            noExtended: true,
            signal: ctx.signal,
            onProgress: (delta, total) => {
              fetchedCount += delta;
              ctx.reportProgress({
                processed: fetchedCount,
                total: Math.max(1, total),
                label: options.labels.collecting,
              });
            },
          },
        );
        rawPhotos.push(...allRes.items);

        await ctx.waitIfPaused();
        const savedRes = await options.endpoints.getAlbumPhotosRange(
          options.ownerId,
          'saved',
          0,
          MAX_SCAN_PHOTOS,
          false,
          {
            noExtended: true,
            signal: ctx.signal,
            onProgress: (delta) => {
              fetchedCount += delta;
              ctx.reportProgress({
                processed: fetchedCount,
                total: Math.max(1, fetchedCount),
                label: options.labels.collecting,
              });
            },
          },
        );
        rawPhotos.push(...savedRes.items);

        if (options.includeWallProfile) {
          await ctx.waitIfPaused();
          const wallRes = await options.endpoints.getAlbumPhotosRange(
            options.ownerId,
            SERVICE_ALBUM_IDS.WALL,
            0,
            MAX_SCAN_PHOTOS,
            false,
            { noExtended: true, signal: ctx.signal },
          );
          rawPhotos.push(...wallRes.items);

          await ctx.waitIfPaused();
          const profileRes = await options.endpoints.getAlbumPhotosRange(
            options.ownerId,
            SERVICE_ALBUM_IDS.PROFILE,
            0,
            MAX_SCAN_PHOTOS,
            false,
            { noExtended: true, signal: ctx.signal },
          );
          rawPhotos.push(...profileRes.items);
        }
      }

      // Deduplicate by photo ID in case VK returns overlaps between getAll and service albums
      const uniqueById = new Map<number, { photo: VkPhoto; url: string }>();
      for (const p of rawPhotos) {
        if (uniqueById.has(p.id)) continue;
        const url = getSmallHashUrl(p);
        if (!url) continue;
        uniqueById.set(p.id, { photo: p, url });
      }

      const hashInputs = Array.from(uniqueById.values()).map(({ photo, url }) => ({
        id: photo.id,
        url,
      }));
      totalScanned = hashInputs.length;

      if (totalScanned < 2) {
        groups = [];
        return { undoRecord: null };
      }

      await ctx.waitIfPaused();

      // Stage 2: Off-thread perceptual hashing in Web Worker (with fallback)
      ctx.reportProgress({
        processed: 0,
        total: totalScanned,
        label: options.labels.hashing,
      });

      const hashRes = await options.worker.hashImages(hashInputs, {
        concurrency: 10,
        maxRetries: 2,
        signal: ctx.signal,
        onProgress: ({ processed, total }) => {
          ctx.reportProgress({
            processed,
            total,
            label: options.labels.hashing,
          });
        },
      });

      failedHashCount = hashRes.failedIds.length;
      if (hashRes.aborted || ctx.signal.aborted) {
        return { undoRecord: null };
      }

      const hashById = new Map(hashRes.results.map((r) => [r.id, r.hashHex]));
      const candidates: DuplicateCandidate[] = hashInputs.map((item) => ({
        id: item.id,
        url: item.url,
        hashHex: hashById.get(item.id) ?? null,
      }));

      const rawPhotosById: Record<number, VkPhoto> = {};
      for (const [id, entry] of uniqueById.entries()) {
        rawPhotosById[id] = entry.photo;
      }

      const enrichedPhotosById: Record<number, VkPhoto> = {};
      scanCache = {
        ownerId: options.ownerId,
        srcAlbumId: options.srcAlbumId,
        includeWallProfile: options.includeWallProfile,
        candidates,
        rawPhotosById,
        enrichedPhotosById,
      };

      await ctx.waitIfPaused();

      // Stage 3: Complete-linkage clustering (URL filename + exact/fuzzy perceptual hash)
      ctx.reportProgress({
        processed: 0,
        total: 1,
        label: options.labels.clustering,
      });
      const clusters = await options.worker.clusterDuplicates(
        candidates,
        options.similarityThreshold,
      );

      if (clusters.length === 0) {
        groups = [];
        return { undoRecord: null };
      }

      await ctx.waitIfPaused();

      // Stage 4: Enrich matched duplicate IDs with full metadata (likes, comments, reposts, text)
      const allMatchedIds = clusters.flatMap((c) => c.photoIds);
      let enrichedCount = 0;
      ctx.reportProgress({
        processed: 0,
        total: allMatchedIds.length,
        label: options.labels.enriching,
      });

      const enrichedList = await options.endpoints.getPhotosByIds(
        options.ownerId,
        allMatchedIds,
        {
          noExtended: false,
          signal: ctx.signal,
          onProgress: (delta, total) => {
            enrichedCount += delta;
            ctx.reportProgress({
              processed: enrichedCount,
              total,
              label: options.labels.enriching,
            });
          },
        },
      );

      for (const photo of enrichedList) {
        enrichedPhotosById[photo.id] = photo;
      }

      const builtGroups: DuplicateGroup[] = [];
      for (const cluster of clusters) {
        const groupPhotos = cluster.photoIds
          .map((id) => enrichedPhotosById[id] ?? rawPhotosById[id])
          .filter((p): p is VkPhoto => Boolean(p))
          .sort((a, b) => a.album_id - b.album_id || a.id - b.id);

        if (groupPhotos.length >= 2) {
          builtGroups.push({
            groupId: cluster.groupId,
            photos: groupPhotos,
          });
        }
      }

      groups = builtGroups;
      return { undoRecord: null };
    },
  });

  return {
    snapshot,
    groups,
    totalScanned,
    failedHashCount,
    scanCache,
  };
}

/**
 * Re-clusters previously hashed photos from `DuplicateScanCache` at a new similarity threshold,
 * avoiding redundant photo downloads and hashing while enriching only newly matched IDs.
 */
export async function runDuplicateReclusterTask(
  options: DuplicateReclusterOptions,
): Promise<DuplicateScanOutcome> {
  const { cache } = options;
  let groups: DuplicateGroup[] = [];
  const nextEnrichedById: Record<number, VkPhoto> = { ...cache.enrichedPhotosById };

  const snapshot = await options.taskEngine.runTask({
    type: 'duplicate_scan',
    ownerId: cache.ownerId,
    label: options.labels.clustering,
    total: 1,
    run: async (ctx) => {
      ctx.reportProgress({
        processed: 0,
        total: 1,
        label: options.labels.clustering,
      });

      const clusters = await options.worker.clusterDuplicates(
        cache.candidates,
        options.similarityThreshold,
      );

      if (clusters.length === 0) {
        groups = [];
        return { undoRecord: null };
      }

      await ctx.waitIfPaused();

      const missingIds = clusters
        .flatMap((c) => c.photoIds)
        .filter((id) => !nextEnrichedById[id]);

      if (missingIds.length > 0) {
        let enrichedCount = 0;
        ctx.reportProgress({
          processed: 0,
          total: missingIds.length,
          label: options.labels.enriching,
        });

        const enrichedList = await options.endpoints.getPhotosByIds(cache.ownerId, missingIds, {
          noExtended: false,
          signal: ctx.signal,
          onProgress: (delta, total) => {
            enrichedCount += delta;
            ctx.reportProgress({
              processed: enrichedCount,
              total,
              label: options.labels.enriching,
            });
          },
        });

        for (const photo of enrichedList) {
          nextEnrichedById[photo.id] = photo;
        }
      }

      const builtGroups: DuplicateGroup[] = [];
      for (const cluster of clusters) {
        const groupPhotos = cluster.photoIds
          .map((id) => nextEnrichedById[id] ?? cache.rawPhotosById[id])
          .filter((p): p is VkPhoto => Boolean(p))
          .sort((a, b) => a.album_id - b.album_id || a.id - b.id);

        if (groupPhotos.length >= 2) {
          builtGroups.push({
            groupId: cluster.groupId,
            photos: groupPhotos,
          });
        }
      }

      groups = builtGroups;
      return { undoRecord: null };
    },
  });

  return {
    snapshot,
    groups,
    totalScanned: cache.candidates.length,
    failedHashCount: cache.candidates.filter((c) => c.hashHex === null).length,
    scanCache: {
      ...cache,
      enrichedPhotosById: nextEnrichedById,
    },
  };
}
