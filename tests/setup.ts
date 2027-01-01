import '@testing-library/jest-dom/vitest';

// jsdom has no media playback; the wake-lock fallback calls play()/pause().
Object.defineProperty(HTMLMediaElement.prototype, 'play', { configurable: true, writable: true, value: () => Promise.resolve() });
Object.defineProperty(HTMLMediaElement.prototype, 'pause', { configurable: true, writable: true, value: () => undefined });

// jsdom can't scroll either.
window.scrollTo = () => {};
