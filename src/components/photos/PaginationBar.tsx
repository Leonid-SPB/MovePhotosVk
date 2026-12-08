import { useEffect, useRef, useState } from 'react';
import { Button, CustomSelect, IconButton, Text } from '@vkontakte/vkui';
import {
  Icon20ChevronLeftOutline,
  Icon20ChevronRightOutline,
  Icon20RefreshOutline,
} from '@vkontakte/icons';
import { useI18n } from '../../i18n';

interface PaginationBarProps {
  currentPage: number;
  pagesCount: number;
  dirtyPage: boolean;
  disabled: boolean;
  canRefresh?: boolean;
  compact?: boolean;
  onGoToPage: (pageIndex: number) => void;
  onRefreshPage: () => void;
}

const HOLD_INITIAL_DELAY_MS = 600;
const HOLD_REPEAT_MS = 220;
const HOLD_COMMIT_DEBOUNCE_MS = 350;

export function PaginationBar({
  currentPage,
  pagesCount,
  dirtyPage,
  disabled,
  canRefresh = true,
  compact = false,
  onGoToPage,
  onRefreshPage,
}: PaginationBarProps) {
  const { t } = useI18n();
  const [previewPage, setPreviewPage] = useState<number | null>(null);

  const holdTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const commitTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const previewRef = useRef<number>(currentPage);

  useEffect(() => {
    previewRef.current = currentPage;
    setPreviewPage(null);
  }, [currentPage, pagesCount]);

  useEffect(() => {
    return () => {
      if (holdTimerRef.current) clearTimeout(holdTimerRef.current);
      if (commitTimerRef.current) clearTimeout(commitTimerRef.current);
    };
  }, []);

  const displayedPage = previewPage ?? currentPage;

  const stopHoldAndCommit = () => {
    if (holdTimerRef.current) {
      clearTimeout(holdTimerRef.current);
      holdTimerRef.current = null;
    }
    if (previewRef.current !== currentPage) {
      const target = previewRef.current;
      if (commitTimerRef.current) clearTimeout(commitTimerRef.current);
      commitTimerRef.current = setTimeout(() => {
        commitTimerRef.current = null;
        onGoToPage(target);
      }, HOLD_COMMIT_DEBOUNCE_MS);
    }
  };

  const stepPage = (delta: number): boolean => {
    const next = previewRef.current + delta;
    if (next < 0 || next >= pagesCount) return false;
    previewRef.current = next;
    setPreviewPage(next);
    return true;
  };

  const startHold = (delta: number) => {
    if (disabled || pagesCount <= 1) return;
    if (commitTimerRef.current) {
      clearTimeout(commitTimerRef.current);
      commitTimerRef.current = null;
    }
    if (!stepPage(delta)) return;

    const repeat = () => {
      if (stepPage(delta)) {
        holdTimerRef.current = setTimeout(repeat, HOLD_REPEAT_MS);
      } else {
        holdTimerRef.current = null;
      }
    };

    holdTimerRef.current = setTimeout(repeat, HOLD_INITIAL_DELAY_MS);
  };

  const hasPages = pagesCount > 0;
  const pageOptions = hasPages
    ? Array.from({ length: pagesCount }, (_, idx) => ({
        value: String(idx),
        label: `${idx + 1} / ${pagesCount}`,
      }))
    : [{ value: '0', label: '0 / 0' }];

  return (
    <div
      className={compact ? 'mp-toolbar-group mp-toolbar-group--compact' : 'mp-toolbar-group'}
      aria-label={t('pageLabel')}
    >
      <Text weight="2">{compact ? t('pageLabelShort') : t('pageLabel')}:</Text>
      <IconButton
        className="mp-page-nav-btn"
        aria-label={t('pagePrev')}
        title={t('tooltipPagePrev')}
        disabled={disabled || !hasPages || displayedPage <= 0}
        onPointerDown={() => startHold(-1)}
        onPointerUp={stopHoldAndCommit}
        onPointerCancel={stopHoldAndCommit}
        onPointerLeave={() => {
          if (holdTimerRef.current) stopHoldAndCommit();
        }}
        onClick={() => {
          if (previewPage === null && hasPages && currentPage > 0) {
            onGoToPage(currentPage - 1);
          }
        }}
      >
        <Icon20ChevronLeftOutline />
      </IconButton>

      <div className="mp-page-select">
        <CustomSelect
          key={`page-${pagesCount}`}
          title={t('tooltipPageSelect')}
          slotProps={{
            select: {
              id: 'mp-page-select',
              name: 'page',
            },
            input: {
              id: 'mp-page-input',
              name: 'pageInput',
              'aria-label': t('pageLabel'),
              title: t('tooltipPageSelect'),
            },
          }}
          options={pageOptions}
          value={hasPages ? String(displayedPage) : '0'}
          disabled={disabled || pagesCount <= 1}
          onChange={(e) => onGoToPage(Number(e.target.value))}
        />
      </div>

      <IconButton
        className="mp-page-nav-btn"
        aria-label={t('pageNext')}
        title={t('tooltipPageNext')}
        disabled={disabled || !hasPages || displayedPage >= pagesCount - 1}
        onPointerDown={() => startHold(1)}
        onPointerUp={stopHoldAndCommit}
        onPointerCancel={stopHoldAndCommit}
        onPointerLeave={() => {
          if (holdTimerRef.current) stopHoldAndCommit();
        }}
        onClick={() => {
          if (previewPage === null && hasPages && currentPage < pagesCount - 1) {
            onGoToPage(currentPage + 1);
          }
        }}
      >
        <Icon20ChevronRightOutline />
      </IconButton>

      <Button
        className="mp-page-refresh-btn"
        mode={dirtyPage ? 'primary' : 'secondary'}
        size="s"
        title={t('tooltipPageRefresh')}
        before={<Icon20RefreshOutline />}
        disabled={!canRefresh || (disabled && !dirtyPage)}
        onClick={onRefreshPage}
      >
        {t('pageRefresh')}
      </Button>
    </div>
  );
}
