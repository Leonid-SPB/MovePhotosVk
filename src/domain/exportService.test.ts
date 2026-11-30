import { describe, expect, it } from 'vitest';
import { unzipSync, strFromU8 } from 'fflate';
import {
  buildAlbumZipBytes,
  buildExportHtmlGallery,
  escapeHtml,
  sanitizeFilename,
} from './exportService';
import type { VkPhoto } from './types';

const samplePhoto: VkPhoto = {
  id: 42,
  album_id: 101,
  owner_id: 100001,
  date: 1700000000,
  text: 'Caption with <script>alert(1)</script> & "quotes"',
  sizes: [{ type: 'y', url: 'https://cdn.vk.ru/img42.jpg', width: 1000, height: 800 }],
  likes: { count: 7 },
  comments: { count: 2 },
  reposts: { count: 1 },
};

describe('exportService', () => {
  it('escapes HTML safely in exported gallery and uses vk.ru links', () => {
    const html = buildExportHtmlGallery('Trip <2026>', [samplePhoto]);
    expect(html).not.toContain('<script>');
    expect(html).toContain('&lt;script&gt;alert(1)&lt;/script&gt;');
    expect(html).toContain('https://vk.ru/photo100001_42');
    expect(escapeHtml(`a&b<c>"d"'e'`)).toBe('a&amp;b&lt;c&gt;&quot;d&quot;&#39;e&#39;');
    expect(sanitizeFilename('My Album: 2026/05?')).toBe('My_Album__2026_05_');
  });

  it('builds a valid fflate ZIP archive containing photos/, index.html, and metadata.json', () => {
    const fakeJpeg = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10]);
    const zipBytes = buildAlbumZipBytes('Travel 2026', [samplePhoto], [
      { photo: samplePhoto, fileName: '0001_42.jpg', bytes: fakeJpeg },
    ]);

    const unzipped = unzipSync(zipBytes);
    expect(Object.keys(unzipped).sort()).toEqual([
      'index.html',
      'metadata.json',
      'photos/0001_42.jpg',
    ]);

    const indexHtml = strFromU8(unzipped['index.html']!);
    expect(indexHtml).toContain('./photos/0001_42.jpg');

    const meta = JSON.parse(strFromU8(unzipped['metadata.json']!)) as {
      count: number;
      photos: Array<{ vkUrl: string }>;
    };
    expect(meta.count).toBe(1);
    expect(meta.photos[0]?.vkUrl).toBe('https://vk.ru/photo100001_42');
  });
});
