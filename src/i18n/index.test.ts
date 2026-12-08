import { describe, expect, it } from 'vitest';
import { detectInitialLanguage } from './detect';

describe('detectInitialLanguage', () => {
  it('defaults to Russian when missing or CIS language', () => {
    expect(detectInitialLanguage(undefined)).toBe('ru');
    expect(detectInitialLanguage(null)).toBe('ru');
    expect(detectInitialLanguage('ru')).toBe('ru');
    expect(detectInitialLanguage('ru-RU')).toBe('ru');
    expect(detectInitialLanguage('uk')).toBe('ru');
  });

  it('switches to English for non-Russian locales', () => {
    expect(detectInitialLanguage('en')).toBe('en');
    expect(detectInitialLanguage('en-US')).toBe('en');
    expect(detectInitialLanguage('de')).toBe('en');
  });
});
