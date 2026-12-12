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

  it('triggers range selection on touch long-press and cancels long-press on scroll movement', () => {
    vi.useFakeTimers();
    const onToggleSelect = vi.fn();
    const photo = makePhoto([]);

    render(
      <I18nProvider initialLanguage="en">
        <PhotoCard
          photo={photo}
          index={3}
          selected={false}
          locked={false}
          onToggleSelect={onToggleSelect}
        />
      </I18nProvider>,
    );

    const card = screen.getByRole('checkbox');

    // Moving >10px cancels long-press (preserves vertical scroll)
    fireEvent.touchStart(card, { touches: [{ clientX: 50, clientY: 50 }] });
    fireEvent.touchMove(card, { touches: [{ clientX: 50, clientY: 80 }] });
    vi.advanceTimersByTime(500);
    expect(onToggleSelect).not.toHaveBeenCalled();

    // Holding stationary for 450ms triggers range selection (shiftKey = true)
    fireEvent.touchStart(card, { touches: [{ clientX: 50, clientY: 50 }] });
    vi.advanceTimersByTime(460);
    fireEvent.touchEnd(card);
    // Synthetic click immediately following long-press is suppressed
    fireEvent.click(card);
    expect(onToggleSelect).toHaveBeenCalledTimes(1);
    expect(onToggleSelect).toHaveBeenCalledWith(4242, 3, true);

    vi.useRealTimers();
  });

  it('omits tooltip when photo has no description and caps long descriptions to 200 chars', () => {
    const emptyPhoto = { ...makePhoto([]), text: '   ' };
    const { rerender } = render(
      <I18nProvider initialLanguage="ru">
        <PhotoCard
          photo={emptyPhoto}
          index={0}
          selected={false}
          locked={false}
          onToggleSelect={vi.fn()}
        />
      </I18nProvider>,
    );

    expect(screen.getByRole('checkbox')).not.toHaveAttribute('title');

    const shortPhoto = { ...makePhoto([]), text: '  Sunset over the mountains  ' };
    rerender(
      <I18nProvider initialLanguage="ru">
        <PhotoCard
          photo={shortPhoto}
          index={0}
          selected={false}
          locked={false}
          onToggleSelect={vi.fn()}
        />
      </I18nProvider>,
    );
    expect(screen.getByRole('checkbox')).toHaveAttribute('title', 'Sunset over the mountains');

    const longPhoto = { ...makePhoto([]), text: 'A'.repeat(260) };
    rerender(
      <I18nProvider initialLanguage="ru">
        <PhotoCard
          photo={longPhoto}
          index={0}
          selected={false}
          locked={false}
          onToggleSelect={vi.fn()}
        />
      </I18nProvider>,
    );
    const title = screen.getByRole('checkbox').getAttribute('title') ?? '';
    expect(title.length).toBe(200);
    expect(title.endsWith('…')).toBe(true);
  });

  it('renders capped title/description or date fallback under thumbnail when showDetails is enabled and upgrades preview size when preferLargerThumb is true', () => {
    const photo = {
      ...makePhoto([
        { type: 'p', url: 'https://cdn.vk.ru/p.jpg', width: 200, height: 150 },
        { type: 'r', url: 'https://cdn.vk.ru/r.jpg', width: 510, height: 382 },
      ]),
      text: 'Mountain Trip\nSecond line with details about the hike',
    };

    const { rerender } = render(
      <I18nProvider initialLanguage="ru">
        <PhotoCard
          photo={photo}
          index={0}
          selected={false}
          locked={false}
          showDetails={false}
          preferLargerThumb={false}
          onToggleSelect={vi.fn()}
        />
      </I18nProvider>,
    );

    expect(screen.getByRole('img')).toHaveAttribute('src', 'https://cdn.vk.ru/p.jpg');
    expect(screen.queryByText('Mountain Trip')).not.toBeInTheDocument();

    rerender(
      <I18nProvider initialLanguage="ru">
        <PhotoCard
          photo={photo}
          index={0}
          selected={false}
          locked={false}
          showDetails={true}
          preferLargerThumb={true}
          onToggleSelect={vi.fn()}
        />
      </I18nProvider>,
    );

    expect(screen.getByRole('img')).toHaveAttribute('src', 'https://cdn.vk.ru/r.jpg');
    expect(screen.getByText('Mountain Trip')).toBeInTheDocument();
    expect(screen.getByText('Second line with details about the hike')).toBeInTheDocument();

    // Empty text falls back to date line
    rerender(
      <I18nProvider initialLanguage="ru">
        <PhotoCard
          photo={{ ...photo, text: '' }}
          index={0}
          selected={false}
          locked={false}
          showDetails={true}
          preferLargerThumb={false}
          onToggleSelect={vi.fn()}
        />
      </I18nProvider>,
    );

    expect(screen.getByText(/^\d{4}\.\d{2}\.\d{2}$/)).toBeInTheDocument();
  });
});
