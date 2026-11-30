import { beforeEach, describe, expect, it } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { App } from './App';
import { createMockVkBridge } from './platform/mockBridge';
import type { LaunchParams } from './platform/launchParams';
import { useWorkspaceStore } from './store/useWorkspaceStore';

const mockLaunchParams: LaunchParams = {
  vkUserId: 100001,
  vkAppId: 54931713,
  vkPlatform: 'desktop_web',
  vkLanguage: 'ru',
  isMockForced: true,
  isEmbeddedInVk: false,
};

describe('App Phase 4 workspace', () => {
  beforeEach(() => {
    localStorage.clear();
    useWorkspaceStore.getState().resetStore();
  });

  it('loads albums, selects a source album, supports Shift+Click selection, and switches RU/EN', async () => {
    const bridge = createMockVkBridge(100001);
    render(<App bridgeOverride={bridge} launchParamsOverride={mockLaunchParams} />);

    // Wait for owner & albums to load
    const srcSelect = await screen.findByLabelText('Откуда');
    expect(screen.getByText('Перенос Фото 4.0')).toBeInTheDocument();

    // Select "Travel 2025" (album id 101, 18 mock photos)
    fireEvent.change(srcSelect, { target: { value: '101' } });

    await waitFor(() => {
      expect(screen.getAllByRole('checkbox').length).toBe(18);
    });

    const cards = screen.getAllByRole('checkbox');
    // Click index 0, then Shift+Click index 3 -> selects 4 photos (0..3)
    fireEvent.click(cards[0]!);
    fireEvent.click(cards[3]!, { shiftKey: true });

    expect(screen.getAllByText(/Выбрано: 4 \/ 18/).length).toBeGreaterThan(0);

    // Toggle language RU -> EN
    fireEvent.click(screen.getByRole('button', { name: 'Русский' }));
    expect(screen.getByText('Move Photos 4.0')).toBeInTheDocument();
  });

  it('shows Saved (-15) service album warning and supports creating a new destination album', async () => {
    const bridge = createMockVkBridge(100001);
    render(<App bridgeOverride={bridge} launchParamsOverride={mockLaunchParams} />);

    const srcSelect = await screen.findByLabelText('Откуда');
    fireEvent.change(srcSelect, { target: { value: '-15' } });

    await waitFor(() => {
      expect(
        screen.getByText('Служебный альбом «Сохранённые фотографии»'),
      ).toBeInTheDocument();
    });

    // Open Create Album modal and create a new album
    fireEvent.click(screen.getByRole('button', { name: 'Создать' }));
    const nameInput = await screen.findByLabelText('Название альбома');
    fireEvent.change(nameInput, { target: { value: 'New Sorted Album' } });
    fireEvent.click(screen.getByRole('button', { name: 'Создать альбом' }));

    await waitFor(() => {
      const dstSelect = screen.getByLabelText('Куда') as HTMLSelectElement;
      expect(dstSelect.selectedOptions[0]?.text).toContain('New Sorted Album');
    });
  });

  it('falls back to photos-only scope if photos,groups auth fails', async () => {
    const base = createMockVkBridge(100001);
    const bridge = {
      ...base,
      async getAuthToken(appId: number, scope: string) {
        if (scope.includes('groups')) {
          throw new Error('User denied groups');
        }
        return base.getAuthToken(appId, scope);
      },
    };

    render(<App bridgeOverride={bridge} launchParamsOverride={mockLaunchParams} />);

    await waitFor(() => {
      expect(
        screen.getByText(
          'Доступ к сообществам не предоставлен. Доступны только личные альбомы.',
        ),
      ).toBeInTheDocument();
    });
  });
});
