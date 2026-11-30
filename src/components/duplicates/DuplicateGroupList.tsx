import { useMemo } from 'react';
import { Div, Footnote, Placeholder, Text } from '@vkontakte/vkui';
import { Icon28CopyOutline } from '@vkontakte/icons';
import type { DuplicateGroup } from '../../domain/duplicates';
import { formatPhotoDate, getMaxResolution } from '../../domain/photos';
import type { VkPhoto } from '../../domain/types';
import { useI18n } from '../../i18n';
import { PhotoCard } from '../photos/PhotoCard';

interface DuplicateGroupListProps {
  groups: DuplicateGroup[];
  selectedIds: number[];
  albumTitleMap: Record<number, string>;
  onToggleSelect: (photoId: number, index: number, shiftKey: boolean) => void;
  onZoom: (photo: VkPhoto, flatIndex: number) => void;
}

export function DuplicateGroupList({
  groups,
  selectedIds,
  albumTitleMap,
  onToggleSelect,
  onZoom,
}: DuplicateGroupListProps) {
  const { t } = useI18n();
  const selectedSet = useMemo(() => new Set(selectedIds), [selectedIds]);

  if (groups.length === 0) {
    return (
      <Placeholder
        icon={<Icon28CopyOutline width={56} height={56} />}
        title={t('dupEmptyTitle')}
      >
        {t('dupEmptyDesc')}
      </Placeholder>
    );
  }

  let runningIndex = 0;

  return (
    <Div>
      <div className="mp-dup-groups">
        {groups.map((group, gIdx) => (
          <section
            key={group.groupId}
            className={`mp-dup-group ${gIdx % 2 === 1 ? 'mp-dup-group--alt' : ''}`}
          >
            <div className="mp-dup-group-header">
              <Text weight="2">
                {t('dupGroupLabel')} #{gIdx + 1} ({group.photos.length})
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
        ))}
      </div>
    </Div>
  );
}
