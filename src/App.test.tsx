import { describe, expect, it } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { App } from './App';
import { createMockVkBridge } from './platform/mockBridge';
import type { LaunchParams } from './platform/launchParams';

const mockLaunchParams: LaunchParams = {
  vkUserId: 100001,
  vkAppId: 54931713,
  vkPlatform: 'desktop_web',
  vkLanguage: 'ru',
  isMockForced: true,
  isEmbeddedInVk: false,
};

describe('App Phase 1 shell', () => {
  it('initializes with Mock Bridge, displays VK App 4.0 status, and toggles RU/EN', async () => {
    const bridge = createMockVkBridge(100001);
    render(<App bridgeOverride={bridge} launchParamsOverride={mockLaunchParams} />);

    await waitFor(() => {
      expect(screen.getByText('54931713')).toBeInTheDocument();
    });
    expect(screen.getByText('Перенос Фото 4.0')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Русский' }));
    expect(screen.getByText('Move Photos 4.0')).toBeInTheDocument();
  });

  it('falls back to photos-only scope if photos,groups auth fails', async () => {
    const base = createMockVkBridge(100001);
    const bridge = {
      ...base,
      async getAuthToken(appId: number, scope: string) {
        if (scope.includes('groups')) {
          throw new Error('User denied groups');
        }
        return base.getAuthToken(appId, scope);
      },
    };

    render(<App bridgeOverride={bridge} launchParamsOverride={mockLaunchParams} />);

    await waitFor(() => {
      expect(
        screen.getByText(
          'Доступ к сообществам не предоставлен. Доступны только личные альбомы.',
        ),
      ).toBeInTheDocument();
    });
  });
});
