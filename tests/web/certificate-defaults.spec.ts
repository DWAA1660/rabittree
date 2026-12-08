import { expect, test, type Page } from '@playwright/test';

test('certificate defaults follow a fresh device but preview export overrides do not', async ({ page, browser, baseURL, request }, info) => {
  test.skip(info.project.name !== 'phone', 'The test uses both a phone viewport and a separate desktop device context.');
  const email = 'certificate-devices@example.test';
  const password = 'fixture-only-password';
  const signup = await request.post('/api/v1/auth/register', { data: {
    email, password, ownerName: 'Fixture Breeder', rabbitryName: 'Certificate Fixture', seedDemo: false,
  } });
  expect(signup.status()).toBe(201);
  const { token } = await signup.json();
  const creation = await request.post('/api/v1/rabbits', {
    data: { name: 'Fixture Rabbit', tattoo: 'CERT1' },
    headers: { Authorization: `Bearer ${token}` },
  });
  expect(creation.status()).toBe(201);
  const { id } = await creation.json();

  async function login(device: Page) {
    await device.goto('/auth?mode=login');
    const form = device.locator('form');
    await form.getByLabel('Email Address').fill(email);
    await form.getByLabel('Password', { exact: true }).fill(password);
    await form.getByRole('button', { name: 'Sign In' }).click();
    await expect(device.getByRole('heading', { name: 'Rabbitry overview' })).toBeVisible();
  }

  async function openPedigree(device: Page) {
    await device.goto(`/rabbits/${id}`);
    await device.getByRole('button', { name: 'Pedigree (4–8 Gen)' }).click();
  }

  async function expectSavedStyle(device: Page) {
    await expect(device.getByRole('button', { name: /Modern Tree/, pressed: true })).toBeVisible();
    await expect(device.getByRole('button', { name: 'Royal Championship Gold', pressed: true })).toBeVisible();
  }

  await login(page);
  await page.goto('/settings');
  await page.getByRole('combobox', { name: 'Default certificate layout' }).selectOption('modern_banner');
  await page.getByRole('combobox', { name: 'Default certificate theme' }).selectOption('royal_gold');
  await page.getByRole('button', { name: 'Save Changes' }).click();
  await expect(page.getByRole('button', { name: 'Saved!' })).toBeVisible();
  await openPedigree(page);
  await expectSavedStyle(page);

  await page.getByRole('button', { name: 'Classic ARBA Sheet' }).click();
  await page.getByRole('button', { name: 'Classic Sage & Rose' }).click();
  await expect(page.getByRole('button', { name: 'Classic ARBA Sheet', pressed: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Classic Sage & Rose', pressed: true })).toBeVisible();
  const downloadEvent = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Export Styled HTML' }).click();
  expect((await downloadEvent).suggestedFilename()).toContain('pedigree-sage_rose_classic.html');

  const secondContext = await browser.newContext({ baseURL, viewport: { width: 1280, height: 800 } });
  try {
    const secondDevice = await secondContext.newPage();
    await login(secondDevice);
    await openPedigree(secondDevice);
    await expectSavedStyle(secondDevice);
  } finally {
    await secondContext.close();
  }
  await page.getByRole('button', { name: 'Use workspace defaults' }).click();
  await expectSavedStyle(page);
});
