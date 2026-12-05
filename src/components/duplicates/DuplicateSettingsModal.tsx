import { useEffect, useState } from 'react';
import {
  Button,
  CustomSelect,
  Div,
  Footnote,
  FormItem,
  Group,
  ModalPage,
  ModalPageHeader,
  PanelHeaderButton,
  SimpleCell,
  Slider,
  Switch,
} from '@vkontakte/vkui';
import { Icon24Cancel } from '@vkontakte/icons';
import type { DuplicateKeepRule } from '../../domain/types';
import { useI18n } from '../../i18n';

export const DUPLICATE_SETTINGS_MODAL_ID = 'duplicate-settings-modal';

export interface DuplicateScanSettings {
  similarityThreshold: number;
  keepRule: DuplicateKeepRule;
  includeWallProfile: boolean;
}

interface DuplicateSettingsModalProps {
  id: string;
  scopeAlbumTitle: string | null;
  settings: DuplicateScanSettings;
  busy: boolean;
  onClose: () => void;
  onStartScan: (settings: DuplicateScanSettings) => void;
}

export function DuplicateSettingsModal({
  id,
  scopeAlbumTitle,
  settings,
  busy,
  onClose,
  onStartScan,
}: DuplicateSettingsModalProps) {
  const { t } = useI18n();
  const [thresholdPct, setThresholdPct] = useState(Math.round(settings.similarityThreshold * 100));
  const [keepRule, setKeepRule] = useState<DuplicateKeepRule>(settings.keepRule);
  const [includeWallProfile, setIncludeWallProfile] = useState(settings.includeWallProfile);

  useEffect(() => {
    setThresholdPct(Math.round(settings.similarityThreshold * 100));
    setKeepRule(settings.keepRule);
    setIncludeWallProfile(settings.includeWallProfile);
  }, [settings]);

  const handleStart = () => {
    onClose();
    onStartScan({
      similarityThreshold: thresholdPct / 100,
      keepRule,
      includeWallProfile,
    });
  };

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
          {t('dupModalTitle')}
        </ModalPageHeader>
      }
    >
      <Group>
        <Div>
          <Footnote>
            {scopeAlbumTitle
              ? `${t('dupScopeSingle')}: ${scopeAlbumTitle}`
              : t('dupScopeAll')}
          </Footnote>
        </Div>

        <FormItem
          top={`${t('dupSimilarityLabel')}: ${thresholdPct === 0 ? t('dupSimilarityExact') : `${thresholdPct}%`}`}
          bottom={t('dupSimilarityHint')}
        >
          <Slider
            aria-label={t('dupSimilarityLabel')}
            min={0}
            max={15}
            step={1}
            value={thresholdPct}
            onChange={(val) => setThresholdPct(val)}
          />
        </FormItem>

        <FormItem top={t('dupKeepRuleLabel')} bottom={t('dupKeepRuleHint')}>
          <CustomSelect
            slotProps={{
              select: { id: 'mp-dup-keep-select', name: 'keepRule' },
              input: { id: 'mp-dup-keep-input', 'aria-label': t('dupKeepRuleLabel') },
            }}
            options={[
              { value: 'highestRes', label: t('dupKeepHighestRes') },
              { value: 'mostLikes', label: t('dupKeepMostLikes') },
              { value: 'oldest', label: t('dupKeepOldest') },
              { value: 'first', label: t('dupKeepFirst') },
            ]}
            value={keepRule}
            onChange={(e) => setKeepRule(e.target.value as DuplicateKeepRule)}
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
            <Button size="m" disabled={busy} onClick={handleStart}>
              {t('dupStartBtn')}
            </Button>
            <Button size="m" mode="secondary" onClick={onClose}>
              {t('cancel')}
            </Button>
          </div>
        </Div>
      </Group>
    </ModalPage>
  );
}
