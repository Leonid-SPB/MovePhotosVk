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
    render(
      <I18nProvider initialLanguage="en">
        <KeepRuleBuilder order={initialOrder} onChange={onChange} />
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
  });

  it('supports drag-and-drop reordering between rule cards', () => {
    const onChange = vi.fn();
    render(
      <I18nProvider initialLanguage="en">
        <KeepRuleBuilder order={initialOrder} onChange={onChange} />
      </I18nProvider>,
    );

    const oldestCard = screen.getByText('Prefer older photo').closest('[draggable="true"]')!;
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
