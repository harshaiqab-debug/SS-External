interface WakeLockSentinelLike {
  release(): Promise<void>;
}

/**
 * Keep the screen on during a workout. Uses the Screen Wake Lock API, re-acquired
 * when the page becomes visible again; falls back to a muted, inline, looping
 * video (the classic iOS trick) where the API is missing.
 * Returns a function that releases it.
 */
export async function keepAwake(): Promise<() => void> {
  const wl = (navigator as Navigator & { wakeLock?: { request(type: 'screen'): Promise<WakeLockSentinelLike> } }).wakeLock;
  if (wl?.request) {
    let sentinel: WakeLockSentinelLike | null = null;
    let active = true;
    const acquire = async () => {
      try {
        sentinel = await wl.request('screen');
      } catch {
        sentinel = null;
      }
    };
    const onVisible = () => {
      if (active && document.visibilityState === 'visible') void acquire();
    };
    await acquire();
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      active = false;
      document.removeEventListener('visibilitychange', onVisible);
      void sentinel?.release().catch(() => undefined);
    };
  }

  const video = document.createElement('video');
  video.dataset.keepAwake = '';
  video.muted = true;
  video.loop = true;
  video.setAttribute('playsinline', '');
  video.setAttribute('aria-hidden', 'true');
  Object.assign(video.style, { position: 'fixed', width: '1px', height: '1px', opacity: '0', pointerEvents: 'none' });
  try {
    const canvas = document.createElement('canvas') as HTMLCanvasElement & { captureStream?: (fps?: number) => MediaStream };
    canvas.width = canvas.height = 1;
    const stream = canvas.captureStream?.(1);
    if (stream) video.srcObject = stream;
  } catch {
    /* no capture support */
  }
  document.body.appendChild(video);
  try {
    await video.play?.();
  } catch {
    /* autoplay refused; nothing else to do */
  }
  return () => {
    video.pause?.();
    video.remove();
  };
}
