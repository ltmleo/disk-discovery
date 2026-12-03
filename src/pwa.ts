/**
 * Installable app (PWA): service worker registration, the install prompt and persistent storage.
 *
 * - Chrome/Edge/Android fire `beforeinstallprompt`: we keep it and show our own "Instalar" button.
 * - iOS/iPadOS Safari never does: the UI explains Share → "Adicionar à Tela de Início".
 *   On iOS the installed app has its OWN storage, separate from Safari: hence the backup code.
 * - `navigator.storage.persist()` asks the browser not to evict our data under storage pressure.
 */
import { track } from './analytics';

interface InstallPromptEvent extends Event {
  prompt(): Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

let deferred: InstallPromptEvent | null = null;
const listeners = new Set<() => void>();
const notify = () => listeners.forEach((fn) => fn());

export const isStandalone = (): boolean =>
  globalThis.matchMedia?.('(display-mode: standalone)').matches || (navigator as Navigator & { standalone?: boolean }).standalone === true;

/** iPhone/iPad Safari (iPadOS reports itself as a Mac with touch). */
export const isIOS = (): boolean =>
  /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.userAgent.includes('Macintosh') && navigator.maxTouchPoints > 1);

export type InstallState = 'installed' | 'prompt' | 'ios' | 'unsupported';

export function installState(): InstallState {
  if (isStandalone()) return 'installed';
  if (deferred) return 'prompt';
  if (isIOS()) return 'ios';
  return 'unsupported';
}

export function onInstallChange(fn: () => void): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

/** Shows the browser's install dialog (Chrome/Android). Resolves true when accepted. */
export async function promptInstall(source: string): Promise<boolean> {
  if (!deferred) return false;
  const ev = deferred;
  deferred = null;
  await ev.prompt();
  const { outcome } = await ev.userChoice;
  track('install_prompt', { outcome, source });
  notify();
  return outcome === 'accepted';
}

export function initPwa(): void {
  addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault(); // keep it for our own button instead of the mini-infobar
    deferred = e as InstallPromptEvent;
    notify();
  });
  addEventListener('appinstalled', () => {
    deferred = null;
    track('app_installed', {});
    void requestPersistence();
    notify();
  });
  if (isStandalone()) void requestPersistence();

  if (import.meta.env.PROD && 'serviceWorker' in navigator) {
    addEventListener('load', () => {
      navigator.serviceWorker.register(`${import.meta.env.BASE_URL}sw.js`, { scope: import.meta.env.BASE_URL }).catch(() => undefined);
    });
  }
}

export type Persistence = 'persistent' | 'best-effort' | 'unknown';

export async function persistence(): Promise<Persistence> {
  try {
    if (!navigator.storage?.persisted) return 'unknown';
    return (await navigator.storage.persisted()) ? 'persistent' : 'best-effort';
  } catch {
    return 'unknown';
  }
}

/** Asks once per session; browsers decide (Chrome grants to installed/engaged sites, Firefox asks). */
let asked: Promise<Persistence> | null = null;
export function requestPersistence(): Promise<Persistence> {
  asked ??= (async () => {
    try {
      if (!navigator.storage?.persist) return 'unknown';
      return (await navigator.storage.persist()) ? 'persistent' : 'best-effort';
    } catch {
      return 'unknown';
    }
  })();
  return asked;
}
