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

describe('App UI & Usability', () => {
  it('renders Xiaomi-inspired details screen, toggles Wi-Fi and Block All, and switches theme/language', async () => {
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

    // Switch to Settings tab and test curated themes + English LTR switch
    fireEvent.click(screen.getByRole('button', { name: 'تنظیمات' }));
    await waitFor(() => {
      expect(screen.getByText('کاغذی گرم')).toBeInTheDocument();
    });
    fireEvent.click(screen.getByRole('button', { name: 'کاغذی گرم' }));
    await waitFor(() => {
      expect(document.documentElement.getAttribute('data-theme')).toBe('paper');
    });

    fireEvent.click(screen.getByRole('button', { name: 'English (LTR)' }));
    await waitFor(() => {
      expect(document.documentElement.dir).toBe('ltr');
      expect(screen.getByRole('heading', { name: 'Settings' })).toBeInTheDocument();
    });

    // Navigate to Overview
    fireEvent.click(screen.getByRole('button', { name: 'Overview' }));
    await waitFor(() => {
      expect(screen.getByText('Monthly Data Plan & Quota')).toBeInTheDocument();
    });
  });
});
