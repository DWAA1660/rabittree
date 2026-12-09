import { expect, test } from '@playwright/test';

test('private show entry keeps newer edits when a pending save fails', async ({ page, request }, info) => {
  const email = `show-edit-audit-${info.project.name}-${info.retry}@example.test`;
  const password = 'fixture-only-password';
  const account = await request.post('/api/v1/auth/register', { data: {
    email, password, ownerName: 'Fixture entrant', rabbitryName: 'Show edit fixture', seedDemo: false,
  }});
  expect(account.status()).toBe(201);
  await page.goto('/auth?mode=login');
  const form = page.locator('form');
  await form.getByLabel('Email Address').fill(email);
  await form.getByLabel('Password', { exact: true }).fill(password);
  await form.getByRole('button', { name: 'Sign In' }).click();
  await expect(page.getByRole('heading', { name: 'Rabbitry overview' })).toBeVisible();
  await page.route('**/api/v1/shows/upcoming?*', (route) => route.fulfill({ json: [{
    id: 'fixture-show', title: 'Fixture Show', showType: 'arba_all_breed', startDate: '2027-06-01',
    city: 'Cody', distanceMiles: null, breedFocus: [], breeds: [],
  }] }));
  let row = { id: 'fixture-entry', showId: 'fixture-show', rabbitId: 'fixture-animal', rabbitName: 'Alder', prefix: '',
    tattoo: '', breed: 'Holland Lop', variety: '', sex: 'buck', species: 'rabbit', weightGrams: 900, entryClass: '', notes: '' };
  await page.route('**/api/v1/shows/entries', (route) => route.fulfill({ json: [row] }));
  let attempt = 0;
  let fail: () => void = () => undefined;
  const blocked = new Promise<void>((resolve) => { fail = resolve; });
  await page.route('**/api/v1/shows/entries/fixture-entry', async (route) => {
    attempt++;
    if (attempt === 1) {
      await blocked;
      await route.fulfill({ status: 503, json: { error: 'Fixture write interruption' } });
    } else {
      row = { ...row, ...route.request().postDataJSON() };
      await route.fulfill({ json: { ok: true } });
    }
  });
  await page.goto('/shows');
  await page.getByRole('button', { name: /My Show Entries/ }).click();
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
  expect(row.notes).toBe('Newer notes');
  expect(attempt).toBe(2);
});
