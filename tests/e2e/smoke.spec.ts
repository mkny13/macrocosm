import { expect, test } from '@playwright/test';

test('start a game, give an order, end a season', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Begin' }).click();

  await expect(page.getByRole('img', { name: 'Your camp' })).toBeVisible();
  const briefing = page.getByTestId('briefing').first();
  await expect(briefing).toBeVisible();
  await briefing.locator('.choice').first().click();
  await briefing.getByRole('button', { name: 'Give the order' }).click();
  await expect(briefing.getByText(/will see to it/)).toBeVisible();

  await page.getByRole('button', { name: /End the season/ }).click();
  const confirm = page.getByTestId('end-season');
  if (await confirm.isVisible()) await confirm.click();

  await expect(page.getByText(/Summer of year 1/).first()).toBeAttached();
});

test('an advisor dossier opens from the camp and closes', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Begin' }).click();
  await page
    .getByRole('button', { name: /open dossier/ })
    .first()
    .click();
  const sheet = page.getByTestId('advisor');
  await expect(sheet).toBeVisible();
  await sheet.getByRole('button', { name: 'Praise' }).click();
  await expect(sheet.getByText(/You praise/)).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(sheet).toBeHidden();
});

test('the game survives a reload (autosave)', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Begin' }).click();
  const who = await page.locator('.topbar .who').textContent();
  await page.reload();
  await expect(page.locator('.topbar .who')).toHaveText(who ?? '');
});
