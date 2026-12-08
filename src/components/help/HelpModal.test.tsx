import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { AdaptivityProvider, AppRoot, ConfigProvider, ModalRoot } from '@vkontakte/vkui';
import { I18nProvider } from '../../i18n';
import type { AppLanguage } from '../../i18n/detect';
import { HELP_MODAL_ID, HelpModal } from './HelpModal';

function renderHelpModal(lang: AppLanguage) {
  const onClose = vi.fn();
  const onOpenLink = vi.fn();
  render(
    <ConfigProvider>
      <AdaptivityProvider>
        <AppRoot>
          <I18nProvider initialLanguage={lang}>
            <ModalRoot activeModal={HELP_MODAL_ID} onClose={onClose}>
              <HelpModal id={HELP_MODAL_ID} onClose={onClose} onOpenLink={onOpenLink} />
            </ModalRoot>
          </I18nProvider>
        </AppRoot>
      </AdaptivityProvider>
    </ConfigProvider>,
  );
  return { onClose, onOpenLink };
}

describe('HelpModal', () => {
  it('renders Russian overview, how-tos, FAQs, and MIT/ISC credits without technical storage jargon', () => {
    const { onOpenLink } = renderHelpModal('ru');

    expect(screen.getByText('Справка — Перенос Фото 4.0')).toBeInTheDocument();
    expect(screen.getByText('О приложении')).toBeInTheDocument();
    expect(screen.getByText('Главные возможности')).toBeInTheDocument();
    expect(screen.getByText('Как пользоваться: основные сценарии')).toBeInTheDocument();
    expect(screen.getByText('Частые вопросы и решение проблем')).toBeInTheDocument();
    expect(screen.getByText('Поддержка и благодарности')).toBeInTheDocument();

    // Ensure technical storage jargon like IndexedDB is not shown in user help
    expect(document.body.textContent).not.toMatch(/IndexedDB/i);

    // Expand open-source licenses accordion and verify MIT/ISC attributions
    fireEvent.click(screen.getByText('Авторы и лицензии компонентов (MIT / ISC / Apache-2.0)'));
    expect(screen.getByText(/Meta Platforms, Inc\./)).toBeInTheDocument();
    expect(screen.getByText(/Jake Archibald/)).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Группа поддержки' }));
    expect(onOpenLink).toHaveBeenCalledWith('https://vk.ru/club45558877');
  });

  it('renders English overview, how-tos, FAQs, and open-source credits', () => {
    renderHelpModal('en');

    expect(screen.getByText('Help — Move Photos 4.0')).toBeInTheDocument();
    expect(screen.getByText('About the App')).toBeInTheDocument();
    expect(screen.getByText('Highlighted Features')).toBeInTheDocument();
    expect(screen.getByText('Typical Use-Cases & How-Tos')).toBeInTheDocument();
    expect(screen.getByText('Troubleshooting & FAQ')).toBeInTheDocument();
    expect(screen.getByText('Support & Acknowledgements')).toBeInTheDocument();

    expect(document.body.textContent).not.toMatch(/IndexedDB/i);

    fireEvent.click(screen.getByText('Third-Party Credits & Licenses (MIT / ISC / Apache-2.0)'));
    expect(screen.getByText(/Igor Danchenko/)).toBeInTheDocument();
    expect(screen.getByText(/Arjun Barrett/)).toBeInTheDocument();
  });
});
