import { describe, expect, it } from 'vitest';
import { DEFAULT_FILTERS } from '../storage/preferencesStore';
import {
  applyPhotoFilters,
  applyPhotoSorting,
  computePagesCount,
  formatPhotoCardCaption,
  getFullCandidateUrls,
  getThumbnailCandidateUrls,
  groupPhotosByDay,
  slicePhotoPage,
} from './photos';
import type { VkPhoto } from './types';

function makePhoto(id: number, dateIso: string, likes: number, comments: number, text: string): VkPhoto {
  return {
    id,
    album_id: 101,
    owner_id: 1,
    date: Math.floor(new Date(dateIso).getTime() / 1000),
    text,
    sizes: [{ type: 'p', url: `https://cdn.vk.ru/${id}.jpg`, width: 200, height: 150 }],
    likes: { count: likes },
    comments: { count: comments },
    reposts: { count: 0 },
    originalIndex: id,
  };
}

const samplePhotos: VkPhoto[] = [
  makePhoto(1, '2025-01-10T10:00:00Z', 5, 1, 'Winter trip'),
  makePhoto(2, '2025-01-10T18:00:00Z', 40, 8, 'Sunset beach'),
  makePhoto(3, '2025-03-05T12:00:00Z', 12, 3, 'Summer sunset'),
];

describe('photos domain helpers', () => {
  it('filters by textQuery, date range, minLikes, and minComments', () => {
    expect(
      applyPhotoFilters(samplePhotos, { ...DEFAULT_FILTERS, textQuery: 'SUNSET' }).map((p) => p.id),
    ).toEqual([2, 3]);

    expect(
      applyPhotoFilters(samplePhotos, {
        ...DEFAULT_FILTERS,
        dateFrom: '2025-02-01',
        dateTo: '2025-04-01',
      }).map((p) => p.id),
    ).toEqual([3]);

    expect(
      applyPhotoFilters(samplePhotos, {
        ...DEFAULT_FILTERS,
        minLikes: 10,
        minComments: 5,
      }).map((p) => p.id),
    ).toEqual([2]);
  });

  it('sorts by likes, comments, date, reverse, and groups by calendar day', () => {
    expect(applyPhotoSorting(samplePhotos, 'byLikes', false).map((p) => p.id)).toEqual([2, 3, 1]);
    expect(applyPhotoSorting(samplePhotos, 'byCommentsCnt', false).map((p) => p.id)).toEqual([
      2, 3, 1,
    ]);
    expect(applyPhotoSorting(samplePhotos, 'byDate', true).map((p) => p.id)).toEqual([3, 2, 1]);

    const sortedByDate = applyPhotoSorting(samplePhotos, 'byDate', false);
    const groups = groupPhotosByDay(sortedByDate);
    expect(groups.length).toBe(2);
    expect(groups[0]?.photos.length).toBe(2);
    expect(groups[1]?.photos.length).toBe(1);
  });

  it('computes explicit 500-photo pages accurately', () => {
    expect(computePagesCount(0, 500)).toBe(0);
    expect(computePagesCount(500, 500)).toBe(1);
    expect(computePagesCount(501, 500)).toBe(2);
    expect(slicePhotoPage(samplePhotos, 0, 2).map((p) => p.id)).toEqual([1, 2]);
    expect(slicePhotoPage(samplePhotos, 1, 2).map((p) => p.id)).toEqual([3]);
  });

  it('returns deduplicated ordered thumbnail and full-size candidate URLs without mutating query params', () => {
    const photo: VkPhoto = {
      ...samplePhotos[0]!,
      sizes: [
        { type: 's', url: 'https://cdn.vk.ru/s.jpg?sign=1', width: 75, height: 56 },
        { type: 'x', url: 'https://cdn.vk.ru/x.jpg?sign=2', width: 604, height: 453 },
        { type: 'p', url: 'https://cdn.vk.ru/p.jpg?sign=3', width: 200, height: 150 },
        { type: 'm', url: 'https://cdn.vk.ru/p.jpg?sign=3', width: 130, height: 97 },
      ],
    };

    expect(getThumbnailCandidateUrls(photo)).toEqual([
      'https://cdn.vk.ru/p.jpg?sign=3',
      'https://cdn.vk.ru/x.jpg?sign=2',
      'https://cdn.vk.ru/s.jpg?sign=1',
    ]);
    expect(getFullCandidateUrls(photo)).toEqual([
      'https://cdn.vk.ru/x.jpg?sign=2',
      'https://cdn.vk.ru/p.jpg?sign=3',
      'https://cdn.vk.ru/s.jpg?sign=1',
    ]);

    const emptyPhoto: VkPhoto = { ...samplePhotos[0]!, sizes: [] };
    expect(getThumbnailCandidateUrls(emptyPhoto)).toEqual([]);
    expect(getFullCandidateUrls(emptyPhoto)).toEqual([]);

    // Larger thumbnail mode prioritizes high-res previews (r/x/q) before p
    expect(getThumbnailCandidateUrls(photo, true)).toEqual([
      'https://cdn.vk.ru/x.jpg?sign=2',
      'https://cdn.vk.ru/p.jpg?sign=3',
      'https://cdn.vk.ru/s.jpg?sign=1',
    ]);
  });

  it('formats caption-first title/description blocks with capping and date fallback', () => {
    const multiline = makePhoto(
      10,
      '2025-05-01T12:00:00Z',
      1,
      0,
      `  ${'T'.repeat(95)}\n\n${'D'.repeat(160)}  `,
    );
    const multiCap = formatPhotoCardCaption(multiline);
    expect(multiCap.isFallback).toBe(false);
    expect(multiCap.title.length).toBe(80);
    expect(multiCap.title.endsWith('…')).toBe(true);
    expect(multiCap.description?.length).toBe(140);
    expect(multiCap.description?.endsWith('…')).toBe(true);

    const singleLine = makePhoto(11, '2025-05-01T12:00:00Z', 1, 0, '  Beach sunset  ');
    expect(formatPhotoCardCaption(singleLine)).toEqual({
      title: 'Beach sunset',
      description: null,
      isFallback: false,
    });

    const empty = makePhoto(12, '2025-05-01T12:00:00Z', 1, 0, '   ');
    const emptyCap = formatPhotoCardCaption(empty);
    expect(emptyCap.isFallback).toBe(true);
    expect(emptyCap.title).toMatch(/^\d{4}\.\d{2}\.\d{2}$/);
    expect(emptyCap.description).toBeNull();

    const noDate = { ...empty, date: 0 };
    expect(formatPhotoCardCaption(noDate)).toEqual({
      title: '#12',
      description: null,
      isFallback: true,
    });
  });
});
