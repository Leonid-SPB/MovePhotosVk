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
  it('escapes HTML safely in exported gallery, formats Album header, includes description when available, and uses vk.ru links', () => {
    const htmlWithDesc = buildExportHtmlGallery(
      'Trip <2026>',
      [samplePhoto],
      undefined,
      'Summer <b>memories</b> & notes',
    );
    expect(htmlWithDesc).not.toContain('<script>');
    expect(htmlWithDesc).toContain('<h1>Album: Trip &lt;2026&gt; (1)</h1>');
    expect(htmlWithDesc).toContain(
      '<p class="album-description">Summer &lt;b&gt;memories&lt;/b&gt; &amp; notes</p>',
    );
    expect(htmlWithDesc).toContain('&lt;script&gt;alert(1)&lt;/script&gt;');
    expect(htmlWithDesc).toContain('https://vk.ru/photo100001_42');

    const htmlWithoutDesc = buildExportHtmlGallery('Trip 2026', [samplePhoto]);
    expect(htmlWithoutDesc).toContain('<h1>Album: Trip 2026 (1)</h1>');
    expect(htmlWithoutDesc).not.toContain('<p class="album-description">');

    expect(escapeHtml(`a&b<c>"d"'e'`)).toBe('a&amp;b&lt;c&gt;&quot;d&quot;&#39;e&#39;');
    expect(sanitizeFilename('My Album: 2026/05?')).toBe('My_Album__2026_05_');
  });

  it('builds a valid fflate ZIP archive containing photos/, index.html, and metadata.json', () => {
    const fakeJpeg = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10]);
    const zipBytes = buildAlbumZipBytes(
      'Travel 2026',
      [samplePhoto],
      [{ photo: samplePhoto, fileName: '0001_42.jpg', bytes: fakeJpeg }],
      'Best moments from the trip',
    );

    const unzipped = unzipSync(zipBytes);
    expect(Object.keys(unzipped).sort()).toEqual([
      'index.html',
      'metadata.json',
      'photos/0001_42.jpg',
    ]);

    const indexHtml = strFromU8(unzipped['index.html']!);
    expect(indexHtml).toContain('<h1>Album: Travel 2026 (1)</h1>');
    expect(indexHtml).toContain('<p class="album-description">Best moments from the trip</p>');
    expect(indexHtml).toContain('./photos/0001_42.jpg');

    const meta = JSON.parse(strFromU8(unzipped['metadata.json']!)) as {
      albumDescription?: string;
      count: number;
      photos: Array<{ vkUrl: string }>;
    };
    expect(meta.albumDescription).toBe('Best moments from the trip');
    expect(meta.count).toBe(1);
    expect(meta.photos[0]?.vkUrl).toBe('https://vk.ru/photo100001_42');
  });
});
