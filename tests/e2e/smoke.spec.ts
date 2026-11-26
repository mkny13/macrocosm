import { expect, test } from '@playwright/test';

test('start a game, give an order, end a season', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Begin' }).click();

  const briefing = page.getByTestId('briefing').first();
  await expect(briefing).toBeVisible();
  await briefing.getByRole('radio').first().check();
  await briefing.getByRole('button', { name: 'Give the order' }).click();
  await expect(briefing.getByText(/will see to it/)).toBeVisible();

  await page
    .getByRole('button', { name: /End the season/ })
    .first()
    .click();
  const confirm = page.getByTestId('end-season');
  if (await confirm.isVisible()) await confirm.click();

  await expect(page.getByText(/Summer of year 1/).first()).toBeAttached();
});

test('the game survives a reload (autosave)', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Begin' }).click();
  const sub = await page.locator('.sub').textContent();
  await page.reload();
  await expect(page.locator('.sub')).toHaveText(sub ?? '');
});
