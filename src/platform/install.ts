export interface InstallEnv {
  userAgent: string;
  standalone: boolean;
  dismissed: boolean;
}

/** Only iOS Safari can "Add to Home Screen" and it has no install prompt, so we explain it once. */
export function shouldShowInstallHint({ userAgent, standalone, dismissed }: InstallEnv): boolean {
  if (standalone || dismissed) return false;
  const ios = /iPhone|iPad|iPod/.test(userAgent);
  const otherBrowser = /CriOS|FxiOS|EdgiOS|OPiOS/.test(userAgent);
  return ios && !otherBrowser && /Safari/.test(userAgent);
}

export function isStandalone(): boolean {
  const nav = navigator as Navigator & { standalone?: boolean };
  return nav.standalone === true || (typeof matchMedia === 'function' && matchMedia('(display-mode: standalone)').matches);
}
