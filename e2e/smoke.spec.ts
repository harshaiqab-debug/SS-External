import { test, expect } from '@playwright/test';

test('loads, installs a service worker, starts, and works offline', async ({ page, context }) => {
  await page.goto('/SS-External/');
  await expect(page.getByRole('button', { name: 'Start workout' })).toBeVisible();
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready;
  });
  // the first load is not controlled by the new worker; reload once so it is
  await page.reload();
  await expect.poll(() => page.evaluate(() => !!navigator.serviceWorker.controller)).toBe(true);

  await context.setOffline(true);
  await page.reload();
  await expect(page.getByRole('button', { name: 'Start workout' })).toBeVisible();
  await page.getByRole('button', { name: 'Start workout' }).click();
  await expect(page.getByRole('heading', { name: 'Warm-up' })).toBeVisible();
});

test('manifest is linked and installable on iPhone', async ({ page }) => {
  await page.goto('/SS-External/');
  const manifestHref = await page.locator('link[rel="manifest"]').getAttribute('href');
  expect(manifestHref).toBeTruthy();
  const manifest = await (await page.request.get(new URL(manifestHref!, page.url()).toString())).json();
  expect(manifest).toMatchObject({ start_url: '/SS-External/', scope: '/SS-External/', display: 'standalone' });
  await expect(page.locator('link[rel="apple-touch-icon"]')).toHaveCount(1);
  await expect(page.locator('meta[name="apple-mobile-web-app-capable"]')).toHaveAttribute('content', 'yes');
});
