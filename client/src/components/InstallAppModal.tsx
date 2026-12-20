import { useEffect, useState } from 'react';
import { cn } from '../lib/cn';
import { usePwa, type InstallPlatform } from '../lib/pwa';
import { Button } from './ui/Button';
import { Modal } from './ui/Modal';
import { Pill } from './ui/Pill';
import { useOptionalToast } from './ui/Toaster';

type GuideTab = 'ios' | 'android' | 'desktop';

function defaultTabForPlatform(platform: InstallPlatform): GuideTab {
  if (platform === 'ios') return 'ios';
  if (platform === 'android') return 'android';
  return 'desktop';
}

const GUIDE_TABS: Array<{ id: GuideTab; label: string }> = [
  { id: 'desktop', label: 'Desktop' },
  { id: 'android', label: 'Android' },
  { id: 'ios', label: 'iPhone & iPad' },
];

export function useInstallAction() {
  const pwa = usePwa();
  const toast = useOptionalToast();
  const [open, setOpen] = useState(false);

  const triggerInstall = async () => {
    if (pwa.isInstalled) {
      setOpen(true);
      return;
    }
    if (pwa.canPromptInstall) {
      const outcome = await pwa.promptInstall();
      if (outcome === 'accepted') {
        toast?.showToast('Smart Finance is being installed on this device.', 'success');
        return;
      }
      if (outcome === 'dismissed') {
        toast?.showToast('Installation was dismissed. You can install anytime from Settings.', 'info');
        return;
      }
    }
    setOpen(true);
  };

  return {
    ...pwa,
    modalOpen: open,
    openModal: () => setOpen(true),
    closeModal: () => setOpen(false),
    triggerInstall,
  };
}

export function InstallAppModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { canPromptInstall, isInstalled, isNative, isSecureContext, platform, promptInstall } = usePwa();
  const toast = useOptionalToast();
  const [tab, setTab] = useState<GuideTab>(() => defaultTabForPlatform(platform));

  useEffect(() => {
    if (open) setTab(defaultTabForPlatform(platform));
  }, [open, platform]);

  const handleOneTapInstall = async () => {
    const outcome = await promptInstall();
    if (outcome === 'accepted') {
      toast?.showToast('Smart Finance installed.', 'success');
      onClose();
    } else if (outcome === 'dismissed') {
      toast?.showToast('Installation was dismissed.', 'info');
    }
  };

  return (
    <Modal open={open} onClose={onClose} title="Install Smart Finance" wide>
      <div className="flex flex-col gap-4">
        {isInstalled ? (
          <div className="flex items-center justify-between gap-3 rounded-[10px] border border-line bg-panel px-4 py-3">
            <div>
              <p className="text-sm font-medium text-ink">
                {isNative ? 'Running in the native app' : 'Installed on this device'}
              </p>
              <p className="mt-0.5 text-[13px] text-muted">
                Smart Finance launches in its own window and saves offline entries automatically.
              </p>
            </div>
            <Pill tone="positive">Installed</Pill>
          </div>
        ) : (
          <p className="text-[14px] leading-relaxed text-muted">
            Install Smart Finance on your phone, tablet, or computer for a dedicated app window, home-screen icon, and offline ledger queue.
          </p>
        )}

        {!isSecureContext ? (
          <div role="status" className="rounded-[10px] border border-[#fde68a] bg-[#fffbeb] px-4 py-3 text-[13px] leading-relaxed text-[#92400e]">
            Browsers only enable app installation and offline caching on <strong>HTTPS</strong> or{' '}
            <strong>localhost</strong>. Open this app over an HTTPS link on this device to install it.
          </div>
        ) : null}

        {canPromptInstall && !isInstalled ? (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-[10px] border border-line bg-raised px-4 py-3">
            <div>
              <p className="text-sm font-medium text-ink">Ready for one-tap install</p>
              <p className="mt-0.5 text-[13px] text-muted">Add Smart Finance directly to your apps and home screen.</p>
            </div>
            <Button variant="accent" size="sm" onClick={() => void handleOneTapInstall()}>
              Install now
            </Button>
          </div>
        ) : null}

        <div>
          <div role="tablist" aria-label="Device instructions" className="flex gap-1 rounded-[10px] border border-line bg-panel p-1">
            {GUIDE_TABS.map((item) => {
              const active = tab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => setTab(item.id)}
                  className={cn(
                    'flex-1 cursor-pointer rounded-[8px] px-3 py-1.5 text-[13px] font-medium transition-colors',
                    active ? 'bg-surface text-ink' : 'text-muted hover:text-ink',
                  )}
                >
                  {item.label}
                </button>
              );
            })}
          </div>

          <div className="mt-3 rounded-[10px] border border-line bg-panel p-4 text-[14px] leading-relaxed text-ink">
            {tab === 'ios' ? (
              <ol className="list-decimal space-y-2 pl-5">
                <li>
                  Open this site in <strong>Safari</strong> (or Chrome/Edge on iOS 16.4+).
                </li>
                <li>
                  Tap the <strong>Share</strong> button (the square with an upward arrow in the toolbar).
                </li>
                <li>
                  Scroll down and tap <strong>Add to Home Screen</strong>, then tap <strong>Add</strong>.
                </li>
              </ol>
            ) : null}

            {tab === 'android' ? (
              <ol className="list-decimal space-y-2 pl-5">
                <li>
                  Open this site in <strong>Chrome</strong>, <strong>Edge</strong>, or <strong>Samsung Internet</strong>.
                </li>
                <li>
                  Tap the browser menu (<strong>⋮</strong>) and choose <strong>Install app</strong> (or{' '}
                  <strong>Add to Home screen</strong>).
                </li>
                <li>
                  Confirm <strong>Install</strong> to add the launcher icon and offline app shell.
                </li>
              </ol>
            ) : null}

            {tab === 'desktop' ? (
              <ul className="list-disc space-y-2 pl-5">
                <li>
                  <strong>Windows, Mac, Linux, Chromebook (Chrome / Edge / Brave):</strong> click the install icon in the
                  address bar, or open the browser menu → <strong>Apps</strong> / <strong>Cast, save, and share</strong>{' '}
                  → <strong>Install Smart Finance</strong>.
                </li>
                <li>
                  <strong>macOS Safari (Sonoma or newer):</strong> in the top menu bar choose <strong>File</strong> →{' '}
                  <strong>Add to Dock…</strong>.
                </li>
              </ul>
            ) : null}
          </div>
        </div>

        <div className="flex justify-end">
          <Button variant="secondary" size="sm" onClick={onClose}>
            Done
          </Button>
        </div>
      </div>
    </Modal>
  );
}
