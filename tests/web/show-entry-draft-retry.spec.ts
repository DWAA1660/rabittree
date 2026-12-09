import { expect, test } from '@playwright/test';

test('private show entry keeps newer edits when a pending save fails', async ({ page, request }, info) => {
  const email = `show-edit-audit-${info.project.name}-${info.retry}@example.test`;
  const password = 'fixture-only-password';
  const account = await request.post('/api/v1/auth/register', { data: {
    email, password, ownerName: 'Fixture entrant', rabbitryName: 'Show edit fixture', seedDemo: false,
  }});
  expect(account.status()).toBe(201);
  const { token } = await account.json();
  const headers = { Authorization: `Bearer ${token}` };
  await page.addInitScript((value) => localStorage.setItem('rabbittree_token', value), token);
  const rabbit = await request.post('/api/v1/rabbits', { headers, data: {
    name: 'Alder', tattoo: 'SH185', sex: 'buck', species: 'rabbit', breed: 'Holland Lop', status: 'active',
  }});
  expect(rabbit.status()).toBe(201);
  const rabbitId = (await rabbit.json()).id;
  const title = `Fixture Show ${info.project.name} ${info.retry}`;
  const event = await request.post('/api/v1/shows/upcoming', { headers, data: {
    title, city: 'Cody', startDate: '2030-06-01', publiclyListed: false, forceCreate: true,
  }});
  expect(event.status()).toBe(201);
  const eventId = (await event.json()).id;
  const registration = await request.post(`/api/v1/shows/upcoming/${eventId}/entries`, { headers, data: { rabbitId } });
  expect(registration.status()).toBe(201);
  const before = await request.get('/api/v1/shows/entries', { headers });
  expect(before.status()).toBe(200);
  const entry = (await before.json()).find((row: { showId: string; rabbitId: string }) => row.showId === eventId && row.rabbitId === rabbitId);
  expect(entry?.id).toBeTruthy();
  const entryId = entry.id as string;
  let attempt = 0;
  let fail: () => void = () => undefined;
  const blocked = new Promise<void>((resolve) => { fail = resolve; });
  await page.route(`**/api/v1/shows/entries/${entryId}`, async (route) => {
    attempt++;
    if (attempt === 1) {
      await blocked;
      await route.fulfill({ status: 503, json: { error: 'Fixture write interruption' } });
    } else {
      await route.continue();
    }
  });
  await page.goto('/shows');
  await page.getByRole('button', { name: /My Show Entries/ }).click();
  await page.getByRole('button', { name: new RegExp(title) }).click();
  const notes = page.getByLabel('Notes for Alder');
  const entryClass = page.getByLabel('Class for Alder');
  await entryClass.selectOption('Senior Buck');
  await notes.fill('First draft');
  await page.getByRole('button', { name: 'Save entry', exact: true }).click();
  await expect(page.getByText('Saving entry…', { exact: true })).toBeVisible();
  await notes.fill('Newer notes');
  fail();
  await expect(page.getByRole('alert').filter({ hasText: 'Could not save this entry.' })).toBeVisible();
  await expect(notes).toHaveValue('Newer notes');
  await expect(entryClass).toHaveValue('Senior Buck');
  await page.getByRole('button', { name: 'Retry entry save' }).click();
  await expect(page.getByText('Entry saved.', { exact: true })).toBeVisible();
  const savedEntries = await request.get('/api/v1/shows/entries', { headers });
  expect(savedEntries.status()).toBe(200);
  const saved = (await savedEntries.json()).find((entry: { id: string }) => entry.id === entryId);
  expect(saved).toMatchObject({ notes: 'Newer notes', entryClass: 'Senior Buck' });
  expect(attempt).toBe(2);
});
