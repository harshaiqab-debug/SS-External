import { unlockAudio, beep, speak } from '../../src/platform/audio';
import { keepAwake } from '../../src/platform/wakeLock';
import { shouldShowInstallHint } from '../../src/platform/install';

const IPHONE_SAFARI = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1';
const IPHONE_CHROME = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/131.0 Mobile/15E148 Safari/604.1';
const DESKTOP_CHROME = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36';

afterEach(() => vi.unstubAllGlobals());

test('cues are silent no-ops without speechSynthesis/AudioContext', () => {
  vi.stubGlobal('speechSynthesis', undefined);
  vi.stubGlobal('AudioContext', undefined);
  vi.stubGlobal('webkitAudioContext', undefined);
  expect(() => { unlockAudio(); beep(); speak('Next: plank', true); }).not.toThrow();
});

test('speak uses speechSynthesis when enabled, not when disabled', () => {
  const speakSpy = vi.fn();
  vi.stubGlobal('speechSynthesis', { speak: speakSpy, cancel: vi.fn() });
  vi.stubGlobal('SpeechSynthesisUtterance', class { constructor(public text: string) {} });
  speak('x', false);
  expect(speakSpy).not.toHaveBeenCalled();
  speak('Next: plank', true);
  expect(speakSpy).toHaveBeenCalledTimes(1);
  expect(speakSpy.mock.calls[0][0].text).toBe('Next: plank');
});

test('keepAwake uses the Wake Lock API when present', async () => {
  const release = vi.fn().mockResolvedValue(undefined);
  const request = vi.fn().mockResolvedValue({ release });
  vi.stubGlobal('navigator', { ...navigator, wakeLock: { request } });
  const stop = await keepAwake();
  expect(request).toHaveBeenCalledWith('screen');
  stop();
  expect(release).toHaveBeenCalled();
});

test('keepAwake falls back without wakeLock and release is callable', async () => {
  const play = vi.spyOn(HTMLMediaElement.prototype, 'play').mockResolvedValue(undefined);
  vi.spyOn(HTMLMediaElement.prototype, 'pause').mockImplementation(() => undefined);
  const stop = await keepAwake();
  expect(typeof stop).toBe('function');
  expect(document.querySelector('video[data-keep-awake]')).not.toBeNull();
  expect(play).toHaveBeenCalled();
  stop();
  expect(document.querySelector('video[data-keep-awake]')).toBeNull();
});

test('install hint only for iOS Safari in browser', () => {
  expect(shouldShowInstallHint({ userAgent: IPHONE_SAFARI, standalone: false, dismissed: false })).toBe(true);
  expect(shouldShowInstallHint({ userAgent: IPHONE_SAFARI, standalone: true, dismissed: false })).toBe(false);
  expect(shouldShowInstallHint({ userAgent: IPHONE_SAFARI, standalone: false, dismissed: true })).toBe(false);
  expect(shouldShowInstallHint({ userAgent: IPHONE_CHROME, standalone: false, dismissed: false })).toBe(false);
  expect(shouldShowInstallHint({ userAgent: DESKTOP_CHROME, standalone: false, dismissed: false })).toBe(false);
});
