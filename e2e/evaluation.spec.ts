import { test, expect } from '@playwright/test';

// The clip is the app's own animated squat, whose thighs stop about 12° above level.
test('checks a clip on the device, then again with no signal', async ({ page, context }) => {
  test.setTimeout(90_000);
  const outside: string[] = [];
  page.on('request', (r) => {
    if (!/^(http:\/\/localhost:4173|blob:|data:)/.test(r.url())) outside.push(r.url());
  });
  await page.goto('/SS-External/');
  await page.evaluate(async () => void (await navigator.serviceWorker.ready));
  await page.reload();
  await expect.poll(() => page.evaluate(() => !!navigator.serviceWorker.controller)).toBe(true);

  for (const offline of [false, true]) {
    await context.setOffline(offline);
    await page.reload();
    await page.getByRole('button', { name: 'Workout', exact: true }).click();
    await page.getByRole('button', { name: /exercise evaluation/i }).click();
    await page.getByRole('button', { name: 'Goblet squat', exact: true }).click();
    await page.locator('input[type=file]').setInputFiles('e2e/fixtures/goblet-squat.webm');
    await expect(page.getByText('3 reps, average score')).toBeVisible({ timeout: 40_000 });
    await expect(page.getByRole('heading', { name: 'Go a little lower.' })).toBeVisible();
  }
  expect(outside).toEqual([]);
});
