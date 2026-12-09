import { expect, test } from '@playwright/test';

test('archives a supply with quantity history, retains that history, and shows deletion errors', async ({ page, request }, info) => {
  const email = `audit-inventory-archive-${info.project.name}@example.test`;
  const password = 'fixture-only-password';
  const user = await request.post('/api/v1/auth/register', { data: {
    email, password, ownerName: 'Inventory fixture', rabbitryName: 'Inventory fixture', seedDemo: false,
  } });
  expect(user.status()).toBe(201);
  const headers = { Authorization: `Bearer ${(await user.json()).token}` };
  async function supply(name: string) {
    const res = await request.post('/api/v1/barn/inventory', { headers, data: { name, category: 'feed', quantity: 3, unit: 'bags', reorderLevel: 2 } });
    expect(res.status()).toBe(201);
    return (await res.json()).id as string;
  }
  const enlarged = info.project.name === 'small-phone';
  const hayName = enlarged ? `Audit hay ${'LongBarnSupply'.repeat(8)}` : 'Audit hay';
  const hay = await supply(hayName);
  const plain = await supply('Unused audit supply');
  const add = await request.put(`/api/v1/barn/inventory/${hay}`, { headers, data: { delta: 1 } });
  expect(add.status()).toBe(200);
  expect((await request.delete(`/api/v1/barn/inventory/${hay}`, { headers })).status()).toBe(409);

  await page.goto('/auth?mode=login');
  const login = page.locator('form');
  await login.getByLabel('Email Address').fill(email);
  await login.getByLabel('Password', { exact: true }).fill(password);
  await login.getByRole('button', { name: 'Sign In' }).click();
  await expect(page.getByRole('heading', { name: 'Rabbitry overview' })).toBeVisible();
  await page.goto('/barn');
  await page.getByRole('button', { name: /Feed & Supply Inventory/ }).click();
  const card = page.getByRole('article', { name: hayName, exact: true });
  if (enlarged) await page.evaluate(() => { document.documentElement.style.fontSize = '200%'; });
  async function expectHeaderFits(action: 'Archive' | 'Restore') {
    if (!enlarged) return;
    const title = card.getByRole('heading', { name: hayName, exact: true });
    const button = card.getByRole('button', { name: action, exact: true });
    await expect(button).toBeVisible();
    const bounds = await card.boundingBox();
    const actionBounds = await button.boundingBox();
    const titleBounds = await title.boundingBox();
    expect(bounds).not.toBeNull();
    expect(bounds!.x + bounds!.width).toBeLessThanOrEqual(321);
    for (const child of [titleBounds, actionBounds]) {
      expect(child).not.toBeNull();
      expect(child!.x).toBeGreaterThanOrEqual(bounds!.x - 1);
      expect(child!.x + child!.width).toBeLessThanOrEqual(bounds!.x + bounds!.width + 1);
    }
    expect(await title.evaluate(el => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1);
  }
  await expectHeaderFits('Archive');
  await expect(card.getByText(/without losing its history/)).toBeVisible();
  await expect(card.getByRole('button', { name: `Permanently delete ${hayName}` })).toHaveCount(0);
  page.once('dialog', (dialog) => dialog.accept());
  await card.getByRole('button', { name: 'Archive', exact: true }).click();
  await expect(page.getByText(`${hayName} archived. Quantity history retained.`)).toBeVisible();
  await expect(card).toHaveCount(0);
  const archivedUpdate = await request.put(`/api/v1/barn/inventory/${hay}`, { headers, data: { delta: 1 } });
  expect(archivedUpdate.status()).toBe(409);
  await page.getByRole('button', { name: 'Archived supplies' }).click();
  await expect(card).toBeVisible();
  await card.getByText('Recent adjustment history', { exact: true }).click();
  await expect(card.getByText(/\+1 bags/)).toBeVisible();
  await expectHeaderFits('Restore');
  await card.getByRole('button', { name: 'Restore', exact: true }).click();
  await expect(page.getByText(`${hayName} restored to active inventory.`)).toBeVisible();
  await page.getByRole('button', { name: 'Active supplies' }).click();
  await expect(card).toBeVisible();

  if (enlarged) await page.evaluate(() => { document.documentElement.style.fontSize = ''; });

  await page.route(`**/api/v1/barn/inventory/${plain}`, (route) => route.fulfill({
    status: 503, json: { error: 'Fixture: inventory removal unavailable' },
  }));
  page.once('dialog', (dialog) => dialog.accept());
  await page.getByRole('button', { name: 'Permanently delete Unused audit supply' }).click();
  await expect(page.getByRole('alert').filter({ hasText: 'Fixture: inventory removal unavailable' })).toBeVisible();
  await expect(page.getByRole('article', { name: 'Unused audit supply' })).toBeVisible();
});
