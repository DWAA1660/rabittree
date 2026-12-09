import { expect, test } from '@playwright/test';

test('a shared tattoo offers named choices and an exact cage QR remains unambiguous', async ({ page, request }, info) => {
  const email = `tattoo-choices-${info.project.name}-${info.retry}@example.test`;
  const account = await request.post('/api/v1/auth/register', { data: {
    email, password: 'fixture-only-password', ownerName: 'Lookup fixture', rabbitryName: 'Tattoo choices', seedDemo: false,
  }});
  expect(account.status()).toBe(201);
  const { token } = await account.json();
  const headers = { Authorization: `Bearer ${token}` };
  async function add(name: string, species: 'rabbit' | 'cavy', cage: string) {
    const animal = await request.post('/api/v1/rabbits', { headers, data: {
      name, species, tattoo: 'DUAL-122', cage, breed: species === 'cavy' ? 'American' : 'Holland Lop',
      sex: 'buck', status: 'active',
    }});
    expect(animal.status()).toBe(201);
    return (await animal.json()).id as string;
  }
  const rabbit = await add('Fixture rabbit', 'rabbit', 'R-2');
  const cavy = await add('Fixture cavy', 'cavy', 'C-3');
  await page.addInitScript((value) => localStorage.setItem('rabbittree_token', value), token);
  await page.goto('/cage-cards');
  const input = page.getByRole('textbox', { name: 'Ear tattoo or QR link' });
  await input.fill('dual-122');
  await input.press('Enter');
  const choices = page.getByRole('region', { name: 'Matching animals' });
  await expect(choices.getByRole('button', { name: /Fixture rabbit.*Rabbit.*R-2.*active/ })).toBeVisible();
  await choices.getByRole('button', { name: /Fixture cavy.*Cavy.*C-3.*active/ }).click();
  await expect(page).toHaveURL(new RegExp(`/rabbits/${cavy}$`));
  await page.goto('/cage-cards');
  await input.fill(new URL(`/rabbits/${rabbit}`, page.url()).href);
  await input.press('Enter');
  await expect(page).toHaveURL(new RegExp(`/rabbits/${rabbit}$`));
  await expect(choices).toHaveCount(0);
});
