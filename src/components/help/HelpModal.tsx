import {
  Button,
  Div,
  Footnote,
  Group,
  Header,
  ModalPage,
  ModalPageHeader,
  PanelHeaderButton,
  Text,
} from '@vkontakte/vkui';
import { Icon24Cancel } from '@vkontakte/icons';
import { APP_CONFIG } from '../../config/constants';
import { useI18n } from '../../i18n';

export const HELP_MODAL_ID = 'help-modal';

interface HelpModalProps {
  id: string;
  onClose: () => void;
  onOpenLink: (url: string) => void;
}

export function HelpModal({ id, onClose, onOpenLink }: HelpModalProps) {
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
          <span className="mp-modal-title">{t('helpTitle')}</span>
        </ModalPageHeader>
      }
    >
      <Group header={<Header>{t('helpMoveTitle')}</Header>}>
        <Div>
          <Text>{t('helpMoveBody')}</Text>
        </Div>
      </Group>

      <Group header={<Header>{t('helpGroupsTitle')}</Header>}>
        <Div>
          <Text>{t('helpGroupsBody')}</Text>
        </Div>
      </Group>

      <Group header={<Header>{t('helpSortFilterTitle')}</Header>}>
        <Div>
          <Text>{t('helpSortFilterBody')}</Text>
        </Div>
      </Group>

      <Group header={<Header>{t('helpDupTitle')}</Header>}>
        <Div>
          <Text>{t('helpDupBody')}</Text>
        </Div>
      </Group>

      <Group header={<Header>{t('helpExportTitle')}</Header>}>
        <Div>
          <Text>{t('helpExportBody')}</Text>
        </Div>
      </Group>

      <Group header={<Header>{t('helpTasksUndoTitle')}</Header>}>
        <Div>
          <Text>{t('helpTasksUndoBody')}</Text>
        </Div>
      </Group>

      <Group header={<Header>{t('helpTipsTitle')}</Header>}>
        <Div>
          <Text>{t('helpTipsBody')}</Text>
        </Div>
      </Group>

      <Group header={<Header>{t('helpSupportTitle')}</Header>}>
        <Div>
          <div className="mp-toolbar-group" style={{ marginBottom: 12 }}>
            <Button
              size="s"
              mode="secondary"
              onClick={() => onOpenLink(APP_CONFIG.SUPPORT_GROUP_URL)}
            >
              {t('actionSupport')}
            </Button>
            <Button
              size="s"
              mode="tertiary"
              onClick={() => onOpenLink(APP_CONFIG.AUTHOR_URL)}
            >
              Leonid Azarenkov (vk.ru)
            </Button>
          </div>
          <Footnote>{t('helpAcknowledgements')}</Footnote>
        </Div>
      </Group>
    </ModalPage>
  );
}
