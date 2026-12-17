import { expect, test } from '@playwright/test';
import { BRIEFINGS } from '../../src/content/index.ts';
import { clanIdentity, getNeighbors, newGame } from '../../src/engine/index.ts';

const toRegex = (template: string) =>
  new RegExp(
    `^${template
      .split(/\{[a-z]+\}/)
      .map((part) => part.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))
      .join('.+')}$`,
  );

async function beginGame(page: import('@playwright/test').Page, skipIntro = true) {
  if (skipIntro) {
    const skipCheckbox = page.getByRole('checkbox', { name: /skip the telling/i });
    if (await skipCheckbox.isVisible()) {
      await skipCheckbox.check();
    }
  }
  await page.getByRole('button', { name: 'Begin', exact: true }).click();
}

/** Phones open on the Council tab while matters wait; go to the Camp pane when a test needs it. */
async function showCamp(page: import('@playwright/test').Page) {
  const camp = page.getByRole('tablist', { name: 'Sections' }).getByRole('tab', { name: 'Camp' });
  if (await camp.isVisible()) await camp.click();
}

/** Back to the Council pane on phones. */
async function showCouncil(page: import('@playwright/test').Page) {
  const tab = page.getByRole('tablist', { name: 'Sections' }).getByRole('tab', { name: /Council/ });
  if (await tab.isVisible()) await tab.click();
}

test('start a game with guided intro, give an order, end a season', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Begin', exact: true }).click();

  // Intro narration slides are visible
  const introContainer = page.getByTestId('intro-container');
  await expect(introContainer).toBeVisible();
  await expect(page.getByTestId('intro-slide')).toBeVisible();

  // Advance through narration slides to council introduction
  while (await page.getByRole('button', { name: 'Continue' }).isVisible()) {
    await page.getByRole('button', { name: 'Continue' }).click();
  }

  // Council intro is visible
  const councilIntro = page.getByTestId('council-intro');
  await expect(councilIntro).toBeVisible();
  await expect(councilIntro.getByText(/Keeper of Lore/i)).toBeVisible();
  await expect(councilIntro.getByText(/Hunt Master|Master of the Hunt/i)).toBeVisible();

  // Inspect advisor dossier from council intro
  await councilIntro
    .getByRole('button', { name: /Inspect dossier/i })
    .first()
    .click();
  const introSheet = page.getByTestId('advisor');
  await expect(introSheet).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(introSheet).toBeHidden();

  // Proceed to council and coached matter
  await councilIntro.getByRole('button', { name: 'Proceed to council' }).click();
  const coachedMatter = page.getByTestId('coached-matter');
  await expect(coachedMatter).toBeVisible();

  await showCamp(page);
  await expect(page.getByRole('img', { name: 'Your camp' })).toBeVisible();
  await expect(page.getByText(/the cane spring/i).first()).toBeVisible();
  await showCouncil(page);
  const briefing = page.getByTestId('briefing').first();
  await expect(briefing).toBeVisible();
  const choiceBtn = briefing.locator('.choice').first();
  const orderedChoiceText = (await choiceBtn.textContent())?.trim() ?? '';
  await choiceBtn.click();
  const delegateBtn = briefing.locator('.delegate.chosen').first();
  const delegateName = (await delegateBtn.locator('strong').textContent())?.trim() ?? '';
  await briefing.getByRole('button', { name: 'Give the order' }).click();
  await expect(briefing.getByText(/will see to it/)).toBeVisible();

  await page.getByRole('button', { name: /End the season/ }).click();
  const confirm = page.getByTestId('end-season');
  if (await confirm.isVisible()) await confirm.click();

  const summary = page.getByTestId('season-summary');
  await expect(summary).toBeVisible();
  await expect(summary.getByRole('heading', { name: /Season Summary/i })).toBeVisible();
  const card = summary.getByTestId('summary-card').first();
  await expect(card).toBeVisible();
  await expect(card.getByText(delegateName)).toBeVisible();
  await expect(card.getByText(orderedChoiceText)).toBeVisible();
  const reportedActionRow = card.locator('.detail-row', { hasText: 'Reported action:' });
  await expect(reportedActionRow).toBeVisible();
  const reportedActionValue =
    (await reportedActionRow.locator('.detail-value').textContent())?.trim() ?? '';
  // Break-camp options are built at runtime (src/engine/migration.ts), so "stay" is not in BRIEFINGS.
  const orderedOption = /^Stay at .+\.$/.test(orderedChoiceText)
    ? { label: orderedChoiceText, done: 'kept camp where it was' }
    : BRIEFINGS.flatMap((b) => b.options).find((o) => toRegex(o.label).test(orderedChoiceText));
  expect(orderedOption, `ordered option "${orderedChoiceText}" found in content`).toBeDefined();
  const expectedReport = toRegex(orderedOption?.done ?? orderedOption?.label ?? '');
  if (await card.getByTestId('mismatch-badge').isVisible()) {
    expect(reportedActionValue).not.toMatch(expectedReport);
  } else {
    expect(reportedActionValue).toMatch(expectedReport);
  }
  const outcomeRow = card.locator('.detail-row', { hasText: 'Reported outcome:' });
  await expect(outcomeRow.locator('.outcome-tag')).toBeVisible();
  await summary.getByRole('button', { name: /Continue to Summer/i }).click();
  await expect(summary).toBeHidden();

  await expect(page.getByText(/Summer of year 1/).first()).toBeAttached();
});

test('skip the telling on Title skips intro directly and persists across reloads', async ({
  page,
}) => {
  await page.goto('/');
  const skipCheckbox = page.getByRole('checkbox', { name: /skip the telling/i });
  await expect(skipCheckbox).toBeVisible();
  await skipCheckbox.check();

  await page.getByRole('button', { name: 'Begin', exact: true }).click();
  await expect(page.getByTestId('intro-container')).toBeHidden();
  await showCamp(page);
  await expect(page.getByRole('img', { name: 'Your camp' })).toBeVisible();

  // Abandon to Title and check Title screen has persisted preference
  await page.getByRole('button', { name: 'Menu' }).click();
  await page.getByRole('menuitem', { name: 'Abandon this campaign' }).click();
  await page.getByRole('button', { name: 'Abandon', exact: true }).click();
  const reloadedCheckbox = page.getByRole('checkbox', { name: /skip the telling/i });
  await expect(reloadedCheckbox).toBeChecked();
});

test('a reload before dismissing keeps the season summary up', async ({ page }) => {
  await page.goto('/');
  await beginGame(page);
  await page.getByRole('button', { name: /End the season/ }).click();
  const confirm = page.getByTestId('end-season');
  if (await confirm.isVisible()) await confirm.click();
  await expect(page.getByTestId('season-summary')).toBeVisible();

  await page.reload();
  const summary = page.getByTestId('season-summary');
  await expect(summary).toBeVisible();
  await summary.getByRole('button', { name: /Continue to Summer/i }).click();
  await expect(summary).toBeHidden();
});

test('an advisor dossier opens from the camp and closes', async ({ page }) => {
  await page.goto('/');
  await beginGame(page);
  await showCamp(page);
  await page
    .getByRole('button', { name: /open dossier/ })
    .first()
    .click();
  const sheet = page.getByTestId('advisor');
  await expect(sheet).toBeVisible();
  await sheet.getByRole('button', { name: 'Praise' }).click();
  await expect(sheet.getByText(/You praise/)).toBeVisible();
  // the dossier is a council-pane tab: the camp stays on screen, and closing returns to Council
  if (!(await page.getByRole('tablist', { name: 'Sections' }).isVisible())) {
    await expect(page.getByRole('img', { name: 'Your camp' })).toBeVisible();
  }
  await sheet.getByRole('button', { name: 'Close', exact: true }).click();
  await expect(sheet).toBeHidden();
});

test('give an advisor a standing order, end the season, and see reported result in summary', async ({
  page,
}) => {
  await page.goto('/');
  await beginGame(page);
  await showCamp(page);

  // Open the first advisor's dossier from camp
  await page
    .getByRole('button', { name: /open dossier/ })
    .first()
    .click();
  const sheet = page.getByTestId('advisor');
  await expect(sheet).toBeVisible();

  // Standing orders section is visible
  const standingSection = sheet.getByTestId('standing-orders');
  await expect(standingSection).toBeVisible();

  // Select an order that doesn't need a target
  const select = standingSection.getByLabel(/Give a standing order/i);
  await expect(select).toBeVisible();
  const option = select.locator('option:not([disabled]):not([value=""])').first();
  const directiveValue = await option.getAttribute('value');
  const directiveLabel = (await option.textContent())?.trim() ?? '';
  expect(directiveValue).toBeTruthy();

  await select.selectOption(directiveValue!);

  // Order should now appear in the active standing orders list
  await expect(
    standingSection.getByTestId('standing-order-item').getByText(directiveLabel),
  ).toBeVisible();

  // Close the channel tab
  await sheet.getByRole('button', { name: 'Close', exact: true }).click();
  await expect(sheet).toBeHidden();

  // Give a normal briefing order so season can end
  await showCouncil(page);
  const briefing = page.getByTestId('briefing').first();
  await briefing.locator('.choice').first().click();
  await briefing.getByRole('button', { name: 'Give the order' }).click();

  // End the season
  await page.getByRole('button', { name: /End the season/ }).click();
  const confirm = page.getByTestId('end-season');
  if (await confirm.isVisible()) await confirm.click();

  // Season summary should show standing orders section with the report
  const summary = page.getByTestId('season-summary');
  await expect(summary).toBeVisible();
  const standingSummary = summary.getByTestId('season-summary-standing');
  await expect(standingSummary).toBeVisible();
  await expect(standingSummary.getByText(directiveLabel)).toBeVisible();
  await expect(standingSummary.locator('.outcome-tag')).toBeVisible();
});

test('advisor dossier renders grouped history sections and fits phone width without overflow', async ({
  page,
}) => {
  await page.setViewportSize({ width: 375, height: 667 });
  await page.goto('/');
  await beginGame(page);
  await showCamp(page);
  await page
    .getByRole('button', { name: /open dossier/ })
    .first()
    .click();
  const sheet = page.getByTestId('advisor');
  await expect(sheet).toBeVisible();

  await expect(sheet.getByRole('heading', { name: 'Reports' })).toBeVisible();
  await expect(sheet.getByRole('heading', { name: 'Exposures' })).toBeVisible();
  await expect(sheet.getByRole('heading', { name: 'Treatments' })).toBeVisible();
  await expect(sheet.getByRole('heading', { name: 'Whispers' })).toBeVisible();

  await sheet.getByRole('button', { name: 'Praise' }).click();
  await expect(sheet.getByText(/You praise/)).toBeVisible();
  await expect(sheet.locator('.memory .kind').first()).toHaveText(/y1/);

  const overflow = await sheet.evaluate((el) => el.scrollWidth > el.clientWidth);
  expect(overflow).toBe(false);
});

test('banishing an advisor keeps sheet open with banishment record and allows reopening from chat', async ({
  page,
}) => {
  await page.setViewportSize({ width: 375, height: 667 });
  await page.goto('/');
  await beginGame(page);
  await showCamp(page);

  // Open an advisor's dossier from camp
  await page
    .getByRole('button', { name: /open dossier/ })
    .first()
    .click();
  const sheet = page.getByTestId('advisor');
  await expect(sheet).toBeVisible();

  // Get the advisor's name
  const advisorName = (await sheet.getByRole('heading', { level: 2 }).textContent())?.trim() ?? '';
  expect(advisorName).toBeTruthy();

  // Click Banish, then Confirm banish
  await sheet.getByRole('button', { name: 'Banish' }).click();
  await sheet.getByRole('button', { name: 'Confirm banish' }).click();

  // Sheet must remain open, showing exiled status and the banishment record in treatments
  await expect(sheet).toBeVisible();
  await expect(sheet.getByText(new RegExp(`You banish ${advisorName}`))).toBeVisible();
  await expect(sheet.getByText(/In exile/i)).toBeVisible();

  // Treatment action buttons should be gone / disabled
  await expect(sheet.getByRole('button', { name: 'Praise' })).toBeHidden();
  await expect(sheet.getByRole('button', { name: 'Banish' })).toBeHidden();

  // Check phone-width layout does not overflow when displaying an exiled advisor sheet
  const overflow = await sheet.evaluate((el) => el.scrollWidth > el.clientWidth);
  expect(overflow).toBe(false);

  // Close the sheet
  await sheet.getByRole('button', { name: 'Close', exact: true }).click();
  await expect(sheet).toBeHidden();

  // In the council chat feed, click the banished advisor's avatar to reopen their dossier sheet
  await showCouncil(page);
  const avatarBtn = page.getByRole('button', { name: `Open ${advisorName}` }).first();
  await expect(avatarBtn).toBeVisible();
  await avatarBtn.click();

  // Verify the exiled advisor sheet reopens
  await expect(sheet).toBeVisible();
  await expect(sheet.getByRole('heading', { level: 2 })).toHaveText(advisorName);
  await expect(sheet.getByText(/In exile/i)).toBeVisible();
  await expect(sheet.getByText(new RegExp(`You banish ${advisorName}`))).toBeVisible();
});

test('the game survives a reload (autosave)', async ({ page }) => {
  await page.goto('/');
  await beginGame(page);
  const who = await page.locator('.topbar .who').textContent();
  await page.reload();
  await expect(page.locator('.topbar .who')).toHaveText(who ?? '');
});

test('map of reports opens, inspects a place report, and returns to camp', async ({ page }) => {
  await page.goto('/');
  await beginGame(page);
  await showCamp(page);

  // Initially in camp view
  await expect(page.getByRole('img', { name: 'Your camp' })).toBeVisible();

  // Click "Map of reports" toggle button
  await page.getByRole('tab', { name: /map of reports/i }).click();

  // Assert map SVG is visible and current location marker is displayed
  const mapSvg = page.getByRole('img', { name: 'Map of reported places' });
  await expect(mapSvg).toBeVisible();
  await expect(page.locator('.camp-marker')).toBeVisible();

  // Click a place node to open its report card and verify descriptive text and attribution appear
  const placeNode = mapSvg.getByRole('button', { name: 'the cane spring' });
  await placeNode.click();

  const reportCard = page.getByTestId('place-report-card');
  await expect(reportCard).toBeVisible();
  await expect(reportCard.getByRole('heading', { name: /the cane spring/i })).toBeVisible();
  await expect(reportCard.getByText(/Known from ancestral memory/i)).toBeVisible();
  const traitsList = reportCard.locator('.report-traits');
  await expect(traitsList).toBeVisible();
  await expect(traitsList.getByText(/fresh springs/i)).toBeVisible();
  await expect(traitsList.getByText(/moderate game/i)).toBeVisible();
  await expect(traitsList.getByText(/caves and overhangs/i)).toBeVisible();
  await expect(traitsList.getByText(/quiet lands/i)).toBeVisible();

  // Click "Camp" toggle button and verify camp scene is restored
  await page.getByRole('tab', { name: /^camp$/i }).click();
  await expect(page.getByRole('img', { name: 'Your camp' })).toBeVisible();
  await expect(mapSvg).toBeHidden();
});

test('header fits 320px phone width without horizontal overflow', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 600 });
  await page.goto('/');
  await beginGame(page);

  const topbar = page.locator('.topbar');
  await expect(topbar).toBeVisible();
  const overflow = await topbar.evaluate((el) => el.scrollWidth > el.clientWidth);
  expect(overflow).toBe(false);
});

test('map renders cleanly and places can be inspected on 390px phone', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/');
  await beginGame(page);

  await page.getByRole('tab', { name: /map/i }).click();
  const mapSvg = page.getByRole('img', { name: 'Map of reported places' });
  await expect(mapSvg).toBeVisible();

  const caneSpringNode = mapSvg.getByRole('button', { name: 'the cane spring' });
  await expect(caneSpringNode).toBeVisible();
  await caneSpringNode.click();

  const reportCard = page.getByTestId('place-report-card');
  await expect(reportCard).toBeVisible();
  await expect(reportCard.getByRole('heading', { name: /the cane spring/i })).toBeVisible();
  const traitsList = reportCard.locator('.report-traits');
  await expect(traitsList).toBeVisible();
  await expect(traitsList.getByText(/fresh springs/i)).toBeVisible();
});

test('map meets touch target dimensions, font size, and avoids overflow on 320px phone in light and dark themes', async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 600 });
  await page.goto('/');
  await beginGame(page);

  await page.getByRole('tab', { name: /map/i }).click();
  const mapSvg = page.getByRole('img', { name: 'Map of reported places' });
  await expect(mapSvg).toBeVisible();

  // Test touch target dimensions of place nodes (>= 44px on screen)
  const nodeHitArea = mapSvg.locator('.place-node .node-hit-area').first();
  await expect(nodeHitArea).toBeAttached();
  const hitBox = await nodeHitArea.boundingBox();
  expect(hitBox).toBeTruthy();
  expect(hitBox!.width).toBeGreaterThanOrEqual(44);
  expect(hitBox!.height).toBeGreaterThanOrEqual(44);

  // Test place label rendered font size on screen (>= 12px)
  const placeLabel = mapSvg.locator('.place-node .place-label').first();
  await expect(placeLabel).toBeVisible();
  const renderedFontSizePx = await placeLabel.evaluate((el) => {
    const ctm = (el as SVGGraphicsElement).getScreenCTM();
    const scale = ctm ? ctm.a : 1;
    const computedFontSize = parseFloat(window.getComputedStyle(el).fontSize);
    return computedFontSize * scale;
  });
  expect(renderedFontSizePx).toBeGreaterThanOrEqual(12);

  // Assert no horizontal document or map overflow at 320px in light theme
  const docOverflowLight = await page.evaluate(
    () => document.documentElement.scrollWidth > document.documentElement.clientWidth,
  );
  expect(docOverflowLight).toBe(false);

  // Click place node on 320px to inspect report card
  const caneSpringNode = mapSvg.getByRole('button', { name: 'the cane spring' });
  await caneSpringNode.click();
  const reportCard = page.getByTestId('place-report-card');
  await expect(reportCard).toBeVisible();

  const cardOverflowLight = await page.evaluate(
    () => document.documentElement.scrollWidth > document.documentElement.clientWidth,
  );
  expect(cardOverflowLight).toBe(false);

  // Verify dark theme rendering and contrast
  await page.emulateMedia({ colorScheme: 'dark' });
  await expect(reportCard).toBeVisible();
  await expect(caneSpringNode).toBeVisible();

  const darkRenderedFontSizePx = await placeLabel.evaluate((el) => {
    const ctm = (el as SVGGraphicsElement).getScreenCTM();
    const scale = ctm ? ctm.a : 1;
    const computedFontSize = parseFloat(window.getComputedStyle(el).fontSize);
    return computedFontSize * scale;
  });
  expect(darkRenderedFontSizePx).toBeGreaterThanOrEqual(12);

  const docOverflowDark = await page.evaluate(
    () => document.documentElement.scrollWidth > document.documentElement.clientWidth,
  );
  expect(docOverflowDark).toBe(false);

  // Also test explicit data-theme="dark" attribute
  await page.evaluate(() => document.documentElement.setAttribute('data-theme', 'dark'));
  await expect(reportCard).toBeVisible();
  await expect(caneSpringNode).toBeVisible();
  const docOverflowDataThemeDark = await page.evaluate(
    () => document.documentElement.scrollWidth > document.documentElement.clientWidth,
  );
  expect(docOverflowDataThemeDark).toBe(false);
});

test('pwa webmanifest and icons meet installability criteria', async ({ page, request }) => {
  await page.goto('/');

  // Verify apple-touch-icon link in head
  const appleTouchIcon = page.locator('link[rel="apple-touch-icon"]');
  await expect(appleTouchIcon).toHaveAttribute('href', /icon.*\.png$/);
  const appleTouchHref = await appleTouchIcon.getAttribute('href');
  expect(appleTouchHref).toBeTruthy();

  const appleRes = await request.get(appleTouchHref as string);
  expect(appleRes.status()).toBe(200);
  expect(appleRes.headers()['content-type']).toContain('image/png');

  // Verify webmanifest link
  const manifestLink = page.locator('link[rel="manifest"]');
  await expect(manifestLink).toHaveAttribute('href', /manifest\.webmanifest$/);
  const manifestHref = await manifestLink.getAttribute('href');
  expect(manifestHref).toBeTruthy();

  const manifestRes = await request.get(manifestHref as string);
  expect(manifestRes.status()).toBe(200);
  const manifest = await manifestRes.json();

  expect(manifest.name).toBe('Macrocosm');
  expect(manifest.short_name).toBe('Macrocosm');
  expect(manifest.display).toBe('standalone');
  expect(manifest.theme_color).toBe('#1d1a16');
  expect(manifest.background_color).toBe('#f4ecd8');
  expect(manifest.start_url).toBeTruthy();

  // Validate icons
  const icons: Array<{
    src: string;
    sizes?: string;
    type?: string;
    purpose?: string;
  }> = manifest.icons;
  expect(Array.isArray(icons)).toBe(true);

  // 192x192 PNG
  const icon192 = icons.find((i) => i.sizes === '192x192' && i.type === 'image/png');
  expect(icon192).toBeDefined();
  expect(icon192?.purpose ?? 'any').toContain('any');

  // 512x512 PNG
  const icon512 = icons.find(
    (i) =>
      i.sizes === '512x512' &&
      i.type === 'image/png' &&
      (i.purpose === undefined || i.purpose.includes('any')),
  );
  expect(icon512).toBeDefined();

  // 512x512 maskable PNG
  const iconMaskable = icons.find(
    (i) => i.sizes === '512x512' && i.type === 'image/png' && i.purpose?.includes('maskable'),
  );
  expect(iconMaskable).toBeDefined();

  // Check that all icons in manifest resolve to non-empty images
  for (const icon of icons) {
    const res = await request.get(icon.src);
    expect(res.status(), `Icon ${icon.src} should return 200`).toBe(200);
    expect(
      res.headers()['content-type'],
      `Icon ${icon.src} should have the expected MIME type`,
    ).toContain(icon.type ?? 'image/png');
    expect(res.headers()['content-type'], `Icon ${icon.src} should not return HTML`).not.toContain(
      'text/html',
    );
    expect((await res.body()).byteLength, `Icon ${icon.src} should not be empty`).toBeGreaterThan(
      0,
    );
  }
});

test('food chip stays in viewport while scrolling council on Pixel 7 portrait', async ({
  page,
}) => {
  await page.setViewportSize({ width: 412, height: 915 });
  await page.goto('/');
  await beginGame(page);

  const endSeason = page.getByRole('button', { name: /End the season/ });
  await endSeason.scrollIntoViewIfNeeded();
  await expect(endSeason).toBeVisible();

  const foodChip = page.locator('.top-sticky').locator('[data-chip="food"]').first();
  await expect(foodChip).toBeInViewport();
});

test('food chip stays in viewport while scrolling council on Pixel 7 landscape', async ({
  page,
}) => {
  await page.setViewportSize({ width: 915, height: 412 });
  await page.goto('/');
  await beginGame(page);

  const endSeason = page.getByRole('button', { name: /End the season/ });
  await endSeason.scrollIntoViewIfNeeded();
  await expect(endSeason).toBeVisible();

  const foodChip = page.locator('.top-sticky').locator('[data-chip="food"]').first();
  await expect(foodChip).toBeInViewport();
});

test('the great hunt set-piece flow plays through all 3 steps and returns to council view', async ({
  page,
}) => {
  await page.goto('/');
  await page.getByLabel('Seed (optional, to replay a world):').fill('42');
  await beginGame(page);

  // End Spring to enter Summer of year 1, which triggers the Great Hunt
  await page.getByRole('button', { name: /End the season/ }).click();
  const confirm = page.getByTestId('end-season');
  if (await confirm.isVisible()) await confirm.click();

  const summary = page.getByTestId('season-summary');
  await expect(summary).toBeVisible();
  await summary.getByRole('button', { name: /Continue to Summer/i }).click();
  await expect(summary).toBeHidden();

  // Set-piece scene is now active in council
  const setPiece = page.getByTestId('setpiece');
  await expect(setPiece).toBeVisible();
  await expect(setPiece).toBeInViewport();
  await expect(setPiece.getByRole('heading', { name: /Quarry and Ground/i })).toBeVisible();

  // Season-ending button is locked while the hunt is underway
  const endSeasonBtn = page.getByRole('button', { name: /End the season/ });
  await expect(endSeasonBtn).toBeDisabled();

  // Step 1: Select quarry and proceed
  const quarryBtn = setPiece.locator('.setpiece-choice').first();
  await expect(quarryBtn).toBeVisible();
  await quarryBtn.click();
  await setPiece.getByRole('button', { name: /Choose quarry/i }).click();

  // Step 2: Select plan and role, then launch the hunt
  await expect(setPiece.getByRole('heading', { name: /Plan and Risky Role/i })).toBeVisible();
  const planBtn = setPiece.locator('.setpiece-choice').first();
  await expect(planBtn).toBeVisible();
  await planBtn.click();
  const roleBtn = setPiece.locator('.setpiece-role').first();
  await expect(roleBtn).toBeVisible();
  await roleBtn.click();
  const foodChip = page.locator('[data-chip="food"]').first();
  await expect(foodChip).toBeVisible();
  const initialFoodText = (await foodChip.textContent())?.trim() ?? '';
  expect(initialFoodText).toMatch(/^\d+$/);
  const initialFood = Number(initialFoodText);
  await setPiece.getByRole('button', { name: /Launch the hunt/i }).click();

  // Step 3: Dramatic resolution sequence and conclude
  await expect(setPiece.getByRole('heading', { name: /The Spoils and Return/i })).toBeVisible();
  await expect(setPiece.locator('.resolution-card')).toBeVisible();
  await expect(setPiece.locator('.outcome-tag')).toBeVisible();
  const spoils = setPiece.locator('.resolution-spoils');
  await expect(spoils).toBeVisible();
  const foodSpoil = spoils.getByText(/^[+-]\d+ Food$/);
  await expect(foodSpoil).toBeVisible();
  const reportedFoodDelta = Number((await foodSpoil.textContent())?.trim().split(' ')[0]);
  await setPiece.getByRole('button', { name: /Conclude hunt/i }).click();

  // Verify return to council view and re-enabled season end
  await expect(setPiece).toBeHidden();
  await expect(foodChip).toHaveText(String(initialFood + reportedFoodDelta));
  await expect(page.getByRole('button', { name: /End the season/ })).toBeEnabled();

  // Council chat / logs record the hunt resolution
  await expect(
    page
      .locator('.msg, .from-advisor, .season-log, .log-entry')
      .getByText(/hunt|kill|prey|quarry|aurochs|gazelle|game|beasts/i)
      .first(),
  ).toBeVisible();
});

test('tapping the people chip shows its tooltip', async ({ page }) => {
  await page.goto('/');
  await beginGame(page);
  await page.locator('[data-chip="people"]').first().click();
  await expect(page.getByRole('tooltip')).toContainText('People');
});

test('with a model present, an order given by talk shows in the council', async ({ page }) => {
  await page.addInitScript(() => {
    const sample = async (
      input: { content: string }[],
      opts: {
        tools: { name: string; execute: (i: object, c: object) => unknown }[];
      },
    ) => {
      const brief = input[0]?.content ?? '';
      const adv = /advisor_id "([^"]+)"/.exec(brief)?.[1];
      const matter = /matter_id "([^"]+)"/.exec(brief)?.[1];
      const option = /option_id "([^"]+)"/.exec(brief)?.[1];
      const give = opts.tools.find((t) => t.name === 'give_order');
      await give?.execute(
        { advisor_id: adv, matter_id: matter, option_id: option },
        { signal: new AbortController().signal },
      );
      return { text: `[[${adv}]]\nIt will be done, Chief.`, truncated: false };
    };
    sample.limits = async () => ({ maxPromptBytes: 1_000_000 });
    (window as unknown as { claude: unknown }).claude = { use: async () => sample };
  });
  await page.goto('/');
  await beginGame(page);
  await page
    .getByRole('button', { name: /^Speak to / })
    .first()
    .click();
  const talk = page.getByTestId('audience');
  await talk.getByRole('textbox', { name: 'Your words' }).fill('Handle it.');
  await talk.getByRole('button', { name: 'Speak', exact: true }).click();
  await expect(talk.getByText('It will be done, Chief.')).toBeVisible();
  await page
    .getByRole('button', { name: /^Close .* tab$/ })
    .first()
    .click();
  await expect(page.getByText(/will see to it/).first()).toBeVisible();
});

// In-game feedback (issue #115). The Note button is on every screen, never covers the council's
// controls, and saves a note to the artifact database without touching the game.
async function noteDoesNotCover(page: import('@playwright/test').Page) {
  const note = await page.getByRole('button', { name: 'Note' }).boundingBox();
  expect(note).not.toBeNull();
  const targets = page.locator(
    '[data-testid="end-season"], .shell textarea, .shell input, .shell button.primary',
  );
  for (let i = 0; i < (await targets.count()); i++) {
    const t = targets.nth(i);
    if (!(await t.isVisible())) continue;
    const b = await t.boundingBox();
    if (!b || !note) continue;
    const overlap =
      note.x < b.x + b.width &&
      b.x < note.x + note.width &&
      note.y < b.y + b.height &&
      b.y < note.y + note.height;
    expect(overlap, `Note button covers ${await t.evaluate((e) => e.outerHTML.slice(0, 80))}`).toBe(
      false,
    );
  }
}

test('the Note button is on the title, council and season summary, and covers nothing', async ({
  page,
}) => {
  await page.goto('/');
  await expect(page.getByRole('button', { name: 'Note' })).toBeVisible();
  await expect(page.getByText(/^build /)).toBeVisible();
  await beginGame(page);
  await showCouncil(page);
  await expect(page.getByRole('button', { name: 'Note' })).toBeVisible();
  await noteDoesNotCover(page);
  // With matters unanswered, ending the season asks once to confirm.
  await page.getByRole('button', { name: 'End the season' }).click();
  await noteDoesNotCover(page);
  await page.getByTestId('end-season').click();
  await expect(page.getByTestId('season-summary')).toBeVisible();
  await page.getByRole('button', { name: 'Note' }).click();
  await expect(page.getByRole('dialog', { name: 'Leave a note' })).toBeVisible();
  await page.getByRole('button', { name: 'Cancel' }).click();
  await expect(page.getByRole('dialog', { name: 'Leave a note' })).toBeHidden();
  await expect(page.getByTestId('season-summary')).toBeVisible();
});

test('backtick opens a note that is saved to the artifact database with a snapshot', async ({
  page,
  isMobile,
}) => {
  await page.addInitScript(() => {
    const w = window as unknown as { __writes: unknown[]; __uploads: string[]; claude: unknown };
    w.__writes = [];
    w.__uploads = [];
    const db = {
      doc: (path: string) => ({
        set: async (data: unknown) => {
          w.__writes.push({ path, data });
        },
      }),
    };
    const assets = {
      upload: async (blob: Blob) => {
        w.__uploads.push(blob.type);
        return { id: `a${w.__uploads.length}`, url: `/_blob/a${w.__uploads.length}` };
      },
    };
    w.claude = {
      use: async (name: string) => (name === 'db' ? db : name === 'assets' ? assets : null),
    };
  });
  await page.goto('/');
  await beginGame(page);
  await showCouncil(page);
  const before = await page.evaluate(() => localStorage.getItem('macrocosm.save.v3'));
  if (isMobile) await page.getByRole('button', { name: 'Note' }).click();
  else {
    await page.locator('body').click({ position: { x: 5, y: 5 } });
    await page.keyboard.press('`');
  }
  const sheet = page.getByRole('dialog', { name: 'Leave a note' });
  await expect(sheet).toBeVisible();
  await expect(sheet.getByAltText('Snapshot of the screen')).toBeVisible({ timeout: 10_000 });
  await sheet.getByRole('textbox', { name: 'Your note' }).fill('The hunt master talks too much.');
  await sheet.getByRole('button', { name: 'Send' }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Noted. Thank you.' })).toBeVisible();
  await expect(sheet).toBeHidden();
  const { writes, uploads, after } = await page.evaluate(() => {
    const w = window as unknown as { __writes: unknown[]; __uploads: string[] };
    return {
      writes: w.__writes,
      uploads: w.__uploads,
      after: localStorage.getItem('macrocosm.save.v3'),
    };
  });
  expect(after).toBe(before);
  expect(uploads).toHaveLength(1);
  expect(writes).toHaveLength(1);
  const [write] = writes as { path: string; data: Record<string, unknown> }[];
  const seed = JSON.parse(before ?? '{}').seed;
  expect(write?.path).toMatch(new RegExp(`^feedback/\\d{4}-\\d\\d-\\d\\dT[\\d:.]+Z-${seed}$`));
  expect(write?.data).toMatchObject({
    text: 'The hunt master talks too much.',
    seed,
    turn: 0,
    surface: 'artifact',
    save: before,
    triaged: false,
    images: [{ id: 'a1', source: 'screen' }],
  });
  expect(String(write?.data.screen)).toContain('council');
});

// Issue #116: on the PWA (no artifact database) a note is kept in IndexedDB, survives a reload,
// and can be filed on GitHub or downloaded from the title screen.
test('on the PWA a note is kept on the device and handed over from the title', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Note' }).click();
  const sheet = page.getByRole('dialog', { name: 'Leave a note' });
  await sheet.getByRole('textbox', { name: 'Your note' }).fill('The title is too plain.');
  await sheet.getByRole('button', { name: 'Send' }).click();
  const toast = page.getByRole('status').filter({ hasText: 'Kept on this device' });
  await expect(toast).toBeVisible();
  await expect(toast.getByRole('link', { name: 'File on GitHub' })).toBeVisible();
  await expect(toast.getByRole('button', { name: 'Download' })).toBeVisible();
  await expect(sheet).toBeHidden();
  await expect(page.getByRole('button', { name: 'Notes kept on this device (1)' })).toBeVisible();

  await page.reload();
  await page.getByRole('button', { name: 'Notes kept on this device (1)' }).click();
  const list = page.getByRole('dialog', { name: 'Notes kept on this device' });
  await expect(list.getByText('The title is too plain.')).toBeVisible();
  const href = await list.getByRole('link', { name: 'File on GitHub' }).getAttribute('href');
  const url = new URL(href ?? '');
  expect(url.pathname).toBe('/mkny13/macrocosm/issues/new');
  expect(url.searchParams.get('template')).toBe('playtest-feedback.yml');
  expect(url.searchParams.get('what')).toContain('The title is too plain.');
  expect((href ?? '').length).toBeLessThanOrEqual(6000);

  const [download] = await Promise.all([
    page.waitForEvent('download'),
    list.getByRole('button', { name: 'Download all' }).click(),
  ]);
  const file = JSON.parse(
    await (await download.createReadStream()).toArray().then((c) => Buffer.concat(c).toString()),
  );
  expect(file.kind).toBe('macrocosm-feedback');
  expect(file.notes[0].text).toBe('The title is too plain.');
  expect(file.notes[0].surface).toBe('pwa');

  await list.getByRole('button', { name: 'Delete' }).click();
  await list.getByRole('button', { name: 'Delete for good' }).click();
  await expect(list).toBeHidden();
  await expect(page.getByRole('button', { name: /Notes kept on this device/ })).toBeHidden();
});

test('a note can be left during the telling and leaves it where it was', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Begin', exact: true }).click();
  await expect(page.getByTestId('intro-slide')).toBeVisible();
  await page.getByRole('button', { name: 'Note' }).click();
  const sheet = page.getByRole('dialog', { name: 'Leave a note' });
  await expect(sheet).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(sheet).toBeHidden();
  await expect(page.getByTestId('intro-slide')).toBeVisible();
});

test('make war on a met clan, lead it yourself, and see the war party come home', async ({
  page,
}) => {
  await page.goto('/');
  await beginGame(page);
  await expect(page.locator('.topbar .who')).toBeVisible();
  // Seed the saved game with one met clan and enough spears to march, then load it.
  await page.evaluate(() => {
    const key = 'macrocosm.save.v3';
    const s = JSON.parse(localStorage.getItem(key) ?? '{}');
    const id = Object.keys(s.clans.truth).sort()[0] as string;
    s.clans.met = [id];
    s.clans.believed[id] = { placeId: s.clans.truth[id].placeId, sizeGuess: 20, lastHeard: s.turn };
    s.resources.warriors = 12;
    s.believed.warriors = 12;
    localStorage.setItem(key, JSON.stringify(s));
  });
  await page.reload();
  await showCouncil(page);

  await page
    .getByRole('button', { name: /make war/i })
    .first()
    .click();
  const sheet = page.getByTestId('war-sheet');
  await expect(sheet).toBeVisible();
  await sheet.getByTestId('war-objective-raid').click();
  await sheet.getByTestId('war-commander-chief').click();
  await sheet.getByRole('button', { name: 'Go to war' }).click();
  await page
    .getByRole('dialog', { name: /^War on / })
    .getByRole('button', { name: 'March' })
    .click();
  await expect(sheet).toBeHidden();

  const scene = page.getByTestId('setpiece');
  await expect(scene).toBeVisible();
  for (const posture of ['hold', 'strike']) {
    await scene.getByTestId(`war-posture-${posture}`).click();
    await scene.getByRole('button', { name: 'Give the word' }).click();
  }
  await expect(scene.getByTestId('setpiece-war-return')).toBeVisible();
  await scene.getByTestId('conclude-war').click();
  await expect(scene).toBeHidden();
});

test('late-game council feed stays above height threshold with 4 met clans, 2 threads, and a venture', async ({
  page,
  isMobile,
}) => {
  await page.setViewportSize(isMobile ? { width: 412, height: 915 } : { width: 1280, height: 800 });
  const s = newGame(42, { clanCount: 4 });
  s.turn = 40;
  const clanIds = Object.keys(s.clans.truth).sort();
  const neighbor = getNeighbors(s.world.here)[0]!;
  s.clans.met = clanIds;
  for (let i = 0; i < clanIds.length; i++) {
    const id = clanIds[i]!;
    s.clans.believed[id] = {
      placeId: i === 0 ? neighbor : s.clans.truth[id]!.placeId,
      sizeGuess: 25,
      mood: 'warm',
      lastHeard: s.turn - 1,
      reporterId: s.characters[0]?.id,
    };
  }
  const neighbourDef = clanIdentity(s, clanIds[0]!)!;
  s.threads = [
    {
      id: 't1',
      title: 'The missing scouts at Red Gorge',
      stakes: 'Scouts may be lost',
      about: [s.characters[0]!.id],
      opened: 36,
      clock: { filled: 1, size: 4 },
      status: 'open',
      penalty: {},
      escalations: 0,
    },
    {
      id: 't2',
      title: 'A promise of salt at the crossing',
      stakes: 'Trade goodwill',
      about: [s.characters[1]!.id],
      opened: 37,
      clock: { filled: 2, size: 4 },
      status: 'open',
      penalty: {},
      escalations: 0,
    },
  ];
  s.ventures = [
    {
      id: 'v1',
      title: 'Find the river people',
      goal: 'Learn if they trade',
      holderId: s.characters[0]!.id,
      since: 35,
      progress: 40,
      status: 'active',
    },
  ];

  await page.addInitScript((saveJson: string) => {
    if (sessionStorage.getItem('test.fresh') === '1') return;
    localStorage.setItem('macrocosm.skipIntro', 'true');
    if (!localStorage.getItem('macrocosm.save.v3')) {
      localStorage.setItem('macrocosm.save.v3', saveJson);
    }
  }, JSON.stringify(s));

  await page.goto('/');
  const summary = page.getByTestId('season-summary');
  if (await summary.isVisible()) {
    await summary.getByRole('button', { name: /Continue to/i }).click();
    await expect(summary).toBeHidden();
  }
  await showCouncil(page);

  await expect(page.getByTestId('clans')).toBeVisible();
  await expect(page.getByTestId('threads')).toBeVisible();
  await expect(page.getByTestId('ventures')).toBeVisible();
  await expect(page.getByTestId('meets')).toHaveCount(0);
  await expect(page.getByTestId('clan-row')).toHaveCount(4);

  const neighbourItem = page.locator('[data-testid="clans"] li', {
    hasText: neighbourDef.name,
  });
  await expect(neighbourItem).toHaveCount(1);
  await expect(
    neighbourItem.getByRole('button', { name: `Go meet ${neighbourDef.chief.name}` }),
  ).toBeVisible();

  const metrics = await page.evaluate(() => {
    const feed = document.querySelector('.feed');
    const pane = document.querySelector('.council-pane');
    if (!feed || !pane) return null;
    return {
      feedHeight: feed.getBoundingClientRect().height,
      paneHeight: pane.getBoundingClientRect().height,
      innerHeight: window.innerHeight,
    };
  });

  expect(metrics).not.toBeNull();
  if (isMobile) {
    expect(metrics!.feedHeight).toBeGreaterThanOrEqual(metrics!.innerHeight * 0.5);
  } else {
    expect(metrics!.feedHeight).toBeGreaterThanOrEqual(metrics!.paneHeight * 0.6);
  }
});

test('Pixel 7 late-game layout: compact status bar, full-pane camp and map, non-colliding map labels, clear quill, and Look from Map', async ({
  page,
}) => {
  await page.setViewportSize({ width: 412, height: 915 });
  const s = newGame(44, { clanCount: 4 });
  s.turn = 80; // Spring, year 21
  s.world.here = 'fertile-terrace';
  for (const [id, place] of Object.entries(s.world.places)) {
    if (!place) continue;
    s.world.believed[id] = {
      id,
      name: place.name,
      kind: place.kind,
      traits: { ...place.traits },
      reportedTurn: 70,
      seenTurn: id === 'fertile-terrace' ? 80 : undefined,
    };
  }
  const clanIds = Object.keys(s.clans.truth).sort();
  s.clans.met = clanIds;
  const clanPlaces = ['cedar-pass', 'freshwater-sea', 'oak-ridge', 'cane-spring'];
  for (let i = 0; i < clanIds.length; i++) {
    const id = clanIds[i]!;
    s.clans.believed[id] = {
      placeId: clanPlaces[i % clanPlaces.length]!,
      sizeGuess: 25,
      mood: 'warm',
      lastHeard: 79,
      reporterId: s.characters[0]?.id,
    };
  }

  await page.addInitScript((saveJson: string) => {
    if (sessionStorage.getItem('test.fresh') === '1') return;
    localStorage.setItem('macrocosm.skipIntro', 'true');
    if (!localStorage.getItem('macrocosm.save.v3')) {
      localStorage.setItem('macrocosm.save.v3', saveJson);
    }
  }, JSON.stringify(s));

  await page.goto('/');
  const summary = page.getByTestId('season-summary');
  if (await summary.isVisible()) {
    await summary.getByRole('button', { name: /Continue to/i }).click();
    await expect(summary).toBeHidden();
  }

  // 1. Status bar height < 90px, compact season, truncated place, no horizontal clipping
  const statusBar = page.locator('.status-bar');
  await expect(statusBar).toBeVisible();
  const sbBox = await statusBar.boundingBox();
  expect(sbBox).not.toBeNull();
  expect(sbBox!.height).toBeLessThan(90);
  await expect(statusBar.locator('.chip.season')).toContainText('Spr Y21');

  const chips = statusBar.locator('.chip');
  const chipCount = await chips.count();
  expect(chipCount).toBeGreaterThanOrEqual(7);
  for (let i = 0; i < chipCount; i++) {
    const box = await chips.nth(i).boundingBox();
    expect(box).not.toBeNull();
    expect(box!.x).toBeGreaterThanOrEqual(0);
    expect(box!.x + box!.width).toBeLessThanOrEqual(412.5);
  }

  // 2. Camp tab: scene fills pane vertically without ~45% empty sky band
  await showCamp(page);
  const campPane = page.locator('.phone-stage .pane[data-pane="camp"]');
  const campPaneBox = await campPane.boundingBox();
  const clearingBox = await campPane.locator('.clearing').boundingBox();
  expect(campPaneBox).not.toBeNull();
  expect(clearingBox).not.toBeNull();
  expect(clearingBox!.y - campPaneBox!.y).toBeLessThan(campPaneBox!.height * 0.35);
  expect(clearingBox!.height).toBeGreaterThan(campPaneBox!.height * 0.35);

  // 3. Map tab: fills pane height and zero label/node/camp/clan bounding-box intersections
  await page.getByRole('tablist', { name: 'Sections' }).getByRole('tab', { name: /map/i }).click();
  const mapEl = page.locator('.phone-stage .pane[data-pane="map"] .map-of-reports');
  await expect(mapEl).toBeVisible();
  const mapBox = await mapEl.boundingBox();
  expect(mapBox).not.toBeNull();
  expect(mapBox!.height).toBeGreaterThanOrEqual(campPaneBox!.height * 0.9);

  const mapBoxes = await mapEl.evaluate((root) => {
    const collect = (sel: string, kind: string) =>
      Array.from(root.querySelectorAll(sel)).map((el, idx) => {
        const r = el.getBoundingClientRect();
        return {
          kind,
          name: `${kind}:${idx}:${(el.textContent ?? '').trim()}`,
          x: r.left,
          y: r.top,
          w: r.width,
          h: r.height,
        };
      });
    return [
      ...collect('.place-label', 'label'),
      ...collect('.clan-mark-text', 'clan'),
      ...collect('.node-circle', 'node'),
      ...collect('.camp-marker', 'camp'),
    ];
  });
  for (let i = 0; i < mapBoxes.length; i++) {
    for (let j = i + 1; j < mapBoxes.length; j++) {
      const a = mapBoxes[i]!;
      const b = mapBoxes[j]!;
      // A node circle and its own camp marker don't overlap, and labels/clans never overlap anything
      const hit = a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
      expect(hit, `${a.name} overlaps ${b.name}`).toBe(false);
    }
  }

  // 5. Clicking Look from Map tab opens look-view showing the map
  await page.getByRole('button', { name: /look/i }).click();
  const lookView = page.getByTestId('look-view');
  await expect(lookView).toBeVisible();
  await expect(lookView.locator('.map-of-reports')).toBeVisible();
  await lookView.getByRole('button', { name: /close/i }).click();
  await expect(lookView).toBeHidden();

  // 4a. Feedback quill on Triumph does not overlap .title .paper
  await page.evaluate(() => {
    const key = 'macrocosm.save.v3';
    const cur = JSON.parse(localStorage.getItem(key) ?? '{}');
    cur.activeTriumph = 'chiefdom';
    localStorage.setItem(key, JSON.stringify(cur));
  });
  await page.reload();
  const triumphPaper = page.locator('.title .paper');
  await expect(triumphPaper).toBeVisible();
  const fbBtn = page.locator('.fb-button');
  await expect(fbBtn).toBeVisible();
  const fbBox = await fbBtn.boundingBox();
  const paperBox = await triumphPaper.boundingBox();
  expect(fbBox).not.toBeNull();
  expect(paperBox).not.toBeNull();
  const paperOverlap =
    fbBox!.x < paperBox!.x + paperBox!.width &&
    paperBox!.x < fbBox!.x + fbBox!.width &&
    fbBox!.y < paperBox!.y + paperBox!.height &&
    paperBox!.y < fbBox!.y + fbBox!.height;
  expect(paperOverlap, 'fb-button overlaps Triumph paper').toBe(false);

  // 4b. Feedback quill when visible with bottom-tabs (during intro) does not overlap bottom-tabs
  await page.evaluate(() => {
    sessionStorage.setItem('test.fresh', '1');
    localStorage.removeItem('macrocosm.save.v3');
    localStorage.setItem('macrocosm.skipIntro', 'false');
  });
  await page.goto('/');
  await page.getByRole('button', { name: 'Begin', exact: true }).click();
  while (await page.getByRole('button', { name: 'Continue' }).isVisible()) {
    await page.getByRole('button', { name: 'Continue' }).click();
  }
  await page.getByRole('button', { name: 'Proceed to council' }).click();
  if (await fbBtn.isVisible()) {
    const fbIntroBox = await fbBtn.boundingBox();
    const tabsBox = await page.locator('.bottom-tabs').boundingBox();
    expect(fbIntroBox).not.toBeNull();
    expect(tabsBox).not.toBeNull();
    expect(fbIntroBox!.y + fbIntroBox!.height).toBeLessThanOrEqual(tabsBox!.y);
  }
});

test('begin at the settling: the HUD shows the sowing, and one beat ends on the harvest', async ({
  page,
  isMobile,
}) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Begin at the settling' }).click();
  await expect(page.getByTestId('intro-container')).toBeHidden();
  await page.getByRole('button', { name: /Skip tour/i }).click();
  await expect(page.getByTestId('hall-layout')).toBeVisible();
  await expect(page.locator('.chip.season').first()).toHaveText(
    isMobile ? /Sow Y5/ : /Sowing, year 5/,
  );
  await showCouncil(page);
  await page.getByRole('button', { name: /End the beat/i }).click();
  const summary = page.getByTestId('season-summary');
  if (!(await summary.isVisible())) {
    const confirm = page.getByTestId('end-season');
    if (await confirm.isVisible()) await confirm.click();
  }
  await expect(summary).toBeVisible();
  await summary.getByRole('button', { name: /Continue to Harvest/i }).click();
  await expect(summary).toBeHidden();
  await expect(page.locator('.chip.season').first()).toHaveText(
    isMobile ? /Har Y5/ : /Harvest, year 5/,
  );
});

test('hall layout, tour, and phone width have no horizontal overflow', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/');
  await page.getByRole('button', { name: 'Begin at the settling' }).click();

  const tour = page.getByTestId('hall-tour');
  await expect(tour).toBeVisible();
  await tour.getByRole('button', { name: /Skip tour/i }).click();
  await expect(tour).toBeHidden();

  await expect(page.getByTestId('hall-layout')).toBeVisible();

  const councilOverflow = await page.evaluate(
    () => document.documentElement.scrollWidth > document.documentElement.clientWidth,
  );
  expect(councilOverflow).toBe(false);

  const hallTab = page
    .getByRole('tablist', { name: 'Sections' })
    .getByRole('tab', { name: 'Hall' });
  await hallTab.click();
  await expect(page.getByTestId('hall-seats')).toBeVisible();

  const hallOverflow = await page.evaluate(
    () => document.documentElement.scrollWidth > document.documentElement.clientWidth,
  );
  expect(hallOverflow).toBe(false);
});
