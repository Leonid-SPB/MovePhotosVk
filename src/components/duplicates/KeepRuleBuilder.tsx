import { useState } from 'react';
import { Footnote, IconButton, Text } from '@vkontakte/vkui';
import {
  Icon16ArrowDownOutline,
  Icon16ArrowUpOutline,
  Icon16MenuOutline,
} from '@vkontakte/icons';
import { reorderKeepRules } from '../../domain/duplicates';
import type { DuplicateDatePreference, DuplicateKeepCriterion } from '../../domain/types';
import { useI18n } from '../../i18n';

interface KeepRuleBuilderProps {
  order: DuplicateKeepCriterion[];
  datePreference: DuplicateDatePreference;
  onChange: (nextOrder: DuplicateKeepCriterion[]) => void;
  onDatePreferenceChange: (nextPref: DuplicateDatePreference) => void;
}

export function KeepRuleBuilder({
  order,
  datePreference,
  onChange,
  onDatePreferenceChange,
}: KeepRuleBuilderProps) {
  const { t } = useI18n();
  const [dragIndex, setDragIndex] = useState<number | null>(null);
  const [overIndex, setOverIndex] = useState<number | null>(null);

  const getRuleMeta = (criterion: DuplicateKeepCriterion): { title: string; desc: string } => {
    switch (criterion) {
      case 'highestRes':
        return { title: t('dupKeepHighestRes'), desc: t('dupKeepHighestResDesc') };
      case 'mostLikes':
        return { title: t('dupKeepMostLikes'), desc: t('dupKeepMostLikesDesc') };
      case 'oldest':
        return {
          title: t('dupKeepOldest'),
          desc:
            datePreference === 'newer' ? t('dupKeepNewestDesc') : t('dupKeepOldestDesc'),
        };
      case 'mostComments':
        return { title: t('dupKeepMostComments'), desc: t('dupKeepMostCommentsDesc') };
    }
  };

  return (
    <div className="mp-rule-builder" role="list" aria-label={t('dupKeepRuleLabel')}>
      {order.map((criterion, idx) => {
        const meta = getRuleMeta(criterion);
        const isDragging = dragIndex === idx;
        const isOver = overIndex === idx && dragIndex !== null && dragIndex !== idx;

        return (
          <div key={criterion} className="mp-rule-slot" role="listitem">
            <div
              draggable
              className={[
                'mp-rule-card',
                isDragging ? 'mp-rule-card--dragging' : '',
                isOver ? 'mp-rule-card--over' : '',
              ]
                .filter(Boolean)
                .join(' ')}
              title={t('dupRuleDragHint')}
              onDragStart={(e) => {
                setDragIndex(idx);
                e.dataTransfer.effectAllowed = 'move';
                e.dataTransfer.setData('text/plain', String(idx));
              }}
              onDragOver={(e) => {
                e.preventDefault();
                e.dataTransfer.dropEffect = 'move';
                if (overIndex !== idx) {
                  setOverIndex(idx);
                }
              }}
              onDragLeave={() => {
                if (overIndex === idx) {
                  setOverIndex(null);
                }
              }}
              onDrop={(e) => {
                e.preventDefault();
                const parsed = Number.parseInt(e.dataTransfer.getData('text/plain'), 10);
                const sourceIdx = dragIndex !== null ? dragIndex : parsed;
                if (Number.isInteger(sourceIdx) && sourceIdx !== idx) {
                  onChange(reorderKeepRules(order, sourceIdx, idx));
                }
                setDragIndex(null);
                setOverIndex(null);
              }}
              onDragEnd={() => {
                setDragIndex(null);
                setOverIndex(null);
              }}
            >
              <span className="mp-rule-grip" aria-hidden="true">
                <Icon16MenuOutline />
              </span>
              <span className="mp-rule-badge" aria-hidden="true">
                {idx + 1}
              </span>
              <div className="mp-rule-main">
                <div className="mp-rule-text">
                  <Text weight="2" className="mp-rule-title">
                    {meta.title}
                  </Text>
                  <Footnote className="mp-rule-desc">{meta.desc}</Footnote>
                </div>
                {criterion === 'oldest' && (
                  <div
                    className="mp-rule-date-toggle"
                    role="group"
                    aria-label={t('dupKeepOldest')}
                    onClick={(e) => e.stopPropagation()}
                    onMouseDown={(e) => e.stopPropagation()}
                  >
                    <button
                      type="button"
                      aria-pressed={datePreference === 'older'}
                      className={`mp-rule-toggle-btn ${datePreference === 'older' ? 'mp-rule-toggle-btn--active' : ''}`}
                      onClick={() => onDatePreferenceChange('older')}
                    >
                      {t('dupKeepDateOlder')}
                    </button>
                    <button
                      type="button"
                      aria-pressed={datePreference === 'newer'}
                      className={`mp-rule-toggle-btn ${datePreference === 'newer' ? 'mp-rule-toggle-btn--active' : ''}`}
                      onClick={() => onDatePreferenceChange('newer')}
                    >
                      {t('dupKeepDateNewer')}
                    </button>
                  </div>
                )}
              </div>
              <div className="mp-rule-arrows">
                <IconButton
                  aria-label={`${t('dupRuleMoveUp')}: ${meta.title}`}
                  title={t('dupRuleMoveUp')}
                  disabled={idx === 0}
                  onClick={() => onChange(reorderKeepRules(order, idx, idx - 1))}
                >
                  <Icon16ArrowUpOutline />
                </IconButton>
                <IconButton
                  aria-label={`${t('dupRuleMoveDown')}: ${meta.title}`}
                  title={t('dupRuleMoveDown')}
                  disabled={idx === order.length - 1}
                  onClick={() => onChange(reorderKeepRules(order, idx, idx + 1))}
                >
                  <Icon16ArrowDownOutline />
                </IconButton>
              </div>
            </div>

            <div className="mp-rule-connector" aria-hidden="true">
              ↓ {t('dupRuleTieBreaker')}
            </div>
          </div>
        );
      })}

      <div className="mp-rule-card mp-rule-card--locked" role="listitem">
        <span className="mp-rule-badge mp-rule-badge--final" aria-hidden="true">
          ✓
        </span>
        <div className="mp-rule-text">
          <Text weight="2" className="mp-rule-title">
            {t('dupKeepFirst')}
          </Text>
          <Footnote className="mp-rule-desc">{t('dupKeepFirstDesc')}</Footnote>
        </div>
      </div>
    </div>
  );
}
