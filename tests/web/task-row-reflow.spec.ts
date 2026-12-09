import { expect, test } from '@playwright/test';

const fixtures = [
  { width: 320, height: 640 }, { width: 390, height: 844 },
  { width: 640, height: 280 }, { width: 1280, height: 800 },
];

test('long task identifiers fit before dates and Edit actions at narrow widths', async ({ page, request }) => {
  test.skip(test.info().project.name !== 'desktop', 'The explicit viewport matrix covers narrow and desktop windows.');
  const email = 'task-row-reflow@example.test';
  const password = 'fixture-only-password';
  const registration = await request.post('/api/v1/auth/register', {
    data: { email, password, ownerName: 'Fixture Owner', rabbitryName: 'Fixture Barn', seedDemo: false },
  });
  expect(registration.status()).toBe(201);
  const headers = { Authorization: 'Bearer ' + (await registration.json()).token };
  const title = 'TaskTitleWithoutSpaces'.repeat(3);
  const category = 'CategoryWithoutSpaces';
  const creation = await request.post('/api/v1/tasks', { headers, data: { title, category, dueDate: '2028-09-01' } });
  expect(creation.status()).toBe(201);
  await page.goto('/auth?mode=login');
  const login = page.locator('form');
  await login.getByLabel('Email Address').fill(email);
  await login.getByLabel('Password', { exact: true }).fill(password);
  await login.getByRole('button', { name: 'Sign In', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Rabbitry overview' })).toBeVisible();
  await page.goto('/tasks');

  const taskTitle = page.getByText(title, { exact: true });
  await expect(taskTitle).toBeVisible();
  for (const viewport of fixtures) {
    await page.setViewportSize(viewport);
    const bounds = await taskTitle.evaluate(el => {
      const rail = el.parentElement!;
      const row = rail.parentElement!;
      const category = rail.querySelector('.capitalize')!;
      const date = row.querySelector(':scope > span')!;
      const edit = row.querySelector('button[title="Edit task"]')!;
      function textRight(node: Element) {
        const range = document.createRange();
        range.selectNodeContents(node);
        return Math.max(...Array.from(range.getClientRects(), rect => rect.right));
      }
      return {
        titleRight: textRight(el), categoryRight: textRight(category),
        railRight: rail.getBoundingClientRect().right,
        dateLeft: date.getBoundingClientRect().left, editRight: edit.getBoundingClientRect().right,
      };
    });
    expect(bounds.titleRight, `${viewport.width}px title`).toBeLessThanOrEqual(bounds.railRight + 0.5);
    expect(bounds.categoryRight, `${viewport.width}px category`).toBeLessThanOrEqual(bounds.railRight + 0.5);
    expect(bounds.railRight).toBeLessThan(bounds.dateLeft);
    expect(bounds.editRight).toBeLessThan(viewport.width);
  }
});
