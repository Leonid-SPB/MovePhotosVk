import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { VkPhoto } from '../domain/types';
import type { AppRuntime } from '../services/runtime';
import { useWorkspaceStore } from './useWorkspaceStore';

function makePhoto(id: number, albumId = 101): VkPhoto {
  return {
    id,
    album_id: albumId,
    owner_id: 100001,
    date: 1700000000 + id,
    text: `Photo ${id}`,
    sizes: [{ type: 'm', url: `https://example.com/${id}.jpg`, width: 320, height: 240 }],
    likes: { count: 0 },
    comments: { count: 0 },
    reposts: { count: 0 },
  };
}

function createStubRuntime(pages: Record<number, VkPhoto[]>, totalCount: number): AppRuntime {
  return {
    endpoints: {
      getAlbumPhotosRange: vi.fn(async (_ownerId: number, _albumId: number, offset: number) => {
        const pageIdx = Math.floor(offset / 500);
        return {
          count: totalCount,
          items: pages[pageIdx] ?? [],
        };
      }),
    },
  } as unknown as AppRuntime;
}

describe('useWorkspaceStore page-persistent selection & invert', () => {
  const page0 = [makePhoto(1), makePhoto(2), makePhoto(3)];
  const page1 = [makePhoto(4), makePhoto(5), makePhoto(6)];

  beforeEach(() => {
    useWorkspaceStore.getState().resetStore();
    useWorkspaceStore.setState({
      ownerId: 100001,
      srcAlbum: 101,
      totalPhotosCount: 503,
      pagesCount: 2,
      currentPage: 0,
      pagePhotos: page0,
      pagesCache: { 0: page0, 1: page1 },
      selectedIds: [],
      allSelected: false,
      lastClickedIndex: null,
    });
  });

  it('persists selected photo IDs across goToPage and refreshCurrentPage', async () => {
    const runtime = createStubRuntime({ 0: page0, 1: page1 }, 503);

    // Select photo 1 & 2 on page 0
    useWorkspaceStore.getState().toggleSelectPhoto(1, 0);
    useWorkspaceStore.getState().toggleSelectPhoto(2, 1);
    expect(useWorkspaceStore.getState().selectedIds).toEqual([1, 2]);

    // Switch to page 1 -> page 0 selections persist, lastClickedIndex resets
    await useWorkspaceStore.getState().goToPage(runtime, 1);
    expect(useWorkspaceStore.getState().currentPage).toBe(1);
    expect(useWorkspaceStore.getState().selectedIds).toEqual([1, 2]);
    expect(useWorkspaceStore.getState().lastClickedIndex).toBeNull();

    // Select photo 5 on page 1
    useWorkspaceStore.getState().toggleSelectPhoto(5, 1);
    expect(useWorkspaceStore.getState().selectedIds).toEqual([1, 2, 5]);

    // Refresh page 1 -> selections stay intact
    await useWorkspaceStore.getState().refreshCurrentPage(runtime);
    expect(useWorkspaceStore.getState().selectedIds).toEqual([1, 2, 5]);

    // Switch back to page 0 -> page 0 selections (1, 2) and page 1 selection (5) remain
    await useWorkspaceStore.getState().goToPage(runtime, 0);
    expect(useWorkspaceStore.getState().currentPage).toBe(0);
    expect(useWorkspaceStore.getState().selectedIds).toEqual([1, 2, 5]);
  });

  it('inverts selection on the current page only without altering other pages', async () => {
    const runtime = createStubRuntime({ 0: page0, 1: page1 }, 503);

    // Select photo 1 on page 0 and photo 5 on page 1
    useWorkspaceStore.getState().toggleSelectPhoto(1, 0);
    await useWorkspaceStore.getState().goToPage(runtime, 1);
    useWorkspaceStore.getState().toggleSelectPhoto(5, 1);

    // Invert on page 1 -> photo 5 deselected, photos 4 & 6 selected; photo 1 on page 0 untouched
    useWorkspaceStore.getState().invertSelection();
    expect(useWorkspaceStore.getState().selectedIds.sort((a, b) => a - b)).toEqual([1, 4, 6]);

    // Toggle Page on page 1 selects remaining page 1 photo (5), then second toggle deselects page 1 only
    useWorkspaceStore.getState().toggleSelectPage();
    expect(useWorkspaceStore.getState().selectedIds.sort((a, b) => a - b)).toEqual([1, 4, 5, 6]);
    useWorkspaceStore.getState().toggleSelectPage();
    expect(useWorkspaceStore.getState().selectedIds).toEqual([1]);
  });

  it('clears allSelected when inverting from Select All mode', () => {
    useWorkspaceStore.getState().toggleSelectAll();
    expect(useWorkspaceStore.getState().allSelected).toBe(true);

    useWorkspaceStore.getState().invertSelection();
    expect(useWorkspaceStore.getState().allSelected).toBe(false);
    expect(useWorkspaceStore.getState().selectedIds).toEqual([]);
  });

  it('decrements totalPhotosCount by all moved IDs across pages in removeMovedPhotos', () => {
    // Standing on page 0 (ids 1, 2, 3), move photo 1 (on page 0) AND photo 5 (on page 1)
    useWorkspaceStore.setState({ selectedIds: [1, 5] });
    useWorkspaceStore.getState().removeMovedPhotos([1, 5], 102);

    const next = useWorkspaceStore.getState();
    expect(next.totalPhotosCount).toBe(501);
    expect(next.pagePhotos.map((p) => p.id)).toEqual([2, 3]);
    expect(next.selectedIds).toEqual([]);
    expect(next.pagesCache[1]).toBeUndefined();
  });
});
