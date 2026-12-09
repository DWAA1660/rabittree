import { expect, test, type Locator } from '@playwright/test';

async function fitsHorizontally(control: Locator) {
  await expect(control).toBeVisible();
  expect(await control.evaluate((element) => {
    const rect = element.getBoundingClientRect();
    return rect.left >= -1 && rect.right <= document.documentElement.clientWidth + 1;
  })).toBe(true);
}

test('sign-in, primary navigation, and workspace settings work with larger text and reduced motion', async ({ page, request }, info) => {
  test.skip(!['desktop', 'small-phone'].includes(info.project.name), 'Focused desktop and smallest phone coverage, no matrix changes.');
  const email = `large-type-${info.project.name}-${info.retry}@example.test`;
  const password = 'fixture-only-password';
  const result = await request.post('/api/v1/auth/register', { data: {
    email, password, ownerName: 'Accessibility fixture',
    rabbitryName: 'Accessibility fixture rabbitry', seedDemo: false,
  }});
  expect(result.status()).toBe(201);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.addInitScript(() => {
    const apply = () => { document.documentElement.style.fontSize = '150%'; };
    if (document.documentElement) apply();
    else addEventListener('DOMContentLoaded', apply, { once: true });
  });
  await page.goto('/auth?mode=login');
  await expect.poll(() => page.evaluate(() => ({
    fontSize: getComputedStyle(document.documentElement).fontSize,
    reducedMotion: matchMedia('(prefers-reduced-motion: reduce)').matches,
  }))).toEqual({ fontSize: '24px', reducedMotion: true });
  const login = page.locator('form');
  const address = login.getByLabel('Email Address');
  await fitsHorizontally(address);
  await address.fill(email);
  await login.getByLabel('Password', { exact: true }).fill(password);
  const signIn = login.getByRole('button', { name: 'Sign In' });
  await fitsHorizontally(signIn);
  await signIn.focus();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('heading', { name: 'Rabbitry overview' })).toBeVisible();

  const nav = info.project.name === 'small-phone'
    ? page.getByRole('navigation', { name: 'Quick navigation' })
    : page.getByRole('navigation', { name: 'Workspace navigation' });
  if (info.project.name === 'desktop') await nav.getByRole('button', { name: 'Breeding' }).click();
  const litters = nav.getByRole('link', { name: 'Litters', exact: true });
  await fitsHorizontally(litters);
  await litters.focus();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('heading', { name: /Litters & Breedings/ })).toBeVisible();

  const settings = page.getByRole('link', { name: 'Workspace settings', exact: true });
  await settings.focus();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('heading', { name: 'Workspace Settings' })).toBeVisible();
  const bio = page.getByPlaceholder('Tell buyers about your breeding goals, breeds, and pickup policy...');
  await bio.scrollIntoViewIfNeeded();
  await fitsHorizontally(bio);
  await bio.fill('Verified this form using the large text fixture.');
  const save = page.getByRole('button', { name: 'Save Changes', exact: true });
  await save.scrollIntoViewIfNeeded();
  await fitsHorizontally(save);
  await save.focus();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('button', { name: 'Saved!', exact: true })).toBeVisible();
});
