import { expect, test, type APIRequestContext, type Page } from '@playwright/test';

async function openTasks(page: Page, request: APIRequestContext, suffix: string) {
  const email = 'audit-task-' + suffix + '@example.test';
  const password = 'fixture-only-password';
  const registration = await request.post('/api/v1/auth/register', {
    data: { email, password, ownerName: 'Audit user', rabbitryName: 'Audit barn', seedDemo: false },
  });
  expect(registration.status()).toBe(201);
  const { token } = await registration.json();
  await page.goto('/auth?mode=login');
  await page.getByLabel('Email Address').fill(email);
  await page.getByLabel('Password', { exact: true }).fill(password);
  await page.locator('form').getByRole('button', { name: 'Sign In', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Rabbitry overview' })).toBeVisible();
  await page.goto('/tasks');
  await expect(page.getByRole('heading', { name: 'Tasks & Calendar' })).toBeVisible();
  return { Authorization: 'Bearer ' + token };
}

test('keeps task fields after a confirmed rejection and retries only once', async ({ page, request }, info) => {
  const headers = await openTasks(page, request, 'add-' + info.project.name);
  const title = page.getByRole('textbox', { name: 'New task title' });
  const date = page.getByLabel('New task due date');
  const category = page.getByRole('textbox', { name: 'New task category' });
  const notes = page.getByRole('textbox', { name: 'New task notes' });
  await title.fill('Audit supplier call');
  await date.fill('2027-09-12');
  await category.fill('inventory');
  await notes.fill('Bring clean sample containers');
  let submissions = 0;
  let release: () => void = () => {};
  const gate = new Promise<void>(resolve => { release = resolve; });
  await page.route('**/api/v1/tasks', async route => {
    if (route.request().method() !== 'POST') { await route.continue(); return; }
    submissions++;
    if (submissions === 1) {
      await route.fulfill({ status: 400, json: {
        error: 'Invalid task data', details: { fieldErrors: { title: ['Fixture rejection'] }, formErrors: [] },
      } });
      return;
    }
    await gate;
    await route.continue();
  });
  const submit = page.getByRole('button', { name: 'Add Task', exact: true });
  await submit.click();
  await expect(page.getByRole('alert')).toContainText('Could not add task: Invalid task data');
  await expect(title).toHaveValue('Audit supplier call');
  await expect(date).toHaveValue('2027-09-12');
  await expect(category).toHaveValue('inventory');
  await expect(notes).toHaveValue('Bring clean sample containers');
  try {
    await submit.evaluate(button => {
      const form = (button as HTMLButtonElement).form!;
      form.requestSubmit();
      form.requestSubmit();
    });
    await expect(page.getByRole('button', { name: /Adding task/ })).toBeDisabled();
  } finally {
    release();
  }
  await expect(page.getByText('Task added.', { exact: true })).toBeVisible();
  expect(submissions).toBe(2);
  const stored = await request.get('/api/v1/tasks', { headers });
  expect(stored.ok()).toBeTruthy();
  expect((await stored.json()).filter((task: { title: string }) => task.title === 'Audit supplier call'))
    .toEqual([expect.objectContaining({ dueDate: '2027-09-12', category: 'inventory', notes: 'Bring clean sample containers' })]);
});

test('keeps the edit dialog and contents after failure and prevents repeat submissions', async ({ page, request }, info) => {
  const headers = await openTasks(page, request, 'edit-' + info.project.name);
  const creation = await request.post('/api/v1/tasks', { headers, data: { title: 'Audit weighing', dueDate: '2027-09-01' } });
  expect(creation.status()).toBe(201);
  const { id } = await creation.json();
  await page.reload();
  await page.getByRole('button', { name: 'Edit task' }).click();
  const dialog = page.getByRole('dialog', { name: 'Edit Task' });
  const title = dialog.getByRole('textbox', { name: 'Task title' });
  await expect(title).toBeFocused();
  await title.fill('Audit edited task');
  await dialog.getByRole('textbox', { name: 'Task notes' }).fill('Notes survive a rejected save');
  let submissions = 0;
  let release: () => void = () => {};
  const gate = new Promise<void>(resolve => { release = resolve; });
  await page.route('**/api/v1/tasks/' + id, async route => {
    if (route.request().method() !== 'PUT') { await route.continue(); return; }
    submissions++;
    if (submissions === 1) {
      await gate;
      await route.fulfill({ status: 400, json: { error: 'Fixture task update rejected' } });
    } else {
      await route.continue();
    }
  });
  const save = dialog.getByRole('button', { name: 'Save Task', exact: true });
  try {
    await save.evaluate(button => {
      const form = (button as HTMLButtonElement).form!;
      form.requestSubmit();
      form.requestSubmit();
    });
    await expect(dialog.getByRole('button', { name: /Saving task/ })).toBeDisabled();
  } finally {
    release();
  }
  await expect(dialog.getByRole('alert')).toHaveText('Could not save task: Fixture task update rejected');
  await expect(title).toHaveValue('Audit edited task');
  await expect(dialog.getByRole('textbox', { name: 'Task notes' })).toHaveValue('Notes survive a rejected save');
  expect(submissions).toBe(1);
  await title.fill('Audit corrected task');
  await save.click();
  await expect(dialog).toHaveCount(0);
  await expect(page.getByText('Audit corrected task', { exact: true })).toBeVisible();
  expect(submissions).toBe(2);
});

test('labels and renumbers chain steps, then validates them without losing the draft', async ({ page, request }, info) => {
  await openTasks(page, request, 'chain-' + info.project.name);
  await page.getByRole('button', { name: /Breed Chain Templates/ }).click();
  await page.getByRole('button', { name: 'New Breed Chain', exact: true }).click();
  const name = page.getByRole('textbox', { name: 'Template name' });
  await name.fill('Audit schedule');
  const offset = (n: number) => page.getByRole('spinbutton', { name: 'Step ' + n + ' day offset', exact: true });
  const title = (n: number) => page.getByRole('textbox', { name: 'Step ' + n + ' title', exact: true });
  const category = (n: number) => page.getByRole('textbox', { name: 'Step ' + n + ' category', exact: true });
  const remove = (n: number) => page.getByRole('button', { name: 'Remove step ' + n, exact: true });
  await offset(1).focus();
  for (const next of [title(1), category(1), remove(1), offset(2), title(2), category(2), remove(2)]) {
    await page.keyboard.press('Tab');
    await expect(next).toBeFocused();
  }
  await remove(1).press('Enter');
  await expect(title(1)).toHaveValue('Place nest box');
  await expect(title(3)).toHaveCount(0);
  await title(2).fill('   ');
  const save = page.getByRole('button', { name: 'Save Chain', exact: true });
  await save.click();
  await expect(title(2)).toHaveAccessibleDescription('Enter a step title.');
  await expect(name).toHaveValue('Audit schedule');
  await offset(2).fill('28');
  await title(2).fill('PLACE NEST BOX');
  await save.click();
  await expect(title(1)).toHaveAccessibleDescription('This step title is repeated on the same day.');
  await expect(title(2)).toHaveAccessibleDescription('This step title is repeated on the same day.');
  await title(2).fill('Check records');
  await save.click();
  await expect(page.getByRole('heading', { name: 'Audit schedule' })).toBeVisible();
});
