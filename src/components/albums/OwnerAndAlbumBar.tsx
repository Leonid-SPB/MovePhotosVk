import {
  Banner,
  Button,
  Div,
  Footnote,
  FormItem,
  Group,
  Header,
  IconButton,
  NativeSelect,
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

  return (
    <Group
      header={
        <Header
          after={
            <IconButton
              aria-label={t('refreshAlbumsTitle')}
              disabled={disabled}
              onClick={onRefreshAlbums}
            >
              <Icon20RefreshOutline />
            </IconButton>
          }
        >
          {t('workspaceHeader')}
        </Header>
      }
    >
      <FormItem top={t('ownerLabel')} bottom={t('sameOwnerHint')}>
        <NativeSelect
          slotProps={{ select: { 'aria-label': t('ownerLabel') } }}
          value={String(ownerId)}
          disabled={disabled}
          onChange={(e) => onOwnerChange(Number(e.target.value))}
        >
          <option value={String(userId)}>{t('myAlbums')}</option>
          {groups.map((g) => (
            <option key={g.id} value={String(-g.id)}>
              {g.name}
            </option>
          ))}
        </NativeSelect>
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
            <NativeSelect
              slotProps={{ select: { 'aria-label': t('srcAlbumLabel') } }}
              value={srcValue}
              disabled={disabled}
              onChange={(e) => onSrcAlbumChange(parseSourceSelection(e.target.value))}
            >
              <option value={VIRTUAL_ALBUM_IDS.NONE}>{t('albumNotSelected')}</option>
              <option value={VIRTUAL_ALBUM_IDS.DUPLICATES}>{t('duplicatesAlbum')}</option>
              {srcAlbums.map((album) => (
                <option key={album.id} value={String(album.id)}>
                  {album.title} ({album.size})
                </option>
              ))}
            </NativeSelect>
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
              <NativeSelect
                slotProps={{ select: { 'aria-label': t('dstAlbumLabel') } }}
                value={dstValue}
                disabled={disabled}
                onChange={(e) => onDstAlbumChange(parseDestSelection(e.target.value))}
              >
                <option value={VIRTUAL_ALBUM_IDS.NONE}>{t('albumNotSelected')}</option>
                <option value={VIRTUAL_ALBUM_IDS.EXPORT}>{t('saveLocallyOption')}</option>
                {dstAlbums.map((album) => (
                  <option key={album.id} value={String(album.id)}>
                    {album.title} ({album.size})
                  </option>
                ))}
              </NativeSelect>
              <Button
                mode="secondary"
                size="m"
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
