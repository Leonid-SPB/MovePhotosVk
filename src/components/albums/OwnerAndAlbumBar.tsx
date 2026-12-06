import {
  Banner,
  Button,
  CustomSelect,
  Div,
  Footnote,
  FormItem,
  Group,
} from '@vkontakte/vkui';
import { Icon20AddCircleOutline, Icon20RefreshOutline } from '@vkontakte/icons';
import { SERVICE_ALBUM_IDS, VIRTUAL_ALBUM_IDS } from '../../config/constants';
import {
  filterDestinationAlbums,
  filterSourceAlbums,
  parseDestSelection,
  parseSourceSelection,
  type DestAlbumSelection,
  type SourceAlbumSelection,
} from '../../domain/albums';
import type { VkAlbum, VkGroup } from '../../domain/types';
import { useI18n } from '../../i18n';

interface OwnerAndAlbumBarProps {
  userId: number;
  ownerId: number;
  groups: VkGroup[];
  albums: VkAlbum[];
  srcAlbum: SourceAlbumSelection;
  dstAlbum: DestAlbumSelection;
  srcPhotosCount: number;
  dstAlbumCount: number;
  disabled: boolean;
  onOwnerChange: (ownerId: number) => void;
  onSrcAlbumChange: (album: SourceAlbumSelection) => void;
  onDstAlbumChange: (album: DestAlbumSelection) => void;
  onOpenCreateAlbum: () => void;
  onRefreshAlbums: () => void;
}

export function OwnerAndAlbumBar({
  userId,
  ownerId,
  groups,
  albums,
  srcAlbum,
  dstAlbum,
  srcPhotosCount,
  dstAlbumCount,
  disabled,
  onOwnerChange,
  onSrcAlbumChange,
  onDstAlbumChange,
  onOpenCreateAlbum,
  onRefreshAlbums,
}: OwnerAndAlbumBarProps) {
  const { t } = useI18n();

  const srcAlbums = filterSourceAlbums(albums, ownerId);
  const dstAlbums = filterDestinationAlbums(albums, ownerId);

  const srcValue = String(srcAlbum);
  const dstValue = String(dstAlbum);

  const ownerOptions = [
    { value: String(userId), label: t('myAlbums') },
    ...groups.map((g) => ({ value: String(-g.id), label: g.name })),
  ];

  const srcOptions = [
    { value: VIRTUAL_ALBUM_IDS.NONE, label: t('albumNotSelected') },
    { value: VIRTUAL_ALBUM_IDS.DUPLICATES, label: t('duplicatesAlbum') },
    ...srcAlbums.map((album) => ({
      value: String(album.id),
      label: `${album.title} (${album.size})`,
    })),
  ];

  const dstOptions = [
    { value: VIRTUAL_ALBUM_IDS.NONE, label: t('albumNotSelected') },
    { value: VIRTUAL_ALBUM_IDS.EXPORT, label: t('saveLocallyOption') },
    ...dstAlbums.map((album) => ({
      value: String(album.id),
      label: `${album.title} (${album.size})`,
    })),
  ];

  // Key VKUI CustomSelect by the active option label so display text stays in sync
  // when album photo counts or UI language change without changing the selected value.
  const ownerSelectedLabel =
    ownerOptions.find((o) => o.value === String(ownerId))?.label ?? String(ownerId);
  const srcSelectedLabel = srcOptions.find((o) => o.value === srcValue)?.label ?? srcValue;
  const dstSelectedLabel = dstOptions.find((o) => o.value === dstValue)?.label ?? dstValue;

  return (
    <Group>
      <FormItem top={t('ownerLabel')} bottom={t('sameOwnerHint')}>
        <div className="mp-row-inline">
          <CustomSelect
            key={`owner-${ownerSelectedLabel}`}
            title={t('tooltipOwnerSelect')}
            slotProps={{
              select: {
                id: 'mp-owner-select',
                name: 'ownerId',
              },
              input: {
                id: 'mp-owner-input',
                name: 'ownerIdInput',
                'aria-label': t('ownerLabel'),
                title: t('tooltipOwnerSelect'),
              },
            }}
            options={ownerOptions}
            value={String(ownerId)}
            disabled={disabled}
            onChange={(e) => onOwnerChange(Number(e.target.value))}
          />
          <Button
            mode="secondary"
            size="m"
            aria-label={t('refreshAlbumsTitle')}
            title={t('refreshAlbumsTitle')}
            before={<Icon20RefreshOutline />}
            disabled={disabled}
            onClick={onRefreshAlbums}
          />
        </div>
      </FormItem>

      <Div>
        <div className="mp-album-bar-grid">
          <FormItem
            top={
              srcAlbum !== VIRTUAL_ALBUM_IDS.NONE
                ? `${t('srcAlbumLabel')} (${srcPhotosCount})`
                : t('srcAlbumLabel')
            }
            noPadding
          >
            <CustomSelect
              key={`src-${ownerId}-${srcSelectedLabel}`}
              title={t('tooltipSrcAlbum')}
              slotProps={{
                select: {
                  id: 'mp-src-album-select',
                  name: 'srcAlbum',
                },
                input: {
                  id: 'mp-src-album-input',
                  name: 'srcAlbumInput',
                  'aria-label': t('srcAlbumLabel'),
                  title: t('tooltipSrcAlbum'),
                },
              }}
              options={srcOptions}
              value={srcValue}
              disabled={disabled}
              onChange={(e) => onSrcAlbumChange(parseSourceSelection(e.target.value))}
            />
          </FormItem>

          <FormItem
            top={
              typeof dstAlbum === 'number'
                ? `${t('dstAlbumLabel')} (${dstAlbumCount})`
                : t('dstAlbumLabel')
            }
            noPadding
          >
            <div className="mp-row-inline">
              <CustomSelect
                key={`dst-${ownerId}-${dstSelectedLabel}`}
                title={t('tooltipDstAlbum')}
                slotProps={{
                  select: {
                    id: 'mp-dst-album-select',
                    name: 'dstAlbum',
                  },
                  input: {
                    id: 'mp-dst-album-input',
                    name: 'dstAlbumInput',
                    'aria-label': t('dstAlbumLabel'),
                    title: t('tooltipDstAlbum'),
                  },
                }}
                options={dstOptions}
                value={dstValue}
                disabled={disabled}
                onChange={(e) => onDstAlbumChange(parseDestSelection(e.target.value))}
              />
              <Button
                mode="secondary"
                size="m"
                title={t('tooltipCreateAlbum')}
                before={<Icon20AddCircleOutline />}
                disabled={disabled}
                onClick={onOpenCreateAlbum}
              >
                {t('createAlbumBtn')}
              </Button>
            </div>
          </FormItem>
        </div>
      </Div>

      {srcAlbum === SERVICE_ALBUM_IDS.SAVED && (
        <Div>
          <Banner
            title={t('savedAlbumWarnTitle')}
            subtitle={t('savedAlbumWarnDesc')}
          />
        </Div>
      )}

      {disabled && (
        <Div>
          <Footnote>{t('loadingAlbums')}</Footnote>
        </Div>
      )}
    </Group>
  );
}
