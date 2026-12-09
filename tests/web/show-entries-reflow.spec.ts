import { expect, test, type Locator } from '@playwright/test';

const viewports = [[320, 640], [390, 844], [640, 320], [768, 1024], [1024, 768], [1440, 900]] as const;

async function textFits(text: Locator, container: Locator) {
  const bounds = await container.boundingBox();
  if (!bounds) return false;
  return text.evaluate((node, bounds) => {
    const range = document.createRange();
    range.selectNodeContents(node);
    return [...range.getClientRects()].every(rect =>
      rect.left >= Math.max(0, bounds.x) - 1 &&
      rect.right <= Math.min(document.documentElement.clientWidth, bounds.x + bounds.width) + 1);
  }, bounds);
}

test('long show and rabbit names leave entry data and actions reachable', async ({ page, request }, info) => {
  test.skip(info.project.name !== 'desktop', 'Runs all six widths in one test.');
  test.setTimeout(75_000);
  const showTitle = 'ShowFixtureNaming'.repeat(6);
  const rabbitName = 'HollandFixtureRabbit'.repeat(4);
  const account = await request.post('/api/v1/auth/register', { data: {
    email: `show-entries-reflow-${info.retry}@example.test`, password: 'fixture-only-password',
    ownerName: 'Layout Fixture', rabbitryName: `Show Entries Reflow ${info.retry}`, seedDemo: false,
  } });
  expect(account.status()).toBe(201);
  const { token } = await account.json();
  const headers = { Authorization: `Bearer ${token}` };
  const rabbit = await request.post('/api/v1/rabbits', { headers, data: {
    name: rabbitName, tattoo: 'SHOW-320', sex: 'buck', species: 'rabbit', breed: 'Holland Lop', status: 'active',
  } });
  expect(rabbit.status()).toBe(201);
  const { id: rabbitId } = await rabbit.json();
  const show = await request.post('/api/v1/shows/upcoming', { headers, data: {
    title: showTitle, city: 'Cody', startDate: '2030-06-01', publiclyListed: false, forceCreate: true,
  } });
  expect(show.status()).toBe(201);
  const { id: showId } = await show.json();
  expect((await request.post(`/api/v1/shows/upcoming/${showId}/entries`, { headers, data: { rabbitId } })).status()).toBe(201);

  await page.addInitScript(value => localStorage.setItem('rabbittree_token', value), token);
  await page.goto('/shows');
  await page.getByRole('button', { name: /My Show Entries/ }).click();
  const selector = page.getByRole('button', { name: new RegExp(showTitle) });
  await selector.click();
  const count = selector.getByText('1', { exact: true });
  const heading = page.getByText(`Entered for ${showTitle} (1)`, { exact: true });
  const entryClass = page.getByLabel(`Class for ${rabbitName}`);
  const notes = page.getByLabel(`Notes for ${rabbitName}`);
  const save = page.getByRole('button', { name: 'Save entry', exact: true });
  const remove = page.getByRole('button', { name: 'Remove from show list' });
  const row = remove.locator('../..');
  await expect(count).toBeVisible();
  await entryClass.selectOption('Intermediate Buck');
  await notes.fill('Draft stays accessible');
  const actions = [entryClass, notes, save, remove];
  for (const [width, height] of viewports) {
    await page.setViewportSize({ width, height });
    for (const scale of ['100%', '200%']) {
      await page.evaluate(value => { document.documentElement.style.fontSize = value; }, scale);
      const at = `${width}×${height} at ${scale} text`;
      expect(await textFits(selector.getByText(showTitle, { exact: true }), selector), at).toBe(true);
      expect(await textFits(count, selector), at).toBe(true);
      expect(await textFits(heading, heading.locator('..')), at).toBe(true);
      expect(await textFits(row.getByText(new RegExp(rabbitName)), row), at).toBe(true);
      const rowBox = (await row.boundingBox())!;
      expect(rowBox.x + rowBox.width, at).toBeLessThanOrEqual(width + 1);
      for (const control of actions) {
        const bounds = (await control.boundingBox())!;
        expect(bounds.x, at).toBeGreaterThanOrEqual(rowBox.x - 1);
        expect(bounds.x + bounds.width, at).toBeLessThanOrEqual(rowBox.x + rowBox.width + 1);
        await control.click({ trial: true });
      }
    }
  }
  await page.setViewportSize({ width: 320, height: 640 });
  await entryClass.focus();
  await page.keyboard.press('Tab');
  await expect(notes).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(save).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(remove).toBeFocused();
  await expect(notes).toHaveValue('Draft stays accessible');
  await expect(entryClass).toHaveValue('Intermediate Buck');
});
