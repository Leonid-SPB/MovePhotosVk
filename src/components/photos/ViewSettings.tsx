import {
  Button,
  Div,
  Footnote,
  ModalPage,
  ModalPageHeader,
  PanelHeaderButton,
  Separator,
  SimpleCell,
  Slider,
  Switch,
  Text,
} from '@vkontakte/vkui';
import { Icon24Cancel } from '@vkontakte/icons';
import { useI18n } from '../../i18n';
import {
  DEFAULT_THUMBNAIL_SCALE,
  MAX_THUMBNAIL_SCALE,
  MIN_THUMBNAIL_SCALE,
} from '../../storage/preferencesStore';

export const VIEW_SETTINGS_MODAL_ID = 'view-settings-modal';

export interface ViewSettingsContentProps {
  thumbnailScale: number;
  showPhotoDetails: boolean;
  onChangeScale: (scale: number, immediate?: boolean) => void;
  onChangeShowDetails: (show: boolean) => void;
}

export function ViewSettingsContent({
  thumbnailScale,
  showPhotoDetails,
  onChangeScale,
  onChangeShowDetails,
}: ViewSettingsContentProps) {
  const { t } = useI18n();
  const isDefaultScale = thumbnailScale === DEFAULT_THUMBNAIL_SCALE;

  return (
    <div className="mp-view-settings-body">
      <Div className="mp-view-settings-slider-section">
        <div className="mp-view-settings-slider-head">
          <Text weight="2">{t('thumbSizeLabel')}</Text>
          <div className="mp-view-settings-slider-actions">
            <Text weight="2" className="mp-view-settings-pct">
              {thumbnailScale}%
            </Text>
            {!isDefaultScale && (
              <Button
                size="s"
                mode="outline"
                aria-label={t('thumbSizeReset')}
                title={t('thumbSizeReset')}
                onClick={() => onChangeScale(DEFAULT_THUMBNAIL_SCALE, true)}
              >
                {t('filterResetBtn')}
              </Button>
            )}
          </div>
        </div>

        <Slider
          min={MIN_THUMBNAIL_SCALE}
          max={MAX_THUMBNAIL_SCALE}
          step={5}
          value={thumbnailScale}
          aria-label={t('thumbSizeLabel')}
          getAriaValueText={(val) => `${val}%`}
          onChange={(val) => onChangeScale(val, false)}
        />

        <div className="mp-view-settings-marks" aria-hidden="true">
          <Footnote className="mp-view-settings-mark mp-view-settings-mark--start">
            {MIN_THUMBNAIL_SCALE}%
          </Footnote>
          <Footnote
            className="mp-view-settings-mark mp-view-settings-mark--mid"
            style={{
              ['--mp-mark-ratio' as string]: String(
                (DEFAULT_THUMBNAIL_SCALE - MIN_THUMBNAIL_SCALE) /
                  (MAX_THUMBNAIL_SCALE - MIN_THUMBNAIL_SCALE),
              ),
            }}
          >
            {DEFAULT_THUMBNAIL_SCALE}%
          </Footnote>
          <Footnote
            className="mp-view-settings-mark mp-view-settings-mark--mid"
            style={{
              ['--mp-mark-ratio' as string]: String(
                (150 - MIN_THUMBNAIL_SCALE) / (MAX_THUMBNAIL_SCALE - MIN_THUMBNAIL_SCALE),
              ),
            }}
          >
            150%
          </Footnote>
          <Footnote className="mp-view-settings-mark mp-view-settings-mark--end">
            {MAX_THUMBNAIL_SCALE}%
          </Footnote>
        </div>
      </Div>

      <Separator />

      <SimpleCell
        Component="label"
        multiline
        subtitle={t('showPhotoDetailsDesc')}
        after={
          <Switch
            slotProps={{ input: { 'aria-label': t('showPhotoDetailsLabel') } }}
            checked={showPhotoDetails}
            onChange={(e) => onChangeShowDetails(e.target.checked)}
          />
        }
      >
        {t('showPhotoDetailsLabel')}
      </SimpleCell>
    </div>
  );
}

interface ViewSettingsModalProps extends ViewSettingsContentProps {
  id: string;
  onClose: () => void;
}

export function ViewSettingsModal({
  id,
  thumbnailScale,
  showPhotoDetails,
  onChangeScale,
  onChangeShowDetails,
  onClose,
}: ViewSettingsModalProps) {
  const { t } = useI18n();

  return (
    <ModalPage
      id={id}
      className="mp-view-settings-modal"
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
          <span className="mp-modal-title">{t('viewSettingsTitle')}</span>
        </ModalPageHeader>
      }
    >
      <ViewSettingsContent
        thumbnailScale={thumbnailScale}
        showPhotoDetails={showPhotoDetails}
        onChangeScale={onChangeScale}
        onChangeShowDetails={onChangeShowDetails}
      />
    </ModalPage>
  );
}
