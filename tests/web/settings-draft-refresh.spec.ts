import { randomUUID } from 'node:crypto';
import { expect, test, type APIRequestContext, type Page } from '@playwright/test';

async function openSettings(page: Page, request: APIRequestContext) {
  const key = randomUUID();
  const name = `Settings ${key.slice(0, 12)}`;
  const registered = await request.post('/api/v1/auth/register', { data: {
    email: `settings-${key}@example.test`, password: 'fixture-only-password',
    ownerName: 'Settings fixture', rabbitryName: name, seedDemo: false,
  } });
  expect(registered.status()).toBe(201);
  await page.addInitScript((token) => localStorage.setItem('rabbittree_token', token), (await registered.json()).token);
  await page.goto('/');
  const overview = page.getByRole('heading', { name: 'Rabbitry overview' });
  await expect(overview).toBeVisible();
  await page.getByRole('link', { name: 'Workspace settings', exact: true }).click();
  const barnName = page.getByLabel('Rabbitry / Caviary Name', { exact: true });
  await expect(barnName).toHaveValue(name);
  return { barnName, name, overview };
}

test('a restored town cannot lend its coordinates to an unverified local draft', async ({ page, request }) => {
  const { barnName } = await openSettings(page, request);
  await page.route('**/api/v1/geo/search?*', (route) => route.fulfill({ json: [] }));
  const town = page.getByRole('combobox', { name: 'Rabbitry town' });
  await expect(town).toHaveValue('');
  await town.fill('Draftville');
  await page.getByLabel('Choose a JSON backup to preview').setInputFiles({
    name: 'verified-town.json', mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify({
      format: 'rabbittree-backup-v1', exportedAt: '2000-01-01T00:00:00.000Z',
      settings: { name: 'Restored Barn', location: 'Cody, WY', location_lat: 44.5263, location_lon: -109.0565 },
      rabbits: [{ id: 'fixture-rabbit', name: 'Fixture rabbit' }],
    })),
  });
  await expect(page.getByRole('radio', { name: 'Restore into an empty workspace and apply backup settings' })).toBeChecked();
  await page.getByRole('button', { name: 'Confirm restore' }).click();
  // The unrelated name changing confirms the restored snapshot actually reached the form.
  await expect(barnName).toHaveValue('Restored Barn');
  await expect(town).toHaveValue('Draftville');
  await expect(page.getByText('Select match', { exact: true })).toBeVisible();
  await expect(page.getByText('Verified', { exact: true })).toHaveCount(0);
  await page.getByRole('button', { name: 'Discard edits', exact: true }).click();
  await expect(town).toHaveValue('Cody, WY');
  await expect(page.getByText('Verified', { exact: true })).toBeVisible();
});

test('profile edits cannot be discarded while their save request is pending', async ({ page, request }) => {
  const { barnName, overview } = await openSettings(page, request);
  let releaseSave!: () => void;
  const pending = new Promise<void>((resolve) => { releaseSave = resolve; });
  await page.route('**/api/v1/settings', async (route) => {
    if (route.request().method() !== 'PUT') return route.continue();
    await pending;
    return route.fulfill({ status: 500, json: { error: 'Fixture save failed' } });
  });
  try {
    await barnName.fill('In-flight draft');
    await page.getByRole('button', { name: 'Save Changes', exact: true }).click();
    await expect(page.getByRole('button', { name: 'Saving…', exact: true })).toBeDisabled();
    await expect(page.getByRole('button', { name: 'Discard edits', exact: true })).toBeDisabled();
    await page.evaluate(() => history.back());
    const dialog = page.getByRole('dialog', { name: 'Leave Settings without saving?' });
    await expect(dialog).toBeVisible();
    await expect(dialog.getByRole('button', { name: 'Discard edits and leave' })).toBeDisabled();
    await expect(dialog.getByRole('button', { name: 'Stay in Settings' })).toBeEnabled();
    releaseSave();
    await expect(dialog.getByRole('button', { name: 'Discard edits and leave' })).toBeEnabled();
    await dialog.getByRole('button', { name: 'Discard edits and leave' }).click();
    await expect(overview).toBeVisible();
    await expect(overview).toBeFocused();
  } finally {
    releaseSave();
  }
});
