import { memo, useMemo } from 'react';
import { Div, Footnote, Placeholder, Text } from '@vkontakte/vkui';
import { Icon28CopyOutline } from '@vkontakte/icons';
import type { DuplicateGroup } from '../../domain/duplicates';
import { formatPhotoDate, getMaxResolution } from '../../domain/photos';
import type { VkPhoto } from '../../domain/types';
import { useI18n } from '../../i18n';
import { PhotoCard } from '../photos/PhotoCard';

interface DuplicateGroupListProps {
  groups: DuplicateGroup[];
  groupIndexOffset?: number;
  photoIndexOffset?: number;
  selectedIds: number[];
  albumTitleMap: Record<number, string>;
  thumbnailScale?: number;
  onToggleSelect: (photoId: number, index: number, shiftKey: boolean) => void;
  onZoom: (photo: VkPhoto, flatIndex: number) => void;
}

export const DuplicateGroupList = memo(function DuplicateGroupList({
  groups,
  groupIndexOffset = 0,
  photoIndexOffset = 0,
  selectedIds,
  albumTitleMap,
  thumbnailScale = 100,
  onToggleSelect,
  onZoom,
}: DuplicateGroupListProps) {
  const { t } = useI18n();
  const selectedSet = useMemo(() => new Set(selectedIds), [selectedIds]);
  const preferLargerThumb = thumbnailScale >= 130;
  const isCompactThumbs = thumbnailScale <= 75;

  if (groups.length === 0) {
    return (
      <div className="mp-gallery-placeholder">
        <Placeholder
          icon={<Icon28CopyOutline width={56} height={56} />}
          title={t('dupEmptyTitle')}
        >
          {t('dupEmptyDesc')}
        </Placeholder>
      </div>
    );
  }

  let runningIndex = photoIndexOffset;

  return (
    <Div>
      <div
        className={isCompactThumbs ? 'mp-dup-groups mp-photo-grid-wrap--compact' : 'mp-dup-groups'}
        style={{ ['--mp-thumb-scale' as string]: String(thumbnailScale / 100) }}
      >
        {groups.map((group, gIdx) => {
          const globalGroupIdx = groupIndexOffset + gIdx;
          return (
            <section
              key={group.groupId}
              className={`mp-dup-group ${globalGroupIdx % 2 === 1 ? 'mp-dup-group--alt' : ''}`}
            >
              <div className="mp-dup-group-header">
                <Text weight="2">
                  {t('dupGroupLabel')} #{globalGroupIdx + 1} ({group.photos.length})
                </Text>
              </div>

            <div className="mp-dup-items">
              {group.photos.map((photo) => {
                const flatIdx = runningIndex++;
                const maxRes = getMaxResolution(photo);
                const albumName = albumTitleMap[photo.album_id] ?? `#${photo.album_id}`;

                return (
                  <div key={photo.id} className="mp-dup-row">
                    <div className="mp-dup-thumb">
                      <PhotoCard
                        photo={photo}
                        index={flatIdx}
                        selected={selectedSet.has(photo.id)}
                        locked={false}
                        preferLargerThumb={preferLargerThumb}
                        onToggleSelect={onToggleSelect}
                        onZoom={onZoom}
                      />
                    </div>
                    <div className="mp-dup-info">
                      <Text weight="2">{albumName}</Text>
                      <Footnote>
                        ❤ {photo.likes.count} · 💬 {photo.comments.count} · 📢 {photo.reposts.count}
                      </Footnote>
                      <Footnote>
                        {formatPhotoDate(photo.date)}
                        {maxRes.width > 0 ? ` · ${maxRes.width}×${maxRes.height}` : ''}
                      </Footnote>
                      {photo.text ? (
                        <Footnote className="mp-dup-desc">
                          {photo.text.slice(0, 200)}
                        </Footnote>
                      ) : null}
                    </div>
                  </div>
                );
              })}
            </div>
            </section>
          );
        })}
      </div>
    </Div>
  );
});
