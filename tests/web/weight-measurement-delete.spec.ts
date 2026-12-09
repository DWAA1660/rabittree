import { expect, test } from '@playwright/test';

test('weight deletion confirms the date and value, preserves failures, and updates the chart and table', async ({ page, request }, info) => {
  const registration = await request.post('/api/v1/auth/register', { data: {
    email: `weight-removal-${info.project.name}@example.test`, password: 'fixture-only-password',
    ownerName: 'Weight fixture', rabbitryName: 'Weight fixture', seedDemo: false,
  } });
  expect(registration.status()).toBe(201);
  const { token } = await registration.json();
  const headers = { Authorization: `Bearer ${token}` };
  expect((await request.put('/api/v1/settings', { headers, data: { weightUnit: 'kg' } })).ok()).toBeTruthy();
  const animal = await request.post('/api/v1/rabbits', { headers, data: { name: 'Weight fixture rabbit' } });
  expect(animal.status()).toBe(201);
  const { id } = await animal.json();

  async function addWeight(recordedAt: string, weightGrams: number) {
    const response = await request.post(`/api/v1/rabbits/${id}/weights`, { headers, data: { recordedAt, weightGrams } });
    expect(response.status()).toBe(201);
    return (await response.json()).id as string;
  }
  const removeId = await addWeight('2027-03-01', 1250);
  const keepId = await addWeight('2027-03-05', 1500);
  await page.addInitScript((fixtureToken) => localStorage.setItem('rabbittree_token', fixtureToken), token);
  await page.goto(`/rabbits/${id}`);
  await page.getByRole('button', { name: 'Weights (2)', exact: true }).click();
  const dots = page.locator('.recharts-line-dot');
  await expect(dots).toHaveCount(2);

  const trigger = page.getByRole('button', { name: 'Delete weight recorded 2027-03-01' });
  const dialog = page.getByRole('dialog', { name: 'Delete weight measurement?' });
  const submit = dialog.getByRole('button', { name: 'Delete measurement', exact: true });
  let sent = 0;
  await page.route(`**/rabbits/${id}/weights/${removeId}`, (route) => {
    if (route.request().method() === 'DELETE' && ++sent === 1) {
      return route.fulfill({ status: 503, json: { error: 'Fixture measurement deletion unavailable' } });
    }
    return route.continue();
  });
  await trigger.click();
  await expect(dialog).toContainText('1.25 kg');
  await expect(dialog).toContainText('2027-03-01');
  await dialog.getByRole('button', { name: 'Cancel', exact: true }).click();
  await expect(trigger).toBeFocused();
  expect(sent).toBe(0);
  await trigger.click();
  await submit.click();
  await expect(dialog.getByRole('alert')).toContainText('Fixture measurement deletion unavailable');
  const before = (await (await request.get(`/api/v1/rabbits/${id}`, { headers })).json()).weights;
  expect(before.map((entry: { id: string }) => entry.id)).toEqual([removeId, keepId]);
  await expect(dots).toHaveCount(2);
  await expect(submit).toBeEnabled();
  await submit.click();
  await expect(dialog).not.toBeVisible();
  await expect(page.getByRole('heading', { name: 'Weight Growth History' })).toBeFocused();
  await expect(page.getByRole('status').filter({ hasText: 'Weight measurement deleted.' })).toBeVisible();
  await expect(page.getByRole('rowheader', { name: '2027-03-01' })).toHaveCount(0);
  await expect(page.getByRole('rowheader', { name: '2027-03-05' })).toBeVisible();
  await expect(dots).toHaveCount(1);
  const after = (await (await request.get(`/api/v1/rabbits/${id}`, { headers })).json()).weights;
  expect(after.map((entry: { id: string }) => entry.id)).toEqual([keepId]);
  expect(sent).toBe(2);
});
