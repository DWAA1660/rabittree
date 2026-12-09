import { expect, test } from '@playwright/test';

const image = {
  name: 'fixture.png',
  mimeType: 'image/png',
  buffer: Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAACklEQVR4nGNgAAIAAAUAAarVyFEAAAAASUVORK5CYII=', 'base64'),
};

for (const [kind, label, field] of [
  ['avatar', 'profile avatar', 'avatarUrl'], ['cover', 'cover banner', 'coverUrl'],
] as const) {
  test(`preview, retry and remove ${label} without discarding other settings`, async ({ page, request }, info) => {
    const response = await request.post('/api/v1/auth/register', { data: {
      email: `image-${kind}-${info.project.name}@example.test`, password: 'fixture-only-password',
      ownerName: 'Image fixture', rabbitryName: `Image ${kind} ${info.project.name}`, seedDemo: false,
    } });
    expect(response.status()).toBe(201);
    const { token } = await response.json();
    const headers = { Authorization: `Bearer ${token}` };
    const base = '/api/v1/settings';
    const seeded = await request.post(`${base}/${kind}`, { headers, multipart: { photo: image } });
    expect(seeded.ok()).toBeTruthy();
    const original = (await seeded.json())[field];
    expect(original).toContain('/uploads/');

    await page.addInitScript((fixtureToken) => localStorage.setItem('rabbittree_token', fixtureToken), token);
    await page.goto('/settings');
    const region = page.getByRole('region', { name: `${label} changes` });
    const originalImage = page.getByRole('img', { name: kind === 'avatar' ? 'Profile avatar' : 'Cover banner', exact: true });
    await expect(originalImage).toHaveAttribute('src', original);
    const picker = page.getByRole('button', { name: `Change ${label}`, exact: true });
    const draftBio = page.locator('textarea').first();
    await draftBio.fill('An unsaved workspace draft');

    await picker.focus();
    const [chooser] = await Promise.all([page.waitForEvent('filechooser'), page.keyboard.press('Enter')]);
    await chooser.setFiles(image);
    await expect(region.getByText('Selected: fixture.png. Not saved yet.')).toBeVisible();
    await expect(page.getByRole('img', { name: `Pending ${label} preview` })).toHaveAttribute('src', /^blob:/);
    expect((await (await request.get(base, { headers })).json())[field]).toBe(original);
    const save = region.getByRole('button', { name: `Save ${label}`, exact: true });
    let rejected = false;
    await page.route(`**${base}/${kind}`, (route) => {
      if (route.request().method() === 'POST' && !rejected) {
        rejected = true;
        return route.fulfill({ status: 400, json: { error: 'Fixture image upload failed' } });
      }
      return route.continue();
    });
    await save.click();
    await expect(region.getByRole('alert')).toHaveText('Fixture image upload failed');
    await expect(originalImage).toHaveAttribute('src', original);
    await expect(region.getByText('Selected: fixture.png. Not saved yet.')).toBeVisible();

    await save.focus();
    await page.keyboard.press('Space');
    await expect(region.getByRole('status')).toHaveText('New image saved.');
    await expect(originalImage).not.toHaveAttribute('src', original);
    await expect(draftBio).toHaveValue('An unsaved workspace draft');

    const remove = region.getByRole('button', { name: `Remove ${label}`, exact: true });
    const confirm = region.getByRole('button', { name: `Confirm removal of ${label}`, exact: true });
    await remove.focus();
    await page.keyboard.press('Enter');
    await expect(confirm).toBeVisible();
    const discard = region.getByRole('button', { name: `Discard changes to ${label}`, exact: true });
    await discard.focus();
    await page.keyboard.press('Space');
    await expect(picker).toBeFocused();
    await expect(originalImage).toBeVisible();
    await remove.focus();
    await page.keyboard.press('Enter');
    await confirm.focus();
    await page.keyboard.press('Enter');
    await expect(region.getByRole('status')).toHaveText('Image removed.');
    await expect(originalImage).toHaveCount(0);
    expect((await (await request.get(base, { headers })).json())[field]).toBeFalsy();
    await expect(draftBio).toHaveValue('An unsaved workspace draft');
  });
}
