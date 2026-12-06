import { Button, Counter, Footnote, Text } from '@vkontakte/vkui';
import { Icon20FilterOutline } from '@vkontakte/icons';
import { useI18n } from '../../i18n';

interface SelectionToolbarProps {
  pageTotal: number;
  totalAlbumCount: number;
  selectedCount: number;
  allSelected: boolean;
  isDuplicatesView: boolean;
  activeFiltersCount?: number;
  hasCustomSort?: boolean;
  compact?: boolean;
  disabled: boolean;
  onToggleAll: () => void;
  onTogglePage: () => void;
  onToggleVisible: () => void;
  onClearSelection: () => void;
  onOpenFilterSort?: () => void;
}

export function SelectionToolbar({
  pageTotal,
  totalAlbumCount,
  selectedCount,
  allSelected,
  isDuplicatesView,
  activeFiltersCount = 0,
  hasCustomSort = false,
  compact = false,
  disabled,
  onToggleAll,
  onTogglePage,
  onToggleVisible,
  onClearSelection,
  onOpenFilterSort,
}: SelectionToolbarProps) {
  const { t } = useI18n();

  const filterBadgeCount = activeFiltersCount + (hasCustomSort ? 1 : 0);

  return (
    <div className="mp-toolbar-row mp-selection-toolbar">
      <div className={compact ? 'mp-toolbar-group mp-toolbar-group--compact' : 'mp-toolbar-group'}>
        <Button
          size="s"
          mode={allSelected ? 'primary' : 'secondary'}
          title={t('tooltipSelectAll')}
          disabled={disabled || pageTotal === 0}
          onClick={onToggleAll}
        >
          {t('selectAll')}
        </Button>

        {!isDuplicatesView && (
          <>
            <Button
              size="s"
              mode="secondary"
              title={t('tooltipSelectPage')}
              disabled={disabled || pageTotal === 0}
              onClick={onTogglePage}
            >
              {compact ? t('selectPageShort') : t('selectPage')}
            </Button>
            <Button
              size="s"
              mode="secondary"
              title={t('tooltipSelectVisible')}
              disabled={disabled || pageTotal === 0}
              onClick={onToggleVisible}
            >
              {compact ? t('selectVisibleShort') : t('selectVisible')}
            </Button>
          </>
        )}

        {(selectedCount > 0 || allSelected) && (
          <Button
            size="s"
            mode="outline"
            title={t('tooltipClearSelection')}
            disabled={disabled}
            onClick={onClearSelection}
          >
            {t('clearSelection')}
          </Button>
        )}

        <Text
          weight="2"
          title={t('tooltipSelectedCounter')}
          className="mp-selected-counter"
        >
          {compact ? t('selectedCounterShort') : t('selectedCounter')}:{' '}
          {allSelected
            ? `${t('allAlbumSelectedLabel')} (${totalAlbumCount})`
            : isDuplicatesView
              ? compact
                ? `${selectedCount}/${totalAlbumCount}`
                : `${selectedCount} / ${totalAlbumCount}`
              : compact
                ? `${selectedCount}/${pageTotal}`
                : `${selectedCount} / ${pageTotal}`}
        </Text>

        <Footnote className="mp-desktop-only-hint">{t('shiftClickHint')}</Footnote>
      </div>

      {onOpenFilterSort && (
        <div className="mp-toolbar-group mp-selection-toolbar-right">
          <Button
            size="s"
            mode={filterBadgeCount > 0 ? 'primary' : 'secondary'}
            title={t('tooltipFilterSort')}
            before={<Icon20FilterOutline />}
            after={
              filterBadgeCount > 0 ? (
                <Counter size="s" mode="contrast">
                  {filterBadgeCount}
                </Counter>
              ) : undefined
            }
            disabled={disabled || allSelected}
            onClick={onOpenFilterSort}
          >
            {t('filterSortBtn')}
          </Button>
        </div>
      )}
    </div>
  );
}
