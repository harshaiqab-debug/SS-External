// Test stand-in for vite-plugin-pwa's virtual module (the plugin is off under Vitest).
type Opts = { onNeedRefresh?: () => void; onRegisteredSW?: (url: string, r?: ServiceWorkerRegistration) => void };
export const pwaMock = {
  opts: null as Opts | null,
  updateSW: vi.fn(async (_reload?: boolean) => {}),
};
export function registerSW(opts: Opts = {}) {
  pwaMock.opts = opts;
  return pwaMock.updateSW;
}
