import { useEffect, useState } from 'react';
import {
  Button,
  CustomSelect,
  Div,
  FormItem,
  Group,
  Header,
  Input,
  ModalPage,
  ModalPageHeader,
  PanelHeaderButton,
  SimpleCell,
  Switch,
} from '@vkontakte/vkui';
import { Icon24Cancel } from '@vkontakte/icons';
import type { FilterCriteria, SortRule, VkAlbum } from '../../domain/types';
import { useI18n } from '../../i18n';
import { DEFAULT_FILTERS } from '../../storage/preferencesStore';

export const FILTER_SORT_MODAL_ID = 'filter-sort-modal';

interface FilterSortModalProps {
  id: string;
  sortRule: SortRule;
  reverseOrder: boolean;
  filters: FilterCriteria;
  isDuplicatesView: boolean;
  compact?: boolean;
  albums?: VkAlbum[];
  onClose: () => void;
  onApply: (next: {
    sortRule: SortRule;
    reverseOrder: boolean;
    filters: FilterCriteria;
  }) => void;
  onReshuffle: () => void;
}

export function FilterSortModal({
  id,
  sortRule,
  reverseOrder,
  filters,
  isDuplicatesView,
  compact = false,
  albums = [],
  onClose,
  onApply,
  onReshuffle,
}: FilterSortModalProps) {
  const { t } = useI18n();
  const minLikesLabel = compact ? t('filterMinLikesLabelShort') : t('filterMinLikesLabel');
  const minCommentsLabel = compact ? t('filterMinCommentsLabelShort') : t('filterMinCommentsLabel');

  const [draftSort, setDraftSort] = useState<SortRule>(sortRule);
  const [draftReverse, setDraftReverse] = useState<boolean>(reverseOrder);
  const [draftText, setDraftText] = useState<string>(filters.textQuery);
  const [draftDateFrom, setDraftDateFrom] = useState<string>(filters.dateFrom ?? '');
  const [draftDateTo, setDraftDateTo] = useState<string>(filters.dateTo ?? '');
  const [draftMinLikes, setDraftMinLikes] = useState<string>(
    filters.minLikes !== null ? String(filters.minLikes) : '',
  );
  const [draftMinComments, setDraftMinComments] = useState<string>(
    filters.minComments !== null ? String(filters.minComments) : '',
  );
  const [draftDupAlbumId, setDraftDupAlbumId] = useState<string>(
    filters.duplicateAlbumId !== null ? String(filters.duplicateAlbumId) : '',
  );

  useEffect(() => {
    setDraftSort(sortRule);
    setDraftReverse(reverseOrder);
    setDraftText(filters.textQuery);
    setDraftDateFrom(filters.dateFrom ?? '');
    setDraftDateTo(filters.dateTo ?? '');
    setDraftMinLikes(filters.minLikes !== null ? String(filters.minLikes) : '');
    setDraftMinComments(filters.minComments !== null ? String(filters.minComments) : '');
    setDraftDupAlbumId(
      filters.duplicateAlbumId !== null ? String(filters.duplicateAlbumId) : '',
    );
  }, [sortRule, reverseOrder, filters]);

  const parseOptionalNonNegInt = (val: string): number | null => {
    const trimmed = val.trim();
    if (!trimmed) return null;
    const num = Number.parseInt(trimmed, 10);
    return Number.isSafeInteger(num) && num >= 0 ? num : null;
  };

  const handleApply = () => {
    const parsedDupAlbum = draftDupAlbumId ? Number.parseInt(draftDupAlbumId, 10) : null;
    onApply({
      sortRule: draftSort,
      reverseOrder: draftReverse,
      filters: {
        ...filters,
        textQuery: draftText.trim(),
        dateFrom: draftDateFrom || null,
        dateTo: draftDateTo || null,
        minLikes: parseOptionalNonNegInt(draftMinLikes),
        minComments: parseOptionalNonNegInt(draftMinComments),
        duplicateAlbumId:
          parsedDupAlbum !== null && Number.isSafeInteger(parsedDupAlbum)
            ? parsedDupAlbum
            : null,
      },
    });
    onClose();
  };

  const handleResetFilters = () => {
    setDraftSort('byOrder');
    setDraftReverse(false);
    setDraftText('');
    setDraftDateFrom('');
    setDraftDateTo('');
    setDraftMinLikes('');
    setDraftMinComments('');
    setDraftDupAlbumId('');
    onApply({
      sortRule: 'byOrder',
      reverseOrder: false,
      filters: { ...DEFAULT_FILTERS },
    });
    onClose();
  };

  return (
    <ModalPage
      id={id}
      dynamicContentHeight
      hideCloseButton
      onClose={onClose}
      header={
        <ModalPageHeader
          after={
            <PanelHeaderButton aria-label={t('close')} title={t('close')} onClick={onClose}>
              <Icon24Cancel />
            </PanelHeaderButton>
          }
        >
          <span className="mp-modal-title">{t('filterSortTitle')}</span>
        </ModalPageHeader>
      }
    >
      {!isDuplicatesView && (
        <Group header={<Header>{t('sortSectionTitle')}</Header>}>
          <FormItem top={t('sortRuleLabel')}>
            <CustomSelect
              key={`sort-${t('sortByOrder')}`}
              slotProps={{
                select: { id: 'mp-sort-rule-select', name: 'sortRule' },
                input: { id: 'mp-sort-rule-input', 'aria-label': t('sortRuleLabel') },
              }}
              options={[
                { value: 'byOrder', label: t('sortByOrder') },
                { value: 'byDate', label: t('sortByDate') },
                { value: 'byLikes', label: t('sortByLikes') },
                { value: 'byCommentsCnt', label: t('sortByComments') },
                { value: 'byRandom', label: t('sortByRandom') },
              ]}
              value={draftSort}
              onChange={(e) => setDraftSort(e.target.value as SortRule)}
            />
          </FormItem>

          <SimpleCell
            Component="label"
            after={
              <Switch
                slotProps={{ input: { 'aria-label': t('reverseOrderLabel') } }}
                checked={draftReverse}
                onChange={(e) => setDraftReverse(e.target.checked)}
              />
            }
          >
            {t('reverseOrderLabel')}
          </SimpleCell>

          {draftSort === 'byRandom' && (
            <Div>
              <Button
                size="s"
                mode="secondary"
                onClick={() => {
                  onReshuffle();
                  onClose();
                }}
              >
                {t('reshuffleBtn')}
              </Button>
            </Div>
          )}
        </Group>
      )}

      <Group header={<Header>{t('filterSectionTitle')}</Header>}>
        {isDuplicatesView && albums.length > 0 && (
          <FormItem top={t('filterDupAlbumLabel')}>
            <CustomSelect
              key={`dup-album-${t('filterDupAlbumAll')}`}
              slotProps={{
                select: { id: 'mp-dup-album-select', name: 'dupAlbumId' },
                input: { id: 'mp-dup-album-input', 'aria-label': t('filterDupAlbumLabel') },
              }}
              options={[
                { value: '', label: t('filterDupAlbumAll') },
                ...albums.map((album) => ({ value: String(album.id), label: album.title })),
              ]}
              value={draftDupAlbumId}
              onChange={(e) => setDraftDupAlbumId(e.target.value)}
            />
          </FormItem>
        )}

        <FormItem top={t('filterTextLabel')}>
          <Input
            slotProps={{ input: { 'aria-label': t('filterTextLabel') } }}
            placeholder={t('filterTextPlaceholder')}
            value={draftText}
            onChange={(e) => setDraftText(e.target.value)}
          />
        </FormItem>

        <Div className="mp-filter-rows">
          <div className="mp-filter-pair-grid">
            <FormItem top={t('filterDateFromLabel')} noPadding>
              <Input
                type="date"
                slotProps={{ input: { 'aria-label': t('filterDateFromLabel') } }}
                value={draftDateFrom}
                onChange={(e) => setDraftDateFrom(e.target.value)}
              />
            </FormItem>
            <FormItem top={t('filterDateToLabel')} noPadding>
              <Input
                type="date"
                slotProps={{ input: { 'aria-label': t('filterDateToLabel') } }}
                value={draftDateTo}
                onChange={(e) => setDraftDateTo(e.target.value)}
              />
            </FormItem>
          </div>

          <div className="mp-filter-pair-grid">
            <FormItem top={minLikesLabel} noPadding>
              <Input
                type="number"
                inputMode="numeric"
                min={0}
                placeholder="0"
                slotProps={{ input: { 'aria-label': minLikesLabel } }}
                value={draftMinLikes}
                onChange={(e) => setDraftMinLikes(e.target.value)}
              />
            </FormItem>
            <FormItem top={minCommentsLabel} noPadding>
              <Input
                type="number"
                inputMode="numeric"
                min={0}
                placeholder="0"
                slotProps={{ input: { 'aria-label': minCommentsLabel } }}
                value={draftMinComments}
                onChange={(e) => setDraftMinComments(e.target.value)}
              />
            </FormItem>
          </div>
        </Div>

        <Div>
          <div className="mp-toolbar-group">
            <Button size="m" onClick={handleApply}>
              {t('apply')}
            </Button>
            <Button size="m" mode="secondary" onClick={handleResetFilters}>
              {t('filterResetBtn')}
            </Button>
          </div>
        </Div>
      </Group>
    </ModalPage>
  );
}
