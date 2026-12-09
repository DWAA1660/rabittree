import { expect, test } from '@playwright/test';

const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jf2sAAAAASUVORK5CYII=', 'base64');

test('profile photo is previewed, retried, and replaced only on confirmed upload', async ({ page, request }, info) => {
  const email = `profile-photo-${info.project.name}@example.test`;
  const password = 'fixture-only-password';
  const registration = await request.post('/api/v1/auth/register', { data: {
    email, password, ownerName: 'Photo Fixture', rabbitryName: 'Photo Fixture', seedDemo: false,
  } });
  expect(registration.status()).toBe(201);
  const headers = { Authorization: 'Bearer ' + (await registration.json()).token };
  const rabbit = await request.post('/api/v1/rabbits', { headers, data: { name: 'Photo fixture rabbit', sex: 'buck' } });
  expect(rabbit.status()).toBe(201);
  const data = await rabbit.json();
  const id = (data.rabbit ?? data).id as string;
  const old = await request.post(`/api/v1/rabbits/${id}/photo`, {
    headers, multipart: { photo: { name: 'old.png', mimeType: 'image/png', buffer: png } },
  });
  expect(old.ok()).toBeTruthy();
  const originalUrl = (await old.json()).photoUrl as string;
  await page.goto('/auth?mode=login');
  const signIn = page.locator('form');
  await signIn.getByLabel('Email Address').fill(email);
  await signIn.getByLabel('Password', { exact: true }).fill(password);
  await signIn.getByRole('button', { name: 'Sign In' }).click();
  await expect(page.getByRole('heading', { name: 'Rabbitry overview' })).toBeVisible();
  await page.goto(`/rabbits/${id}`);
  const current = page.getByRole('img', { name: /Current profile photo of/i });
  await expect(current).toHaveAttribute('src', new RegExp(originalUrl + '$'));

  let attempts = 0;
  let release!: () => void;
  const delayed = new Promise<void>((resolve) => { release = resolve; });
  await page.route(`**/api/v1/rabbits/${id}/photo`, async (route) => {
    if (++attempts !== 1) return route.continue();
    await delayed;
    return route.fulfill({ status: 503, json: { error: 'Synthetic upload failure' } });
  });
  const file = page.getByLabel('Choose profile photo file');
  await expect(page.getByText('JPEG, PNG, WebP, or GIF up to 8 MB.')).toBeVisible();
  await file.setInputFiles({ name: 'bad.txt', mimeType: 'text/plain', buffer: Buffer.from('not a photo') });
  await expect(page.getByText('Choose a JPEG, PNG, WebP, or GIF photo.')).toBeVisible();
  await file.setInputFiles({ name: 'too-large.png', mimeType: 'image/png', buffer: Buffer.alloc(8 * 1024 * 1024 + 1) });
  await expect(page.getByText('Choose a non-empty photo no larger than 8 MB.')).toBeVisible();
  expect(attempts).toBe(0);

  await file.setInputFiles({ name: 'fixture.png', mimeType: 'image/png', buffer: png });
  const preview = page.getByRole('img', { name: 'Selected photo preview' });
  await expect(preview).toHaveAttribute('src', /^blob:/);
  expect(attempts).toBe(0);
  await page.getByRole('button', { name: 'Upload photo' }).click();
  try {
    await expect(page.getByText('Uploading profile photo…')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Choose photo' })).toBeDisabled();
    await expect(current).toHaveAttribute('src', new RegExp(originalUrl + '$'));
  } finally {
    release();
  }
  await expect(page.getByText('Synthetic upload failure')).toBeVisible();
  await expect(preview).toBeVisible();
  await expect(current).toHaveAttribute('src', new RegExp(originalUrl + '$'));
  await page.getByRole('button', { name: 'Retry upload' }).click();
  await expect(page.getByText('Profile photo saved.')).toBeVisible();
  await expect(preview).toHaveCount(0);
  await expect(current).not.toHaveAttribute('src', new RegExp(originalUrl + '$'));
  expect(attempts).toBe(2);
});
