import { expect, test } from '@playwright/test';

test('keyboard can select one of two emblems and change X, Y and size without moving focus', async ({ page, request }, info) => {
  const email = `emblem-${info.project.name}@example.test`;
  const password = 'fixture-only-password';
  const signup = await request.post('/api/v1/auth/register', { data: {
    email, password, ownerName: 'Fixture Breeder', rabbitryName: 'Emblem Fixture', seedDemo: false,
  } });
  expect(signup.status()).toBe(201);
  const { token } = await signup.json();
  const creation = await request.post('/api/v1/rabbits', {
    data: { name: 'Fixture Rabbit', tattoo: 'EMBLEM1' },
    headers: { Authorization: `Bearer ${token}` },
  });
  expect(creation.status()).toBe(201);
  const { id } = await creation.json();
  const original = [
    { instanceId: 'fixture-first', emblemId: 'mountain', x: 0, y: 0, size: 170 },
    { instanceId: 'fixture-second', emblemId: 'mountain', x: 20, y: 12, size: 125 },
  ];

  await page.goto('/auth?mode=login');
  await page.evaluate((emblems) => {
    localStorage.setItem('rabbittree_pedigree_layout', 'classic_sheet');
    localStorage.setItem('rabbittree_pedigree_placed_emblems', JSON.stringify(emblems));
  }, original);
  const signin = page.locator('form');
  await signin.getByLabel('Email Address').fill(email);
  await signin.getByLabel('Password', { exact: true }).fill(password);
  await signin.getByRole('button', { name: 'Sign In' }).click();
  await expect(page.getByRole('heading', { name: 'Rabbitry overview' })).toBeVisible();
  await page.goto(`/rabbits/${id}`);
  await page.getByRole('button', { name: 'Pedigree (4–8 Gen)' }).click();

  const selector = page.getByRole('combobox', { name: 'Select placed emblem' });
  await expect(selector.locator('option')).toHaveText(['1. Mountain Silhouette', '2. Mountain Silhouette']);
  await expect(selector).toHaveValue('fixture-second');
  await selector.press('ArrowUp');
  await expect(selector).toHaveValue('fixture-first');
  await expect(selector).toBeFocused();

  await page.keyboard.press('Tab');
  const x = page.getByRole('spinbutton', { name: 'X offset (px)' });
  const y = page.getByRole('spinbutton', { name: 'Y offset (px)' });
  const size = page.getByRole('spinbutton', { name: 'Size (px)' });
  await expect(x).toBeFocused();
  const focus = await x.evaluate((input) => ({
    visible: input.matches(':focus-visible'),
    outline: getComputedStyle(input).outlineStyle,
  }));
  expect(focus).toEqual({ visible: true, outline: 'solid' });

  await x.fill('-45');
  await page.keyboard.press('Tab');
  await expect(y).toBeFocused();
  await y.fill('30');
  await page.keyboard.press('Tab');
  await expect(size).toBeFocused();
  await size.fill('210');
  await page.keyboard.press('Tab');
  const apply = page.getByRole('button', { name: 'Apply position and size' });
  await expect(apply).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(apply).toBeFocused();

  const stored = () => page.evaluate(() => JSON.parse(localStorage.getItem('rabbittree_pedigree_placed_emblems') || '[]'));
  await expect.poll(stored).toEqual([{ ...original[0], x: -45, y: 30, size: 210 }, original[1]]);
  const placed = page.getByTitle('Click to select · Drag to move · Corner handle to resize');
  const transform = await placed.first().evaluate((element) => (element as HTMLElement).style.transform);
  expect(transform.replace(/\s/g, '')).toMatch(/translate\(calc\(-50%\+?-45px\),calc\(-50%\+30px\)\)/);

  await size.fill('900');
  await apply.press('Enter');
  expect(await size.evaluate((node) => (node as HTMLInputElement).validity.rangeOverflow)).toBe(true);
  expect(await stored()).toEqual([{ ...original[0], x: -45, y: 30, size: 210 }, original[1]]);
});
