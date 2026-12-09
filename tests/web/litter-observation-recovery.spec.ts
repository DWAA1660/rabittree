import { expect, test, type APIRequestContext, type Page } from '@playwright/test';

async function openJournal(page: Page, request: APIRequestContext, fixture: string) {
  const account = await request.post('/api/v1/auth/register', { data: {
    email: `journal-${fixture}@example.test`, password: 'fixture-only-password',
    ownerName: 'Journal fixture', rabbitryName: `Journal ${fixture}`, seedDemo: false,
  } });
  expect(account.status()).toBe(201);
  const { token } = await account.json();
  const headers = { Authorization: `Bearer ${token}` };
  const created = await request.post('/api/v1/litters', { headers, data: { bredDate: '2027-04-01', code: 'OBS-FIXTURE' } });
  expect(created.status()).toBe(201);
  const { litter: { id } } = await created.json();
  const seeded = await request.post(`/api/v1/litters/${id}/logs`, {
    headers, data: { eventType: 'note', eventDate: '2027-05-03', title: 'Fixture entry', notes: 'Original note' },
  });
  expect(seeded.status()).toBe(201);
  const log = await seeded.json();
  await page.addInitScript((fixtureToken) => localStorage.setItem('rabbittree_token', fixtureToken), token);
  await page.goto(`/litters/${id}`);
  await expect(page.getByRole('heading', { name: 'Litter Observation Journal (1)' })).toBeVisible();
  return { headers, litterId: id, logId: log.id as string };
}

test('a failed observation edit retains its draft and cannot duplicate a retry', async ({ page, request }, info) => {
  const { logId, litterId, headers } = await openJournal(page, request, `edit-${info.project.name}`);
  const editor = page.getByRole('form', { name: 'Litter observation editor' });
  await page.getByRole('button', { name: 'Edit observation: Fixture entry' }).click();
  await expect(editor.getByLabel('Observation title')).toBeFocused();
  await editor.getByLabel('Observation category').selectOption('eyes_opened');
  await editor.getByLabel('Observation date').fill('2027-05-04');
  await editor.getByLabel('Observation title').fill('Updated fixture entry');
  await editor.getByLabel('Observation notes').fill('Retained fixture note');
  let sends = 0;
  let release!: () => void;
  const gate = new Promise<void>((resolve) => { release = resolve; });
  await page.route(`**/litter-logs/${logId}`, async (route) => {
    if (route.request().method() !== 'PUT') return route.continue();
    sends++;
    if (sends === 1) return route.fulfill({ status: 422, json: { error: 'Fixture rejection' } });
    await gate;
    await route.continue();
  });
  const update = editor.getByRole('button', { name: 'Update Entry' });
  await update.click();
  await expect(editor.getByRole('alert')).toContainText('Fixture rejection');
  await expect(editor.getByLabel('Observation category')).toHaveValue('eyes_opened');
  await expect(editor.getByLabel('Observation date')).toHaveValue('2027-05-04');
  await expect(editor.getByLabel('Observation title')).toHaveValue('Updated fixture entry');
  await expect(editor.getByLabel('Observation notes')).toHaveValue('Retained fixture note');
  await update.click();
  try {
    await expect(editor.getByRole('button', { name: 'Saving observation…' })).toBeDisabled();
    await editor.dispatchEvent('submit');
  } finally {
    release();
  }
  await expect(editor.getByRole('status')).toContainText('Observation saved');
  await expect(page.getByRole('button', { name: 'Edit observation: Updated fixture entry' })).toBeVisible();
  expect(sends).toBe(2);
  const logs = (await (await request.get(`/api/v1/litters/${litterId}`, { headers })).json()).logs;
  expect(logs).toHaveLength(1);
  expect(logs[0]).toMatchObject({ id: logId, eventType: 'eyes_opened', eventDate: '2027-05-04', notes: 'Retained fixture note' });
});

test('observation deletion confirms date and category, retains failures, and can reopen after cancelling', async ({ page, request }, info) => {
  const { logId } = await openJournal(page, request, `delete-${info.project.name}`);
  const trigger = page.getByRole('button', { name: 'Delete observation: Fixture entry' });
  const dialog = page.getByRole('dialog', { name: 'Delete observation?' });
  const cancel = dialog.getByRole('button', { name: 'Cancel', exact: true });
  const confirm = dialog.getByRole('button', { name: 'Delete observation', exact: true });
  let deletes = 0;
  await page.route(`**/litter-logs/${logId}`, (route) => {
    if (route.request().method() === 'DELETE' && ++deletes === 1) {
      return route.fulfill({ status: 503, json: { error: 'Fixture deletion unavailable' } });
    }
    return route.continue();
  });
  await trigger.click();
  await expect(dialog).toContainText('2027-05-03');
  await expect(dialog).toContainText('General Note');
  await cancel.click();
  await expect(dialog).not.toBeVisible();
  await expect(trigger).toBeFocused();
  expect(deletes).toBe(0);
  await trigger.click();
  await confirm.click();
  await expect(dialog.getByRole('alert')).toContainText('Fixture deletion unavailable');
  await expect(page.getByText('Fixture entry', { exact: true }).first()).toBeVisible();
  await cancel.click();
  await expect(trigger).toBeFocused();
  await trigger.click();
  await confirm.click();
  await expect(dialog).not.toBeVisible();
  await expect(trigger).toHaveCount(0);
  await expect(page.getByRole('heading', { name: 'Litter Observation Journal (0)' })).toBeFocused();
  await expect(page.getByText('Observation deleted.', { exact: true })).toBeVisible();
  expect(deletes).toBe(2);
});
