import { memo, useCallback, useEffect, useMemo, useRef } from 'react';
import { Button, Div, Placeholder, Spinner, Text } from '@vkontakte/vkui';
import { Icon28PictureOutline } from '@vkontakte/icons';
import { groupPhotosByDay } from '../../domain/photos';
import type { SortRule, VkPhoto } from '../../domain/types';
import { useI18n } from '../../i18n';
import type { LoadingProgress } from '../../store/useWorkspaceStore';
import { PhotoCard } from './PhotoCard';

interface PhotoGridProps {
  photos: VkPhoto[];
  selectedIds: number[];
  allSelected: boolean;
  sortRule: SortRule;
  hasSourceAlbum: boolean;
  loading: boolean;
  loadingProgress: LoadingProgress | null;
  thumbnailScale?: number;
  showPhotoDetails?: boolean;
  stickyLoader?: boolean;
  bottomInset?: number;
  onCancelLoad?: () => void;
  onToggleSelect: (photoId: number, index: number, shiftKey: boolean) => void;
  onZoom?: (photo: VkPhoto, index: number) => void;
  onVisibleIdsChange?: (visibleIds: number[]) => void;
}

export const PhotoGrid = memo(function PhotoGrid({
  photos,
  selectedIds,
  allSelected,
  sortRule,
  hasSourceAlbum,
  loading,
  loadingProgress,
  thumbnailScale = 100,
  showPhotoDetails = false,
  stickyLoader = false,
  bottomInset = 58,
  onCancelLoad,
  onToggleSelect,
  onZoom,
  onVisibleIdsChange,
}: PhotoGridProps) {
  const { t } = useI18n();
  const selectedSet = useMemo(() => new Set(selectedIds), [selectedIds]);
  const preferLargerThumb = thumbnailScale >= 130;
  const isCompactThumbs = thumbnailScale <= 75;
  const gridWrapClassName = isCompactThumbs
    ? 'mp-photo-grid-wrap mp-photo-grid-wrap--compact'
    : 'mp-photo-grid-wrap';
  const gridWrapStyle = {
    ['--mp-thumb-scale' as string]: String(thumbnailScale / 100),
  };

  const cardElementsRef = useRef<Map<number, HTMLDivElement>>(new Map());
  const visibleIdsSetRef = useRef<Set<number>>(new Set());
  const observerRef = useRef<IntersectionObserver | null>(null);

  useEffect(() => {
    if (typeof IntersectionObserver === 'undefined' || !onVisibleIdsChange) {
      return;
    }

    const visibleSet = visibleIdsSetRef.current;
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          const idAttr = (entry.target as HTMLElement).dataset.photoId;
          const id = idAttr ? Number(idAttr) : NaN;
          if (!Number.isFinite(id)) continue;
          if (entry.isIntersecting) {
            visibleSet.add(id);
          } else {
            visibleSet.delete(id);
          }
        }
        onVisibleIdsChange(Array.from(visibleSet));
      },
      {
        rootMargin: `-122px 0px -${Math.max(58, Math.round(bottomInset))}px 0px`,
        threshold: 0.25,
      },
    );

    observerRef.current = observer;
    for (const el of cardElementsRef.current.values()) {
      observer.observe(el);
    }

    return () => {
      observer.disconnect();
      observerRef.current = null;
      visibleSet.clear();
    };
  }, [onVisibleIdsChange, photos, bottomInset]);

  const registerCardRef = useCallback((photoId: number, el: HTMLDivElement | null) => {
    const prev = cardElementsRef.current.get(photoId);
    if (prev && observerRef.current) {
      observerRef.current.unobserve(prev);
    }
    if (el) {
      cardElementsRef.current.set(photoId, el);
      observerRef.current?.observe(el);
    } else {
      cardElementsRef.current.delete(photoId);
      visibleIdsSetRef.current.delete(photoId);
    }
  }, []);

  if (loading) {
    return (
      <div
        className={
          stickyLoader
            ? 'mp-gallery-placeholder mp-gallery-placeholder--sticky'
            : 'mp-gallery-placeholder'
        }
      >
        <Div style={{ textAlign: 'center', padding: '48px 16px' }}>
          <Spinner size="l" />
          <Text style={{ marginTop: 12 }}>
            {t('loadingPhotos')}
            {loadingProgress && loadingProgress.total > 0
              ? ` (${loadingProgress.loaded} / ${loadingProgress.total})`
              : ''}
          </Text>
          {onCancelLoad && (
            <Button
              size="s"
              mode="secondary"
              style={{ marginTop: 12 }}
              onClick={onCancelLoad}
            >
              {t('cancel')}
            </Button>
          )}
        </Div>
      </div>
    );
  }

  if (!hasSourceAlbum) {
    return (
      <div className="mp-gallery-placeholder">
        <Placeholder
          icon={<Icon28PictureOutline width={56} height={56} />}
          title={t('emptyNoAlbumTitle')}
        >
          {t('emptyNoAlbumDesc')}
        </Placeholder>
      </div>
    );
  }

  if (photos.length === 0) {
    return (
      <div className="mp-gallery-placeholder">
        <Placeholder
          icon={<Icon28PictureOutline width={56} height={56} />}
          title={t('emptyAlbumTitle')}
        >
          {t('emptyAlbumDesc')}
        </Placeholder>
      </div>
    );
  }

  if (sortRule === 'byDate') {
    const dayGroups = groupPhotosByDay(photos);
    let runningIndex = 0;

    return (
      <Div className={gridWrapClassName} style={gridWrapStyle}>
        {dayGroups.map((group) => (
          <section key={group.day} aria-label={group.day}>
            <div className="mp-date-divider">
              <span>{group.day}</span>
              <span>{group.photos.length}</span>
            </div>
            <div className="mp-photo-grid">
              {group.photos.map((photo) => {
                const idx = runningIndex++;
                return (
                  <PhotoCard
                    key={photo.id}
                    photo={photo}
                    index={idx}
                    selected={allSelected || selectedSet.has(photo.id)}
                    locked={allSelected}
                    preferLargerThumb={preferLargerThumb}
                    showDetails={showPhotoDetails}
                    onToggleSelect={onToggleSelect}
                    onZoom={onZoom}
                    registerCardRef={registerCardRef}
                  />
                );
              })}
            </div>
          </section>
        ))}
      </Div>
    );
  }

  return (
    <Div className={gridWrapClassName} style={gridWrapStyle}>
      <div className="mp-photo-grid">
        {photos.map((photo, index) => (
          <PhotoCard
            key={photo.id}
            photo={photo}
            index={index}
            selected={allSelected || selectedSet.has(photo.id)}
            locked={allSelected}
            preferLargerThumb={preferLargerThumb}
            showDetails={showPhotoDetails}
            onToggleSelect={onToggleSelect}
            onZoom={onZoom}
            registerCardRef={registerCardRef}
          />
        ))}
      </div>
    </Div>
  );
});
