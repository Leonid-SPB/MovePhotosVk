import { strToU8, zipSync, type Zippable } from 'fflate';
import { formatPhotoDate, getFullImageUrl, getMaxResolution } from './photos';
import type { VkPhoto } from './types';

export function escapeHtml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function sanitizeFilename(name: string): string {
  const cleaned = name
    .trim()
    .replace(/[<>:"/\\|?*]+/g, '_')
    .replace(/\s+/g, '_')
    .slice(0, 64);
  return cleaned || 'vk_album';
}

export function buildExportMetadataJson(
  albumTitle: string,
  photos: VkPhoto[],
  albumDescription: string = '',
): string {
  const trimmedDesc = albumDescription.trim();
  const payload = {
    exportedAt: new Date().toISOString(),
    generator: 'MovePhotosVk 4.0',
    albumTitle,
    ...(trimmedDesc ? { albumDescription: trimmedDesc } : {}),
    count: photos.length,
    photos: photos.map((p, idx) => ({
      index: idx + 1,
      id: p.id,
      owner_id: p.owner_id,
      album_id: p.album_id,
      date: p.date,
      dateFormatted: formatPhotoDate(p.date),
      text: p.text,
      likes: p.likes.count,
      comments: p.comments.count,
      reposts: p.reposts.count,
      resolution: getMaxResolution(p),
      vkUrl: `https://vk.ru/photo${p.owner_id}_${p.id}`,
      imageUrl: getFullImageUrl(p),
    })),
  };
  return JSON.stringify(payload, null, 2);
}

export function buildExportHtmlGallery(
  albumTitle: string,
  photos: VkPhoto[],
  localFileMap?: Map<number, string>,
  albumDescription: string = '',
): string {
  const safeTitle = escapeHtml(albumTitle);
  const trimmedDesc = albumDescription.trim();
  const safeDesc = trimmedDesc ? escapeHtml(trimmedDesc) : '';
  const itemsHtml = photos
    .map((photo, idx) => {
      const src = localFileMap?.get(photo.id) ?? getFullImageUrl(photo);
      const dateStr = formatPhotoDate(photo.date);
      const safeCaption = escapeHtml(photo.text);
      const vkUrl = `https://vk.ru/photo${photo.owner_id}_${photo.id}`;
      return [
        '<figure class="photo-item">',
        `  <img src="${escapeHtml(src)}" alt="${safeCaption || `Photo #${idx + 1}`}" loading="lazy" />`,
        '  <figcaption>',
        `    <div class="meta">#${idx + 1} · ${escapeHtml(dateStr)} · ❤ ${photo.likes.count} · <a href="${escapeHtml(vkUrl)}" target="_blank" rel="noopener noreferrer">vk.ru</a></div>`,
        safeCaption ? `    <p class="caption">${safeCaption}</p>` : '',
        '  </figcaption>',
        '</figure>',
      ]
        .filter(Boolean)
        .join('\n');
    })
    .join('\n');

  return `<!doctype html>
<html lang="ru">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>Album: ${safeTitle} — MovePhotosVk 4.0</title>
  <style>
    body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; margin: 0; padding: 20px; background: #f5f6f8; color: #1c2333; }
    h1 { text-align: center; margin-bottom: ${safeDesc ? '10px' : '24px'}; }
    .album-description { max-width: 960px; margin: 0 auto 24px; text-align: center; color: #5c6678; font-size: 15px; line-height: 1.5; white-space: pre-wrap; word-break: break-word; }
    .gallery { max-width: 960px; margin: 0 auto; display: flex; flex-direction: column; gap: 24px; }
    .photo-item { margin: 0; padding: 16px; background: #fff; border-radius: 12px; box-shadow: 0 2px 8px rgba(0,0,0,0.06); }
    .photo-item img { max-width: 100%; height: auto; display: block; margin: 0 auto 12px; border-radius: 6px; }
    .meta { font-size: 13px; color: #5c6678; margin-bottom: 6px; }
    .caption { margin: 0; white-space: pre-wrap; word-break: break-word; }
  </style>
</head>
<body>
  <h1>Album: ${safeTitle} (${photos.length})</h1>${safeDesc ? `\n  <p class="album-description">${safeDesc}</p>` : ''}
  <main class="gallery">
${itemsHtml}
  </main>
</body>
</html>`;
}

export interface ZipPhotoEntry {
  photo: VkPhoto;
  fileName: string;
  bytes: Uint8Array;
}

export function buildAlbumZipBytes(
  albumTitle: string,
  allPhotos: VkPhoto[],
  downloadedEntries: ZipPhotoEntry[],
  albumDescription: string = '',
): Uint8Array {
  const localFileMap = new Map<number, string>();
  const zipFiles: Zippable = {};

  for (const entry of downloadedEntries) {
    const relPath = `photos/${entry.fileName}`;
    localFileMap.set(entry.photo.id, `./${relPath}`);
    // level: 0 (store) because JPEGs are already compressed
    zipFiles[relPath] = [entry.bytes, { level: 0 }];
  }

  const html = buildExportHtmlGallery(albumTitle, allPhotos, localFileMap, albumDescription);
  const metadata = buildExportMetadataJson(albumTitle, allPhotos, albumDescription);
  zipFiles['index.html'] = [strToU8(html), { level: 6 }];
  zipFiles['metadata.json'] = [strToU8(metadata), { level: 6 }];

  return zipSync(zipFiles);
}

export function triggerBlobDownload(blob: Blob, filename: string): boolean {
  if (typeof document === 'undefined' || typeof URL === 'undefined' || !URL.createObjectURL) {
    return false;
  }
  const url = URL.createObjectURL(blob);
  try {
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.style.display = 'none';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    return true;
  } finally {
    setTimeout(() => URL.revokeObjectURL(url), 10000);
  }
}
