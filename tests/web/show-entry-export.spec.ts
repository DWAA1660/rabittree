import { expect, test } from '@playwright/test';
import { readFile } from 'node:fs/promises';

test('CSV waits for this show’s confirmed entry edits and shows feedback only for that show', async ({ page, request }, info) => {
  const fixture = `csv-${info.project.name}-${info.retry}`;
  const account = await request.post('/api/v1/auth/register', { data: {
    email: `${fixture}@example.test`, password: 'fixture-only-password', ownerName: 'Fixture entrant',
    rabbitryName: fixture, seedDemo: false,
  } });
  expect(account.status()).toBe(201);
  const { token } = await account.json();
  const headers = { Authorization: `Bearer ${token}` };
  await page.addInitScript((value) => localStorage.setItem('rabbittree_token', value), token);
  const rabbit = await request.post('/api/v1/rabbits', { headers, data: {
    name: 'Alder', tattoo: 'CSV-10', sex: 'buck', species: 'rabbit', breed: 'Holland Lop', status: 'active',
  } });
  expect(rabbit.status()).toBe(201);
  const { id: rabbitId } = await rabbit.json();
  async function addShow(title: string) {
    const show = await request.post('/api/v1/shows/upcoming', { headers, data: {
      title, city: 'Cody', startDate: '2030-06-01', publiclyListed: false, forceCreate: true,
    } });
    expect(show.status()).toBe(201);
    const { id } = await show.json();
    const entry = await request.post(`/api/v1/shows/upcoming/${id}/entries`, { headers, data: { rabbitId } });
    expect(entry.status()).toBe(201);
    return id;
  }
  const firstTitle = `Fixture First Show ${fixture}`;
  const secondTitle = `Fixture Second Show ${fixture}`;
  const showId = await addShow(firstTitle);
  await addShow(secondTitle);
  const entries = await request.get('/api/v1/shows/entries', { headers });
  expect(entries.status()).toBe(200);
  const { id: entryId } = (await entries.json()).find((row: { showId: string }) => row.showId === showId);
  let release = () => {};
  const held = new Promise<void>((resolve) => { release = resolve; });
  await page.route(`**/api/v1/shows/entries/${entryId}`, async (route) => {
    if (route.request().method() === 'PUT') await held;
    await route.continue();
  });

  try {
    await page.goto('/shows');
    await page.getByRole('button', { name: /My Show Entries/ }).click();
    const first = page.getByRole('button', { name: new RegExp(firstTitle) });
    const second = page.getByRole('button', { name: new RegExp(secondTitle) });
    const csv = page.getByRole('button', { name: 'Export Show Entries CSV' });
    const feedback = page.getByText('Show entry CSV download started.', { exact: true });
    await first.click();
    await expect(csv).toBeEnabled();
    const entryClass = page.getByLabel('Class for Alder');
    const notes = page.getByLabel('Notes for Alder');
    await entryClass.selectOption('Senior Buck');
    await notes.fill('Confirmed CSV test notes');
    await expect(csv).toBeDisabled();
    await expect(csv).toHaveAccessibleDescription('Save this show’s entry changes before exporting the CSV.');
    await page.getByRole('button', { name: 'Save entry', exact: true }).click();
    await expect(page.getByText('Saving entry…', { exact: true })).toBeVisible();
    // Reverting the displayed values does not make an outstanding save safe to export.
    await entryClass.selectOption('');
    await notes.fill('');
    await expect(csv).toBeDisabled();
    await entryClass.selectOption('Senior Buck');
    await notes.fill('Confirmed CSV test notes');
    await second.click();
    await expect(csv).toBeEnabled();
    await first.click();
    await expect(csv).toBeDisabled();
    release();
    await expect(csv).toBeEnabled();
    const [download] = await Promise.all([page.waitForEvent('download'), csv.click()]);
    expect(download.suggestedFilename()).toBe(`rabbittree-fixture-first-show-${fixture}-2030-06-01-entries.csv`);
    expect(await readFile(await download.path(), 'utf8')).toContain('"Senior Buck","Confirmed CSV test notes"');
    await expect(feedback).toBeVisible();
    await second.click();
    await expect(feedback).toBeHidden();
  } finally {
    release();
  }
});
