import { Button, Footnote, Text } from '@vkontakte/vkui';
import { useI18n } from '../../i18n';

interface SelectionToolbarProps {
  pageTotal: number;
  totalAlbumCount: number;
  selectedCount: number;
  allSelected: boolean;
  isDuplicatesView: boolean;
  disabled: boolean;
  onToggleAll: () => void;
  onTogglePage: () => void;
  onToggleVisible: () => void;
  onClearSelection: () => void;
}

export function SelectionToolbar({
  pageTotal,
  totalAlbumCount,
  selectedCount,
  allSelected,
  isDuplicatesView,
  disabled,
  onToggleAll,
  onTogglePage,
  onToggleVisible,
  onClearSelection,
}: SelectionToolbarProps) {
  const { t } = useI18n();

  return (
    <div className="mp-toolbar-row mp-selection-toolbar">
      <div className="mp-toolbar-group">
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
              {t('selectPage')}
            </Button>
            <Button
              size="s"
              mode="secondary"
              title={t('tooltipSelectVisible')}
              disabled={disabled || pageTotal === 0}
              onClick={onToggleVisible}
            >
              {t('selectVisible')}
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
          {t('selectedCounter')}:{' '}
          {allSelected
            ? `${t('allAlbumSelectedLabel')} (${totalAlbumCount})`
            : isDuplicatesView
              ? `${selectedCount} / ${totalAlbumCount}`
              : `${selectedCount} / ${pageTotal}`}
        </Text>
      </div>

      <Footnote className="mp-desktop-only-hint">{t('shiftClickHint')}</Footnote>
    </div>
  );
}
