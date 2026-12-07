import {
  Accordion,
  Button,
  Div,
  Footnote,
  Group,
  Header,
  ModalPage,
  ModalPageHeader,
  PanelHeaderButton,
  Separator,
  Text,
} from '@vkontakte/vkui';
import { Icon24Cancel } from '@vkontakte/icons';
import { APP_CONFIG } from '../../config/constants';
import { useI18n } from '../../i18n';
import {
  APACHE_LICENSE_NOTICE,
  HELP_CONTENT,
  ISC_LICENSE_NOTICE,
  MIT_LICENSE_NOTICE,
  OPEN_SOURCE_CREDITS,
} from '../../i18n/helpContent';

export const HELP_MODAL_ID = 'help-modal';

interface HelpModalProps {
  id: string;
  onClose: () => void;
  onOpenLink: (url: string) => void;
}

export function HelpModal({ id, onClose, onOpenLink }: HelpModalProps) {
  const { t, language } = useI18n();
  const guide = language === 'en' ? HELP_CONTENT.en : HELP_CONTENT.ru;

  return (
    <ModalPage
      id={id}
      className="mp-help-modal"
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
          <span className="mp-modal-title">{t('helpTitle')}</span>
        </ModalPageHeader>
      }
    >
      <Group header={<Header>{guide.overviewHeading}</Header>}>
        <Div>
          <Text className="mp-help-intro">{guide.overviewIntro}</Text>
          <Text weight="2" className="mp-help-subheading">
            {guide.featuresHeading}
          </Text>
          <ul className="mp-help-feature-list">
            {guide.features.map((feat) => (
              <li key={feat.title}>
                <Text>
                  <strong>{feat.title}:</strong> {feat.description}
                </Text>
              </li>
            ))}
          </ul>
        </Div>
      </Group>

      <Group header={<Header>{guide.howToHeading}</Header>}>
        {guide.howTos.map((item, idx) => (
          <Accordion key={item.id} id={`help-howto-${item.id}`} defaultExpanded={idx === 0}>
            <Accordion.Summary multiline>
              <Text weight="2">{item.title}</Text>
            </Accordion.Summary>
            <Accordion.Content>
              <Div className="mp-help-accordion-body">
                {item.intro && <Text className="mp-help-paragraph">{item.intro}</Text>}
                <ol className="mp-help-steps">
                  {item.steps.map((step, stepIdx) => (
                    <li key={stepIdx}>
                      <Text>{step}</Text>
                    </li>
                  ))}
                </ol>
                {item.tip && <Footnote className="mp-help-tip">{item.tip}</Footnote>}
              </Div>
            </Accordion.Content>
          </Accordion>
        ))}
      </Group>

      <Group header={<Header>{guide.faqHeading}</Header>}>
        {guide.faqs.map((faq) => (
          <Accordion key={faq.id} id={`help-faq-${faq.id}`}>
            <Accordion.Summary multiline>
              <Text weight="2">{faq.question}</Text>
            </Accordion.Summary>
            <Accordion.Content>
              <Div className="mp-help-accordion-body">
                <Text>{faq.answer}</Text>
              </Div>
            </Accordion.Content>
          </Accordion>
        ))}
      </Group>

      <Group header={<Header>{guide.supportHeading}</Header>}>
        <Div>
          <Text className="mp-help-paragraph">{guide.supportIntro}</Text>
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
              {guide.supportAuthorLabel}
            </Button>
          </div>
          <Footnote className="mp-help-muted">{guide.appLicenseNotice}</Footnote>
        </Div>

        <Separator />

        <Accordion id="help-open-source-licenses">
          <Accordion.Summary multiline>
            <Footnote>{guide.licensesAccordionTitle}</Footnote>
          </Accordion.Summary>
          <Accordion.Content>
            <Div className="mp-help-accordion-body">
              <Footnote className="mp-help-paragraph">{guide.acknowledgementsIntro}</Footnote>
              <ul className="mp-help-credits-list">
                {OPEN_SOURCE_CREDITS.map((credit) => (
                  <li key={credit.name}>
                    <Footnote>
                      <strong>{credit.name}</strong> ({credit.license}) — {credit.copyright}
                    </Footnote>
                  </li>
                ))}
              </ul>
              <div className="mp-help-license-box">
                <Footnote weight="2">{guide.mitNoticeTitle}</Footnote>
                <Footnote className="mp-help-license-text">{MIT_LICENSE_NOTICE}</Footnote>
              </div>
              <div className="mp-help-license-box">
                <Footnote weight="2">{guide.iscNoticeTitle}</Footnote>
                <Footnote className="mp-help-license-text">{ISC_LICENSE_NOTICE}</Footnote>
              </div>
              <div className="mp-help-license-box">
                <Footnote weight="2">{guide.apacheNoticeTitle}</Footnote>
                <Footnote className="mp-help-license-text">{APACHE_LICENSE_NOTICE}</Footnote>
              </div>
            </Div>
          </Accordion.Content>
        </Accordion>
      </Group>
    </ModalPage>
  );
}
