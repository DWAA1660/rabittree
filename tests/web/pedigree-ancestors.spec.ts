import { expect, test } from '@playwright/test';

test('eight generations can be browsed without page overflow on narrow phones', async ({ page, request }, info) => {
  test.skip(!['phone', 'small-phone'].includes(info.project.name), 'Checks 390px and 320px touch layouts.');
  const signup = await request.post('/api/v1/auth/register', { data: {
    email: `ancestors-${info.project.name}@example.test`, password: 'fixture-only-password',
    ownerName: 'Fixture Breeder', rabbitryName: 'Fixture Ancestors', seedDemo: false,
  } });
  expect(signup.status()).toBe(201);
  const headers = { Authorization: 'Bearer ' + (await signup.json()).token };
  let sire: object | undefined;
  for (let index = 8; index >= 2; index--) sire = { name: `Fixture Ancestor ${index}`, sex: 'buck', sire };
  const imported = await request.post('/api/v1/pedigrees/import', { headers, data: { pedigree: { name: 'Fixture Subject', sire } } });
  expect(imported.status()).toBe(201);
  const rabbit = await imported.json();
  await page.goto(`/p/${rabbit.shareToken}`);
  await page.getByRole('button', { name: '8-Gen', exact: true }).click();
  await page.getByRole('button', { name: 'Modern Tree (8-Gen)', exact: true }).click();
  const browser = page.getByRole('region', { name: 'Browse pedigree ancestors' });
  await expect(browser).toBeVisible();
  await browser.getByLabel('Ancestor generation').selectOption('7');
  await browser.getByRole('button', { name: 'Fixture Ancestor 8', exact: false }).click();
  await expect(browser.getByRole('heading', { name: 'Fixture Ancestor 8' })).toBeVisible();
  await browser.getByRole('navigation', { name: 'Pedigree breadcrumb' }).getByRole('button', { name: 'Subject' }).click();
  await expect(browser.getByRole('heading', { name: 'Fixture Subject' })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(1);
  await page.getByRole('button', { name: 'Full tree', exact: true }).click();
  const tree = page.getByTestId('pedigree-full-tree');
  await expect(tree).toBeVisible();
  expect(await tree.evaluate((element) => element.scrollWidth > element.clientWidth)).toBeTruthy();
  await page.getByRole('button', { name: 'Browse ancestors', exact: true }).click();
  await expect(browser).toBeVisible();
});
