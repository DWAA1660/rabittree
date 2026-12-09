import { randomUUID } from 'node:crypto';
import { expect, test, type Page, type APIRequestContext, type Locator } from '@playwright/test';

const sizes = [[320, 250], [320, 568], [390, 844], [568, 320], [768, 1024], [1024, 768], [1440, 900]];
async function createFixture(page: Page, request: APIRequestContext, label: string) {
  const id = randomUUID();
  const registration = await request.post('/api/v1/auth/register', {
    data: { email: label.replaceAll(' ', '-') + '-' + id + '@example.test', password: 'fixture-only-password',
      ownerName: 'Responsive fixture', rabbitryName: label + ' ' + id, seedDemo: false },
  });
  expect(registration.status()).toBe(201);
  const { token } = await registration.json();
  await page.addInitScript(value => localStorage.setItem('rabbittree_token', value), token);
  return { Authorization: 'Bearer ' + token };
}

async function assertTextFits(text: Locator, boundary: Locator, edge: number, description: string) {
  const area = await boundary.boundingBox();
  expect(area).not.toBeNull();
  const lines = await text.evaluate(element => {
    const range = document.createRange();
    range.selectNodeContents(element);
    return Array.from(range.getClientRects(), line => ({ left: line.left, right: line.right }));
  });
  expect(lines.length).toBeGreaterThan(0);
  for (const line of lines) {
    expect(line.left, description).toBeGreaterThanOrEqual(area!.x - 1);
    expect(line.right, description).toBeLessThanOrEqual(Math.min(area!.x + area!.width, edge) + 1);
  }
}

test('long health history titles do not displace record actions or overflow the delete confirmation', async ({ page, request }, info) => {
  test.skip(!['desktop', 'small-phone'].includes(info.project.name), 'Full matrix and small-phone Chromium.');
  const headers = await createFixture(page, request, 'health reflow');
  const rabbit = await request.post('/api/v1/rabbits', { headers, data: { name: 'Fixture Doe', sex: 'doe' } });
  expect(rabbit.status()).toBe(201);
  const { id: rabbitId } = await rabbit.json();
  const reference = 'FollowupRecordRefForClinicNorthwestRoutineVaccine'.repeat(2);
  const saved = await request.post('/api/v1/health', { headers, data: {
    rabbitId, title: reference, recordType: 'treatment', date: '2026-10-01', notes: 'Synthetic clinic record.',
  } });
  expect(saved.status()).toBe(201);
  await page.goto('/health');
  const history = page.getByRole('region', { name: 'Health history', exact: true });
  const title = history.getByText(reference, { exact: true });
  const edit = history.getByRole('button', { name: 'Edit record' });
  const remove = history.getByRole('button', { name: 'Delete health record: ' + reference });
  await expect(title).toBeVisible();
  for (const scale of [100, 200]) {
    await page.evaluate(value => { document.documentElement.style.fontSize = value + '%'; }, scale);
    for (const [w, h] of sizes.filter(([width]) => info.project.name === 'desktop' || width <= 390)) {
      await page.setViewportSize({ width: w, height: h });
      const action = await edit.boundingBox();
      const deletion = await remove.boundingBox();
      const card = await history.boundingBox();
      expect(action!.x).toBeLessThan(w);
      expect(deletion!.x + deletion!.width).toBeLessThanOrEqual(Math.min(w, card!.x + card!.width));
      await assertTextFits(title, history, action!.x, w + '×' + h + ' at ' + scale + '%');
    }
  }
  await page.setViewportSize({ width: 320, height: 568 });
  await page.evaluate(() => { document.documentElement.style.fontSize = '100%'; });
  await edit.click();
  await expect(page.getByPlaceholder('Title (e.g. RHDV2 Booster, Ear Mite Dose)')).toHaveValue(reference);
  await page.getByRole('button', { name: 'Cancel', exact: true }).click();
  await remove.click();
  const dialog = page.getByRole('dialog', { name: 'Delete health record?' });
  const subject = dialog.getByText(reference, { exact: true });
  await expect(dialog).toBeVisible();
  await assertTextFits(subject, dialog, 320, 'delete confirmation title');
  await dialog.getByRole('button', { name: 'Cancel', exact: true }).click();
  await expect(dialog).toHaveCount(0);
  await expect(title).toBeVisible();
});
