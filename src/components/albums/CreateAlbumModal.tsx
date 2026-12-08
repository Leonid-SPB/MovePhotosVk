import { useState, type FormEvent } from 'react';
import {
  Button,
  Div,
  Footnote,
  FormItem,
  Input,
  ModalPage,
  ModalPageHeader,
  PanelHeaderButton,
} from '@vkontakte/vkui';
import { Icon24Cancel } from '@vkontakte/icons';
import { useI18n } from '../../i18n';

export const CREATE_ALBUM_MODAL_ID = 'create-album-modal';

interface CreateAlbumModalProps {
  id: string;
  onClose: () => void;
  onSubmit: (title: string, description: string) => Promise<void>;
}

export function CreateAlbumModal({ id, onClose, onSubmit }: CreateAlbumModalProps) {
  const { t } = useI18n();
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const handleClose = () => {
    setTitle('');
    setDescription('');
    setError(null);
    onClose();
  };

  const handleFormSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const trimmed = title.trim();
    if (!trimmed) {
      setError(t('createAlbumEmptyError'));
      return;
    }

    setSubmitting(true);
    setError(null);
    try {
      await onSubmit(trimmed, description.trim());
      handleClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <ModalPage
      id={id}
      dynamicContentHeight
      hideCloseButton
      onClose={handleClose}
      header={
        <ModalPageHeader
          after={
            <PanelHeaderButton aria-label={t('close')} title={t('close')} onClick={handleClose}>
              <Icon24Cancel />
            </PanelHeaderButton>
          }
        >
          <span className="mp-modal-title">{t('createAlbumTitle')}</span>
        </ModalPageHeader>
      }
    >
      <form onSubmit={(e) => void handleFormSubmit(e)}>
        <FormItem
          top={t('createAlbumNameLabel')}
          status={error ? 'error' : 'default'}
          bottom={error ?? undefined}
        >
          <Input
            slotProps={{ input: { 'aria-label': t('createAlbumNameLabel') } }}
            placeholder={t('createAlbumNamePlaceholder')}
            value={title}
            maxLength={128}
            disabled={submitting}
            onChange={(e) => {
              setTitle(e.target.value);
              if (error) setError(null);
            }}
          />
        </FormItem>

        <FormItem top={t('createAlbumDescLabel')}>
          <Input
            slotProps={{ input: { 'aria-label': t('createAlbumDescLabel') } }}
            placeholder={t('createAlbumDescPlaceholder')}
            value={description}
            maxLength={512}
            disabled={submitting}
            onChange={(e) => setDescription(e.target.value)}
          />
        </FormItem>

        <Div>
          <Footnote style={{ marginBottom: 12 }}>{t('createAlbumPrivacyNote')}</Footnote>
          <div className="mp-toolbar-group">
            <Button type="submit" size="m" loading={submitting} disabled={submitting}>
              {t('createAlbumSubmit')}
            </Button>
            <Button type="button" mode="secondary" size="m" onClick={handleClose}>
              {t('cancel')}
            </Button>
          </div>
        </Div>
      </form>
    </ModalPage>
  );
}
