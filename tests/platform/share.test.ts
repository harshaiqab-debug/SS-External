import { shareOrDownload } from '../../src/platform/share';

afterEach(() => vi.unstubAllGlobals());
const bytes = new Uint8Array([1, 2, 3]);

test('uses the share sheet with a file when available', async () => {
  const share = vi.fn().mockResolvedValue(undefined);
  vi.stubGlobal('navigator', { ...navigator, share, canShare: () => true });
  expect(await shareOrDownload(bytes, 'strength-2026-11-28-push.fit')).toBe('shared');
  const file = share.mock.calls[0][0].files[0] as File;
  expect(file.name).toBe('strength-2026-11-28-push.fit');
  expect(file.size).toBe(3);
});

test('cancelling the share sheet is not an error', async () => {
  const err = Object.assign(new Error('cancel'), { name: 'AbortError' });
  vi.stubGlobal('navigator', { ...navigator, share: vi.fn().mockRejectedValue(err), canShare: () => true });
  expect(await shareOrDownload(bytes, 'a.fit')).toBe('cancelled');
});

test('falls back to a download without file sharing', async () => {
  vi.stubGlobal('navigator', { ...navigator, share: undefined, canShare: undefined });
  const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
  URL.createObjectURL = vi.fn(() => 'blob:x');
  URL.revokeObjectURL = vi.fn();
  expect(await shareOrDownload(bytes, 'a.fit')).toBe('downloaded');
  expect(click).toHaveBeenCalled();
});

test('a share failure other than cancel is reported, not turned into a download', async () => {
  const err = Object.assign(new Error('busy'), { name: 'InvalidStateError' });
  vi.stubGlobal('navigator', { ...navigator, share: vi.fn().mockRejectedValue(err), canShare: () => true });
  const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
  expect(await shareOrDownload(bytes, 'a.fit')).toBe('failed');
  expect(click).not.toHaveBeenCalled();
});
