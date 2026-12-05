import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { I18nProvider } from '../../i18n';
import type { VkPhoto } from '../../domain/types';
import { PhotoCard } from './PhotoCard';

function makePhoto(sizes: VkPhoto['sizes']): VkPhoto {
  return {
    id: 4242,
    album_id: 101,
    owner_id: 100001,
    date: 1700000000,
    text: '',
    sizes,
    likes: { count: 7 },
    comments: { count: 2 },
    reposts: { count: 0 },
  };
}

describe('PhotoCard preview fallback', () => {
  it('cycles through alternate photo sizes on image error and renders clean fallback placeholder when all fail', () => {
    const photo = makePhoto([
      { type: 'p', url: 'https://cdn.vk.ru/p.jpg?sign=abc', width: 200, height: 150 },
      { type: 'm', url: 'https://cdn.vk.ru/m.jpg?sign=def', width: 130, height: 97 },
    ]);

    render(
      <I18nProvider initialLanguage="ru">
        <PhotoCard
          photo={photo}
          index={0}
          selected={false}
          locked={false}
          onToggleSelect={vi.fn()}
        />
      </I18nProvider>,
    );

    const img1 = screen.getByRole('img');
    expect(img1).toHaveAttribute('src', 'https://cdn.vk.ru/p.jpg?sign=abc');

    // First URL fails -> seamlessly falls back to alternate size URL (unmodified)
    fireEvent.error(img1);
    const img2 = screen.getByRole('img');
    expect(img2).toHaveAttribute('src', 'https://cdn.vk.ru/m.jpg?sign=def');

    // All candidate URLs fail -> renders structured fallback placeholder instead of logo150.png
    fireEvent.error(img2);
    expect(screen.getByText('Изображение недоступно')).toBeInTheDocument();
    expect(screen.getByText('#4242')).toBeInTheDocument();
    expect(screen.queryByRole('img', { name: 'Изображение недоступно' })).toBeInTheDocument();
  });

  it('renders fallback placeholder immediately when photo has no sizes', () => {
    const photo = makePhoto([]);

    render(
      <I18nProvider initialLanguage="en">
        <PhotoCard
          photo={photo}
          index={0}
          selected={false}
          locked={false}
          onToggleSelect={vi.fn()}
        />
      </I18nProvider>,
    );

    expect(screen.getByText('Image unavailable')).toBeInTheDocument();
    expect(screen.getByText('#4242')).toBeInTheDocument();
  });
});
