import {
  Button,
  Footnote,
  Group,
  ModalPage,
  ModalPageHeader,
  PanelHeaderButton,
  Placeholder,
  SimpleCell,
} from '@vkontakte/vkui';
import {
  Icon20LockOutline,
  Icon24Cancel,
  Icon28HistoryBackwardOutline,
} from '@vkontakte/icons';
import { formatPhotoDate } from '../../domain/photos';
import type { UndoRecord } from '../../domain/types';
import { useI18n } from '../../i18n';

export const UNDO_HISTORY_MODAL_ID = 'undo-history-modal';

interface UndoHistoryModalProps {
  id: string;
  records: UndoRecord[];
  busy: boolean;
  onClose: () => void;
  onUndo: (record: UndoRecord) => void;
}

export function UndoHistoryModal({
  id,
  records,
  busy,
  onClose,
  onUndo,
}: UndoHistoryModalProps) {
  const { t } = useI18n();

  return (
    <ModalPage
      id={id}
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
          {t('undoHistoryTitle')}
        </ModalPageHeader>
      }
    >
      <Group>
        {records.length === 0 ? (
          <Placeholder
            icon={<Icon28HistoryBackwardOutline width={48} height={48} />}
            title={t('undoEmptyTitle')}
          >
            {t('undoEmptyDesc')}
          </Placeholder>
        ) : (
          records.map((rec) => {
            const title =
              rec.type === 'move'
                ? `${t('undoMoveLabel')} (${rec.summary.totalMovedOrReordered}): ${rec.summary.srcAlbumTitle} → ${rec.summary.dstAlbumTitle ?? ''}`
                : `${t('undoReorderLabel')} (${rec.summary.totalMovedOrReordered}): ${rec.summary.srcAlbumTitle}`;

            const timeStr = formatPhotoDate(Math.floor(rec.createdAt / 1000));
            const subtitle = !rec.reversible
              ? `${timeStr} · ${t('undoNotReversibleReason')}`
              : rec.partialReversible
                ? `${timeStr} · ${t('undoPartialNotice')} (${rec.nonReversibleCount})`
                : timeStr;

            return (
              <SimpleCell
                key={rec.id}
                multiline
                subtitle={subtitle}
                after={
                  rec.reversible ? (
                    <Button
                      size="s"
                      mode="secondary"
                      disabled={busy}
                      onClick={() => {
                        onClose();
                        onUndo(rec);
                      }}
                    >
                      {t('undoBtn')}
                    </Button>
                  ) : (
                    <span title={t('undoNotReversibleReason')} style={{ display: 'inline-flex', alignItems: 'center', gap: 4, opacity: 0.65 }}>
                      <Icon20LockOutline />
                      <Footnote>{t('undoLockedLabel')}</Footnote>
                    </span>
                  )
                }
              >
                {title}
              </SimpleCell>
            );
          })
        )}
      </Group>
    </ModalPage>
  );
}
