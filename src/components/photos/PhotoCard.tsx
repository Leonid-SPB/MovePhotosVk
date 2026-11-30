import { memo, useState } from 'react';
import { Icon16SearchOutline } from '@vkontakte/icons';
import { getThumbnailUrl } from '../../domain/photos';
import type { VkPhoto } from '../../domain/types';
import { useI18n } from '../../i18n';

interface PhotoCardProps {
  photo: VkPhoto;
  index: number;
  selected: boolean;
  locked: boolean;
  onToggleSelect: (photoId: number, index: number, shiftKey: boolean) => void;
  onZoom?: (photo: VkPhoto, index: number) => void;
  registerCardRef?: (photoId: number, el: HTMLDivElement | null) => void;
}

const MAX_IMG_RETRIES = 2;

export const PhotoCard = memo(function PhotoCard({
  photo,
  index,
  selected,
  locked,
  onToggleSelect,
  onZoom,
  registerCardRef,
}: PhotoCardProps) {
  const { t } = useI18n();
  const [retryCount, setRetryCount] = useState(0);
  const [failed, setFailed] = useState(false);

  const baseSrc = getThumbnailUrl(photo);
  const imgSrc = failed
    ? './logo150.png'
    : retryCount > 0 && !baseSrc.startsWith('data:')
      ? `${baseSrc}${baseSrc.includes('?') ? '&' : '?'}mp_retry=${retryCount}`
      : baseSrc;

  const tooltip = photo.text ? photo.text.slice(0, 120) : undefined;

  return (
    <div
      ref={(el) => registerCardRef?.(photo.id, el)}
      role="checkbox"
      aria-checked={selected}
      aria-label={`${t('selectPhotoLabel')} #${photo.id}`}
      tabIndex={0}
      data-photo-id={photo.id}
      title={tooltip}
      className={[
        'mp-photo-card',
        selected ? 'mp-photo-card--selected' : '',
        locked ? 'mp-photo-card--locked' : '',
      ]
        .filter(Boolean)
        .join(' ')}
      onClick={(e) => {
        if (!locked) {
          onToggleSelect(photo.id, index, e.shiftKey);
        }
      }}
      onKeyDown={(e) => {
        if (!locked && (e.key === ' ' || e.key === 'Enter')) {
          e.preventDefault();
          onToggleSelect(photo.id, index, e.shiftKey);
        }
      }}
    >
      <img
        className="mp-photo-img"
        src={imgSrc}
        alt={tooltip ?? `Photo ${photo.id}`}
        loading="lazy"
        decoding="async"
        onError={() => {
          if (retryCount < MAX_IMG_RETRIES && !baseSrc.startsWith('data:')) {
            setRetryCount((c) => c + 1);
          } else {
            setFailed(true);
          }
        }}
      />

      <span className="mp-photo-likes">❤ {photo.likes.count}</span>

      {onZoom && (
        <button
          type="button"
          className="mp-photo-zoom-btn"
          aria-label={t('zoomPhotoLabel')}
          title={t('zoomPhotoLabel')}
          onClick={(e) => {
            e.stopPropagation();
            onZoom(photo, index);
          }}
        >
          <Icon16SearchOutline />
        </button>
      )}

      <span className="mp-photo-check" aria-hidden="true">
        {selected ? '✓' : ''}
      </span>
    </div>
  );
});
