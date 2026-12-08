import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { AdaptivityProvider, AppRoot, ConfigProvider } from '@vkontakte/vkui';
import { I18nProvider } from '../../i18n';
import type { TaskSnapshot } from '../../tasks/taskEngine';
import { TaskProgressCard } from './TaskProgressCard';

describe('TaskProgressCard', () => {
  it('renders merged duplicate search summary inside the completed progress card with a single Close button', () => {
    const onDismiss = vi.fn();
    const snapshot: TaskSnapshot = {
      id: 'dup-1',
      type: 'duplicate_scan',
      status: 'completed',
      label: 'Поиск дубликатов: загрузка метаданных',
      processed: 135,
      total: 135,
      percent: 100,
      failedCount: 0,
      errorMessage: null,
      pauseReason: null,
      etaSeconds: null,
    };

    render(
      <ConfigProvider>
        <AdaptivityProvider>
          <AppRoot>
            <I18nProvider initialLanguage="ru">
              <TaskProgressCard
                snapshot={snapshot}
                summaryMessage="Найдено групп дубликатов: 63 (135 фото)"
                onPause={vi.fn()}
                onResume={vi.fn()}
                onAbort={vi.fn()}
                onDismiss={onDismiss}
              />
            </I18nProvider>
          </AppRoot>
        </AdaptivityProvider>
      </ConfigProvider>,
    );

    expect(screen.getByText('Поиск дубликатов: Завершено')).toBeInTheDocument();
    expect(screen.queryByText(/загрузка метаданных/)).not.toBeInTheDocument();
    expect(screen.queryByText(/135 \/ 135/)).not.toBeInTheDocument();
    expect(screen.getByText('Найдено групп дубликатов: 63 (135 фото)')).toBeInTheDocument();
    const closeButtons = screen.getAllByRole('button', { name: 'Закрыть' });
    expect(closeButtons).toHaveLength(1);
    fireEvent.click(closeButtons[0]!);
    expect(onDismiss).toHaveBeenCalledTimes(1);
  });
});
