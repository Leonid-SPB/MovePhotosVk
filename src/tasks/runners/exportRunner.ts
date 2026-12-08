import {
  buildAlbumZipBytes,
  buildExportHtmlGallery,
  sanitizeFilename,
  triggerBlobDownload,
  type ZipPhotoEntry,
} from '../../domain/exportService';
import { getFullImageUrl } from '../../domain/photos';
import type { VkPhoto } from '../../domain/types';
import type { TaskEngine, TaskSnapshot } from '../taskEngine';

export type ExportModeUsed = 'zip' | 'html_fallback' | 'unsupported';

export interface ExportTaskOptions {
  ownerId: number;
  albumTitle: string;
  albumDescription?: string;
  photos: VkPhoto[];
  supportsZipDownload: boolean;
  taskEngine: TaskEngine;
  label: string;
  fetchFn?: typeof fetch;
  downloadFn?: (blob: Blob, filename: string) => boolean;
}

export interface ExportTaskOutcome {
  snapshot: TaskSnapshot;
  modeUsed: ExportModeUsed;
  downloadedCount: number;
  failedCount: number;
  filename: string;
}

function guessExtension(contentType: string | null, url: string): string {
  if (contentType?.includes('png')) return 'png';
  if (contentType?.includes('webp')) return 'webp';
  if (contentType?.includes('svg')) return 'svg';
  if (url.toLowerCase().endsWith('.png')) return 'png';
  return 'jpg';
}

export async function runExportTask(options: ExportTaskOptions): Promise<ExportTaskOutcome> {
  const total = options.photos.length;
  const baseName = sanitizeFilename(options.albumTitle);
  const fetchImpl = options.fetchFn ?? globalThis.fetch;
  const downloadImpl = options.downloadFn ?? triggerBlobDownload;

  let modeUsed: ExportModeUsed = options.supportsZipDownload ? 'zip' : 'html_fallback';
  let downloadedCount = 0;
  let failedCount = 0;
  let filename = `${baseName}_export.zip`;

  const snapshot = await options.taskEngine.runTask({
    type: 'export',
    ownerId: options.ownerId,
    label: options.label,
    total: Math.max(1, total),
    run: async (ctx) => {
      if (total === 0) {
        return { undoRecord: null };
      }

      // Restricted mobile WebView fallback -> lightweight standalone HTML gallery
      if (!options.supportsZipDownload) {
        modeUsed = 'html_fallback';
        filename = `${baseName}_gallery.html`;
        const html = buildExportHtmlGallery(
          options.albumTitle,
          options.photos,
          undefined,
          options.albumDescription,
        );
        const blob = new Blob([html], { type: 'text/html;charset=utf-8' });
        const triggered = downloadImpl(blob, filename);
        if (!triggered) {
          modeUsed = 'unsupported';
        }
        ctx.reportProgress({ processed: total, total });
        return { undoRecord: null };
      }

      // Primary ZIP mode: download photos with pause/resume/abort support
      const entries: ZipPhotoEntry[] = [];
      for (let i = 0; i < total; i++) {
        await ctx.waitIfPaused();
        const photo = options.photos[i];
        if (!photo) continue;

        const url = getFullImageUrl(photo);
        let bytes: Uint8Array | null = null;
        let ext = 'jpg';

        if (url) {
          for (let attempt = 0; attempt < 2; attempt++) {
            if (ctx.signal.aborted) break;
            try {
              const resp = await fetchImpl(url, {
                mode: 'cors',
                credentials: 'omit',
                signal: ctx.signal,
              });
              if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
              ext = guessExtension(resp.headers.get('content-type'), url);
              const buf = await resp.arrayBuffer();
              bytes = new Uint8Array(buf);
              break;
            } catch (err) {
              if (ctx.signal.aborted) throw err;
            }
          }
        }

        if (bytes && bytes.byteLength > 0) {
          const padIdx = String(i + 1).padStart(4, '0');
          entries.push({
            photo,
            fileName: `${padIdx}_${photo.id}.${ext}`,
            bytes,
          });
          downloadedCount++;
        } else {
          failedCount++;
        }

        ctx.reportProgress({
          processed: downloadedCount + failedCount,
          total,
          failedCount,
        });
      }

      if (ctx.signal.aborted) {
        return { undoRecord: null };
      }

      // If zero images could be fetched (e.g., strict CORS), fall back to HTML gallery
      if (entries.length === 0) {
        modeUsed = 'html_fallback';
        filename = `${baseName}_gallery.html`;
        const html = buildExportHtmlGallery(
          options.albumTitle,
          options.photos,
          undefined,
          options.albumDescription,
        );
        const blob = new Blob([html], { type: 'text/html;charset=utf-8' });
        const ok = downloadImpl(blob, filename);
        if (!ok) modeUsed = 'unsupported';
        return { undoRecord: null };
      }

      const zipBytes = buildAlbumZipBytes(
        options.albumTitle,
        options.photos,
        entries,
        options.albumDescription,
      );
      const copy = new Uint8Array(zipBytes.byteLength);
      copy.set(zipBytes);
      const zipBlob = new Blob([copy.buffer], { type: 'application/zip' });
      modeUsed = 'zip';
      filename = `${baseName}_export.zip`;
      const ok = downloadImpl(zipBlob, filename);
      if (!ok) {
        modeUsed = 'unsupported';
      }

      return { undoRecord: null };
    },
  });

  return {
    snapshot,
    modeUsed,
    downloadedCount,
    failedCount,
    filename,
  };
}
