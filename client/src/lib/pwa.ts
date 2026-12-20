import { useSyncExternalStore } from 'react';
import { registerSW } from 'virtual:pwa-register';
import { onSyncChange, getSyncStatus, syncPending, startConnectivityWatcher, type SyncStatus } from './sync';
import { pendingCount } from './offline-db';
import { createTransactionRequest } from '../features/transactions/api';

export type InstallPlatform = 'ios' | 'android' | 'macos-safari' | 'desktop-chromium' | 'other';
export type InstallOutcome = 'accepted' | 'dismissed' | 'unavailable';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice?: Promise<{ outcome: 'accepted' | 'dismissed'; platform?: string }>;
}

export interface PwaState {
  offlineReady: boolean;
  needRefresh: boolean;
  online: boolean;
  syncStatus: SyncStatus;
  pendingCount: number;
  canPromptInstall: boolean;
  isInstalled: boolean;
  isNative: boolean;
  isSecureContext: boolean;
  platform: InstallPlatform;
  swSupported: boolean;
}

export interface PwaHookResult extends PwaState {
  updateApp: () => Promise<void>;
  syncNow: () => Promise<void>;
  promptInstall: () => Promise<InstallOutcome>;
  /** @deprecated Prefer `canPromptInstall` + `promptInstall()`. */
  installPrompt: { prompt: () => Promise<void> } | null;
}

export function detectInstallPlatform(uaInput?: string, maxTouchPointsInput?: number): InstallPlatform {
  if (typeof navigator === 'undefined' && uaInput === undefined) return 'other';
  const ua = uaInput ?? navigator.userAgent;
  const maxTouchPoints = maxTouchPointsInput ?? navigator.maxTouchPoints ?? 0;

  // iPhone / iPod / iPad (including iPadOS 13+ desktop Safari UA)
  if (/iPad|iPhone|iPod/i.test(ua) || (/Macintosh/i.test(ua) && maxTouchPoints > 1)) {
    return 'ios';
  }
  if (/Android/i.test(ua)) {
    return 'android';
  }
  if (/Macintosh/i.test(ua) && /Safari/i.test(ua) && !/Chrome|Chromium|Edg|OPR|Firefox|FxiOS|CriOS/i.test(ua)) {
    return 'macos-safari';
  }
  if (/Chrome|Chromium|Edg|OPR|Brave|SamsungBrowser/i.test(ua)) {
    return 'desktop-chromium';
  }
  return 'other';
}

export function isNativeApp(): boolean {
  if (typeof window === 'undefined') return false;
  const cap = (window as unknown as { Capacitor?: { isNativePlatform?: () => boolean } }).Capacitor;
  return Boolean(cap?.isNativePlatform?.());
}

export function isStandaloneDisplay(): boolean {
  if (typeof window === 'undefined') return false;
  if (isNativeApp()) return true;
  const nav = navigator as Navigator & { standalone?: boolean };
  if (nav.standalone === true) return true;
  return Boolean(
    window.matchMedia?.('(display-mode: standalone)').matches ||
      window.matchMedia?.('(display-mode: window-controls-overlay)').matches ||
      window.matchMedia?.('(display-mode: fullscreen)').matches,
  );
}

let initialized = false;
let deferredPrompt: BeforeInstallPromptEvent | null = null;
let updateServiceWorker: ((reloadPage?: boolean) => Promise<void>) | null = null;
const subscribers = new Set<() => void>();

let state: PwaState = {
  offlineReady: false,
  needRefresh: false,
  online: typeof navigator !== 'undefined' ? navigator.onLine : true,
  syncStatus: typeof navigator !== 'undefined' ? getSyncStatus() : 'idle',
  pendingCount: 0,
  canPromptInstall: false,
  isInstalled: false,
  isNative: false,
  isSecureContext: typeof window !== 'undefined' ? Boolean(window.isSecureContext) : true,
  platform: 'other',
  swSupported: typeof navigator !== 'undefined' ? 'serviceWorker' in navigator : false,
};

function emit(patch?: Partial<PwaState>): void {
  if (patch) {
    state = { ...state, ...patch };
  }
  for (const listener of subscribers) listener();
}

function subscribe(listener: () => void): () => void {
  subscribers.add(listener);
  return () => {
    subscribers.delete(listener);
  };
}

function getSnapshot(): PwaState {
  return state;
}

/**
 * Registers the service worker, offline sync watcher, and install-prompt
 * listeners once at app startup so `beforeinstallprompt` is never missed on
 * public routes (/ , /login, /signup) before signing in.
 */
export function initPwa(): void {
  if (initialized || typeof window === 'undefined') return;
  initialized = true;

  const native = isNativeApp();
  const swSupported = 'serviceWorker' in navigator;

  state = {
    ...state,
    online: navigator.onLine,
    syncStatus: getSyncStatus(),
    isNative: native,
    isInstalled: isStandaloneDisplay(),
    isSecureContext: Boolean(window.isSecureContext),
    platform: detectInstallPlatform(),
    swSupported,
  };

  window.addEventListener('online', () => emit({ online: true, syncStatus: getSyncStatus() }));
  window.addEventListener('offline', () => emit({ online: false, syncStatus: getSyncStatus() }));

  window.addEventListener('beforeinstallprompt', (event) => {
    event.preventDefault();
    deferredPrompt = event as BeforeInstallPromptEvent;
    emit({ canPromptInstall: true });
  });

  window.addEventListener('appinstalled', () => {
    deferredPrompt = null;
    emit({ canPromptInstall: false, isInstalled: true });
  });

  const displayQuery = window.matchMedia?.('(display-mode: standalone)');
  displayQuery?.addEventListener?.('change', () => {
    emit({ isInstalled: isStandaloneDisplay() });
  });

  if (import.meta.env.MODE === 'test') return;

  if (swSupported && !native) {
    updateServiceWorker = registerSW({
      immediate: true,
      onRegisteredSW: (_url, registration) => {
        if (registration) {
          const timer = window.setInterval(() => void registration.update(), 60 * 60 * 1000);
          void timer;
        }
      },
      onNeedRefresh: () => emit({ needRefresh: true }),
      onOfflineReady: () => emit({ offlineReady: true }),
    });
  }

  startConnectivityWatcher(async (payload) => {
    await createTransactionRequest(payload);
  });

  onSyncChange(() => {
    void pendingCount()
      .then((count) => emit({ pendingCount: count, syncStatus: getSyncStatus() }))
      .catch(() => emit({ syncStatus: getSyncStatus() }));
  });

  void pendingCount()
    .then((count) => emit({ pendingCount: count }))
    .catch(() => undefined);
}

export async function promptInstall(): Promise<InstallOutcome> {
  if (!deferredPrompt) return 'unavailable';
  const promptEvent = deferredPrompt;
  deferredPrompt = null;
  emit({ canPromptInstall: false });
  try {
    await promptEvent.prompt();
    const choice = promptEvent.userChoice ? await promptEvent.userChoice : { outcome: 'accepted' as const };
    if (choice.outcome === 'accepted') {
      emit({ isInstalled: true, canPromptInstall: false });
    }
    return choice.outcome;
  } catch {
    return 'dismissed';
  }
}

export async function updateApp(): Promise<void> {
  if (updateServiceWorker) {
    await updateServiceWorker(true);
  }
  emit({ needRefresh: false });
}

export async function syncNow(): Promise<void> {
  await syncPending(async (payload) => {
    await createTransactionRequest(payload);
  });
}

const legacyInstallPrompt = {
  prompt: async () => {
    const outcome = await promptInstall();
    if (outcome === 'dismissed') throw new Error('Install dismissed');
  },
};

/** Test-only helper to reset singleton state between isolated tests if needed. */
export function __resetPwaForTests(overrides?: Partial<PwaState>): void {
  initialized = true;
  deferredPrompt = null;
  state = {
    offlineReady: false,
    needRefresh: false,
    online: true,
    syncStatus: 'idle',
    pendingCount: 0,
    canPromptInstall: false,
    isInstalled: false,
    isNative: false,
    isSecureContext: true,
    platform: 'desktop-chromium',
    swSupported: true,
    ...overrides,
  };
  emit();
}

/** Subscribes to the shared PWA installation, offline, and sync state. */
export function usePwa(): PwaHookResult {
  initPwa();
  const snapshot = useSyncExternalStore(subscribe, getSnapshot, getSnapshot);

  return {
    ...snapshot,
    updateApp,
    syncNow,
    promptInstall,
    installPrompt: snapshot.canPromptInstall ? legacyInstallPrompt : null,
  };
}

export { registerSW };
