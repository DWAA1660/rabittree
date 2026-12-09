import { expect, test } from '@playwright/test';

test('contacts search, relationship and sort persist through edits and deletion', async ({ page, request }, info) => {
  const email = `contact-directory-${info.project.name}@example.test`;
  const password = 'fixture-only-password';
  const registration = await request.post('/api/v1/auth/register', {
    data: { email, password, ownerName: 'Contacts owner', rabbitryName: 'Contacts Rabbitry', seedDemo: false },
  });
  expect(registration.status()).toBe(201);
  const { token } = await registration.json();
  const headers = { Authorization: `Bearer ${token}` };
  for (const row of [
    { name: 'Alice Buyer', rabbitryName: 'North Star', contactType: 'buyer' },
    { name: 'Becky Buyer', rabbitryName: 'North Star', contactType: 'buyer' },
    { name: 'Celia Supplier', rabbitryName: 'North Star Supply', contactType: 'supplier' },
  ]) {
    expect((await request.post('/api/v1/contacts', { headers, data: row })).status()).toBe(201);
  }
  await page.goto('/auth?mode=login');
  const auth = page.locator('form');
  await auth.getByLabel('Email Address').fill(email);
  await auth.getByLabel('Password', { exact: true }).fill(password);
  await auth.getByRole('button', { name: 'Sign In' }).click();
  await expect(page.getByRole('heading', { name: 'Rabbitry overview' })).toBeVisible();
  await page.goto('/finances');
  await page.getByRole('button', { name: /Contacts & Waitlist/ }).click();

  const filters = page.getByRole('region', { name: 'Find contacts' });
  const search = filters.getByRole('searchbox', { name: 'Search contacts' });
  const relationship = filters.getByLabel('Relationship');
  const sort = filters.getByLabel('Sort contacts');
  await expect(filters.getByRole('status')).toHaveText('3 of 3 contacts');
  await search.fill('alice');
  await expect(page.getByRole('article', { name: 'Alice Buyer' })).toBeVisible();
  await expect(page.getByRole('article', { name: 'Becky Buyer' })).toHaveCount(0);

  await search.fill('north star');
  await relationship.selectOption('buyer');
  await sort.selectOption('name-desc');
  const contacts = page.getByRole('article');
  await expect(contacts).toHaveCount(2);
  await expect(contacts.first()).toHaveAccessibleName('Becky Buyer');
  await expect(filters.getByRole('status')).toHaveText('2 of 3 contacts');

  await contacts.first().getByRole('button', { name: 'Edit contact' }).click();
  await page.getByPlaceholder('Contact Name *').fill('Zelda Buyer');
  await page.getByRole('button', { name: 'Update Contact' }).click();
  const edited = page.getByRole('article', { name: 'Zelda Buyer' });
  await expect(edited).toBeVisible();
  await expect(contacts.first()).toHaveAccessibleName('Zelda Buyer');
  await expect(search).toHaveValue('north star');
  await expect(relationship).toHaveValue('buyer');
  await expect(sort).toHaveValue('name-desc');

  page.once('dialog', dialog => dialog.accept());
  await edited.getByRole('button', { name: 'Delete contact' }).click();
  await expect(filters.getByRole('status')).toHaveText('1 of 2 contacts');
  await expect(search).toHaveValue('north star');
  await expect(relationship).toHaveValue('buyer');
  await expect(sort).toHaveValue('name-desc');
  await search.fill('unmatched');
  await expect(filters.getByRole('status')).toHaveText('No contacts match the current filters.');
  await filters.getByRole('button', { name: 'Reset contact filters' }).click();
  await expect(filters.getByRole('status')).toHaveText('2 of 2 contacts');
});
