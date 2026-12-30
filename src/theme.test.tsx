import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { App } from './ui/App';

describe('Appearance', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    document.querySelector('meta[name="theme-color"]')?.remove();
  });

  it('switches from the header and restores the preference on reopening', async () => {
    const user = userEvent.setup();
    const meta = document.createElement('meta');
    meta.name = 'theme-color';
    meta.content = '#16a34a';
    document.head.append(meta);
    const { unmount } = render(<App />);
    await screen.findByRole('region', { name: '每日汇总' });

    await user.click(screen.getByRole('button', { name: '切换到暗色主题' }));
    expect(document.documentElement).toHaveAttribute('data-theme', 'dark');
    expect(meta.content).toBe('#101619');
    unmount();

    render(<App />);
    await screen.findByRole('region', { name: '每日汇总' });
    expect(document.documentElement).toHaveAttribute('data-theme', 'dark');
    await user.click(screen.getByRole('button', { name: '设置' }));
    expect(screen.getByRole('radio', { name: '暗色' })).toBeChecked();
    await user.click(screen.getByRole('button', { name: '切换到浅色主题' }));
    expect(screen.getByRole('radio', { name: '浅色' })).toBeChecked();
    expect(document.documentElement).toHaveAttribute('data-theme', 'light');
    expect(meta.content).toBe('#16a34a');
  });

  it('follows system changes only when the system option is selected', async () => {
    const user = userEvent.setup();
    const media = Object.assign(new EventTarget(), { matches: true });
    vi.stubGlobal('matchMedia', (query: string) =>
      query === '(prefers-color-scheme: dark)' ? media : undefined
    );
    function setSystemDark(dark: boolean) {
      act(() => {
        media.matches = dark;
        media.dispatchEvent(new Event('change'));
      });
    }

    render(<App />);
    await screen.findByRole('region', { name: '每日汇总' });
    await user.click(screen.getByRole('button', { name: '设置' }));
    const system = screen.getByRole('radio', { name: '跟随系统' });
    expect(system).toBeChecked();
    expect(document.documentElement).toHaveAttribute('data-theme', 'dark');
    setSystemDark(false);
    expect(document.documentElement).toHaveAttribute('data-theme', 'light');

    await user.click(screen.getByRole('radio', { name: '暗色' }));
    setSystemDark(true);
    setSystemDark(false);
    expect(document.documentElement).toHaveAttribute('data-theme', 'dark');
    await user.click(system);
    expect(document.documentElement).toHaveAttribute('data-theme', 'light');
  });
});
