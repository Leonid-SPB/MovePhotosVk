import {
  Button,
  Div,
  Footnote,
  Group,
  ModalPage,
  ModalPageHeader,
  PanelHeaderButton,
  Text,
  Title,
} from '@vkontakte/vkui';
import { Icon24Cancel, Icon28FavoriteOutline } from '@vkontakte/icons';
import { useI18n } from '../../i18n';

export const WELCOME_MODAL_ID = 'welcome-modal';

interface WelcomeModalProps {
  id: string;
  favoriteAdded: boolean;
  onAddToFavorites: () => void;
  onClose: () => void;
  onOpenHelp: () => void;
}

export function WelcomeModal({
  id,
  favoriteAdded,
  onAddToFavorites,
  onClose,
  onOpenHelp,
}: WelcomeModalProps) {
  const { t } = useI18n();

  return (
    <ModalPage
      id={id}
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
          <span className="mp-modal-title">{t('welcomeTitle')}</span>
        </ModalPageHeader>
      }
    >
      <Group>
        <Div style={{ textAlign: 'center' }}>
          <img
            src="./logo150.png"
            alt={t('appTitle')}
            width={92}
            height={92}
            style={{
              borderRadius: 22,
              marginBottom: 12,
              boxShadow: '0 8px 24px rgba(38, 92, 210, 0.18)',
            }}
          />
          <Title level="2" style={{ marginBottom: 8 }}>
            {t('appTitle')}
          </Title>
          <Text style={{ marginBottom: 16 }}>{t('welcomeDesc')}</Text>

          <ul
            style={{
              textAlign: 'left',
              margin: '0 auto 14px',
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

          <Footnote style={{ margin: '0 auto 18px', maxWidth: 440, opacity: 0.85 }}>
            {t('welcomeBookmarkTip')}
          </Footnote>

          <div className="mp-footer-actions">
            <Button size="m" onClick={onClose}>
              {t('welcomeStartBtn')}
            </Button>
            <Button
              size="m"
              mode="secondary"
              before={<Icon28FavoriteOutline width={20} height={20} />}
              disabled={favoriteAdded}
              title={t('tooltipFavorites')}
              onClick={onAddToFavorites}
            >
              {favoriteAdded ? t('actionFavoritesAdded') : t('actionFavorites')}
            </Button>
            <Button
              size="m"
              mode="outline"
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
