import { Button, Div, Footnote, Group, Progress, Text } from '@vkontakte/vkui';
import {
  Icon20CancelCircleOutline,
  Icon20PauseCircle,
  Icon20PlayCircle,
} from '@vkontakte/icons';
import { useI18n } from '../../i18n';
import type { TaskSnapshot } from '../../tasks/taskEngine';

interface TaskProgressCardProps {
  snapshot: TaskSnapshot;
  summaryMessage?: string | null;
  onPause: () => void;
  onResume: () => void;
  onAbort: () => void;
  onDismiss: () => void;
}

export function TaskProgressCard({
  snapshot,
  summaryMessage = null,
  onPause,
  onResume,
  onAbort,
  onDismiss,
}: TaskProgressCardProps) {
  const { t, language } = useI18n();

  if (snapshot.status === 'idle') {
    return null;
  }

  const isRunning = snapshot.status === 'running';
  const isPaused = snapshot.status === 'paused';
  const isActive = isRunning || isPaused;

  const formatEta = (seconds: number): string => {
    const mins = Math.floor(seconds / 60);
    const secs = seconds % 60;
    if (language === 'ru') {
      return mins > 0 ? `~${mins} мин ${secs} с` : `~${secs} с`;
    }
    return mins > 0 ? `~${mins}m ${secs}s` : `~${secs}s`;
  };

  const statusText =
    snapshot.status === 'running'
      ? t('taskStatusRunning')
      : snapshot.status === 'paused'
        ? snapshot.pauseReason === 'offline'
          ? t('taskStatusPausedOffline')
          : snapshot.pauseReason === 'auth'
            ? t('taskStatusPausedAuth')
            : snapshot.pauseReason === 'captcha'
              ? t('taskStatusPausedCaptcha')
              : snapshot.pauseReason === 'background'
                ? t('taskStatusPausedBackground')
                : t('taskStatusPaused')
        : snapshot.status === 'completed'
          ? t('taskStatusCompleted')
          : snapshot.status === 'aborted'
            ? t('taskStatusAborted')
            : t('taskStatusFailed');

  const isCompletedDuplicateScan =
    snapshot.type === 'duplicate_scan' && snapshot.status === 'completed';

  return (
    <Group>
      <Div>
        <div className="mp-toolbar-row" style={{ marginBottom: 8 }}>
          <div>
            <Text weight="2">
              {isCompletedDuplicateScan
                ? `${t('dupSearchBtn')}: ${statusText}`
                : `${snapshot.label} — ${statusText}`}
            </Text>
            {!isCompletedDuplicateScan && (
              <Footnote>
                {snapshot.processed} / {snapshot.total} ({snapshot.percent}%)
                {isRunning && snapshot.etaSeconds !== null
                  ? ` · ${t('taskEtaLabel')}: ${formatEta(snapshot.etaSeconds)}`
                  : ''}
                {snapshot.failedCount > 0
                  ? ` · ${t('taskErrorsLabel')}: ${snapshot.failedCount}`
                  : ''}
              </Footnote>
            )}
          </div>

          <div className="mp-toolbar-group">
            {isRunning && (
              <Button
                size="s"
                mode="secondary"
                title={t('tooltipTaskPause')}
                before={<Icon20PauseCircle />}
                onClick={onPause}
              >
                {t('taskPauseBtn')}
              </Button>
            )}
            {isPaused && (
              <Button
                size="s"
                mode="primary"
                title={t('tooltipTaskResume')}
                before={<Icon20PlayCircle />}
                onClick={onResume}
              >
                {t('taskResumeBtn')}
              </Button>
            )}
            {isActive && (
              <Button
                size="s"
                appearance="negative"
                mode="secondary"
                title={t('tooltipTaskAbort')}
                before={<Icon20CancelCircleOutline />}
                onClick={onAbort}
              >
                {t('taskAbortBtn')}
              </Button>
            )}
            {!isActive && (
              <Button size="s" mode="outline" title={t('close')} onClick={onDismiss}>
                {t('close')}
              </Button>
            )}
          </div>
        </div>

        <Progress
          aria-label={snapshot.label}
          value={snapshot.percent}
          appearance={
            snapshot.status === 'failed'
              ? 'negative'
              : snapshot.status === 'completed'
                ? 'positive'
                : 'accent'
          }
        />

        {summaryMessage && (
          <Text weight="2" style={{ marginTop: 8 }}>
            {summaryMessage}
          </Text>
        )}

        {snapshot.errorMessage && (
          <Footnote style={{ marginTop: 6, color: 'var(--vkui--color_text_negative, #e64646)' }}>
            {snapshot.errorMessage}
          </Footnote>
        )}
      </Div>
    </Group>
  );
}
