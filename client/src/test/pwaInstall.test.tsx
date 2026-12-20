import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { InstallAppModal } from '../components/InstallAppModal';
import { ToastProvider } from '../components/ui/Toaster';
import { LandingPage } from '../landing/LandingPage';
import { __resetPwaForTests, detectInstallPlatform } from '../lib/pwa';

describe('detectInstallPlatform', () => {
  it('identifies iPhone, iPad, and iPadOS desktop-mode Safari', () => {
    expect(detectInstallPlatform('Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X)', 5)).toBe('ios');
    expect(detectInstallPlatform('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15', 5)).toBe('ios');
  });

  it('identifies Android, macOS Safari, and desktop Chromium browsers', () => {
    expect(detectInstallPlatform('Mozilla/5.0 (Linux; Android 15; Pixel 9) AppleWebKit/537.36 Chrome/130.0.0.0', 5)).toBe('android');
    expect(
      detectInstallPlatform(
        'Mozilla/5.0 (Macintosh; Intel Mac OS X 14_6) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.6 Safari/605.1.15',
        0,
      ),
    ).toBe('macos-safari');
    expect(
      detectInstallPlatform('Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/131.0.0.0 Safari/537.36', 0),
    ).toBe('desktop-chromium');
  });
});

describe('InstallAppModal', () => {
  afterEach(() => {
    cleanup();
  });

  beforeEach(() => {
    __resetPwaForTests();
  });

  it('pre-selects iPhone & iPad guide when on iOS and switches tabs', async () => {
    const user = userEvent.setup();
    __resetPwaForTests({ platform: 'ios', isInstalled: false, isSecureContext: true });

    render(
      <ToastProvider>
        <InstallAppModal open onClose={() => undefined} />
      </ToastProvider>,
    );

    expect(screen.getByRole('tab', { name: 'iPhone & iPad' })).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByText(/Add to Home Screen/i)).toBeInTheDocument();

    await user.click(screen.getByRole('tab', { name: 'Android' }));
    expect(screen.getByRole('tab', { name: 'Android' })).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByText(/Samsung Internet/i)).toBeInTheDocument();
  });

  it('shows one-tap install action when browser install prompt is ready', () => {
    __resetPwaForTests({ platform: 'desktop-chromium', canPromptInstall: true, isInstalled: false });

    render(
      <ToastProvider>
        <InstallAppModal open onClose={() => undefined} />
      </ToastProvider>,
    );

    expect(screen.getByRole('button', { name: 'Install now' })).toBeInTheDocument();
  });

  it('warns when opened over an insecure context and shows installed status when standalone', () => {
    __resetPwaForTests({ isInstalled: true, isSecureContext: false });

    render(
      <ToastProvider>
        <InstallAppModal open onClose={() => undefined} />
      </ToastProvider>,
    );

    expect(screen.getByText('Installed')).toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveTextContent(/HTTPS/i);
  });
});

describe('LandingPage install entry point', () => {
  afterEach(() => {
    cleanup();
  });

  beforeEach(() => {
    __resetPwaForTests({ isInstalled: false, platform: 'desktop-chromium' });
  });

  it('opens the device install guide from the landing page', async () => {
    const user = userEvent.setup();
    render(
      <MemoryRouter>
        <LandingPage />
      </MemoryRouter>,
    );

    const buttons = screen.getAllByRole('button', { name: 'Install app' });
    expect(buttons.length).toBeGreaterThan(0);

    await user.click(buttons[0]!);
    expect(screen.getByRole('dialog', { name: 'Install Smart Finance' })).toBeInTheDocument();
  });
});
