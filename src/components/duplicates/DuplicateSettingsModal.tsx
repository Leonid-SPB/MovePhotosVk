import { useEffect, useState } from 'react';
import {
  Button,
  Div,
  Footnote,
  FormItem,
  Group,
  ModalPage,
  ModalPageHeader,
  PanelHeaderButton,
  SimpleCell,
  Slider,
  Subhead,
  Switch,
} from '@vkontakte/vkui';
import { Icon24Cancel } from '@vkontakte/icons';
import type { DuplicateDatePreference, DuplicateKeepCriterion } from '../../domain/types';
import { useI18n } from '../../i18n';
import {
  DEFAULT_DUPLICATE_KEEP_ORDER,
  normalizeDuplicateKeepOrder,
} from '../../storage/preferencesStore';
import { HASH_BITS, MAX_SIMILARITY_THRESHOLD } from '../../workers/perceptualHash';
import { KeepRuleBuilder } from './KeepRuleBuilder';

export const DUPLICATE_SETTINGS_MODAL_ID = 'duplicate-settings-modal';

export interface DuplicateScanSettings {
  similarityThreshold: number;
  keepRuleOrder: DuplicateKeepCriterion[];
  keepDatePreference: DuplicateDatePreference;
  includeWallProfile: boolean;
}

interface DuplicateSettingsModalProps {
  id: string;
  scopeAlbumTitle: string | null;
  hasCachedScan: boolean;
  cachedIncludeWallProfile: boolean;
  settings: DuplicateScanSettings;
  busy: boolean;
  onClose: () => void;
  onRulesChange?: (next: {
    keepRuleOrder: DuplicateKeepCriterion[];
    keepDatePreference: DuplicateDatePreference;
  }) => void;
  onStartScan: (settings: DuplicateScanSettings, forceRescan?: boolean) => void;
}

const MAX_THRESHOLD_PCT = Math.round(MAX_SIMILARITY_THRESHOLD * 100);

function toHalfPercent(threshold: number): number {
  const clamped = Math.max(0, Math.min(MAX_SIMILARITY_THRESHOLD, threshold));
  return Math.round(clamped * 200) / 2;
}

function isDefaultRuleConfig(
  order: readonly DuplicateKeepCriterion[],
  datePref: DuplicateDatePreference,
): boolean {
  if (datePref !== 'older') return false;
  if (order.length !== DEFAULT_DUPLICATE_KEEP_ORDER.length) return false;
  return order.every((item, idx) => item === DEFAULT_DUPLICATE_KEEP_ORDER[idx]);
}

export function DuplicateSettingsModal({
  id,
  scopeAlbumTitle,
  hasCachedScan,
  cachedIncludeWallProfile,
  settings,
  busy,
  onClose,
  onRulesChange,
  onStartScan,
}: DuplicateSettingsModalProps) {
  const { t } = useI18n();
  const [thresholdPct, setThresholdPct] = useState(() =>
    toHalfPercent(settings.similarityThreshold),
  );
  const [keepRuleOrder, setKeepRuleOrder] = useState<DuplicateKeepCriterion[]>(() =>
    normalizeDuplicateKeepOrder(settings.keepRuleOrder),
  );
  const [keepDatePreference, setKeepDatePreference] = useState<DuplicateDatePreference>(
    settings.keepDatePreference,
  );
  const [includeWallProfile, setIncludeWallProfile] = useState(settings.includeWallProfile);

  const settingsRuleOrderKey = settings.keepRuleOrder.join(',');

  useEffect(() => {
    setThresholdPct(toHalfPercent(settings.similarityThreshold));
  }, [settings.similarityThreshold]);

  useEffect(() => {
    setKeepRuleOrder(normalizeDuplicateKeepOrder(settings.keepRuleOrder));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [settingsRuleOrderKey]);

  useEffect(() => {
    setKeepDatePreference(settings.keepDatePreference);
  }, [settings.keepDatePreference]);

  useEffect(() => {
    setIncludeWallProfile(settings.includeWallProfile);
  }, [settings.includeWallProfile]);

  const canUseCache =
    hasCachedScan && (scopeAlbumTitle !== null || includeWallProfile === cachedIncludeWallProfile);

  const bitTolerance =
    thresholdPct > 0 ? Math.max(1, Math.round((thresholdPct / 100) * HASH_BITS)) : 0;

  const thresholdDisplay =
    thresholdPct === 0
      ? t('dupSimilarityExact')
      : `${thresholdPct}% (≤ ${bitTolerance} ${t('dupSimilarityBitsUnit')})`;

  const rulesAreDefault = isDefaultRuleConfig(keepRuleOrder, keepDatePreference);

  const handleOrderChange = (nextOrder: DuplicateKeepCriterion[]) => {
    const normalized = normalizeDuplicateKeepOrder(nextOrder);
    setKeepRuleOrder(normalized);
    onRulesChange?.({ keepRuleOrder: normalized, keepDatePreference });
  };

  const handleDatePreferenceChange = (nextPref: DuplicateDatePreference) => {
    setKeepDatePreference(nextPref);
    onRulesChange?.({ keepRuleOrder, keepDatePreference: nextPref });
  };

  const handleResetRules = () => {
    const defaultOrder = [...DEFAULT_DUPLICATE_KEEP_ORDER];
    setKeepRuleOrder(defaultOrder);
    setKeepDatePreference('older');
    onRulesChange?.({ keepRuleOrder: defaultOrder, keepDatePreference: 'older' });
  };

  const handleSubmit = (forceRescan: boolean) => {
    onClose();
    onStartScan(
      {
        similarityThreshold: Math.min(MAX_SIMILARITY_THRESHOLD, thresholdPct / 100),
        keepRuleOrder,
        keepDatePreference,
        includeWallProfile,
      },
      forceRescan,
    );
  };

  return (
    <ModalPage
      id={id}
      size="m"
      className="mp-dup-settings-modal"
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
          <span className="mp-modal-title">{t('dupModalTitle')}</span>
        </ModalPageHeader>
      }
    >
      <Group>
        <Div>
          <Subhead className="mp-dup-scope-line">
            {scopeAlbumTitle ? (
              <>
                {t('dupScopeSingle')}:{' '}
                <strong className="mp-dup-scope-album">{scopeAlbumTitle}</strong>
              </>
            ) : (
              t('dupScopeAll')
            )}
          </Subhead>
          {canUseCache && (
            <Footnote style={{ marginTop: 6, color: 'var(--vkui--color_text_accent, #2688eb)' }}>
              {t('dupCachedHint')}
            </Footnote>
          )}
        </Div>

        <FormItem
          top={`${t('dupSimilarityLabel')}: ${thresholdDisplay}`}
          bottom={t('dupSimilarityHint')}
        >
          <Slider
            aria-label={t('dupSimilarityLabel')}
            min={0}
            max={MAX_THRESHOLD_PCT}
            step={0.5}
            value={thresholdPct}
            onChange={(val) => setThresholdPct(Math.round(val * 2) / 2)}
          />
        </FormItem>

        <FormItem
          top={
            <div className="mp-rule-header-row">
              <span>{t('dupKeepRuleLabel')}</span>
              <Button
                size="s"
                mode="outline"
                disabled={rulesAreDefault}
                title={t('dupRulesResetBtn')}
                onClick={handleResetRules}
              >
                {t('dupRulesResetBtn')}
              </Button>
            </div>
          }
          bottom={t('dupKeepRuleHint')}
        >
          <KeepRuleBuilder
            order={keepRuleOrder}
            datePreference={keepDatePreference}
            onChange={handleOrderChange}
            onDatePreferenceChange={handleDatePreferenceChange}
          />
        </FormItem>

        {!scopeAlbumTitle && (
          <SimpleCell
            Component="label"
            multiline
            subtitle={t('dupIncludeWallProfileHint')}
            after={
              <Switch
                slotProps={{ input: { 'aria-label': t('dupIncludeWallProfileLabel') } }}
                checked={includeWallProfile}
                onChange={(e) => setIncludeWallProfile(e.target.checked)}
              />
            }
          >
            {t('dupIncludeWallProfileLabel')}
          </SimpleCell>
        )}

        <Div>
          <div className="mp-toolbar-group">
            <Button size="m" disabled={busy} onClick={() => handleSubmit(false)}>
              {canUseCache ? t('dupRepeatBtn') : t('dupStartBtn')}
            </Button>
            {canUseCache && (
              <Button
                size="m"
                mode="secondary"
                disabled={busy}
                onClick={() => handleSubmit(true)}
              >
                {t('dupRescanBtn')}
              </Button>
            )}
            <Button size="m" mode="outline" onClick={onClose}>
              {t('cancel')}
            </Button>
          </div>
        </Div>
      </Group>
    </ModalPage>
  );
}
