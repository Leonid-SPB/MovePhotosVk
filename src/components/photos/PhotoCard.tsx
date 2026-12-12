import { memo, useEffect, useMemo, useRef, useState } from 'react';
import { Icon16SearchOutline, Icon28PictureOutline } from '@vkontakte/icons';
import { formatPhotoCardCaption, getThumbnailCandidateUrls } from '../../domain/photos';
import type { VkPhoto } from '../../domain/types';
import { useI18n } from '../../i18n';

const LONG_PRESS_MS = 450;
const LONG_PRESS_MOVE_TOLERANCE_PX = 10;
const MAX_TOOLTIP_LENGTH = 200;

interface PhotoCardProps {
  photo: VkPhoto;
  index: number;
  selected: boolean;
  locked: boolean;
  preferLargerThumb?: boolean;
  showDetails?: boolean;
  onToggleSelect: (photoId: number, index: number, shiftKey: boolean) => void;
  onZoom?: (photo: VkPhoto, index: number) => void;
  registerCardRef?: (photoId: number, el: HTMLDivElement | null) => void;
}

export const PhotoCard = memo(function PhotoCard({
  photo,
  index,
  selected,
  locked,
  preferLargerThumb = false,
  showDetails = false,
  onToggleSelect,
  onZoom,
  registerCardRef,
}: PhotoCardProps) {
  const { t } = useI18n();
  const [prevThumbKey, setPrevThumbKey] = useState(`${photo.id}:${preferLargerThumb ? 'L' : 'S'}`);
  const [candidateIdx, setCandidateIdx] = useState(0);
  const longPressTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const touchStartRef = useRef<{ x: number; y: number } | null>(null);
  const longPressTriggeredRef = useRef(false);

  const thumbKey = `${photo.id}:${preferLargerThumb ? 'L' : 'S'}`;
  if (thumbKey !== prevThumbKey) {
    setPrevThumbKey(thumbKey);
    setCandidateIdx(0);
  }

  useEffect(() => {
    return () => {
      if (longPressTimerRef.current) {
        clearTimeout(longPressTimerRef.current);
      }
    };
  }, []);

  const clearLongPress = () => {
    if (longPressTimerRef.current) {
      clearTimeout(longPressTimerRef.current);
      longPressTimerRef.current = null;
    }
    touchStartRef.current = null;
  };

  const candidateUrls = useMemo(
    () => getThumbnailCandidateUrls(photo, preferLargerThumb),
    [photo, preferLargerThumb],
  );
  const currentSrc = candidateUrls[candidateIdx];

  const cardCaption = useMemo(
    () => (showDetails ? formatPhotoCardCaption(photo) : null),
    [photo, showDetails],
  );

  const trimmedCaption = photo.text.trim();
  const captionSnippet = trimmedCaption
    ? trimmedCaption.length > MAX_TOOLTIP_LENGTH
      ? `${trimmedCaption.slice(0, MAX_TOOLTIP_LENGTH - 1).trimEnd()}…`
      : trimmedCaption
    : undefined;

  return (
    <div
      ref={(el) => registerCardRef?.(photo.id, el)}
      role="checkbox"
      aria-checked={selected}
      aria-label={`${t('selectPhotoLabel')} #${photo.id}`}
      tabIndex={0}
      data-photo-id={photo.id}
      title={captionSnippet}
      className={[
        'mp-photo-card',
        selected ? 'mp-photo-card--selected' : '',
        locked ? 'mp-photo-card--locked' : '',
        showDetails ? 'mp-photo-card--with-details' : '',
      ]
        .filter(Boolean)
        .join(' ')}
      onTouchStart={(e) => {
        if (locked || e.touches.length !== 1) return;
        const touch = e.touches[0];
        if (!touch) return;
        longPressTriggeredRef.current = false;
        touchStartRef.current = { x: touch.clientX, y: touch.clientY };
        clearLongPress();
        touchStartRef.current = { x: touch.clientX, y: touch.clientY };
        longPressTimerRef.current = setTimeout(() => {
          longPressTimerRef.current = null;
          longPressTriggeredRef.current = true;
          onToggleSelect(photo.id, index, true);
        }, LONG_PRESS_MS);
      }}
      onTouchMove={(e) => {
        const start = touchStartRef.current;
        const touch = e.touches[0];
        if (!start || !touch) return;
        const dx = Math.abs(touch.clientX - start.x);
        const dy = Math.abs(touch.clientY - start.y);
        if (dx > LONG_PRESS_MOVE_TOLERANCE_PX || dy > LONG_PRESS_MOVE_TOLERANCE_PX) {
          clearLongPress();
        }
      }}
      onTouchEnd={clearLongPress}
      onTouchCancel={clearLongPress}
      onClick={(e) => {
        if (longPressTriggeredRef.current) {
          longPressTriggeredRef.current = false;
          return;
        }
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
      <div className="mp-photo-thumb">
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

      {cardCaption && (
        <div className="mp-photo-details">
          <div
            className={
              cardCaption.isFallback
                ? 'mp-photo-details-title mp-photo-details-title--muted'
                : cardCaption.description
                  ? 'mp-photo-details-title mp-photo-details-title--single'
                  : 'mp-photo-details-title'
            }
          >
            {cardCaption.title}
          </div>
          {cardCaption.description && (
            <div className="mp-photo-details-desc">{cardCaption.description}</div>
          )}
        </div>
      )}
    </div>
  );
});
