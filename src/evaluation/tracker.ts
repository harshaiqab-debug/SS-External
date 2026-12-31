import type { NormalizedLandmark, PoseLandmarker } from '@mediapipe/tasks-vision';
import loaderUrl from '@mediapipe/tasks-vision/vision_wasm_internal.js?url';
import wasmUrl from '@mediapipe/tasks-vision/vision_wasm_internal.wasm?url';
import modelUrl from './model/pose_landmarker_full.task?url';
import type { Frame } from './types';

/**
 * Body tracking, on this device only. The three files (about 21 MB) are served by
 * the app itself, fetched the first time a clip is checked, and kept in their own
 * cache so the check works without signal. They are not part of the app's own
 * offline download. The library is pinned to a version that sends nothing home:
 * later ones report usage to Google.
 */
const CACHE = 'exercise-evaluation-v1';
const FILES = [
  { url: loaderUrl, type: 'text/javascript', size: 0.32 },
  { url: wasmUrl, type: 'application/wasm', size: 11.2 },
  { url: modelUrl, type: 'application/octet-stream', size: 9.4 },
];
const TOTAL = FILES.reduce((s, f) => s + f.size, 0);

export class DownloadError extends Error {}
export class VideoError extends Error {
  constructor(readonly reason: 'unreadable' | 'too-long' | 'too-short') {
    super(reason);
  }
}
export class Cancelled extends Error {}

const openCache = async () => {
  try {
    return typeof caches === 'undefined' ? null : await caches.open(CACHE);
  } catch {
    return null; // private browsing: works, but downloads each time
  }
};

/** True once the tracking files are on the phone. */
export async function trackerReady(): Promise<boolean> {
  const cache = await openCache();
  if (!cache) return false;
  return (await Promise.all(FILES.map((f) => cache.match(f.url)))).every(Boolean);
}

async function getFile(url: string, onBytes: (share: number) => void, signal: AbortSignal): Promise<ArrayBuffer> {
  const cache = await openCache();
  const kept = await cache?.match(url);
  if (kept) {
    onBytes(1);
    return kept.arrayBuffer();
  }
  let res: Response;
  try {
    res = await fetch(url, { signal });
    if (!res.ok || !res.body) throw new Error(String(res.status));
    const length = Number(res.headers.get('content-length')) || 0;
    const reader = res.body.getReader();
    const chunks: Uint8Array[] = [];
    let got = 0;
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      chunks.push(value);
      got += value.length;
      if (length) onBytes(Math.min(1, got / length));
    }
    const buffer = await new Blob(chunks as BlobPart[]).arrayBuffer();
    onBytes(1);
    try {
      await cache?.put(url, new Response(buffer.slice(0)));
    } catch {
      /* no room to keep it: still works this time */
    }
    return buffer;
  } catch {
    if (signal.aborted) throw new Cancelled();
    throw new DownloadError('download');
  }
}

/** Drop files left behind by an older version of the app. */
async function tidyCache() {
  const cache = await openCache();
  if (!cache) return;
  const keep = new Set(FILES.map((f) => new URL(f.url, location.href).href));
  for (const r of await cache.keys()) if (!keep.has(r.url)) await cache.delete(r);
}

export async function loadTracker(onProgress: (share: number) => void, signal: AbortSignal): Promise<PoseLandmarker> {
  const got = FILES.map(() => 0);
  const buffers = await Promise.all(
    FILES.map((f, i) =>
      getFile(f.url, (share) => {
        got[i] = share;
        onProgress(FILES.reduce((s, x, k) => s + x.size * got[k], 0) / TOTAL);
      }, signal),
    ),
  );
  void tidyCache().catch(() => undefined);
  let vision: typeof import('@mediapipe/tasks-vision');
  try {
    vision = await import('@mediapipe/tasks-vision');
  } catch {
    throw new DownloadError('library');
  }
  const [wasmLoaderPath, wasmBinaryPath] = [0, 1].map((i) =>
    URL.createObjectURL(new Blob([buffers[i]], { type: FILES[i].type })),
  );
  try {
    return await vision.PoseLandmarker.createFromOptions(
      { wasmLoaderPath, wasmBinaryPath },
      { baseOptions: { modelAssetBuffer: new Uint8Array(buffers[2]), delegate: 'CPU' }, runningMode: 'VIDEO', numPoses: 1 },
    );
  } finally {
    URL.revokeObjectURL(wasmLoaderPath);
    URL.revokeObjectURL(wasmBinaryPath);
  }
}

const FPS = 15;
const MAX_SECONDS = 90;
/** Longest side the tracker sees; it works on a 256-pixel square, so more only costs time. */
const MAX_SIDE = 640;

const once = (target: EventTarget, ok: string, ms: number) =>
  new Promise<void>((resolve, reject) => {
    const done = (f: () => void) => () => {
      clearTimeout(timer);
      target.removeEventListener(ok, good);
      target.removeEventListener('error', bad);
      f();
    };
    const good = done(resolve);
    const bad = done(() => reject(new VideoError('unreadable')));
    const timer = setTimeout(bad, ms);
    target.addEventListener(ok, good);
    target.addEventListener('error', bad);
  });

/** Safari can report a seek as done before the new picture is ready to draw. */
function nextPicture(video: HTMLVideoElement): Promise<void> {
  return new Promise((resolve) => {
    const timer = setTimeout(resolve, 80);
    video.requestVideoFrameCallback?.(() => {
      clearTimeout(timer);
      resolve();
    });
  });
}

/** Step through the clip and track the body in each frame. */
export async function trackVideo(
  url: string, tracker: PoseLandmarker, onProgress: (share: number) => void, signal: AbortSignal,
): Promise<Frame[]> {
  const video = document.createElement('video');
  video.muted = true;
  video.playsInline = true;
  video.preload = 'auto';
  const ready = once(video, 'loadeddata', 20_000);
  video.src = url;
  video.load();
  try {
    // iPhone only decodes pictures after playback has been asked for once
    void video.play().then(() => video.pause()).catch(() => undefined);
    await ready;
    video.pause();
    const { duration, videoWidth, videoHeight } = video;
    if (!Number.isFinite(duration) || !videoWidth) throw new VideoError('unreadable');
    if (duration > MAX_SECONDS) throw new VideoError('too-long');
    if (duration < 2) throw new VideoError('too-short');

    const shrink = Math.min(1, MAX_SIDE / Math.max(videoWidth, videoHeight));
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(videoWidth * shrink);
    canvas.height = Math.round(videoHeight * shrink);
    const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
    const frames: Frame[] = [];
    const count = Math.floor(duration * FPS);
    for (let i = 0; i < count; i++) {
      if (signal.aborted) throw new Cancelled();
      const t = (i + 0.5) / FPS;
      const picture = nextPicture(video);
      const seeked = once(video, 'seeked', 10_000);
      video.currentTime = t;
      await seeked;
      await picture;
      ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
      const [found] = tracker.detectForVideo(canvas, Math.round(t * 1000)).landmarks;
      frames.push({ t, points: found ? toPoints(found, videoWidth, videoHeight) : null });
      onProgress((i + 1) / count);
    }
    return frames;
  } finally {
    video.removeAttribute('src');
    video.load();
  }
}

const toPoints = (l: NormalizedLandmark[], w: number, h: number) =>
  l.map((p) => ({ x: p.x * w, y: p.y * h, v: p.visibility ?? 0 }));

export type Stage = { stage: 'download' | 'track'; share: number };

/** Load the tracker, read the clip, and let the memory go again. */
export async function readClip(url: string, onStage: (s: Stage) => void, signal: AbortSignal): Promise<Frame[]> {
  const tracker = await loadTracker((share) => onStage({ stage: 'download', share }), signal);
  try {
    return await trackVideo(url, tracker, (share) => onStage({ stage: 'track', share }), signal);
  } finally {
    tracker.close();
  }
}
