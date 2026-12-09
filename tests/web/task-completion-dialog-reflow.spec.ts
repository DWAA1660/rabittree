import { expect, test } from '@playwright/test';

const fixtures = [
  { width: 320, height: 640 }, { width: 390, height: 844 },
  { width: 640, height: 280 }, { width: 1280, height: 800 },
];

test('the completion form stays reachable without submitting on short or narrow windows', async ({ page, request }) => {
  test.skip(test.info().project.name !== 'desktop', 'The explicit viewport matrix covers narrow and desktop windows.');
  const email = 'task-completion-dialog@example.test';
  const password = 'fixture-only-password';
  const registration = await request.post('/api/v1/auth/register', {
    data: { email, password, ownerName: 'Fixture Owner', rabbitryName: 'Fixture Barn', seedDemo: false },
  });
  expect(registration.status()).toBe(201);
  const headers = { Authorization: 'Bearer ' + (await registration.json()).token };
  const rabbitResult = await request.post('/api/v1/rabbits', {
    headers, data: { name: 'LongAnimalNameWithoutWordBreaks'.repeat(2), tattoo: 'DIALOG-FIXTURE' },
  });
  expect(rabbitResult.status()).toBe(201);
  const rabbit = await rabbitResult.json();
  const title = 'Record treatment';
  const creation = await request.post('/api/v1/tasks', {
    headers, data: { title, category: 'health', rabbitId: rabbit.id, dueDate: '2028-09-01' },
  });
  expect(creation.status()).toBe(201);
  await page.goto('/auth?mode=login');
  const login = page.locator('form');
  await login.getByLabel('Email Address').fill(email);
  await login.getByLabel('Password', { exact: true }).fill(password);
  await login.getByRole('button', { name: 'Sign In', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Rabbitry overview' })).toBeVisible();
  await page.goto('/tasks');

  for (const viewport of fixtures) {
    await page.setViewportSize(viewport);
    const toggle = page.getByText(title, { exact: true }).locator('../..').getByRole('button').first();
    await toggle.click();
    const dialog = page.getByRole('dialog', { name: 'Complete and record task' });
    const close = dialog.getByRole('button', { name: 'Close task completion' });
    const submit = dialog.getByRole('button', { name: 'Complete & Save Record' });
    await expect(close).toBeInViewport({ ratio: 1 });
    const bounds = await dialog.evaluate(el => {
      const rect = el.getBoundingClientRect();
      return {
        left: rect.left, top: rect.top, right: rect.right, bottom: rect.bottom,
        width: el.clientWidth, scrollWidth: el.scrollWidth,
      };
    });
    expect(bounds.top).toBeGreaterThanOrEqual(0);
    expect(bounds.left).toBeGreaterThanOrEqual(0);
    expect(bounds.right).toBeLessThanOrEqual(viewport.width);
    expect(bounds.bottom).toBeLessThanOrEqual(viewport.height);
    expect(bounds.scrollWidth).toBeLessThanOrEqual(bounds.width + 1);
    await submit.scrollIntoViewIfNeeded();
    await expect(submit).toBeInViewport({ ratio: 1 });
    await dialog.evaluate(el => { el.scrollTop = 0; });
    await close.click();
    await expect(dialog).not.toBeVisible();
    await expect(toggle).toBeVisible();
  }
  const tasks = await request.get('/api/v1/tasks', { headers });
  expect(await tasks.json()).toContainEqual(expect.objectContaining({ title, status: 'pending' }));
});
