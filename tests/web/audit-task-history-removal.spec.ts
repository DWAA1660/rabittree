import { expect, test, type APIRequestContext, type Page } from '@playwright/test';

async function fixture(request: APIRequestContext, suffix: string) {
  const email = 'audit-task-history-' + suffix + '@example.test';
  const password = 'fixture-only-password';
  const registration = await request.post('/api/v1/auth/register', {
    data: { email, password, ownerName: 'Audit user', rabbitryName: 'Audit barn', seedDemo: false },
  });
  expect(registration.status()).toBe(201);
  const { token } = await registration.json();
  return { email, password, headers: { Authorization: 'Bearer ' + token } };
}

async function openTasks(page: Page, { email, password }: { email: string; password: string }) {
  await page.goto('/auth?mode=login');
  const form = page.locator('form');
  await form.getByLabel('Email Address').fill(email);
  await form.getByLabel('Password', { exact: true }).fill(password);
  await form.getByRole('button', { name: 'Sign In', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Rabbitry overview' })).toBeVisible();
  await page.goto('/tasks');
  await expect(page.getByRole('heading', { name: 'Tasks & Calendar' })).toBeVisible();
}

test('reviews and cancels task removal, then keeps a generated task’s linked records', async ({ page, request }, info) => {
  const account = await fixture(request, 'remove-' + info.project.name);
  const { headers } = account;
  const ordinary = await request.post('/api/v1/tasks', { headers, data: { title: 'Ordinary cleanup', dueDate: '2027-09-01' } });
  expect(ordinary.status()).toBe(201);
  const chain = await request.post('/api/v1/breed-chains', {
    headers, data: { name: 'Audit chain', steps: [{ title: 'Check nest', category: 'litter', notes: '', dayOffset: 7 },
      { title: 'Check feed', category: 'litter', notes: '', dayOffset: 8 }] },
  });
  expect(chain.status()).toBe(201);
  const { id: chainId } = await chain.json();
  const litter = await request.post('/api/v1/litters', {
    headers, data: { code: 'AUDIT-RETAIN', bredDate: '2027-09-01', chainTemplateId: chainId },
  });
  expect(litter.status()).toBe(201);
  const { litter: { id: litterId }, generatedTasksCount } = await litter.json();
  expect(generatedTasksCount).toBe(2);
  await openTasks(page, account);
  const ordinaryRemove = page.getByRole('button', { name: 'Remove task Ordinary cleanup', exact: true });
  await ordinaryRemove.click();
  const dialog = page.getByRole('dialog');
  await expect(dialog).toHaveAccessibleName('Remove Ordinary cleanup?');
  await expect(dialog).toHaveAccessibleDescription(/due 2027-09-01.*cannot be undone/i);
  await expect(dialog.getByRole('button', { name: 'Keep task' })).toBeFocused();
  await dialog.getByRole('button', { name: 'Keep task' }).click();
  await expect(ordinaryRemove).toBeFocused();

  await page.getByRole('button', { name: /Remove task Check nest/ }).click();
  await expect(dialog).toContainText('The litter, Breed Chain template and other generated tasks are kept.');
  await dialog.getByRole('button', { name: 'Remove permanently' }).click();
  await expect(dialog).toHaveCount(0);
  await expect(page.getByText('Task removed.', { exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: /Remove task Check nest/ })).toHaveCount(0);
  await expect(page.getByRole('button', { name: /Remove task Check feed/ })).toBeVisible();
  expect((await request.get('/api/v1/litters/' + litterId, { headers })).ok()).toBeTruthy();
  const chains = await request.get('/api/v1/breed-chains', { headers });
  expect((await chains.json()).some((item: { id: string }) => item.id === chainId)).toBeTruthy();
});

test('filters completed text, category and completion date independently of pending records', async ({ page, request }, info) => {
  const account = await fixture(request, 'filters-' + info.project.name);
  const { headers } = account;
  for (const [title, category, notes, complete] of [
    ['Audit Water', 'chore', 'Sanitation rounds', true],
    ['Audit Pellets', 'inventory', 'Review supplier', true],
    ['Audit Pending', 'chore', '', false],
  ] as const) {
    const create = await request.post('/api/v1/tasks', { headers, data: { title, category, notes, dueDate: '2027-09-01' } });
    expect(create.status()).toBe(201);
    if (complete) {
      const { id } = await create.json();
      expect((await request.put('/api/v1/tasks/' + id, { headers, data: { status: 'completed' } })).ok()).toBeTruthy();
    }
  }
  await openTasks(page, account);
  await page.getByRole('button', { name: /^Completed/ }).click();
  const search = page.getByRole('searchbox', { name: 'Search completed tasks' });
  const category = page.getByRole('combobox', { name: 'Completed task category' });
  const from = page.getByLabel('Completed from');
  const through = page.getByLabel('Completed through');
  await search.fill('supplier');
  await category.selectOption('inventory');
  await from.fill('2000-01-01');
  await through.fill('2099-01-01');
  await expect(page.getByText('Audit Pellets', { exact: true })).toBeVisible();
  await expect(page.getByText('Audit Water', { exact: true })).toHaveCount(0);
  await page.getByRole('button', { name: 'Edit task', exact: true }).click();
  await page.getByRole('dialog', { name: 'Edit Task' }).getByRole('button', { name: 'Cancel' }).click();
  await expect(search).toHaveValue('supplier');
  await expect(category).toHaveValue('inventory');
  await expect(from).toHaveValue('2000-01-01');
  await expect(through).toHaveValue('2099-01-01');
  await from.fill('2098-01-01');
  await expect(page.getByText('No completed tasks match these filters.', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: /^Pending/ }).click();
  await expect(page.getByText('Audit Pending', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: /^Completed/ }).click();
  await page.getByRole('button', { name: 'Reset completed filters' }).click();
  await expect(page.getByText('Audit Water', { exact: true })).toBeVisible();
  await expect(page.getByText('Audit Pellets', { exact: true })).toBeVisible();
  await expect(page.getByText('Audit Pending', { exact: true })).toHaveCount(0);
});
