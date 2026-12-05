import {
  Button,
  Div,
  Group,
  ModalPage,
  ModalPageHeader,
  PanelHeaderButton,
  Text,
  Title,
} from '@vkontakte/vkui';
import { Icon24Cancel } from '@vkontakte/icons';
import { useI18n } from '../../i18n';

export const WELCOME_MODAL_ID = 'welcome-modal';

interface WelcomeModalProps {
  id: string;
  onClose: () => void;
  onOpenHelp: () => void;
}

export function WelcomeModal({ id, onClose, onOpenHelp }: WelcomeModalProps) {
  const { t } = useI18n();

  return (
    <ModalPage
      id={id}
      onClose={onClose}
      header={
        <ModalPageHeader
          after={
            <PanelHeaderButton aria-label={t('close')} title={t('close')} onClick={onClose}>
              <Icon24Cancel />
            </PanelHeaderButton>
          }
        >
          {t('welcomeTitle')}
        </ModalPageHeader>
      }
    >
      <Group>
        <Div style={{ textAlign: 'center' }}>
          <img
            src="./logo150.png"
            alt={t('appTitle')}
            width={88}
            height={88}
            style={{ borderRadius: 18, marginBottom: 12 }}
          />
          <Title level="2" style={{ marginBottom: 8 }}>
            {t('appTitle')}
          </Title>
          <Text style={{ marginBottom: 16 }}>{t('welcomeDesc')}</Text>

          <ul
            style={{
              textAlign: 'left',
              margin: '0 auto 20px',
              maxWidth: 460,
              paddingLeft: 20,
              display: 'flex',
              flexDirection: 'column',
              gap: 8,
              lineHeight: '20px',
            }}
          >
            <li>{t('welcomeBulletMove')}</li>
            <li>{t('welcomeBulletSort')}</li>
            <li>{t('welcomeBulletDup')}</li>
            <li>{t('welcomeBulletReliable')}</li>
          </ul>

          <div className="mp-footer-actions">
            <Button size="m" onClick={onClose}>
              {t('welcomeStartBtn')}
            </Button>
            <Button
              size="m"
              mode="secondary"
              onClick={() => {
                onClose();
                onOpenHelp();
              }}
            >
              {t('helpBtn')}
            </Button>
          </div>
        </Div>
      </Group>
    </ModalPage>
  );
}
