import { expect, test } from '@playwright/test';

test('keyboard-sized transport dialogs keep focused controls and footer reachable', async ({ page, request }, info) => {
  test.skip(!['phone', 'small-phone'].includes(info.project.name), 'Checks 390px and 320px mobile layouts.');
  await page.addInitScript(() => {
    const viewport = new EventTarget() as EventTarget & { height: number; offsetTop: number; scale: number };
    viewport.height = window.innerHeight;
    viewport.offsetTop = 0;
    viewport.scale = 1;
    Object.defineProperty(window, 'visualViewport', { value: viewport });
  });
  const email = `keyboard-${info.project.name}@example.test`;
  const signup = await request.post('/api/v1/auth/register', { data: {
    email, password: 'fixture-only-password', ownerName: 'Fixture Driver', rabbitryName: 'Fixture Keyboard', seedDemo: false,
  } });
  expect(signup.status()).toBe(201);
  await page.goto('/auth?mode=login');
  const form = page.locator('form');
  await form.getByLabel('Email Address').fill(email);
  await form.getByLabel('Password', { exact: true }).fill('fixture-only-password');
  await form.getByRole('button', { name: 'Sign In' }).click();
  await expect(page.getByRole('heading', { name: 'Rabbitry overview' })).toBeVisible();
  await page.goto('/deliveries');

  async function viewport(height: number, offsetTop: number) {
    await page.evaluate(({ height, offsetTop }) => {
      const fake = window.visualViewport as (EventTarget & { height: number; offsetTop: number });
      fake.height = height;
      fake.offsetTop = offsetTop;
      fake.dispatchEvent(new Event('resize'));
    }, { height, offsetTop });
  }

  for (const [trigger, label, placeholder, submit] of [
    ['Schedule handoff', 'Schedule handoff', 'Carrier, directions, or payment instructions', 'Save handoff'],
    ['Plan route', 'Plan route', 'Vehicle climate control, carrier sizing, pickup rules...', 'Create route'],
  ]) {
    await page.getByRole('button', { name: trigger, exact: true }).first().click();
    const dialog = page.getByRole('dialog', { name: label, exact: true });
    const notes = dialog.getByPlaceholder(placeholder);
    await expect(dialog).toBeVisible();
    await notes.fill('Fixture typed notes');
    await viewport(260, 22);
    await expect(dialog).toHaveAttribute('data-visible-viewport', 'true');
    await expect(notes).toBeFocused();
    await expect.poll(async () => notes.evaluate((node) => {
      const rect = node.getBoundingClientRect();
      const modal = node.closest('dialog')!.getBoundingClientRect();
      const head = node.closest('dialog')!.querySelector('.transport-dialog-heading')!.getBoundingClientRect();
      return rect.top >= head.bottom && rect.bottom <= modal.bottom;
    })).toBe(true);

    const size = page.viewportSize()!;
    await page.setViewportSize({ width: size.height, height: size.width });
    await viewport(174, 6);
    await expect(notes).toHaveValue('Fixture typed notes');
    await expect(notes).toBeFocused();
    expect(await dialog.evaluate((node) => node.scrollTop)).toBeGreaterThan(0);

    for (const buttonName of [submit, 'Cancel']) {
      const button = dialog.getByRole('button', { name: buttonName, exact: true });
      await button.scrollIntoViewIfNeeded();
      await expect(button).toBeInViewport();
    }
    await page.setViewportSize(size);
    await viewport(size.height, 0);
    await expect(dialog).not.toHaveAttribute('data-visible-viewport', 'true');
    await dialog.getByRole('button', { name: 'Close', exact: true }).click();
    if (label === 'Plan route') await page.getByRole('button', { name: 'Discard draft', exact: true }).click();
    await expect(dialog).toHaveCount(0);
  }
});
