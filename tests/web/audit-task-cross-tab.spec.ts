import { expect, test } from '@playwright/test';

// Test a returned-tab fetch independently of PWA cache behavior.
test.use({ serviceWorkers: 'block' });

test('refreshes completed tasks both ways and ignores an older dashboard response', async ({ page, request, context }, info) => {
  test.setTimeout(60_000);
  const email = 'audit-task-tab-' + info.project.name + '@example.test';
  const password = 'fixture-only-password';
  const registration = await request.post('/api/v1/auth/register', {
    data: { email, password, ownerName: 'Task fixture', rabbitryName: 'Task fixture barn', seedDemo: false },
  });
  expect(registration.status()).toBe(201);
  const { token } = await registration.json();
  const headers = { Authorization: 'Bearer ' + token };
  for (const title of ['Complete from Tasks', 'Complete from Overview']) {
    const task = await request.post('/api/v1/tasks', { headers, data: { title, dueDate: '2020-01-01' } });
    expect(task.status()).toBe(201);
  }
  await page.goto('/auth?mode=login');
  const form = page.locator('form');
  await form.getByLabel('Email Address').fill(email);
  await form.getByLabel('Password', { exact: true }).fill(password);
  await form.getByRole('button', { name: 'Sign In', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Rabbitry overview' })).toBeVisible();
  const dashboardTask = page.getByRole('button', { name: 'Complete Complete from Tasks', exact: true });
  await expect(dashboardTask).toBeVisible();
  const tasks = await context.newPage();
  await tasks.goto('/tasks');
  const listTask = tasks.getByRole('button', { name: 'Complete Complete from Tasks', exact: true });
  await expect(listTask).toBeVisible();

  const earlier = await request.get('/api/v1/dashboard', { headers });
  expect(earlier.ok()).toBeTruthy();
  const snapshot = await earlier.text();
  await page.bringToFront();
  try {
    await page.evaluate((body) => {
      // Model an active tab in headless Chromium and deliver the captured
      // server snapshot late, even if the app aborts the obsolete request.
      Object.defineProperty(document, 'hidden', { configurable: true, value: false });
      const testWindow = window as Window & { releaseTaskAudit?: () => void; capturedTaskAudit?: boolean; deliveredTaskAudit?: boolean };
      const originalFetch = window.fetch.bind(window);
      let intercept = true;
      const gate = new Promise<void>(resolve => { testWindow.releaseTaskAudit = resolve; });
      window.fetch = async (input, options) => {
        const url = new URL(input instanceof Request ? input.url : String(input), location.href);
        if (!intercept || url.pathname !== '/api/v1/dashboard') return originalFetch(input, options);
        intercept = false;
        testWindow.capturedTaskAudit = true;
        await gate;
        testWindow.deliveredTaskAudit = true;
        return new Response(body, { headers: { 'Content-Type': 'application/json' } });
      };
      window.dispatchEvent(new Event('focus'));
    }, snapshot);
    await expect.poll(() => page.evaluate(() => {
      const captured = (window as Window & { capturedTaskAudit?: boolean }).capturedTaskAudit;
      // CI's headless mobile tab can still be transitioning after bringToFront.
      if (!captured) window.dispatchEvent(new Event('focus'));
      return captured;
    }), { timeout: 15_000, message: 'capture a dashboard response before completing the task' }).toBeTruthy();

    await tasks.bringToFront();
    await listTask.click();
    await expect(listTask).toHaveCount(0);
    await page.bringToFront();
    await page.evaluate(() => window.dispatchEvent(new Event('focus')));
    await expect(dashboardTask).toHaveCount(0);
  } finally {
    await page.evaluate(() =>
      (window as Window & { releaseTaskAudit?: () => void }).releaseTaskAudit?.(),
    );
  }
  await expect.poll(() => page.evaluate(() =>
    (window as Window & { deliveredTaskAudit?: boolean }).deliveredTaskAudit,
  )).toBeTruthy();
  await expect(dashboardTask).toHaveCount(0);
  const taskOnOverview = page.getByRole('button', { name: 'Complete Complete from Overview', exact: true });
  await taskOnOverview.click();
  await expect(taskOnOverview).toHaveCount(0);
  await expect(dashboardTask).toHaveCount(0);

  await tasks.bringToFront();
  await tasks.evaluate(() => {
    Object.defineProperty(document, 'hidden', { configurable: true, value: false });
    window.dispatchEvent(new Event('focus'));
  });
  await expect(tasks.getByRole('button', { name: 'Complete Complete from Overview', exact: true })).toHaveCount(0);
  await tasks.getByRole('button', { name: /^Completed/ }).click();
  await expect(tasks.getByText('Complete from Tasks', { exact: true })).toBeVisible();
  await expect(tasks.getByText('Complete from Overview', { exact: true })).toBeVisible();
});
