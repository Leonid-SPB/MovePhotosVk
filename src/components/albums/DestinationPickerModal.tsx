import { useMemo, useState } from 'react';
import {
  Button,
  Div,
  Footnote,
  Input,
  ModalPage,
  ModalPageHeader,
  PanelHeaderButton,
  Separator,
  Text,
} from '@vkontakte/vkui';
import {
  Icon16Cancel,
  Icon16SearchOutline,
  Icon20AddCircleOutline,
  Icon20Check,
  Icon20DownloadOutline,
  Icon20FolderSimpleOutline,
  Icon20WarningTriangleOutline,
  Icon24Cancel,
} from '@vkontakte/icons';
import { VIRTUAL_ALBUM_IDS } from '../../config/constants';
import {
  checkAlbumOverflow,
  filterDestinationAlbums,
  type DestAlbumSelection,
  type SourceAlbumSelection,
} from '../../domain/albums';
import type { VkAlbum } from '../../domain/types';
import { useI18n } from '../../i18n';
import { resolveRecentDestinationAlbums } from '../../storage/recentDestinations';

export const DESTINATION_PICKER_MODAL_ID = 'destination-picker-modal';

interface DestinationPickerModalProps {
  id: string;
  ownerId: number;
  albums: VkAlbum[];
  srcAlbum: SourceAlbumSelection;
  dstAlbum: DestAlbumSelection;
  recentAlbumIds: number[];
  selectedCount: number;
  disabled?: boolean;
  onSelect: (album: DestAlbumSelection) => void;
  onCreateAlbum: () => void;
  onClose: () => void;
}

export function DestinationPickerModal({
  id,
  ownerId,
  albums,
  srcAlbum,
  dstAlbum,
  recentAlbumIds,
  selectedCount,
  disabled = false,
  onSelect,
  onCreateAlbum,
  onClose,
}: DestinationPickerModalProps) {
  const { t } = useI18n();
  const [searchQuery, setSearchQuery] = useState('');

  const dstAlbums = useMemo(() => filterDestinationAlbums(albums, ownerId), [albums, ownerId]);

  const recentAlbums = useMemo(
    () => resolveRecentDestinationAlbums(recentAlbumIds, dstAlbums, srcAlbum),
    [recentAlbumIds, dstAlbums, srcAlbum],
  );

  const normalizedQuery = searchQuery.trim().toLocaleLowerCase();

  const filteredAlbums = useMemo(() => {
    if (!normalizedQuery) return dstAlbums;
    return dstAlbums.filter((album) =>
      album.title.toLocaleLowerCase().includes(normalizedQuery),
    );
  }, [dstAlbums, normalizedQuery]);

  const showExportOption = useMemo(() => {
    if (!normalizedQuery) return true;
    return t('saveLocallyOption').toLocaleLowerCase().includes(normalizedQuery);
  }, [normalizedQuery, t]);

  const handleClose = () => {
    setSearchQuery('');
    onClose();
  };

  const handleChoose = (next: DestAlbumSelection) => {
    if (disabled) return;
    setSearchQuery('');
    onSelect(next);
    onClose();
  };

  const handleCreate = () => {
    if (disabled) return;
    setSearchQuery('');
    onCreateAlbum();
  };

  return (
    <ModalPage
      id={id}
      className="mp-dst-picker-modal"
      dynamicContentHeight
      hideCloseButton
      onClose={handleClose}
      header={
        <ModalPageHeader
          after={
            <PanelHeaderButton aria-label={t('close')} title={t('close')} onClick={handleClose}>
              <Icon24Cancel />
            </PanelHeaderButton>
          }
        >
          <span className="mp-modal-title">{t('dstPickerTitle')}</span>
        </ModalPageHeader>
      }
    >
      <Div className="mp-dst-picker-top">
        <div className="mp-row-inline">
          <Input
            before={<Icon16SearchOutline />}
            after={
              searchQuery ? (
                <button
                  type="button"
                  className="mp-dst-picker-search-clear"
                  aria-label={t('filterResetBtn')}
                  onClick={() => setSearchQuery('')}
                >
                  <Icon16Cancel />
                </button>
              ) : undefined
            }
            slotProps={{
              input: {
                'aria-label': t('dstPickerSearchLabel'),
              },
            }}
            placeholder={t('dstPickerSearchPlaceholder')}
            value={searchQuery}
            disabled={disabled}
            onChange={(e) => setSearchQuery(e.target.value)}
          />
          <Button
            mode="secondary"
            size="m"
            title={t('tooltipCreateAlbum')}
            before={<Icon20AddCircleOutline />}
            disabled={disabled}
            onClick={handleCreate}
          >
            {t('createAlbumBtn')}
          </Button>
        </div>

        {!normalizedQuery && recentAlbums.length > 0 && (
          <div className="mp-dst-picker-recent">
            <Footnote className="mp-dst-picker-section-label">
              {t('dstPickerRecentLabel')}
            </Footnote>
            <div className="mp-dst-picker-chips">
              {recentAlbums.map((album) => {
                const isSelected = dstAlbum === album.id;
                return (
                  <button
                    key={album.id}
                    type="button"
                    className={
                      isSelected
                        ? 'mp-dst-picker-chip mp-dst-picker-chip--active'
                        : 'mp-dst-picker-chip'
                    }
                    disabled={disabled}
                    onClick={() => handleChoose(album.id)}
                  >
                    <span className="mp-dst-picker-chip-title">{album.title}</span>
                    <span className="mp-dst-picker-chip-count">({album.size})</span>
                  </button>
                );
              })}
            </div>
          </div>
        )}
      </Div>

      <Separator />

      <div className="mp-dst-picker-list" role="listbox" aria-label={t('dstPickerTitle')}>
        {showExportOption && (
          <button
            type="button"
            role="option"
            aria-selected={dstAlbum === VIRTUAL_ALBUM_IDS.EXPORT}
            className={
              dstAlbum === VIRTUAL_ALBUM_IDS.EXPORT
                ? 'mp-dst-picker-item mp-dst-picker-item--selected'
                : 'mp-dst-picker-item'
            }
            disabled={disabled}
            onClick={() => handleChoose(VIRTUAL_ALBUM_IDS.EXPORT)}
          >
            <span className="mp-dst-picker-item-icon">
              <Icon20DownloadOutline />
            </span>
            <span className="mp-dst-picker-item-body">
              <Text weight="2" className="mp-dst-picker-item-title">
                {t('saveLocallyOption')}
              </Text>
            </span>
            {dstAlbum === VIRTUAL_ALBUM_IDS.EXPORT && (
              <span className="mp-dst-picker-item-check" aria-hidden="true">
                <Icon20Check />
              </span>
            )}
          </button>
        )}

        {filteredAlbums.length > 0 && (
          <Footnote className="mp-dst-picker-list-header">
            {t('dstPickerAllAlbumsLabel')}
          </Footnote>
        )}

        {filteredAlbums.map((album) => {
          const isSelected = dstAlbum === album.id;
          const isSameAsSource = typeof srcAlbum === 'number' && srcAlbum === album.id;
          const willOverflow =
            !isSameAsSource &&
            selectedCount > 0 &&
            checkAlbumOverflow(selectedCount, album.size).overflow;

          return (
            <button
              key={album.id}
              type="button"
              role="option"
              aria-selected={isSelected}
              className={
                isSelected
                  ? 'mp-dst-picker-item mp-dst-picker-item--selected'
                  : 'mp-dst-picker-item'
              }
              disabled={disabled}
              onClick={() => handleChoose(album.id)}
            >
              <span className="mp-dst-picker-item-icon">
                <Icon20FolderSimpleOutline />
              </span>
              <span className="mp-dst-picker-item-body">
                <span className="mp-dst-picker-item-title-row">
                  <Text weight={isSelected ? '2' : '3'} className="mp-dst-picker-item-title">
                    {album.title}
                  </Text>
                  <Footnote className="mp-dst-picker-item-count">{album.size}</Footnote>
                </span>
                {(isSameAsSource || willOverflow) && (
                  <span className="mp-dst-picker-item-badges">
                    {isSameAsSource && (
                      <Footnote className="mp-dst-picker-badge">
                        {album.id > 0
                          ? t('dstPickerCurrentReorderBadge')
                          : t('dstPickerCurrentSourceBadge')}
                      </Footnote>
                    )}
                    {willOverflow && (
                      <Footnote className="mp-dst-picker-badge mp-dst-picker-badge--warn">
                        <Icon20WarningTriangleOutline width={14} height={14} />
                        <span>{t('dstPickerOverflowBadge')}</span>
                      </Footnote>
                    )}
                  </span>
                )}
              </span>
              {isSelected && (
                <span className="mp-dst-picker-item-check" aria-hidden="true">
                  <Icon20Check />
                </span>
              )}
            </button>
          );
        })}

        {!showExportOption && filteredAlbums.length === 0 && (
          <Div className="mp-dst-picker-empty">
            <Footnote>{t('dstPickerEmptySearch')}</Footnote>
          </Div>
        )}
      </div>
    </ModalPage>
  );
}
