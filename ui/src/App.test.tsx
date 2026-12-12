import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { App } from './App';
import { formatBytes } from './i18n';

describe('i18n formatBytes', () => {
  it('formats zero and megabytes in Persian with Persian numerals', () => {
    expect(formatBytes(0, 'fa', true)).toBe('۰ بیت');
    expect(formatBytes(659.9 * 1024 * 1024, 'fa', true)).toBe('۶۵۹٫۹ مگابایت');
  });

  it('formats bytes in English', () => {
    expect(formatBytes(0, 'en', false)).toBe('0 B');
    expect(formatBytes(1024 * 1024, 'en', false)).toBe('1.0 MB');
  });
});

describe('App UI', () => {
  it('renders Xiaomi-inspired details screen and toggles Wi-Fi switch', async () => {
    render(<App />);

    await waitFor(() => {
      expect(screen.getByText('جزئیات')).toBeInTheDocument();
    });

    expect(screen.getByText('مدیریت اتصال شبکه')).toBeInTheDocument();
    const wifiSwitch = screen.getByRole('switch', { name: 'Wi-Fi' });
    expect(wifiSwitch).toHaveAttribute('aria-checked', 'true');

    fireEvent.click(wifiSwitch);
    await waitFor(() => {
      expect(wifiSwitch).toHaveAttribute('aria-checked', 'false');
    });
  });
});
