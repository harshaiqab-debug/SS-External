import { useEffect, useState } from 'react';
import { registerSW } from 'virtual:pwa-register';

/**
 * The app works offline, so the browser keeps serving the saved copy until a new
 * version is installed and the page reloads. We register the service worker
 * ourselves, check for updates whenever the app comes back to the foreground
 * (and hourly), and let Home offer "Update now" rather than reloading on our own,
 * so an update can never interrupt a workout.
 */
let available = false;
let applyUpdate: ((reload?: boolean) => Promise<void>) | null = null;
const listeners = new Set<(v: boolean) => void>();

export function startUpdateChecks(): void {
  if (applyUpdate) return;
  applyUpdate = registerSW({
    immediate: true,
    onNeedRefresh() {
      available = true;
      listeners.forEach((l) => l(true));
    },
    onRegisteredSW(_url, reg) {
      if (!reg) return;
      const check = () => void reg.update().catch(() => undefined);
      document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'visible') check();
      });
      setInterval(check, 60 * 60 * 1000);
    },
  });
}

export function useUpdateAvailable(): [boolean, () => void] {
  const [isAvailable, setAvailable] = useState(available);
  useEffect(() => {
    listeners.add(setAvailable);
    return () => {
      listeners.delete(setAvailable);
    };
  }, []);
  return [isAvailable, () => void applyUpdate?.(true)];
}
