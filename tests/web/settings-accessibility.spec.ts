import { expect, test, type APIRequestContext, type Page } from '@playwright/test';

async function openSettings(page: Page, request: APIRequestContext, fixture: string, timeZone?: string) {
  const registration = await request.post('/api/v1/auth/register', { data: {
    email: `settings-${fixture}@example.test`, password: 'fixture-only-password',
    ownerName: 'Settings fixture', rabbitryName: `Settings ${fixture}`, seedDemo: false,
  } });
  expect(registration.status()).toBe(201);
  const { token } = await registration.json();
  if (timeZone) {
    const change = await request.put('/api/v1/settings', {
      headers: { Authorization: `Bearer ${token}` },
      data: { timeZone },
    });
    expect(change.ok()).toBeTruthy();
    expect((await change.json()).timeZone).toBe(timeZone);
  }
  await page.addInitScript((fixtureToken) => localStorage.setItem('rabbittree_token', fixtureToken), token);
  await page.goto('/settings');
  await expect(page.getByRole('heading', { name: 'Workspace Settings' })).toBeVisible();
}

test('cover and avatar have independent named keyboard actions and visible focus', async ({ page, request }, info) => {
  await openSettings(page, request, `image-${info.project.name}`);
  const cover = page.getByRole('button', { name: 'Change cover banner', exact: true });
  const avatar = page.getByRole('button', { name: 'Change profile avatar', exact: true });
  await avatar.focus();
  await page.keyboard.press('Shift+Tab');
  await expect(cover).toBeFocused();
  await expect(cover).toHaveCSS('outline-style', 'solid');
  await expect(cover).toHaveCSS('outline-width', '2px');
  const [coverChooser] = await Promise.all([page.waitForEvent('filechooser'), page.keyboard.press('Enter')]);
  expect(await coverChooser.element().getAttribute('id')).toBe('settings-cover-input');

  await page.keyboard.press('Tab');
  await expect(avatar).toBeFocused();
  await expect(avatar).toHaveCSS('outline-style', 'solid');
  await expect(avatar).toHaveCSS('outline-width', '2px');
  const [avatarChooser] = await Promise.all([page.waitForEvent('filechooser'), page.keyboard.press('Space')]);
  expect(await avatarChooser.element().getAttribute('id')).toBe('settings-avatar-input');
});

for (const [city, instant, day] of [
  ['America/Denver', '2027-04-25T00:30:00Z', '2027-04-24'],
  ['Asia/Tokyo', '2027-04-25T23:30:00Z', '2027-04-26'],
]) {
  test(`backup filenames use the date in ${city}`, async ({ page, request }, info) => {
    test.skip(info.project.name !== 'desktop', 'Workspace timezone is independent of viewport.');
    await page.clock.setFixedTime(new Date(instant));
    await openSettings(page, request, city.toLowerCase().replace('/', '-'), city);
    const [backup] = await Promise.all([
      page.waitForEvent('download'),
      page.getByRole('button', { name: 'Records-Only JSON' }).click(),
    ]);
    expect(backup.suggestedFilename()).toBe(`rabbittree-records-${day}.json`);
    expect(await backup.failure()).toBeNull();
  });
}
