import { expect, test, type Locator } from '@playwright/test';

const widths = [[320, 640], [390, 844], [640, 320], [768, 1024], [1024, 768], [1440, 900]] as const;

async function withinCard(value: Locator, cardSelector: string) {
  return value.evaluate((node, selector) => {
    const card = node.closest(selector);
    if (!card) return false;
    const bounds = card.getBoundingClientRect();
    const text = document.createRange();
    text.selectNodeContents(node);
    return [...text.getClientRects()].every(line =>
      line.left >= Math.max(0, bounds.left) - 1 &&
      line.right <= Math.min(document.documentElement.clientWidth, bounds.right) + 1);
  }, cardSelector);
}

test('long private show results and champion names stay within their cards', async ({ page, request }, info) => {
  test.skip(info.project.name !== 'desktop', 'Runs all widths in one test.');
  test.setTimeout(60_000);
  const name = 'HollandFixtureRabbit'.repeat(4);
  const showName = 'ShowFixtureNaming'.repeat(6);
  const judge = 'FixtureJudgeLongName'.repeat(5);
  const remarks = 'ExampleJudgeRemarkReference'.repeat(5);
  const account = await request.post('/api/v1/auth/register', { data: {
    email: `show-layout-${info.retry}@example.test`, password: 'fixture-only-password',
    ownerName: 'Layout Fixture', rabbitryName: `Show Result Layout ${info.retry}`, seedDemo: false,
  } });
  expect(account.status()).toBe(201);
  const { token } = await account.json();
  const headers = { Authorization: `Bearer ${token}` };
  const rabbit = await request.post('/api/v1/rabbits', { headers, data: {
    name, tattoo: 'RAB320', sex: 'buck', species: 'rabbit', breed: 'Holland Lop', status: 'active',
  } });
  expect(rabbit.status()).toBe(201);
  const { id: rabbitId } = await rabbit.json();
  const result = await request.post('/api/v1/shows', { headers, data: {
    rabbitId, showName, showDate: '2030-06-01', judge, remarks, wonLeg: true, rabbitClass: 'Senior Buck',
    placement: 'BOSV (Best Opposite Variety)', rabbitsInClass: 6, exhibitorsInClass: 4,
  } });
  expect(result.status()).toBe(201);
  await page.addInitScript(value => localStorage.setItem('rabbittree_token', value), token);
  await page.goto('/shows');
  await page.getByRole('button', { name: /My Results & Legs/ }).click();
  const heading = page.getByText(showName, { exact: true });
  const savedRow = page.getByRole('button', { name: 'Edit show entry' }).locator('../..');
  const judgeSummary = savedRow.getByText(new RegExp(`Judge: ${judge}`));
  const savedRemarks = savedRow.getByText(new RegExp(remarks));
  const championCard = page.getByRole('link', { name: new RegExp(`${name}.*1/3 Legs`) });
  const championName = championCard.getByText(name, { exact: true });
  const edit = page.getByRole('button', { name: 'Edit show entry' });
  const remove = page.getByRole('button', { name: 'Delete show entry' });

  for (const [width, height] of widths) {
    for (const scale of ['100%', '200%']) {
      await page.setViewportSize({ width, height });
      await page.evaluate(value => { document.documentElement.style.fontSize = value; }, scale);
      const at = `${width}×${height} at ${scale} text`;
      for (const value of [heading, judgeSummary, savedRemarks]) {
        await expect(value).toBeVisible();
        expect(await withinCard(value, '.p-4.flex'), at).toBe(true);
      }
      expect(await withinCard(championName, 'a'), at).toBe(true);
      expect(await withinCard(championCard.getByText('1/3 Legs'), 'a'), at).toBe(true);
      for (const action of [edit, remove]) {
        const bounds = (await action.boundingBox())!;
        expect(bounds.x, at).toBeGreaterThanOrEqual(0);
        expect(bounds.x + bounds.width, at).toBeLessThanOrEqual(width);
        await action.click({ trial: true });
      }
    }
  }

  await page.setViewportSize({ width: 320, height: 640 });
  await edit.click();
  await expect(page.getByRole('form', { name: 'Show result' }).getByPlaceholder('Judge Name')).toHaveValue(judge);
  await page.getByRole('button', { name: 'Cancel', exact: true }).click();
  const persisted = await request.get('/api/v1/shows', { headers });
  expect((await persisted.json()).records).toHaveLength(1);
});
