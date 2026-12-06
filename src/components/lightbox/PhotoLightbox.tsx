import { useEffect, useMemo, useState } from 'react';
import Lightbox from 'yet-another-react-lightbox';
import Slideshow from 'yet-another-react-lightbox/plugins/slideshow';
import Zoom from 'yet-another-react-lightbox/plugins/zoom';
import 'yet-another-react-lightbox/styles.css';
import {
  formatPhotoDate,
  getFullCandidateUrls,
  getMaxResolution,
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

interface LightboxUnavailableCardProps {
  photo: VkPhoto | null;
  title: string;
  description: string;
  openOriginalLabel: string;
  onOpenOriginalLink: (url: string) => void;
}

function LightboxUnavailableCard({
  photo,
  title,
  description,
  openOriginalLabel,
  onOpenOriginalLink,
}: LightboxUnavailableCardProps) {
  const originalUrl = photo ? `https://vk.ru/photo${photo.owner_id}_${photo.id}` : null;

  return (
    <div className="mp-lightbox-unavailable" role="img" aria-label={title}>
      <svg
        className="mp-lightbox-unavailable-art"
        viewBox="0 0 120 96"
        width="120"
        height="96"
        aria-hidden="true"
      >
        <defs>
          <linearGradient id="mp-unavail-bg" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="rgba(122, 156, 214, 0.24)" />
            <stop offset="100%" stopColor="rgba(64, 80, 112, 0.14)" />
          </linearGradient>
          <linearGradient id="mp-unavail-stroke" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="rgba(196, 214, 245, 0.72)" />
            <stop offset="100%" stopColor="rgba(130, 152, 188, 0.42)" />
          </linearGradient>
        </defs>
        <rect
          x="10"
          y="10"
          width="100"
          height="76"
          rx="14"
          fill="url(#mp-unavail-bg)"
          stroke="url(#mp-unavail-stroke)"
          strokeWidth="2.2"
        />
        <circle cx="40" cy="34" r="7" fill="rgba(196, 214, 245, 0.42)" />
        <path
          d="M22 72 L46 48 L62 63 L76 49 L98 72"
          fill="none"
          stroke="rgba(196, 214, 245, 0.45)"
          strokeWidth="3"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <line
          x1="22"
          y1="20"
          x2="98"
          y2="76"
          stroke="rgba(235, 118, 118, 0.85)"
          strokeWidth="3.2"
          strokeLinecap="round"
        />
      </svg>

      <div className="mp-lightbox-unavailable-title">{title}</div>
      <div className="mp-lightbox-unavailable-desc">{description}</div>
      {photo && <div className="mp-lightbox-unavailable-id">#{photo.id}</div>}
      {originalUrl && (
        <button
          type="button"
          className="mp-lightbox-unavailable-btn"
          onClick={(e) => {
            e.stopPropagation();
            onOpenOriginalLink(originalUrl);
          }}
        >
          {openOriginalLabel}
        </button>
      )}
    </div>
  );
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
        const candidates = getFullCandidateUrls(photo);
        return {
          src: candidates[0] ?? '',
          alt: photo.text || `Photo #${photo.id}`,
          width: res.width || undefined,
          height: res.height || undefined,
          unavailable: candidates.length === 0,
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
          'zoom',
          'slideshow',
          'close',
        ],
      }}
      render={{
        slide: ({ slide }) => {
          const typedSlide = slide as (typeof slides)[number];
          if (!typedSlide.unavailable) {
            return undefined;
          }
          return (
            <LightboxUnavailableCard
              photo={typedSlide.photo}
              title={t('photoPreviewUnavailable')}
              description={t('lightboxUnavailableDesc')}
              openOriginalLabel={t('lightboxOpenOriginal')}
              onOpenOriginalLink={onOpenOriginalLink}
            />
          );
        },
        iconError: () => (
          <LightboxUnavailableCard
            photo={activePhoto}
            title={t('photoPreviewUnavailable')}
            description={t('lightboxUnavailableDesc')}
            openOriginalLabel={t('lightboxOpenOriginal')}
            onOpenOriginalLink={onOpenOriginalLink}
          />
        ),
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
