import { readFileSync } from 'node:fs';

const css = readFileSync('src/ui/styles.css', 'utf8');
const block = (sel: RegExp) => {
  const m = css.match(sel);
  if (!m) throw new Error(`no block ${sel}`);
  return Object.fromEntries([...m[1].matchAll(/--([\w-]+):\s*(#[0-9a-fA-F]{6})/g)].map((x) => [x[1], x[2]]));
};
const light = block(/:root \{([\s\S]*?)\n\}/);
const dark = block(/:root\[data-theme='dark'\] \{([\s\S]*?)\n\}/);

const lum = (h: string) => {
  const c = [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
};
const ratio = (a: string, b: string) => {
  const [x, y] = [lum(a), lum(b)];
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
};
/** a frosted card: white at `alpha` over the background */
const frost = (bg: string, alpha: number) =>
  '#' + [1, 3, 5].map((i) => Math.round(parseInt(bg.slice(i, i + 2), 16) * (1 - alpha) + 255 * alpha).toString(16).padStart(2, '0')).join('');

test('theme uses the owner palette', () => {
  expect(light['pineapple'].toLowerCase()).toBe('#f6d125');
  expect(light['carob'].toLowerCase()).toBe('#5a3e2b');
  expect(light['denim-night'].toLowerCase()).toBe('#1f2b4d');
});

test('light: body text readable on the darkest background and on cards', () => {
  const bg = light['bg-bottom'];
  expect(ratio(light['ink'], bg)).toBeGreaterThanOrEqual(4.5);
  expect(ratio(light['ink'], frost(bg, 0.2))).toBeGreaterThanOrEqual(4.5);
  expect(ratio(light['ink-soft'], frost(bg, 0.2))).toBeGreaterThanOrEqual(4.5);
  expect(ratio(light['plate-yellow-ink'], light['plate-yellow'])).toBeGreaterThanOrEqual(4.5);
  expect(ratio(light['head-2'], bg)).toBeGreaterThanOrEqual(3);
});

test('light: night card and rest screen text readable', () => {
  expect(ratio(light['on-night'], light['denim-night'])).toBeGreaterThanOrEqual(4.5);
  expect(ratio(light['on-night-soft'], light['denim-night'])).toBeGreaterThanOrEqual(4.5);
  expect(ratio(light['pineapple'], light['denim-night'])).toBeGreaterThanOrEqual(3);
});

test('dark: text readable on cards', () => {
  const card = frost(dark['bg-bottom'], 0.08);
  expect(ratio(dark['ink'], card)).toBeGreaterThanOrEqual(4.5);
  expect(ratio(dark['ink-soft'], card)).toBeGreaterThanOrEqual(4.5);
});
