import { memo, useMemo } from 'react';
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
  isIrreversibleServiceAlbum,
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
  showInitialLoading?: boolean;
  dismissedServiceWarnings?: ReadonlySet<string>;
  onDismissServiceWarning?: (warningKey: string) => void;
  onOwnerChange: (ownerId: number) => void;
  onSrcAlbumChange: (album: SourceAlbumSelection) => void;
  onDstAlbumChange: (album: DestAlbumSelection) => void;
  onOpenCreateAlbum: () => void;
  onRefreshAlbums: () => void;
}

export const OwnerAndAlbumBar = memo(function OwnerAndAlbumBar({
  userId,
  ownerId,
  groups,
  albums,
  srcAlbum,
  dstAlbum,
  srcPhotosCount,
  dstAlbumCount,
  disabled,
  showInitialLoading = false,
  dismissedServiceWarnings,
  onDismissServiceWarning,
  onOwnerChange,
  onSrcAlbumChange,
  onDstAlbumChange,
  onOpenCreateAlbum,
  onRefreshAlbums,
}: OwnerAndAlbumBarProps) {
  const { t, language } = useI18n();

  const srcAlbums = useMemo(() => filterSourceAlbums(albums, ownerId), [albums, ownerId]);
  const dstAlbums = useMemo(() => filterDestinationAlbums(albums, ownerId), [albums, ownerId]);

  const srcValue = String(srcAlbum);
  const dstValue = String(dstAlbum);

  const ownerOptions = useMemo(
    () => [
      { value: String(userId), label: t('myAlbums') },
      ...groups.map((g) => ({ value: String(-g.id), label: g.name })),
    ],
    [userId, groups, t],
  );

  const srcOptions = useMemo(
    () => [
      { value: VIRTUAL_ALBUM_IDS.NONE, label: t('albumNotSelected') },
      { value: VIRTUAL_ALBUM_IDS.DUPLICATES, label: t('duplicatesAlbum') },
      ...srcAlbums.map((album) => ({
        value: String(album.id),
        label: `${album.title} (${album.size})`,
      })),
    ],
    [srcAlbums, t],
  );

  const dstOptions = useMemo(
    () => [
      { value: VIRTUAL_ALBUM_IDS.NONE, label: t('albumNotSelected') },
      { value: VIRTUAL_ALBUM_IDS.EXPORT, label: t('saveLocallyOption') },
      ...dstAlbums.map((album) => ({
        value: String(album.id),
        label: `${album.title} (${album.size})`,
      })),
    ],
    [dstAlbums, t],
  );

  // Key VKUI CustomSelect ONLY by album counts & language (NOT by selected value/label)
  // so selecting an album never unmounts/remounts the open dropdown portal, while refreshed
  // album sizes after moves/undos or RU/EN switches immediately sync the displayed label.
  const albumsSignature = useMemo(
    () => `${ownerId}:${language}:${albums.map((a) => `${a.id}=${a.size}`).join(',')}`,
    [ownerId, language, albums],
  );

  const serviceWarning = useMemo(() => {
    if (typeof srcAlbum !== 'number' || !isIrreversibleServiceAlbum(srcAlbum, ownerId)) {
      return null;
    }
    const key = `${ownerId < 0 ? 'community' : 'user'}:${srcAlbum}`;
    if (dismissedServiceWarnings?.has(key)) {
      return null;
    }
    if (srcAlbum === SERVICE_ALBUM_IDS.SAVED) {
      return {
        key,
        title: t('savedAlbumWarnTitle'),
        subtitle: t('savedAlbumWarnDesc'),
      };
    }
    if (srcAlbum === SERVICE_ALBUM_IDS.PROFILE) {
      return {
        key,
        title: t('communityProfileWarnTitle'),
        subtitle: t('communityProfileWarnDesc'),
      };
    }
    if (srcAlbum === SERVICE_ALBUM_IDS.WALL && ownerId < 0) {
      return {
        key,
        title: t('communityWallWarnTitle'),
        subtitle: t('communityWallWarnDesc'),
      };
    }
    return null;
  }, [srcAlbum, ownerId, dismissedServiceWarnings, t]);

  return (
    <Group className="mp-owner-group" separator="hide">
      <FormItem top={t('ownerLabel')} bottom={t('sameOwnerHint')}>
        <div className="mp-row-inline">
          <CustomSelect
            key={`owner-${language}-${groups.length}`}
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
              key={`src-${albumsSignature}`}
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
                key={`dst-${albumsSignature}`}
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

      {serviceWarning && (
        <Div>
          <Banner
            title={serviceWarning.title}
            subtitle={serviceWarning.subtitle}
            after="dismiss"
            dismissLabel={t('close')}
            onDismiss={() => onDismissServiceWarning?.(serviceWarning.key)}
          />
        </Div>
      )}

      {showInitialLoading && (
        <Div>
          <Footnote>{t('loadingAlbums')}</Footnote>
        </Div>
      )}
    </Group>
  );
});
