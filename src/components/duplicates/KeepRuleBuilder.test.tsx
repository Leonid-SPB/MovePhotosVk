import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { reorderKeepRules } from '../../domain/duplicates';
import type { DuplicateKeepCriterion } from '../../domain/types';
import { I18nProvider } from '../../i18n';
import { KeepRuleBuilder } from './KeepRuleBuilder';

describe('KeepRuleBuilder', () => {
  const initialOrder: DuplicateKeepCriterion[] = [
    'highestRes',
    'mostLikes',
    'oldest',
    'mostComments',
  ];

  it('reorders rules via helper and arrow buttons and shows locked final fallback rule', () => {
    expect(reorderKeepRules(initialOrder, 2, 0)).toEqual([
      'oldest',
      'highestRes',
      'mostLikes',
      'mostComments',
    ]);

    const onChange = vi.fn();
    const onDatePrefChange = vi.fn();
    render(
      <I18nProvider initialLanguage="en">
        <KeepRuleBuilder
          order={initialOrder}
          datePreference="older"
          onChange={onChange}
          onDatePreferenceChange={onDatePrefChange}
        />
      </I18nProvider>,
    );

    expect(screen.getByText('Keep first in group')).toBeInTheDocument();

    const moveUpLikes = screen.getByRole('button', { name: /Move up: Most likes/ });
    fireEvent.click(moveUpLikes);

    expect(onChange).toHaveBeenCalledWith([
      'mostLikes',
      'highestRes',
      'oldest',
      'mostComments',
    ]);

    fireEvent.click(screen.getByRole('button', { name: 'Newer' }));
    expect(onDatePrefChange).toHaveBeenCalledWith('newer');
  });

  it('supports drag-and-drop reordering between rule cards', () => {
    const onChange = vi.fn();
    render(
      <I18nProvider initialLanguage="en">
        <KeepRuleBuilder
          order={initialOrder}
          datePreference="older"
          onChange={onChange}
          onDatePreferenceChange={vi.fn()}
        />
      </I18nProvider>,
    );

    const oldestCard = screen.getByText('Upload date').closest('[draggable="true"]')!;
    const resCard = screen.getByText('Highest resolution').closest('[draggable="true"]')!;

    const dataTransfer = {
      effectAllowed: 'move',
      dropEffect: 'move',
      data: {} as Record<string, string>,
      setData(k: string, v: string) {
        this.data[k] = v;
      },
      getData(k: string) {
        return this.data[k] ?? '';
      },
    };

    fireEvent.dragStart(oldestCard, { dataTransfer });
    fireEvent.dragOver(resCard, { dataTransfer });
    fireEvent.drop(resCard, { dataTransfer });

    expect(onChange).toHaveBeenCalledWith([
      'oldest',
      'highestRes',
      'mostLikes',
      'mostComments',
    ]);
  });
});
