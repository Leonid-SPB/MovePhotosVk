import { useEffect, useMemo, useState } from 'react';
import Lightbox from 'yet-another-react-lightbox';
import Slideshow from 'yet-another-react-lightbox/plugins/slideshow';
import Zoom from 'yet-another-react-lightbox/plugins/zoom';
import 'yet-another-react-lightbox/styles.css';
import {
  formatPhotoDate,
  getFullImageUrl,
  getMaxResolution,
  NO_PREVIEW_SVG_DATA_URL,
} from '../../domain/photos';
import type { VkPhoto } from '../../domain/types';
import { useI18n } from '../../i18n';

interface PhotoLightboxProps {
  open: boolean;
  index: number;
  photos: VkPhoto[];
  selectedIds: number[];
  allSelected: boolean;
  albumTitleMap: Record<number, string>;
  onClose: () => void;
  onToggleSelect: (photoId: number, index: number) => void;
  onOpenOriginalLink: (url: string) => void;
}

export function PhotoLightbox({
  open,
  index,
  photos,
  selectedIds,
  allSelected,
  albumTitleMap,
  onClose,
  onToggleSelect,
  onOpenOriginalLink,
}: PhotoLightboxProps) {
  const { t } = useI18n();
  const [currentIdx, setCurrentIdx] = useState(index);

  useEffect(() => {
    setCurrentIdx(index);
  }, [index, open]);

  const selectedSet = useMemo(() => new Set(selectedIds), [selectedIds]);
  const activePhoto = photos[currentIdx] ?? null;
  const isSelected = activePhoto ? allSelected || selectedSet.has(activePhoto.id) : false;

  // Space hotkey toggles selection of the active photo (Highslide parity)
  useEffect(() => {
    if (!open || !activePhoto || allSelected) return;

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.code === 'Space' || e.key === ' ') {
        e.preventDefault();
        e.stopPropagation();
        onToggleSelect(activePhoto.id, currentIdx);
      }
    };

    window.addEventListener('keydown', handleKeyDown, true);
    return () => {
      window.removeEventListener('keydown', handleKeyDown, true);
    };
  }, [open, activePhoto, currentIdx, allSelected, onToggleSelect]);

  const slides = useMemo(
    () =>
      photos.map((photo, slideIdx) => {
        const res = getMaxResolution(photo);
        return {
          src: getFullImageUrl(photo) || NO_PREVIEW_SVG_DATA_URL,
          alt: photo.text || `Photo #${photo.id}`,
          width: res.width || undefined,
          height: res.height || undefined,
          photo,
          slideIdx,
        };
      }),
    [photos],
  );

  if (!open || photos.length === 0) {
    return null;
  }

  return (
    <Lightbox
      className="mp-lightbox"
      open={open}
      close={onClose}
      index={index}
      slides={slides}
      plugins={[Zoom, Slideshow]}
      zoom={{ maxZoomPixelRatio: 3, scrollToZoom: true }}
      slideshow={{ delay: 5000 }}
      carousel={{ finite: true }}
      controller={{ closeOnBackdropClick: true }}
      labels={{
        Previous: t('lightboxPrev'),
        Next: t('lightboxNext'),
        Close: t('close'),
        Play: t('lightboxPlay'),
        Pause: t('lightboxPause'),
        'Zoom in': t('lightboxZoomIn'),
        'Zoom out': t('lightboxZoomOut'),
      }}
      on={{
        view: ({ index: nextIdx }) => setCurrentIdx(nextIdx),
      }}
      toolbar={{
        buttons: [
          activePhoto ? (
            <button
              key="mp-select-toggle"
              type="button"
              className={`mp-lightbox-select-btn ${isSelected ? 'mp-lightbox-select-btn--selected' : ''}`}
              aria-pressed={isSelected}
              disabled={allSelected}
              title={t('lightboxSpaceHint')}
              onClick={() => onToggleSelect(activePhoto.id, currentIdx)}
            >
              {isSelected ? `✓ ${t('lightboxSelected')}` : t('lightboxSelect')}
            </button>
          ) : null,
          'slideshow',
          'close',
        ],
      }}
      render={{
        slideFooter: ({ slide }) => {
          const typedSlide = slide as (typeof slides)[number];
          const photo = typedSlide.photo;
          const slideIdx = typedSlide.slideIdx;
          if (!photo) return null;
          const albumName = albumTitleMap[photo.album_id] ?? '';
          const maxRes = getMaxResolution(photo);
          const originalUrl = `https://vk.ru/photo${photo.owner_id}_${photo.id}`;
          return (
            <div className="mp-lightbox-footer">
              <div className="mp-lightbox-meta-row">
                <span>
                  {t('lightboxPhotoCounter')} {slideIdx + 1} / {photos.length} · ❤{' '}
                  {photo.likes.count} · 💬 {photo.comments.count} · 📢{' '}
                  {photo.reposts.count}
                </span>
                <button
                  type="button"
                  className="mp-lightbox-orig-link"
                  title={t('lightboxOpenOriginal')}
                  onClick={() => onOpenOriginalLink(originalUrl)}
                >
                  {t('lightboxOpenOriginal')}
                </button>
              </div>
              <div className="mp-lightbox-meta-sub">
                {albumName ? <span>{t('lightboxAlbum')}: {albumName} · </span> : null}
                <span>{formatPhotoDate(photo.date)}</span>
                {maxRes.width > 0 ? <span> · {maxRes.width}×{maxRes.height}</span> : null}
              </div>
              {photo.text ? (
                <div className="mp-lightbox-caption">{photo.text}</div>
              ) : null}
            </div>
          );
        },
      }}
    />
  );
}
