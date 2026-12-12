import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { AdaptivityProvider, AppRoot, ConfigProvider, ModalRoot } from '@vkontakte/vkui';
import type { VkAlbum } from '../../domain/types';
import { I18nProvider } from '../../i18n';
import {
  DESTINATION_PICKER_MODAL_ID,
  DestinationPickerModal,
} from './DestinationPickerModal';

const albums: VkAlbum[] = [
  { id: -15, owner_id: 1, title: 'Сохранённые фотографии', description: '', size: 20 },
  { id: -7, owner_id: 1, title: 'Фотографии на стене', description: '', size: 15 },
  { id: 101, owner_id: 1, title: 'Travel 2025', description: '', size: 18 },
  { id: 102, owner_id: 1, title: 'Archive', description: '', size: 5 },
  { id: 103, owner_id: 1, title: 'Almost Full', description: '', size: 9998 },
];

function renderModal(overrides?: Partial<Parameters<typeof DestinationPickerModal>[0]>) {
  const onSelect = vi.fn();
  const onCreateAlbum = vi.fn();
  const onClose = vi.fn();

  render(
    <ConfigProvider>
      <AdaptivityProvider>
        <AppRoot>
          <I18nProvider initialLanguage="ru">
            <ModalRoot activeModal={DESTINATION_PICKER_MODAL_ID} onClose={onClose}>
              <DestinationPickerModal
                id={DESTINATION_PICKER_MODAL_ID}
                ownerId={1}
                albums={albums}
                srcAlbum={101}
                dstAlbum="not_selected"
                recentAlbumIds={[102, 101]}
                selectedCount={5}
                onSelect={onSelect}
                onCreateAlbum={onCreateAlbum}
                onClose={onClose}
                {...overrides}
              />
            </ModalRoot>
          </I18nProvider>
        </AppRoot>
      </AdaptivityProvider>
    </ConfigProvider>,
  );

  return { onSelect, onCreateAlbum, onClose };
}

describe('DestinationPickerModal', () => {
  it('renders recent chips (excluding source album), filters by search, and selects an album', () => {
    const { onSelect, onClose } = renderModal();

    // Recent section shows Archive (102) but excludes current source album Travel 2025 (101)
    expect(screen.getByText('Недавние альбомы')).toBeInTheDocument();
    const recentChip = screen.getByRole('button', { name: /Archive.*\(5\)/ });
    expect(recentChip).toBeInTheDocument();

    // Source album in full list shows Reorder badge, and near-full album shows Overflow badge
    expect(screen.getByText('Текущий · Переупорядочить')).toBeInTheDocument();
    expect(screen.getByText('Превысит лимит 10 000')).toBeInTheDocument();

    // Saved (-15) is excluded from destination albums
    expect(screen.queryByText('Сохранённые фотографии')).not.toBeInTheDocument();

    // Search narrows the album list and hides the recent section
    const searchInput = screen.getByLabelText('Поиск альбома');
    fireEvent.change(searchInput, { target: { value: 'arch' } });
    expect(screen.queryByText('Недавние альбомы')).not.toBeInTheDocument();
    expect(screen.queryByRole('option', { name: /Travel 2025/ })).not.toBeInTheDocument();

    const archiveOption = screen.getByRole('option', { name: /Archive/ });
    fireEvent.click(archiveOption);
    expect(onSelect).toHaveBeenCalledWith(102);
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('supports selecting Export and triggering Create Album', () => {
    const { onSelect, onCreateAlbum, onClose } = renderModal();

    fireEvent.click(screen.getByRole('option', { name: 'Сохранить (экспорт)' }));
    expect(onSelect).toHaveBeenCalledWith('export');
    expect(onClose).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByRole('button', { name: 'Создать' }));
    expect(onCreateAlbum).toHaveBeenCalledTimes(1);
  });
});
