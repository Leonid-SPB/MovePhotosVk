import { Banner, Button, ButtonGroup, Group } from '@vkontakte/vkui';
import type { TaskCheckpoint } from '../../domain/types';
import { useI18n } from '../../i18n';

interface ResumeCheckpointBannerProps {
  checkpoints: TaskCheckpoint[];
  disabled: boolean;
  onResume: (checkpoint: TaskCheckpoint) => void;
  onDiscard: (checkpointId: string) => void;
}

export function ResumeCheckpointBanner({
  checkpoints,
  disabled,
  onResume,
  onDiscard,
}: ResumeCheckpointBannerProps) {
  const { t } = useI18n();
  const latest = checkpoints[0];

  if (!latest) {
    return null;
  }

  const typeLabel =
    latest.type === 'move_selected'
      ? t('taskTypeMoveSelected')
      : latest.type === 'move_all'
        ? t('taskTypeMoveAll')
        : latest.type === 'reorder'
          ? t('taskTypeReorder')
          : latest.type === 'undo_move'
            ? t('taskTypeUndoMove')
            : latest.type === 'undo_reorder'
              ? t('taskTypeUndoReorder')
              : latest.type;

  return (
    <Group>
      <Banner
        title={t('resumeBannerTitle')}
        subtitle={`${typeLabel}: ${latest.processedItems} / ${latest.totalItems}`}
        actions={
          <ButtonGroup mode="horizontal" gap="s">
            <Button size="s" disabled={disabled} onClick={() => onResume(latest)}>
              {t('taskResumeBtn')}
            </Button>
            <Button
              size="s"
              mode="secondary"
              disabled={disabled}
              onClick={() => onDiscard(latest.id)}
            >
              {t('discardBtn')}
            </Button>
          </ButtonGroup>
        }
      />
    </Group>
  );
}
