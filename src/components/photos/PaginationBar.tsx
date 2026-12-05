import { useEffect, useRef, useState } from 'react';
import { Button, IconButton, NativeSelect, Text } from '@vkontakte/vkui';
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

  if (pagesCount <= 0) {
    return null;
  }

  return (
    <div className="mp-toolbar-group" aria-label={t('pageLabel')}>
      <Text weight="2">{t('pageLabel')}:</Text>
      <IconButton
        aria-label={t('pagePrev')}
        title={t('tooltipPagePrev')}
        disabled={disabled || displayedPage <= 0}
        onMouseDown={() => startHold(-1)}
        onMouseUp={stopHoldAndCommit}
        onMouseLeave={() => {
          if (holdTimerRef.current) stopHoldAndCommit();
        }}
        onClick={() => {
          if (previewPage === null && currentPage > 0) {
            onGoToPage(currentPage - 1);
          }
        }}
      >
        <Icon20ChevronLeftOutline />
      </IconButton>

      <div className="mp-page-select">
        <NativeSelect
          title={t('tooltipPageSelect')}
          slotProps={{
            select: {
              id: 'mp-page-select',
              name: 'page',
              'aria-label': t('pageLabel'),
              title: t('tooltipPageSelect'),
            },
          }}
          value={String(displayedPage)}
          disabled={disabled || pagesCount <= 1}
          onChange={(e) => onGoToPage(Number(e.target.value))}
        >
          {Array.from({ length: pagesCount }, (_, idx) => (
            <option key={idx} value={String(idx)}>
              {idx + 1} / {pagesCount}
            </option>
          ))}
        </NativeSelect>
      </div>

      <IconButton
        aria-label={t('pageNext')}
        title={t('tooltipPageNext')}
        disabled={disabled || displayedPage >= pagesCount - 1}
        onMouseDown={() => startHold(1)}
        onMouseUp={stopHoldAndCommit}
        onMouseLeave={() => {
          if (holdTimerRef.current) stopHoldAndCommit();
        }}
        onClick={() => {
          if (previewPage === null && currentPage < pagesCount - 1) {
            onGoToPage(currentPage + 1);
          }
        }}
      >
        <Icon20ChevronRightOutline />
      </IconButton>

      <Button
        mode={dirtyPage ? 'primary' : 'secondary'}
        size="s"
        title={t('tooltipPageRefresh')}
        before={<Icon20RefreshOutline />}
        disabled={disabled && !dirtyPage}
        onClick={onRefreshPage}
      >
        {t('pageRefresh')}
      </Button>
    </div>
  );
}
