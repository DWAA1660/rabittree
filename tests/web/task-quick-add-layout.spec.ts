import { expect, test } from '@playwright/test';

test('quick-add shows full priority and recurrence choices at phone, tablet and desktop widths', async ({ page, request }, info) => {
  test.skip(info.project.name !== 'desktop', 'This test sets all six explicit viewport sizes.');
  const email = 'quick-add-layout@example.test';
  const password = 'fixture-only-password';
  const registration = await request.post('/api/v1/auth/register', {
    data: { email, password, ownerName: 'Fixture Owner', rabbitryName: 'Fixture Barn', seedDemo: false },
  });
  expect(registration.status()).toBe(201);

  await page.goto('/auth?mode=login');
  const login = page.locator('form');
  await login.getByLabel('Email Address').fill(email);
  await login.getByLabel('Password', { exact: true }).fill(password);
  await login.getByRole('button', { name: 'Sign In', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Rabbitry overview' })).toBeVisible();
  await page.goto('/tasks');

  const priority = page.getByLabel('New task priority');
  const recurrence = page.getByLabel('New task recurrence');
  const submit = page.getByRole('button', { name: 'Add Task', exact: true });
  await expect(priority).toHaveValue('normal');
  for (const [width, height] of [[320, 640], [390, 844], [640, 320], [768, 1024], [1024, 768], [1440, 900]]) {
    await page.setViewportSize({ width, height });
    await recurrence.selectOption('biweekly');
    for (const value of ['normal', 'high', 'low']) {
      await priority.selectOption(value);
      await expect(priority).toHaveValue(value);
      for (const control of [priority, recurrence]) {
        const measurement = await control.evaluate((element: HTMLSelectElement) => {
          const style = getComputedStyle(element);
          const context = document.createElement('canvas').getContext('2d')!;
          context.font = `${style.fontWeight} ${style.fontSize} ${style.fontFamily}`;
          return {
            available: element.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight),
            labelWidth: context.measureText(element.selectedOptions[0].text).width,
            right: element.getBoundingClientRect().right,
          };
        });
        // Reserve space in addition to CSS padding for the browser's native dropdown affordance.
        expect(measurement.available, `${width}px with ${value} priority`).toBeGreaterThanOrEqual(measurement.labelWidth + 24);
        expect(measurement.right).toBeLessThanOrEqual(width);
      }
    }
    await expect(submit).toBeVisible();
    expect((await submit.boundingBox())!.width).toBeGreaterThan(88);
  }
});
