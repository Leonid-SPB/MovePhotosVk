import { beforeEach, describe, expect, it } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { App } from './App';
import { createMockVkBridge } from './platform/mockBridge';
import type { LaunchParams } from './platform/launchParams';
import { PreferencesStore } from './storage/preferencesStore';
import { resetRecentDestinationsMemory } from './storage/recentDestinations';
import { useWorkspaceStore } from './store/useWorkspaceStore';

const mockLaunchParams: LaunchParams = {
  vkUserId: 100001,
  vkAppId: 54291183,
  vkPlatform: 'desktop_web',
  vkLanguage: 'ru',
  isFavorite: false,
  isMockForced: true,
  isEmbeddedInVk: false,
};

async function selectCustomOption(label: string, optionText: RegExp | string) {
  const combobox = await screen.findByLabelText(label);
  fireEvent.click(combobox);
  const option = await screen.findByRole('option', { name: optionText });
  fireEvent.click(option);
}

describe('App Phase 4 & 5 workspace', () => {
  beforeEach(() => {
    localStorage.clear();
    resetRecentDestinationsMemory();
    useWorkspaceStore.getState().resetStore();
  });

  it('loads albums, supports Shift+Click selection, moves photos, and undoes via Undo modal', async () => {
    const bridge = createMockVkBridge(100001);
    render(<App bridgeOverride={bridge} launchParamsOverride={mockLaunchParams} />);

    await screen.findByLabelText('Откуда');
    expect(screen.getByText('Перенос Фото 4.0')).toBeInTheDocument();

    // Select "Travel 2025" (album 101, 18 photos) and destination "Archive" (album 102)
    await selectCustomOption('Откуда', /Travel 2025/);
    await waitFor(
      () => {
        expect(screen.getAllByRole('checkbox').length).toBe(18);
      },
      { timeout: 4000 },
    );

    await selectCustomOption('Куда', /Archive/);

    const cards = screen.getAllByRole('checkbox');
    // Shift+Click selects 4 photos (0..3)
    fireEvent.click(cards[0]!);
    fireEvent.click(cards[3]!, { shiftKey: true });
    expect(screen.getAllByText(/Выбрано: 4 \/ 18/).length).toBeGreaterThan(0);

    // Click Move ("Переместить")
    fireEvent.click(screen.getByRole('button', { name: 'Переместить' }));

    await waitFor(() => {
      expect(screen.getAllByRole('checkbox').length).toBe(14);
      // Verify CustomSelect input display labels reflect updated album counts immediately
      expect(screen.getByLabelText('Откуда')).toHaveValue('Travel 2025 (14)');
      expect(screen.getByLabelText('Куда')).toHaveValue('Archive (9)');
    });

    // Open Undo History modal and undo the 4-photo batch move
    fireEvent.click(screen.getByRole('button', { name: 'История / Отмена' }));
    const undoBtn = await screen.findByRole('button', { name: 'Отменить перенос' });
    expect(undoBtn).toHaveAttribute('title', expect.stringContaining('Archive → Travel 2025'));
    expect(screen.getByRole('button', { name: 'Очистить историю' })).toBeInTheDocument();
    fireEvent.click(undoBtn);

    await waitFor(
      () => {
        expect(screen.getAllByRole('checkbox').length).toBe(18);
        expect(screen.getByLabelText('Откуда')).toHaveValue('Travel 2025 (18)');
        expect(screen.getByLabelText('Куда')).toHaveValue('Archive (5)');
      },
      { timeout: 4000 },
    );
  });

  it('opens PhotoLightbox and toggles photo selection via Space hotkey', async () => {
    const bridge = createMockVkBridge(100001);
    render(<App bridgeOverride={bridge} launchParamsOverride={mockLaunchParams} />);

    await selectCustomOption('Откуда', /Archive/);
    await waitFor(() => {
      expect(screen.getAllByRole('checkbox').length).toBe(5);
    });

    const zoomBtns = screen.getAllByRole('button', { name: 'Увеличить фото' });
    fireEvent.click(zoomBtns[0]!);

    const origLinks = await screen.findAllByText('Оригинал фото');
    expect(origLinks.length).toBeGreaterThan(0);

    // Select button should be the first control in the lightbox toolbar (before zoom/slideshow/close)
    const selectLightboxBtn = screen.getByRole('button', { name: 'Выбрать' });
    const zoomInLightboxBtn = screen.getByRole('button', { name: 'Увеличить' });
    expect(
      Boolean(
        selectLightboxBtn.compareDocumentPosition(zoomInLightboxBtn) &
          Node.DOCUMENT_POSITION_FOLLOWING,
      ),
    ).toBe(true);

    // Press Space inside Lightbox to toggle selection of photo 0
    fireEvent.keyDown(window, { key: ' ', code: 'Space' });
    expect(screen.getAllByText(/Выбрано: 1 \/ 5/).length).toBeGreaterThan(0);
  });

  it('shows Saved (-15) service album warning and supports creating a new destination album', async () => {
    const bridge = createMockVkBridge(100001);
    render(<App bridgeOverride={bridge} launchParamsOverride={mockLaunchParams} />);

    await selectCustomOption('Откуда', /Сохранённые фотографии/);

    await waitFor(() => {
      expect(
        screen.getByText('Служебный альбом «Сохранённые фотографии»'),
      ).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole('button', { name: 'Создать' }));
    const nameInput = await screen.findByLabelText('Название альбома');
    fireEvent.change(nameInput, { target: { value: 'New Sorted Album' } });
    fireEvent.click(screen.getByRole('button', { name: 'Создать альбом' }));

    await waitFor(() => {
      expect(screen.getByLabelText('Куда')).toHaveValue('New Sorted Album (0)');
      expect(screen.getByRole('button', { name: 'Выбрать альбом назначения' })).toHaveTextContent(
        /New Sorted Album \(0\)/,
      );
    });
  });

  it('opens built-in Help modal, hides Recommend on desktop_web, and triggers Share action', async () => {
    const base = createMockVkBridge(100001);
    let sharedLink = '';
    const bridge = {
      ...base,
      async share(link: string) {
        sharedLink = link;
        return true;
      },
    };

    render(<App bridgeOverride={bridge} launchParamsOverride={mockLaunchParams} />);

    const helpBtn = await screen.findByRole('button', { name: 'Справка' });
    fireEvent.click(helpBtn);
    expect(await screen.findByText('Справка — Перенос Фото 4.0')).toBeInTheDocument();

    // Verify modal renders only a single Close (X) button (no duplicate dismiss button)
    const closeBtns = screen.getAllByRole('button', { name: 'Закрыть' });
    expect(closeBtns.length).toBe(1);
    fireEvent.click(closeBtns[0]!);

    // Recommend button is hidden on desktop_web where VKWebAppRecommend is unsupported
    expect(screen.queryByRole('button', { name: 'Рекомендовать' })).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Поделиться' }));

    await waitFor(() => {
      expect(sharedLink).toBe('https://vk.ru/app54291183');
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

  it('renders bold app header, removes redundant workspace header, provides tooltips, and supports Invert & All label', async () => {
    const bridge = createMockVkBridge(100001);
    render(<App bridgeOverride={bridge} launchParamsOverride={mockLaunchParams} />);

    await screen.findByLabelText('Откуда');
    const titleEl = screen.getByText('Перенос Фото 4.0');
    expect(titleEl).toHaveClass('mp-app-title');
    expect(screen.queryByText('Альбомы и фотографии')).not.toBeInTheDocument();

    const refreshBtn = screen.getByRole('button', { name: 'Обновить список альбомов' });
    expect(refreshBtn).toHaveAttribute('title', 'Обновить список альбомов');

    const createBtn = screen.getByRole('button', { name: 'Создать' });
    expect(createBtn).toHaveAttribute('title');

    const helpBtn = screen.getByRole('button', { name: 'Справка' });
    expect(helpBtn).toHaveAttribute('title');

    const dupHeaderBtn = screen.getByRole('button', { name: 'Поиск дубликатов' });
    expect(dupHeaderBtn).toHaveAttribute('title');

    await selectCustomOption('Откуда', /Archive/);
    await waitFor(() => {
      expect(screen.getAllByRole('checkbox').length).toBe(5);
    });

    fireEvent.click(screen.getAllByRole('checkbox')[0]!);
    expect(screen.queryByRole('button', { name: 'Сбросить' })).not.toBeInTheDocument();
    expect(screen.getAllByText('Выбрано: 1 / 5')).toHaveLength(1);

    const invertBtn = screen.getByRole('button', { name: 'Инверсия' });
    expect(invertBtn).toHaveAttribute('title');
    fireEvent.click(invertBtn);
    expect(screen.getAllByText('Выбрано: 4 / 5')).toHaveLength(1);

    fireEvent.click(screen.getByRole('button', { name: 'Все' }));
    expect(screen.getByText('Выбрано: Все (5)')).toBeInTheDocument();
  });

  it('shows Recommend on mobile WebView when supported and falls back to Share if VKWebAppRecommend rejects', async () => {
    const base = createMockVkBridge(100001);
    let sharedLink = '';
    const bridge = {
      ...base,
      async supports() {
        return true;
      },
      async recommend() {
        throw new Error('App is not in catalog');
      },
      async share(link: string) {
        sharedLink = link;
        return true;
      },
    };

    render(
      <App
        bridgeOverride={bridge}
        launchParamsOverride={{ ...mockLaunchParams, vkPlatform: 'mobile_android' }}
      />,
    );

    const recommendBtn = await screen.findByRole('button', { name: 'Рекомендовать' });
    fireEvent.click(recommendBtn);

    await waitFor(() => {
      expect(sharedLink).toBe('https://vk.ru/app54291183');
    });
  });

  it('shows next-visit bookmark reminder when welcomed and not yet in favorites, and hides it after bookmarking', async () => {
    const base = createMockVkBridge(100001);
    await base.storageSet(
      'mp4_prefs_v1',
      JSON.stringify({ version: 1, welcomed: true, favoriteReminderDismissed: false }),
    );

    render(<App bridgeOverride={base} launchParamsOverride={mockLaunchParams} />);

    expect(await screen.findByText('Добавьте приложение в избранное')).toBeInTheDocument();

    // Verify bookmark reminder banner has a Close (X) button
    expect(screen.getByRole('button', { name: 'Закрыть' })).toBeInTheDocument();

    // Clicking "В избранное" in the reminder banner bookmarks the app and hides the reminder
    const favBtns = screen.getAllByRole('button', { name: 'В избранное' });
    fireEvent.click(favBtns[0]!);

    await waitFor(() => {
      expect(screen.queryByText('Добавьте приложение в избранное')).not.toBeInTheDocument();
    });
  });

  it('persists duplicate keep rule edits immediately without requiring a new scan', async () => {
    const bridge = createMockVkBridge(100001);
    render(<App bridgeOverride={bridge} launchParamsOverride={mockLaunchParams} />);

    await screen.findByLabelText('Откуда');

    // Open Duplicate Settings modal
    fireEvent.click(screen.getByRole('button', { name: 'Поиск дубликатов' }));
    expect(await screen.findByText('Умное выделение («Все»): приоритет сохранения')).toBeInTheDocument();

    // Toggle Upload Date preference to "Новее" and close modal without scanning
    fireEvent.click(screen.getByRole('button', { name: 'Новее' }));

    await waitFor(async () => {
      const stored = await bridge.storageGet(['mp4_prefs_v1']);
      const parsed = JSON.parse(stored.mp4_prefs_v1 ?? '{}') as {
        duplicateKeepDatePreference?: string;
      };
      expect(parsed.duplicateKeepDatePreference).toBe('newer');
    });
  });

  it('reorders an album on VK, resets sort order to album order, and restores original order on Undo', async () => {
    const bridge = createMockVkBridge(100001);
    render(<App bridgeOverride={bridge} launchParamsOverride={mockLaunchParams} />);

    // Select Archive (5 photos: ids 1300..1304) in both From and To
    await selectCustomOption('Откуда', /Archive/);
    await waitFor(() => {
      expect(screen.getAllByRole('checkbox').length).toBe(5);
    });
    await selectCustomOption('Куда', /Archive/);

    // Enable Reverse Order via Filter & Sort modal
    fireEvent.click(screen.getByRole('button', { name: 'Фильтр и сортировка' }));
    const reverseToggle = await screen.findByLabelText('Обратный порядок');
    fireEvent.click(reverseToggle);
    fireEvent.click(screen.getByRole('button', { name: 'Применить' }));

    // Trigger Reorder
    const reorderBtn = await screen.findByRole('button', { name: 'Переупорядочить' });
    fireEvent.click(reorderBtn);

    // Wait for reorder to finish and reset sort/reverse back to album default
    await waitFor(
      () => {
        const state = useWorkspaceStore.getState();
        expect(state.sortRule).toBe('byOrder');
        expect(state.reverseOrder).toBe(false);
        expect(state.pagePhotos.map((p) => p.id)).toEqual([1304, 1303, 1302, 1301, 1300]);
      },
      { timeout: 4000 },
    );

    // Undo the reorder via Undo History modal and verify original order is restored
    fireEvent.click(screen.getByRole('button', { name: 'История / Отмена' }));
    const undoBtn = await screen.findByRole('button', { name: 'Отменить порядок' });
    expect(undoBtn).toHaveAttribute('title', expect.stringContaining('Archive'));
    fireEvent.click(undoBtn);

    await waitFor(
      () => {
        expect(useWorkspaceStore.getState().pagePhotos.map((p) => p.id)).toEqual([
          1300, 1301, 1302, 1303, 1304,
        ]);
      },
      { timeout: 4000 },
    );
  });

  it('keeps paginator above selection/filter on desktop and uses a dedicated tools panel on mobile', async () => {
    const bridge = createMockVkBridge(100001);
    const { unmount } = render(
      <App bridgeOverride={bridge} launchParamsOverride={mockLaunchParams} />,
    );

    await screen.findByLabelText('Откуда');

    // Paginator controls are visible even with no source album selected, and inactive
    const prevBtn = screen.getByRole('button', { name: 'Предыдущая страница' });
    const nextBtn = screen.getByRole('button', { name: 'Следующая страница' });
    const pageInput = screen.getByRole('combobox', { name: 'Страница' });
    const refreshBtn = screen.getByRole('button', { name: 'Обновить' });

    expect(prevBtn).toBeDisabled();
    expect(nextBtn).toBeDisabled();
    expect(pageInput).toBeDisabled();
    expect(pageInput).toHaveValue('0 / 0');
    expect(refreshBtn).toBeDisabled();

    // Desktop: Undo is before the title; Language & Help are after the title
    const desktopTitle = screen.getByText('Перенос Фото 4.0');
    const desktopUndoBtn = screen.getByRole('button', { name: 'История / Отмена' });
    const desktopLangBtn = screen.getByRole('button', { name: 'Русский' });
    const desktopHelpBtn = screen.getByRole('button', { name: 'Справка' });
    expect(
      Boolean(desktopUndoBtn.compareDocumentPosition(desktopTitle) & Node.DOCUMENT_POSITION_FOLLOWING),
    ).toBe(true);
    expect(
      Boolean(desktopTitle.compareDocumentPosition(desktopLangBtn) & Node.DOCUMENT_POSITION_FOLLOWING),
    ).toBe(true);
    expect(
      Boolean(desktopTitle.compareDocumentPosition(desktopHelpBtn) & Node.DOCUMENT_POSITION_FOLLOWING),
    ).toBe(true);

    // Desktop: Paginator (with Find Duplicates) appears BEFORE Selection (with Filter & Sort)
    const filterBtn = screen.getByRole('button', { name: 'Фильтр и сортировка' });
    expect(
      Boolean(prevBtn.compareDocumentPosition(filterBtn) & Node.DOCUMENT_POSITION_FOLLOWING),
    ).toBe(true);

    // Selecting an album activates Refresh while keeping prev/next disabled for a 1-page album
    await selectCustomOption('Откуда', /Archive/);
    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'Обновить' })).not.toBeDisabled();
      expect(screen.getByRole('combobox', { name: 'Страница' })).toHaveValue('1 / 1');
    });

    // Mobile (Android WebView): Undo on the left, Language & Help on the right, centered header;
    // dedicated Tools panel (Find Duplicates & Filter/Sort) appears between Album Selection and Paginator
    unmount();
    useWorkspaceStore.getState().resetStore();
    const { container } = render(
      <App
        bridgeOverride={createMockVkBridge(100001)}
        launchParamsOverride={{ ...mockLaunchParams, vkPlatform: 'mobile_android' }}
      />,
    );

    const mobileSrcInput = await screen.findByLabelText('Откуда');
    const mobileTitle = screen.getByText('Перенос Фото 4.0');
    const mobileUndoBtn = screen.getByRole('button', { name: 'История / Отмена' });
    const mobileLangBtn = screen.getByRole('button', { name: 'Русский' });
    const mobileHelpBtn = screen.getByRole('button', { name: 'Справка' });

    expect(
      Boolean(mobileUndoBtn.compareDocumentPosition(mobileTitle) & Node.DOCUMENT_POSITION_FOLLOWING),
    ).toBe(true);
    expect(
      Boolean(mobileTitle.compareDocumentPosition(mobileLangBtn) & Node.DOCUMENT_POSITION_FOLLOWING),
    ).toBe(true);
    expect(
      Boolean(mobileTitle.compareDocumentPosition(mobileHelpBtn) & Node.DOCUMENT_POSITION_FOLLOWING),
    ).toBe(true);
    expect(container.querySelector('.mp-panel-header')).not.toBeNull();

    const mobileDupBtn = screen.getByRole('button', { name: 'Поиск дублей' });
    const mobileFilterBtn = screen.getByRole('button', { name: 'Фильтр и сорт.' });
    const mobilePrevBtn = screen.getByRole('button', { name: 'Предыдущая страница' });
    const mobileRefreshBtn = screen.getByRole('button', { name: 'Обновить' });
    const mobileSelectAllBtn = screen.getByRole('button', { name: 'Все' });
    const mobileSelectPageBtn = screen.getByRole('button', { name: 'Стр' });
    const mobileSelectVisibleBtn = screen.getByRole('button', { name: 'Текущ' });
    const mobileInvertBtn = screen.getByRole('button', { name: 'Инв' });
    const mobileSelectDstBtn = screen.getByRole('button', { name: 'Выберите альбом куда' });

    expect(screen.getByText('Стр:')).toBeInTheDocument();
    expect(mobileRefreshBtn).toBeInTheDocument();
    expect(mobileSelectPageBtn).toBeInTheDocument();
    expect(mobileSelectVisibleBtn).toBeInTheDocument();
    expect(mobileInvertBtn).toBeInTheDocument();
    expect(mobileSelectDstBtn).toBeInTheDocument();
    expect(screen.getAllByText('Выбрано: 0/0')).toHaveLength(1);

    expect(
      Boolean(mobileSrcInput.compareDocumentPosition(mobileDupBtn) & Node.DOCUMENT_POSITION_FOLLOWING),
    ).toBe(true);
    expect(
      Boolean(mobileDupBtn.compareDocumentPosition(mobileFilterBtn) & Node.DOCUMENT_POSITION_FOLLOWING),
    ).toBe(true);
    expect(
      Boolean(mobileFilterBtn.compareDocumentPosition(mobilePrevBtn) & Node.DOCUMENT_POSITION_FOLLOWING),
    ).toBe(true);
    expect(
      Boolean(mobilePrevBtn.compareDocumentPosition(mobileSelectAllBtn) & Node.DOCUMENT_POSITION_FOLLOWING),
    ).toBe(true);
  });

  it('renders custom unavailable fallback card in fullscreen lightbox for photos without image URLs', async () => {
    const base = createMockVkBridge(100001);
    const bridge = {
      ...base,
      async callApiMethod(method: string, params: Record<string, string | number>) {
        const res = await base.callApiMethod(
          method,
          params as Parameters<typeof base.callApiMethod>[1],
        );
        if (method === 'photos.get' && res && typeof res === 'object' && 'items' in res) {
          const items = (res as { items: Array<{ sizes: unknown[] }> }).items;
          if (items[0]) {
            items[0] = { ...items[0], sizes: [] };
          }
          return { ...(res as Record<string, unknown>), items };
        }
        return res;
      },
    };

    render(<App bridgeOverride={bridge} launchParamsOverride={mockLaunchParams} />);

    await selectCustomOption('Откуда', /Archive/);
    await waitFor(() => {
      expect(screen.getAllByRole('checkbox').length).toBe(5);
    });

    const zoomBtns = screen.getAllByRole('button', { name: 'Увеличить фото' });
    fireEvent.click(zoomBtns[0]!);

    expect(
      await screen.findByText(
        'Не удалось загрузить превью. Вы можете открыть оригинал фотографии ВКонтакте.',
      ),
    ).toBeInTheDocument();
  });

  it('clears undo history via the Clear History button without modifying photos', async () => {
    const bridge = createMockVkBridge(100001);
    render(<App bridgeOverride={bridge} launchParamsOverride={mockLaunchParams} />);

    await selectCustomOption('Откуда', /Archive/);
    await waitFor(() => {
      expect(screen.getAllByRole('checkbox').length).toBe(5);
    });
    await selectCustomOption('Куда', /Travel 2025/);

    // Move 1 photo so an Undo entry exists
    fireEvent.click(screen.getAllByRole('checkbox')[0]!);
    fireEvent.click(screen.getByRole('button', { name: 'Переместить' }));

    await waitFor(() => {
      expect(screen.getAllByRole('checkbox').length).toBe(4);
    });

    // Open Undo History modal, verify bold caption and clear history
    fireEvent.click(screen.getByRole('button', { name: 'История / Отмена' }));
    const modalHeading = await screen.findByText('История операций (Отмена)');
    expect(modalHeading).toHaveClass('mp-modal-title');

    const clearHistoryBtn = await screen.findByRole('button', { name: 'Очистить историю' });
    expect(clearHistoryBtn).toHaveAttribute('title');
    fireEvent.click(clearHistoryBtn);

    expect(await screen.findByText('История пуста')).toBeInTheDocument();
    // Photos remain untouched (still 4 in Archive)
    expect(useWorkspaceStore.getState().totalPhotosCount).toBe(4);
  });

  it('dismisses the Saved (-15) warning banner for the current session without persisting to storage', async () => {
    const bridge = createMockVkBridge(100001);
    const { unmount } = render(<App bridgeOverride={bridge} launchParamsOverride={mockLaunchParams} />);

    await selectCustomOption('Откуда', /Сохранённые фотографии/);
    expect(await screen.findByText(/Служебный альбом/)).toBeInTheDocument();

    // Dismiss banner via close button
    fireEvent.click(screen.getByRole('button', { name: 'Закрыть' }));
    await waitFor(() => {
      expect(screen.queryByText(/Служебный альбом/)).not.toBeInTheDocument();
    });

    // Switching away and back to Saved within the same session keeps it dismissed
    await selectCustomOption('Откуда', /Archive/);
    await selectCustomOption('Откуда', /Сохранённые фотографии/);
    expect(screen.queryByText(/Служебный альбом/)).not.toBeInTheDocument();

    // Fresh app restart (remount) shows the warning banner again
    unmount();
    useWorkspaceStore.getState().resetStore();
    render(<App bridgeOverride={bridge} launchParamsOverride={mockLaunchParams} />);
    await selectCustomOption('Откуда', /Сохранённые фотографии/);
    expect(await screen.findByText(/Служебный альбом/)).toBeInTheDocument();

    // Switching to community Wall (-7) shows community wall irreversibility warning
    await selectCustomOption('Владелец альбомов', /MovePhotos Support Community/);
    await waitFor(() => {
      expect(screen.getByLabelText('Откуда')).not.toBeDisabled();
      expect(useWorkspaceStore.getState().albumsByOwner[-45558877]?.length).toBeGreaterThan(0);
    });
    await selectCustomOption('Откуда', /Фотографии на стене/);
    expect(
      await screen.findByText('Служебный альбом «Фотографии сообщества (стена)»'),
    ).toBeInTheDocument();
  });

  it('shows a confirmation alert before reordering when client-side filters are active', async () => {
    const bridge = createMockVkBridge(100001);
    render(<App bridgeOverride={bridge} launchParamsOverride={mockLaunchParams} />);

    await selectCustomOption('Откуда', /Archive/);
    await waitFor(() => {
      expect(screen.getAllByRole('checkbox').length).toBe(5);
    });
    await selectCustomOption('Куда', /Archive/);

    // Apply both Reverse Order and a Min Likes filter
    fireEvent.click(screen.getByRole('button', { name: 'Фильтр и сортировка' }));
    fireEvent.click(await screen.findByLabelText('Обратный порядок'));
    const minLikesInput = screen.getByLabelText('Минимум лайков');
    const minCommentsInput = screen.getByLabelText('Минимум комментариев');
    expect(minLikesInput).toHaveAttribute('placeholder', '0');
    expect(minCommentsInput).toHaveAttribute('placeholder', '0');
    fireEvent.change(minLikesInput, { target: { value: '1' } });
    fireEvent.click(screen.getByRole('button', { name: 'Применить' }));

    // Wait for filter & sort to finish loading and filtering (5 -> 4 photos with likes >= 1)
    await waitFor(
      () => {
        expect(screen.getAllByRole('checkbox').length).toBe(4);
        expect(useWorkspaceStore.getState().reverseOrder).toBe(true);
        expect(useWorkspaceStore.getState().loadingPhotos).toBe(false);
      },
      { timeout: 4000 },
    );

    // Click Reorder -> should show confirmation alert explaining it reorders the entire album
    fireEvent.click(await screen.findByRole('button', { name: 'Переупорядочить' }));
    expect(await screen.findByText('Переупорядочить весь альбом?')).toBeInTheDocument();

    // Confirm alert -> reorder executes and resets order
    const reorderBtns = screen.getAllByRole('button', { name: 'Переупорядочить' });
    fireEvent.click(reorderBtns[reorderBtns.length - 1]!);

    await waitFor(
      () => {
        expect(useWorkspaceStore.getState().reverseOrder).toBe(false);
        expect(screen.queryByText('Переупорядочить весь альбом?')).not.toBeInTheDocument();
      },
      { timeout: 6000 },
    );
  }, 15000);

  it('shows a Scroll-up button when scrolled past the album bar and scrolls back to top on click', async () => {
    const bridge = createMockVkBridge(100001);
    render(<App bridgeOverride={bridge} launchParamsOverride={mockLaunchParams} />);

    await selectCustomOption('Откуда', /Travel 2025/);
    await waitFor(() => {
      expect(screen.getAllByRole('checkbox').length).toBe(18);
    });

    // Hidden at initial scrollY = 0
    expect(screen.queryByRole('button', { name: 'Наверх к выбору альбомов' })).not.toBeInTheDocument();

    // Simulate scrolling down past the album bar
    Object.defineProperty(window, 'scrollY', { value: 400, writable: true, configurable: true });
    fireEvent.scroll(window);

    const scrollTopBtn = await screen.findByRole('button', { name: 'Наверх к выбору альбомов' });
    expect(scrollTopBtn).toBeInTheDocument();

    let scrolledToTop = false;
    let scrolledBackTarget: number | null = null;
    window.scrollTo = ((opts?: ScrollToOptions | number) => {
      if (typeof opts === 'object') {
        if (opts?.top === 0) scrolledToTop = true;
        else if (typeof opts?.top === 'number') scrolledBackTarget = opts.top;
      } else if (opts === 0) {
        scrolledToTop = true;
      } else if (typeof opts === 'number') {
        scrolledBackTarget = opts;
      }
    }) as typeof window.scrollTo;

    fireEvent.click(scrollTopBtn);
    expect(scrolledToTop).toBe(true);

    // Reaching top shows the "Return" button to jump back to the bookmarked scroll position
    Object.defineProperty(window, 'scrollY', { value: 0, writable: true, configurable: true });
    fireEvent.scroll(window);

    const scrollBackBtn = await screen.findByRole('button', {
      name: 'Вернуться к месту просмотра фотографий',
    });
    expect(scrollBackBtn).toBeInTheDocument();

    fireEvent.click(scrollBackBtn);
    expect(scrolledBackTarget).toBe(400);
  });

  it('supports action-first destination picking from bottom bar (Option A), recent destinations, and bottom-docked progress', async () => {
    const bridge = createMockVkBridge(100001);
    const { container } = render(
      <App bridgeOverride={bridge} launchParamsOverride={mockLaunchParams} />,
    );

    await selectCustomOption('Откуда', /Travel 2025/);
    await waitFor(() => {
      expect(screen.getAllByRole('checkbox').length).toBe(18);
    });

    // Before selecting photos or destination, primary action is disabled and bottom destination button shows "Не выбран"
    expect(screen.getByRole('button', { name: 'Выберите альбом назначения' })).toBeDisabled();
    const bottomDstBtn = screen.getByRole('button', { name: 'Выбрать альбом назначения' });
    expect(bottomDstBtn).toHaveTextContent(/Не выбран/);

    // Select 2 photos without choosing a destination first
    const cards = screen.getAllByRole('checkbox');
    fireEvent.click(cards[0]!);
    fireEvent.click(cards[1]!);

    // Primary button switches to enabled "Выбрать куда…"
    const chooseDstBtn = screen.getByRole('button', { name: 'Выбрать куда…' });
    expect(chooseDstBtn).not.toBeDisabled();
    fireEvent.click(chooseDstBtn);

    // DestinationPickerModal opens; pick Archive -> selects destination & closes modal without auto-moving
    expect(await screen.findByText('Альбом назначения')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('option', { name: /Archive/ }));

    await waitFor(() => {
      expect(screen.queryByText('Альбом назначения')).not.toBeInTheDocument();
    });
    expect(screen.getByLabelText('Куда')).toHaveValue('Archive (5)');
    expect(screen.getByRole('button', { name: 'Выбрать альбом назначения' })).toHaveTextContent(
      /Archive \(5\)/,
    );
    // Photos were not auto-moved yet (Option A)
    expect(screen.getAllByRole('checkbox').length).toBe(18);

    // Now click Move -> executes move, shows progress in bottom dock, and records Archive in recent destinations
    fireEvent.click(screen.getByRole('button', { name: 'Переместить' }));

    await waitFor(
      () => {
        expect(screen.getAllByRole('checkbox').length).toBe(16);
        expect(container.querySelector('.mp-bottom-dock-stack .mp-task-progress-docked')).not.toBeNull();
        expect(screen.getByText(/Завершено/)).toBeInTheDocument();
        expect(screen.getByRole('button', { name: 'Выбрать альбом назначения' })).not.toBeDisabled();
      },
      { timeout: 4000 },
    );

    // Reopening destination picker from bottom bar shows Archive in Recent albums
    fireEvent.click(screen.getByRole('button', { name: 'Выбрать альбом назначения' }));
    expect(await screen.findByText('Недавние альбомы')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Archive.*\(7\)/ })).toBeInTheDocument();
  });

  it('dismisses the mobile long-press range selection hint and remembers it in localStorage', async () => {
    const bridge = createMockVkBridge(100001);
    const { unmount } = render(<App bridgeOverride={bridge} launchParamsOverride={mockLaunchParams} />);

    expect(
      await screen.findByText('Удерживайте нажатие на фото, чтобы выделить диапазон'),
    ).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Скрыть подсказку' }));
    await waitFor(() => {
      expect(
        screen.queryByText('Удерживайте нажатие на фото, чтобы выделить диапазон'),
      ).not.toBeInTheDocument();
    });

    expect(localStorage.getItem('movephotos_vk_mobile_range_hint_dismissed_v1')).toBe('1');

    // Remounting app remembers dismissal from localStorage
    unmount();
    useWorkspaceStore.getState().resetStore();
    render(<App bridgeOverride={bridge} launchParamsOverride={mockLaunchParams} />);
    await screen.findByLabelText('Откуда');
    expect(
      screen.queryByText('Удерживайте нажатие на фото, чтобы выделить диапазон'),
    ).not.toBeInTheDocument();
  });

  it('keeps top controls anchored and preserves gallery height on Next/Prev page navigation', async () => {
    const base = createMockVkBridge(100001);
    const makeFakePhoto = (id: number) => ({
      id,
      album_id: 101,
      owner_id: 100001,
      date: 1700000000 + id,
      text: `Photo ${id}`,
      sizes: [{ type: 'm', url: `https://example.com/${id}.jpg`, width: 320, height: 240 }],
      likes: { count: 1 },
      comments: { count: 0 },
      reposts: { count: 0 },
    });

    const bridge = {
      ...base,
      async callApiMethod(method: string, params: Record<string, string | number>) {
        if (method === 'photos.get' && Number(params.album_id) === 101) {
          const offset = Number(params.offset ?? 0);
          const count = Number(params.count ?? 200);
          const total = 510;
          const remaining = Math.max(0, total - offset);
          const sliceLen = Math.min(count, remaining);
          return {
            count: total,
            items: Array.from({ length: sliceLen }, (_, idx) => makeFakePhoto(5000 + offset + idx)),
          };
        }
        return base.callApiMethod(
          method,
          params as Parameters<typeof base.callApiMethod>[1],
        );
      },
    };

    const { container } = render(
      <App bridgeOverride={bridge} launchParamsOverride={mockLaunchParams} />,
    );

    await selectCustomOption('Откуда', /Travel 2025/);
    await waitFor(
      () => {
        expect(screen.getByRole('combobox', { name: 'Страница' })).toHaveValue('1 / 2');
      },
      { timeout: 5000 },
    );

    // Multi-page albums apply viewport-fill min-height so clearing thumbnails never collapses layout
    const galleryBody = container.querySelector('.mp-gallery-body');
    expect(galleryBody).toHaveClass('mp-gallery-body--viewport-fill');

    const anchor = container.querySelector('.mp-gallery-top-anchor') as HTMLElement;
    expect(anchor).not.toBeNull();

    // Simulate scrolled down to y = 1200 where galleryTop = 300 (anchor.top = -900)
    Object.defineProperty(window, 'scrollY', { value: 1200, writable: true, configurable: true });
    anchor.getBoundingClientRect = () =>
      ({
        top: -900,
        bottom: -900,
        left: 0,
        right: 0,
        width: 0,
        height: 0,
        x: 0,
        y: -900,
        toJSON: () => ({}),
      }) as DOMRect;

    const scrollCalls: Array<ScrollToOptions | number> = [];
    window.scrollTo = ((opts?: ScrollToOptions | number) => {
      if (opts !== undefined) scrollCalls.push(opts);
    }) as typeof window.scrollTo;

    fireEvent.click(screen.getByRole('button', { name: 'Следующая страница' }));

    // Anchors instantly to galleryTop (300) instead of collapsing to 0
    expect(scrollCalls).toContainEqual({ top: 300, behavior: 'auto' });

    await waitFor(
      () => {
        expect(screen.getByRole('combobox', { name: 'Страница' })).toHaveValue('2 / 2');
        expect(screen.getAllByRole('checkbox').length).toBe(10);
      },
      { timeout: 5000 },
    );
    // Still keeps viewport-fill on the short 10-photo final page
    expect(container.querySelector('.mp-gallery-body')).toHaveClass('mp-gallery-body--viewport-fill');

    // When already at top (scrollY = 0 <= galleryTop = 300), Prev page does not scroll at all
    scrollCalls.length = 0;
    Object.defineProperty(window, 'scrollY', { value: 0, writable: true, configurable: true });
    anchor.getBoundingClientRect = () =>
      ({
        top: 300,
        bottom: 300,
        left: 0,
        right: 0,
        width: 0,
        height: 0,
        x: 0,
        y: 300,
        toJSON: () => ({}),
      }) as DOMRect;

    fireEvent.click(screen.getByRole('button', { name: 'Предыдущая страница' }));
    expect(scrollCalls).toHaveLength(0);

    await waitFor(() => {
      expect(screen.getByRole('combobox', { name: 'Страница' })).toHaveValue('1 / 2');
    });
  }, 15000);

  it('opens View Settings popover on desktop, toggles photo captions, applies thumbnail scale, and opens modal on mobile', async () => {
    const bridge = createMockVkBridge(100001);
    const { container, unmount } = render(
      <App bridgeOverride={bridge} launchParamsOverride={mockLaunchParams} />,
    );

    await selectCustomOption('Откуда', /Archive/);
    await waitFor(() => {
      expect(screen.getAllByRole('checkbox').length).toBe(5);
    });

    // Open desktop View Settings popover from PanelHeader
    const viewBtn = screen.getByRole('button', { name: 'Настройки вида' });
    fireEvent.click(viewBtn);

    expect(await screen.findByText('Размер миниатюр')).toBeInTheDocument();
    const detailsSwitch = screen.getByLabelText('Подписи под фото');
    expect(detailsSwitch).not.toBeChecked();

    // Toggle photo captions on -> cards show details block and preference persists
    fireEvent.click(detailsSwitch);
    await waitFor(() => {
      expect(container.querySelectorAll('.mp-photo-details').length).toBe(5);
    });

    await waitFor(async () => {
      const stored = await bridge.storageGet(['mp4_prefs_v1']);
      const parsed = JSON.parse(stored.mp4_prefs_v1 ?? '{}') as {
        showPhotoDetails?: boolean;
      };
      expect(parsed.showPhotoDetails).toBe(true);
    });

    // Adjust thumbnail scale -> compact mode activates at <= 75% and 100% reset button restores default
    await useWorkspaceStore.getState().updateDisplayPreferences(
      { preferencesStore: new PreferencesStore(bridge) } as never,
      { thumbnailScale: 60 },
    );

    await waitFor(() => {
      const gridWrap = container.querySelector('.mp-photo-grid-wrap') as HTMLElement;
      expect(gridWrap).toHaveClass('mp-photo-grid-wrap--compact');
      expect(gridWrap.style.getPropertyValue('--mp-thumb-scale')).toBe('0.6');
      expect(screen.getByRole('button', { name: 'Сбросить размер миниатюр на 100%' })).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole('button', { name: 'Сбросить размер миниатюр на 100%' }));
    await waitFor(() => {
      const gridWrap = container.querySelector('.mp-photo-grid-wrap') as HTMLElement;
      expect(gridWrap).not.toHaveClass('mp-photo-grid-wrap--compact');
      expect(gridWrap.style.getPropertyValue('--mp-thumb-scale')).toBe('1');
    });

    // Mobile opens View Settings as a ModalPage
    unmount();
    useWorkspaceStore.getState().resetStore();
    render(
      <App
        bridgeOverride={createMockVkBridge(100001)}
        launchParamsOverride={{ ...mockLaunchParams, vkPlatform: 'mobile_android' }}
      />,
    );

    const mobileViewBtn = await screen.findByRole('button', { name: 'Настройки вида' });
    fireEvent.click(mobileViewBtn);
    expect(await screen.findByText('Размер миниатюр')).toBeInTheDocument();
    expect(screen.getByLabelText('Подписи под фото')).toBeInTheDocument();
  });
});
