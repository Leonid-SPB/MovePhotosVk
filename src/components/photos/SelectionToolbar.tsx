import { Button, Counter, Footnote } from '@vkontakte/vkui';
import { Icon20FilterOutline } from '@vkontakte/icons';
import { useI18n } from '../../i18n';

interface SelectionToolbarProps {
  pageTotal: number;
  allSelected: boolean;
  isDuplicatesView: boolean;
  activeFiltersCount?: number;
  hasCustomSort?: boolean;
  compact?: boolean;
  disabled: boolean;
  onToggleAll: () => void;
  onTogglePage: () => void;
  onToggleVisible: () => void;
  onInvertSelection: () => void;
  onOpenFilterSort?: () => void;
}

export function SelectionToolbar({
  pageTotal,
  allSelected,
  isDuplicatesView,
  activeFiltersCount = 0,
  hasCustomSort = false,
  compact = false,
  disabled,
  onToggleAll,
  onTogglePage,
  onToggleVisible,
  onInvertSelection,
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

        <Button
          size="s"
          mode="secondary"
          title={t('tooltipInvertSelection')}
          disabled={disabled || pageTotal === 0}
          onClick={onInvertSelection}
        >
          {compact ? t('invertSelectionShort') : t('invertSelection')}
        </Button>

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
