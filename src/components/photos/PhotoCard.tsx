import { memo, useMemo, useState } from 'react';
import { Icon16SearchOutline, Icon28PictureOutline } from '@vkontakte/icons';
import { getThumbnailCandidateUrls } from '../../domain/photos';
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
  const [prevPhotoId, setPrevPhotoId] = useState(photo.id);
  const [candidateIdx, setCandidateIdx] = useState(0);

  if (photo.id !== prevPhotoId) {
    setPrevPhotoId(photo.id);
    setCandidateIdx(0);
  }

  const candidateUrls = useMemo(() => getThumbnailCandidateUrls(photo), [photo]);
  const currentSrc = candidateUrls[candidateIdx];

  const captionSnippet = photo.text ? photo.text.slice(0, 120) : undefined;
  const tooltip = captionSnippet ?? t('photoCardHint');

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
      {currentSrc ? (
        <img
          className="mp-photo-img"
          src={currentSrc}
          alt={captionSnippet ?? `Photo ${photo.id}`}
          loading="lazy"
          decoding="async"
          onError={() => {
            setCandidateIdx((idx) => idx + 1);
          }}
        />
      ) : (
        <div className="mp-photo-fallback" role="img" aria-label={t('photoPreviewUnavailable')}>
          <Icon28PictureOutline width={32} height={32} className="mp-photo-fallback-icon" />
          <span className="mp-photo-fallback-label">{t('photoPreviewUnavailable')}</span>
          <span className="mp-photo-fallback-id">#{photo.id}</span>
        </div>
      )}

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
