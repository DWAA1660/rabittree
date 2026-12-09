import { expect, test } from '@playwright/test';

test('barn mode exposes one keyboard-operable selection and fits the viewport', async ({ page, request }, info) => {
  if (info.project.name === 'desktop') await page.setViewportSize({ width: 1440, height: 900 });

  const fixture = await request.post('/api/v1/auth/register', { data: {
    email: `barn-mode-${info.project.name}@example.test`,
    password: 'fixture-only-password',
    ownerName: 'Barn mode fixture',
    rabbitryName: 'Fixture with a longer barn name',
    seedDemo: false,
  } });
  expect(fixture.status()).toBe(201);
  const { token } = await fixture.json();
  await page.addInitScript((fixtureToken) => {
    if (!localStorage.getItem('rabbittree_token')) localStorage.setItem('rabbittree_token', fixtureToken);
  }, token);
  await page.goto('/settings');
  const group = page.getByRole('group', { name: 'Species / Barn Mode' });
  const rabbitry = group.getByRole('radio', { name: 'Rabbitry', exact: true });
  const caviary = group.getByRole('radio', { name: 'Caviary', exact: true });
  const both = group.getByRole('radio', { name: 'Both', exact: true });
  const selected = group.locator('input[type=radio]:checked');

  await expect(group.getByRole('radio')).toHaveCount(3);
  await expect(rabbitry).toBeChecked();
  await expect(selected).toHaveCount(1);
  await rabbitry.focus();
  await page.keyboard.press('ArrowRight');
  await expect(caviary).toBeFocused();
  await expect(caviary).toBeChecked();
  await expect(selected).toHaveCount(1);
  const focusOutline = await caviary.evaluate((input) => {
    const label = input.closest('label')!;
    const style = window.getComputedStyle(label);
    return style.outlineStyle !== 'none' && parseFloat(style.outlineWidth) > 0;
  });
  expect(focusOutline).toBeTruthy();

  expect(await group.evaluate((fieldset) => {
    const bounds = fieldset.getBoundingClientRect();
    return Array.from(fieldset.querySelectorAll('label')).every((label) => {
      const rectangle = label.getBoundingClientRect();
      return rectangle.left >= bounds.left - 1 && rectangle.right <= bounds.right + 1 &&
        rectangle.left >= -1 && rectangle.right <= document.documentElement.clientWidth + 1 &&
        label.scrollWidth <= label.clientWidth + 1;
    });
  })).toBeTruthy();

  // Verify the existing Save action is still the only time the selection persists.
  await both.locator('..').click();
  await expect(both).toBeChecked();
  await expect(selected).toHaveCount(1);
  const saved = page.waitForResponse((response) =>
    new URL(response.url()).pathname === '/api/v1/settings' && response.request().method() === 'PUT');
  await page.getByRole('button', { name: 'Save Changes' }).click();
  expect((await saved).ok()).toBeTruthy();
  await page.reload();
  await expect(both).toBeChecked();
  await expect(selected).toHaveCount(1);
});
